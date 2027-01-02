// Bonus place turns, timed timer events and the admin actions that work on many players at once.
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } })
const err = (status, error) => json({ error }, status)

const MAX_NAMES = 90 // D1 takes at most 100 bound values per statement
const MAX_TURNS = 100000

// created on first use, so an existing database works without re-running schema.sql
const ready = new WeakMap() // one database per deployment (tests make several)
export function ensureGifts(env) {
	if (!ready.has(env.DB)) ready.set(env.DB, env.DB.batch([
		env.DB.prepare("CREATE TABLE IF NOT EXISTS bonus_turns (account_id INTEGER PRIMARY KEY, turns INTEGER NOT NULL)"),
		env.DB.prepare("CREATE TABLE IF NOT EXISTS timer_events (id INTEGER PRIMARY KEY AUTOINCREMENT, place_timer INTEGER, delete_timer INTEGER, until INTEGER NOT NULL, created_before INTEGER, ids TEXT)"),
		env.DB.prepare("CREATE TABLE IF NOT EXISTS event_plans (id INTEGER PRIMARY KEY AUTOINCREMENT, place_timer INTEGER, delete_timer INTEGER, start_at INTEGER NOT NULL, minutes INTEGER NOT NULL, daily INTEGER NOT NULL DEFAULT 0, created_before INTEGER, ids TEXT)"),
	]).catch((e) => {
		ready.delete(env.DB)
		throw e
	}))
	return ready.get(env.DB)
}

const DAY = 86400000
// the next (or running) time span of a planned event, null when it is over
export function planWindow(p, now) {
	const length = p.minutes * 60000
	let start = p.start_at
	if (p.daily && now >= start) {
		start += Math.floor((now - start) / DAY) * DAY
		if (start + length <= now) start += DAY
	}
	return start + length > now ? { start, end: start + length } : null
}

const cache = new WeakMap()
const forget = (env) => cache.delete(env.DB)
async function activeEvents(env, now) {
	let hit = cache.get(env.DB)
	if (!hit || now - hit.at > 3000) {
		const { results } = await env.DB.prepare("SELECT * FROM timer_events WHERE until > ?").bind(now).all()
		const plans = await env.DB.prepare("SELECT * FROM event_plans").all()
		const parse = (e) => ({ ...e, ids: e.ids ? new Set(JSON.parse(e.ids)) : null })
		hit = { at: now, events: (results || []).map(parse), plans: (plans.results || []).map(parse) }
		cache.set(env.DB, hit)
	}
	const planned = []
	for (const p of hit.plans) {
		const w = planWindow(p, now)
		if (w) planned.push({ ...p, from: w.start, until: w.end })
	}
	return [...hit.events, ...planned].filter((e) => e.until > now)
}

// the soonest event for everybody (running or within a day), for the countdown players see
export async function publicEvent(env) {
	await ensureGifts(env)
	const now = Date.now()
	const open = (await activeEvents(env, now)).filter((e) => !e.ids && !e.created_before && (e.from ?? 0) < now + DAY)
	open.sort((a, b) => (a.from ?? 0) - (b.from ?? 0) || a.until - b.until)
	const e = open[0]
	return e ? { startsAt: e.from ?? 0, endsAt: e.until, placeTimer: e.place_timer, deleteTimer: e.delete_timer } : null
}

// An event only ever shortens a wait: a player whose own timer is already shorter keeps it.
export async function applyEvents(env, user, settings) {
	const now = Date.now()
	for (const e of await activeEvents(env, now)) {
		if (e.from > now) continue // planned, not started yet
		if (e.ids && !e.ids.has(user.account_id)) continue
		if (e.created_before && !(user.created_at < e.created_before)) continue
		if (e.place_timer != null) user.place_timer = Math.min(user.place_timer ?? settings.placeTimer, e.place_timer)
		if (e.delete_timer != null) user.delete_timer = Math.min(user.delete_timer || settings.deleteTimer, e.delete_timer)
	}
}

// Take the place turn: the cooldown when it is over, otherwise one bonus turn. null = neither.
export async function claimPlace(env, user, now, timer, grace) {
	const own = await env.DB.prepare("UPDATE profiles SET last_placed = ? WHERE account_id = ? AND last_placed <= ?")
		.bind(now, user.account_id, now - (timer - grace) * 1000).run()
	if (own.meta.changes)
		return {
			lastPlaced: now,
			bonusTurns: user.bonus,
			refund: () => env.DB.prepare("UPDATE profiles SET last_placed = ? WHERE account_id = ?").bind(user.last_placed, user.account_id).run().catch(() => {}),
		}
	const bonus = await env.DB.prepare("UPDATE bonus_turns SET turns = turns - 1 WHERE account_id = ? AND turns > 0").bind(user.account_id).run()
	if (!bonus.meta.changes) return null
	return {
		lastPlaced: user.last_placed,
		bonusTurns: Math.max(user.bonus - 1, 0),
		refund: () => env.DB.prepare("UPDATE bonus_turns SET turns = turns + 1 WHERE account_id = ?").bind(user.account_id).run().catch(() => {}),
	}
}

// n extra objects of one request, one bonus turn each. Returns null when the player has fewer.
export async function spendBonus(env, user, n) {
	const r = await env.DB.prepare("UPDATE bonus_turns SET turns = turns - ? WHERE account_id = ? AND turns >= ?").bind(n, user.account_id, n).run()
	if (!r.meta.changes) return null
	return (back = n) => env.DB.prepare("UPDATE bonus_turns SET turns = turns + ? WHERE account_id = ?").bind(back, user.account_id).run().catch(() => {})
}

// { everyone, names, before } -> SQL over users. `before` keeps accounts made earlier than that moment.
export function pick(target) {
	const where = [], binds = []
	if (!target?.everyone) {
		const names = [...new Set((Array.isArray(target?.names) ? target.names : []).map((n) => String(n).trim().toLowerCase()).filter(Boolean))]
		if (!names.length) return { error: "Choose at least one player" }
		if (names.length > MAX_NAMES) return { error: `Choose at most ${MAX_NAMES} players` }
		where.push(`lower(username) IN (${names.map(() => "?").join(",")})`)
		binds.push(...names)
	}
	const before = Math.floor(+target?.before || 0)
	if (before > 0) {
		where.push("created_at < ?")
		binds.push(before)
	}
	return { sql: where.join(" AND ") || "1", binds, before: before > 0 ? before : null }
}

const seconds = (x, min) => {
	if (x === "" || x == null) return null
	const v = Math.floor(+x)
	return Number.isFinite(v) && v >= min ? Math.min(v, 604800) : null
}

export const GIFT_ACTIONS = new Set(["players", "grant", "revoke", "groupTimer", "event", "eventStop", "planStop"])

export async function giftAction(env, b) {
	await ensureGifts(env)
	const now = Date.now()
	if (b.action === "players") {
		const q = String(b.q || "").trim().toLowerCase().slice(0, 32)
		const offset = Math.max(Math.floor(+b.offset) || 0, 0)
		const { results } = await env.DB.prepare(
			`SELECT u.username, u.created_at createdAt, COALESCE(p.banned,0) banned, COALESCE(p.is_admin,0) admin,
			        p.place_timer placeTimer, p.delete_timer deleteTimer, COALESCE(t.turns,0) turns
			   FROM users u LEFT JOIN profiles p ON p.account_id = u.account_id LEFT JOIN bonus_turns t ON t.account_id = u.account_id
			  WHERE instr(lower(u.username), ?) > 0 OR ? = ''
			  ORDER BY u.created_at DESC LIMIT 31 OFFSET ?`
		).bind(q, q, offset).all()
		const total = await env.DB.prepare("SELECT COUNT(*) n FROM users").first()
		const events = await env.DB.prepare("SELECT id, place_timer placeTimer, delete_timer deleteTimer, until, created_before createdBefore, ids FROM timer_events WHERE until > ? ORDER BY until").bind(now).all()
		const plans = await env.DB.prepare("SELECT id, place_timer placeTimer, delete_timer deleteTimer, start_at startAt, minutes, daily, ids FROM event_plans ORDER BY start_at").all()
		return json({
			plans: (plans.results || []).filter((p) => planWindow({ ...p, start_at: p.startAt }, now)).map(({ ids, ...p }) => ({ ...p, players: ids ? JSON.parse(ids).length : null })),
			players: (results || []).slice(0, 30),
			more: (results || []).length > 30,
			total: total.n,
			serverTime: now,
			events: (events.results || []).map(({ ids, ...e }) => ({ ...e, players: ids ? JSON.parse(ids).length : null })),
		})
	}
	if (b.action === "eventStop") {
		await env.DB.prepare("DELETE FROM timer_events WHERE id = ?").bind(Math.floor(+b.id) || 0).run()
		forget(env)
		return json({ ok: true })
	}
	if (b.action === "planStop") {
		await env.DB.prepare("DELETE FROM event_plans WHERE id = ?").bind(Math.floor(+b.id) || 0).run()
		forget(env)
		return json({ ok: true })
	}
	const who = pick(b.target)
	if (who.error) return err(400, who.error)
	const ids = `SELECT account_id FROM users WHERE ${who.sql}`

	if (b.action === "grant") {
		const turns = Math.floor(+b.turns)
		if (!(turns >= 1 && turns <= 1000)) return err(400, "Give between 1 and 1000 turns")
		const r = await env.DB.prepare(
			`INSERT INTO bonus_turns(account_id,turns) SELECT account_id, ? FROM users WHERE ${who.sql}
			 ON CONFLICT(account_id) DO UPDATE SET turns = MIN(bonus_turns.turns + excluded.turns, ${MAX_TURNS})`
		).bind(turns, ...who.binds).run()
		return json({ ok: true, count: r.meta.changes })
	}
	if (b.action === "revoke") {
		const r = await env.DB.prepare(`DELETE FROM bonus_turns WHERE account_id IN (${ids})`).bind(...who.binds).run()
		return json({ ok: true, count: r.meta.changes })
	}
	if (b.action === "groupTimer") {
		// both empty = back to the normal timers
		const r = await env.DB.prepare(`UPDATE profiles SET place_timer = ?, delete_timer = ? WHERE account_id IN (${ids})`)
			.bind(seconds(b.placeTimer, 0), seconds(b.deleteTimer, 1), ...who.binds).run()
		return json({ ok: true, count: r.meta.changes })
	}
	// event
	const place = seconds(b.placeTimer, 1), del = seconds(b.deleteTimer, 1)
	const minutes = Math.floor(+b.minutes)
	if (place == null && del == null) return err(400, "Set a place or delete timer for the event")
	if (!(minutes >= 1 && minutes <= 10080)) return err(400, "The event lasts 1 to 10080 minutes")
	let list = null
	if (!b.target?.everyone) {
		const { results } = await env.DB.prepare(ids).bind(...who.binds).all()
		if (!results?.length) return err(404, "No player matches")
		list = JSON.stringify(results.map((r) => r.account_id))
	}
	const startAt = Math.floor(+b.startAt || 0)
	const daily = b.daily === true
	if (daily && minutes > 1440) return err(400, "A daily event lasts at most a day")
	if (startAt > now + 60000 || daily) {
		await env.DB.prepare("INSERT INTO event_plans(place_timer,delete_timer,start_at,minutes,daily,created_before,ids) VALUES(?,?,?,?,?,?,?)")
			.bind(place, del, startAt || now, minutes, daily ? 1 : 0, who.before, list).run()
		forget(env)
		return json({ ok: true, planned: true })
	}
	await env.DB.prepare("DELETE FROM timer_events WHERE until <= ?").bind(now).run()
	await env.DB.prepare("INSERT INTO timer_events(place_timer,delete_timer,until,created_before,ids) VALUES(?,?,?,?,?)")
		.bind(place, del, now + minutes * 60000, who.before, list).run()
	forget(env)
	return json({ ok: true })
}
