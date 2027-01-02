// What players share (chat, leaderboard, reports, block info) and the server numbers for staff.
import { cleanRects } from "./mod.js"

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } })
const err = (status, error) => json({ error }, status)

const DAY = 86400000
const CHAT_KEEP = 500

const ready = new WeakMap()
export function ensureCommunity(env) {
	if (!ready.has(env.DB)) ready.set(env.DB, env.DB.batch([
		env.DB.prepare("CREATE TABLE IF NOT EXISTS chat (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL)"),
		env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_chat_account ON chat(account_id, at)"),
		env.DB.prepare("CREATE TABLE IF NOT EXISTS chat_mutes (account_id INTEGER PRIMARY KEY)"),
		env.DB.prepare("CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER NOT NULL, text TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL, at INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0)"),
		env.DB.prepare("CREATE TABLE IF NOT EXISTS seen (account_id INTEGER PRIMARY KEY, at INTEGER NOT NULL)"),
		env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_history_at ON obj_history(at)"),
		env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_history_key ON obj_history(key, id)"),
	])
		// added later: fail harmlessly when the columns are already there
		.then(() => env.DB.prepare("ALTER TABLE reports ADD COLUMN target TEXT").run().catch(() => {}))
		.then(() => env.DB.prepare("ALTER TABLE reports ADD COLUMN rects TEXT").run().catch(() => {}))
		.catch((e) => {
		ready.delete(env.DB)
		throw e
	}))
	return ready.get(env.DB)
}

// "online" = the page asked for the state lately (written at most once a minute per player)
const marked = new WeakMap()
export async function markSeen(env, accountId) {
	await ensureCommunity(env)
	let map = marked.get(env.DB)
	if (!map) marked.set(env.DB, (map = new Map()))
	const now = Date.now()
	if (now - (map.get(accountId) || 0) < 60000) return
	map.set(accountId, now)
	await env.DB.prepare("INSERT INTO seen(account_id,at) VALUES(?,?) ON CONFLICT(account_id) DO UPDATE SET at = excluded.at").bind(accountId, now).run()
}

export async function chatList(env) {
	await ensureCommunity(env)
	const { results } = await env.DB.prepare(
		`SELECT c.id, c.text, c.at, u.username, p.display_color color, b.badge badge
		   FROM chat c JOIN users u ON u.account_id = c.account_id
		   LEFT JOIN profiles p ON p.account_id = c.account_id LEFT JOIN badges b ON b.account_id = c.account_id
		  ORDER BY c.id DESC LIMIT 50`
	).all()
	return json({ messages: (results || []).reverse() })
}

// `clean` is the caller's word filter: it resolves to true when the text is not allowed
export async function chatSend(env, user, text, profane) {
	await ensureCommunity(env)
	const t = String(text ?? "").replace(/[\p{C}]/gu, "").trim().slice(0, 200)
	if (!t) return err(400, "Write something first")
	if (user.banned) return err(403, "User banned")
	if (await env.DB.prepare("SELECT 1 FROM chat_mutes WHERE account_id = ?").bind(user.account_id).first()) return err(403, "You can't use the chat")
	if (await profane(t)) return err(400, "That text is not allowed")
	const now = Date.now()
	const last = await env.DB.prepare("SELECT MAX(at) at FROM chat WHERE account_id = ?").bind(user.account_id).first()
	if (last?.at && now - last.at < 2000) return err(429, "Slow down")
	const made = await env.DB.prepare("INSERT INTO chat(account_id,text,at) VALUES(?,?,?) RETURNING id").bind(user.account_id, t, now).first()
	if (made.id % 50 === 0) await env.DB.prepare("DELETE FROM chat WHERE id <= ?").bind(made.id - CHAT_KEEP).run()
	return json({ ok: true })
}

const boards = new WeakMap()
export async function leaderboard(env, span) {
	await ensureCommunity(env)
	const since = span === "day" ? Date.now() - DAY : span === "week" ? Date.now() - 7 * DAY : 0
	const key = since ? span : "all"
	let cache = boards.get(env.DB)
	if (!cache) boards.set(env.DB, (cache = new Map()))
	let hit = cache.get(key)
	// a scan of the history: kept for a minute
	if (!hit || Date.now() - hit.at > 60000) {
		const { results } = await env.DB.prepare(
			`SELECT u.username, h.n FROM (SELECT account_id, COUNT(*) n FROM obj_history WHERE kind = 'place' AND at > ? GROUP BY account_id ORDER BY n DESC LIMIT 20) h
			   JOIN users u ON u.account_id = h.account_id ORDER BY h.n DESC`
		).bind(since).all()
		hit = { at: Date.now(), top: results || [] }
		cache.set(key, hit)
	}
	return json({ top: hit.top })
}

export async function report(env, user, body) {
	await ensureCommunity(env)
	const text = String(body?.text ?? "").trim().slice(0, 300)
	if (!text) return err(400, "Say what happened")
	const rects = body?.rects?.length ? cleanRects(body.rects) : null
	if (body?.rects?.length && !rects) return err(400, "Paint a smaller area")
	let target = null
	if (body?.target) {
		const found = await env.DB.prepare("SELECT account_id, username FROM users WHERE lower(username) = lower(?)").bind(String(body.target).trim()).first()
		if (!found) return err(404, "Player not found")
		if (found.account_id === user.account_id) return err(400, "You can't report yourself")
		target = found.username
	}
	// a player reported from the chat has no place on the level
	const x = Math.round(rects ? rects[0][0] * 30 : +body?.x || 0), y = Math.round(rects ? rects[0][1] * 30 : +body?.y || 0)
	if (!target && !rects && (body?.x == null || body?.y == null)) return err(400, "No position")
	const open = await env.DB.prepare("SELECT COUNT(*) n FROM reports WHERE account_id = ? AND done = 0").bind(user.account_id).first()
	if (open.n >= 5) return err(429, "Your earlier reports are still waiting")
	await env.DB.prepare("INSERT INTO reports(account_id,text,x,y,at,target,rects) VALUES(?,?,?,?,?,?,?)").bind(user.account_id, text, x, y, Date.now(), target, rects && JSON.stringify(rects)).run()
	return json({ ok: true })
}

// the block's builder (objects keeps who placed it) and whoever changed it last
export async function placedInfo(env, key) {
	const o = await env.DB.prepare(
		`SELECT o.username, o.placed_at at, u.created_at joined, (SELECT COUNT(*) FROM obj_history h WHERE h.account_id = o.account_id AND h.kind = 'place') blocks
		   FROM objects o LEFT JOIN users u ON u.account_id = o.account_id WHERE o.id = ?`
	).bind(key).first()
	if (!o) return json({ username: null })
	const edit = await env.DB.prepare("SELECT username, at FROM obj_history WHERE key = ? AND kind IN ('recolor','transform') AND at >= ? ORDER BY id DESC LIMIT 1")
		.bind(String(key), o.at).first()
	return json({ ...o, editedBy: edit?.username ?? null, editedAt: edit?.at ?? null })
}

export async function communityAction(env, b) {
	await ensureCommunity(env)
	const id = Math.floor(+b.id) || 0
	const now = Date.now()
	switch (b.action) {
		case "reports": {
			const { results } = await env.DB.prepare(
				"SELECT r.id, r.text, r.x, r.y, r.at, r.target, r.rects, u.username FROM reports r JOIN users u ON u.account_id = r.account_id WHERE r.done = 0 ORDER BY r.id DESC LIMIT 50"
			).all()
			return json({ reports: (results || []).map((r) => ({ ...r, rects: r.rects ? JSON.parse(r.rects) : null })) })
		}
		case "reportDone":
			await env.DB.prepare("UPDATE reports SET done = 1 WHERE id = ?").bind(id).run()
			return json({ ok: true })
		case "chatDelete":
			await env.DB.prepare("DELETE FROM chat WHERE id = ?").bind(id).run()
			return json({ ok: true })
		case "stats": {
			// bars: 24 hours, or 7 days
			const week = b.span === "week"
			const count = week ? 7 : 24
			const step = week ? DAY : DAY / 24
			const one = (sql, ...args) => env.DB.prepare(sql).bind(...args).first()
			const [online, players, fresh, objects, waiting, hours] = await Promise.all([
				one("SELECT COUNT(*) n FROM seen WHERE at > ?", now - 120000),
				one("SELECT COUNT(*) n FROM users"),
				one("SELECT COUNT(*) n FROM users WHERE created_at > ?", now - DAY),
				one("SELECT COUNT(*) n FROM objects"),
				one("SELECT COUNT(*) n FROM reports WHERE done = 0"),
				env.DB.prepare("SELECT CAST((? - at) / ? AS INTEGER) ago, COUNT(*) n FROM obj_history WHERE kind = 'place' AND at > ? GROUP BY ago").bind(now, step, now - count * step).all(),
			])
			const bars = Array(count).fill(0)
			for (const h of hours.results || []) if (h.ago >= 0 && h.ago < count) bars[count - 1 - h.ago] = h.n
			const [top, names] = await Promise.all([
				env.DB.prepare(
					`SELECT u.username, h.n FROM (SELECT account_id, COUNT(*) n FROM obj_history WHERE kind = 'place' AND at > ? GROUP BY account_id ORDER BY n DESC LIMIT 5) h
					   JOIN users u ON u.account_id = h.account_id ORDER BY h.n DESC`
				).bind(now - count * step).all(),
				env.DB.prepare("SELECT u.username FROM seen s JOIN users u ON u.account_id = s.account_id WHERE s.at > ? ORDER BY s.at DESC LIMIT 30").bind(now - 120000).all(),
			])
			return json({
				online: online.n, players: players.n, newToday: fresh.n, objects: objects.n, reports: waiting.n,
				bars, top: top.results || [], onlineNames: (names.results || []).map((r) => r.username),
			})
		}
	}
}
export const COMMUNITY_ACTIONS = new Set(["reports", "reportDone", "chatDelete", "stats"])
