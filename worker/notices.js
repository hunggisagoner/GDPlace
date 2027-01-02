// Announcements planned ahead. There is no timer on the server: a due one is sent by the first state request after its
// time (with nobody online there is nobody to tell anyway).
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } })
const err = (status, error) => json({ error }, status)

const DAY = 86400000
const MAX_PLANNED = 20

const ready = new WeakMap()
function ensure(env) {
	if (!ready.has(env.DB)) ready.set(env.DB, env.DB.prepare(
		"CREATE TABLE IF NOT EXISTS notice_plans (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, at INTEGER NOT NULL, daily INTEGER NOT NULL DEFAULT 0)"
	).run().catch((e) => {
		ready.delete(env.DB)
		throw e
	}))
	return ready.get(env.DB)
}

export const SET_SETTING = "INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v"

const checked = new WeakMap() // when the next plan is due, looked up at most every 10 s
// returns true when a message was sent (the cached settings are stale then)
export async function sendDueNotices(env) {
	const now = Date.now()
	let hit = checked.get(env.DB)
	if (!hit || now - hit.at > 10000) {
		await ensure(env)
		const row = await env.DB.prepare("SELECT MIN(at) next FROM notice_plans").first()
		checked.set(env.DB, (hit = { at: now, next: row?.next ?? Infinity }))
	}
	if (hit.next > now) return false
	const { results } = await env.DB.prepare("SELECT * FROM notice_plans WHERE at <= ? ORDER BY at").bind(now).all()
	let sent = false
	for (const p of results || []) {
		// claim it first, so two requests at the same moment send it once
		const claim = p.daily
			? env.DB.prepare("UPDATE notice_plans SET at = ? WHERE id = ? AND at = ?").bind(p.at + (Math.floor((now - p.at) / DAY) + 1) * DAY, p.id, p.at)
			: env.DB.prepare("DELETE FROM notice_plans WHERE id = ? AND at = ?").bind(p.id, p.at)
		if (!(await claim.run()).meta.changes) continue
		await env.DB.batch([
			env.DB.prepare(SET_SETTING).bind("globalMessage", p.text),
			env.DB.prepare(SET_SETTING).bind("globalMessageId", String(now)),
		])
		sent = true
	}
	checked.delete(env.DB)
	return sent
}

export const NOTICE_ACTIONS = new Set(["notices", "noticePlan", "noticeRemove"])
export async function noticeAction(env, b) {
	await ensure(env)
	if (b.action === "notices") {
		const { results } = await env.DB.prepare("SELECT id, text, at, daily FROM notice_plans ORDER BY at").all()
		return json({ notices: results || [], serverTime: Date.now() })
	}
	if (b.action === "noticeRemove") {
		await env.DB.prepare("DELETE FROM notice_plans WHERE id = ?").bind(Math.floor(+b.id) || 0).run()
	} else {
		const text = String(b.text ?? "").trim().slice(0, 300)
		const at = Math.floor(+b.at)
		if (!text) return err(400, "Message is empty")
		if (!(at > Date.now() && at < Date.now() + 366 * DAY)) return err(400, "Pick a time in the future")
		const { n } = await env.DB.prepare("SELECT COUNT(*) n FROM notice_plans").first()
		if (n >= MAX_PLANNED) return err(400, "Too many planned messages")
		await env.DB.prepare("INSERT INTO notice_plans(text,at,daily) VALUES(?,?,?)").bind(text, at, b.daily === true ? 1 : 0).run()
	}
	checked.delete(env.DB)
	return json({ ok: true })
}
