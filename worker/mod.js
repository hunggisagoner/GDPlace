// Moderation and level tools for admins: timed bans, private warnings, activity, locked areas, backups, admin log.
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } })
const err = (status, error) => json({ error }, status)

const CHUNK = 600 // same as worker/index.js
const CELL = 30
const MAX_BACKUPS = 10

// created on first use, so an existing database works without re-running schema.sql
const ready = new WeakMap()
export function ensureMod(env) {
	if (!ready.has(env.DB)) ready.set(env.DB, env.DB.batch([
		env.DB.prepare("CREATE TABLE IF NOT EXISTS mod_state (account_id INTEGER PRIMARY KEY, ban_until INTEGER, ban_reason TEXT, hidden INTEGER NOT NULL DEFAULT 0)"),
		env.DB.prepare("CREATE TABLE IF NOT EXISTS warnings (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0)"),
		env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_warnings_account ON warnings(account_id, seen)"),
		env.DB.prepare("CREATE TABLE IF NOT EXISTS zones (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, x1 INTEGER NOT NULL, y1 INTEGER NOT NULL, x2 INTEGER NOT NULL, y2 INTEGER NOT NULL)"),
		env.DB.prepare("CREATE TABLE IF NOT EXISTS backups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, at INTEGER NOT NULL, by TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0)"),
		env.DB.prepare("CREATE TABLE IF NOT EXISTS backup_objects (backup_id INTEGER NOT NULL, id INTEGER NOT NULL, chunk TEXT NOT NULL, data TEXT NOT NULL, account_id INTEGER NOT NULL, username TEXT NOT NULL, placed_at INTEGER NOT NULL)"),
		env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_backup_objects ON backup_objects(backup_id)"),
		env.DB.prepare("CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, by TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL)"),
		env.DB.prepare("CREATE TABLE IF NOT EXISTS mod_roles (account_id INTEGER PRIMARY KEY)"),
		env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_history_account ON obj_history(account_id, at)"),
	])
		// added later: fails harmlessly when the column is already there
		.then(() => env.DB.prepare("ALTER TABLE zones ADD COLUMN grp INTEGER").run().catch(() => {}))
		.catch((e) => {
		ready.delete(env.DB)
		throw e
	}))
	return ready.get(env.DB)
}

// ---------- locked areas (grid cells, x2 / y2 not included) ----------
// [[x1,y1,x2,y2], ...] in grid cells, or null when it is not that
export function cleanRects(list) {
	if (!Array.isArray(list) || !list.length || list.length > 100) return null
	const out = []
	for (const r of list) {
		const v = Array.isArray(r) ? r.map((n) => Math.round(+n)) : []
		if (v.length !== 4 || !v.every(Number.isFinite) || v[2] <= v[0] || v[3] <= v[1]) return null
		out.push(v)
	}
	return out
}

const zoneCache = new WeakMap()
export async function getZones(env) {
	await ensureMod(env)
	const now = Date.now()
	let hit = zoneCache.get(env.DB)
	if (!hit || now - hit.at > 3000) {
		const { results } = await env.DB.prepare("SELECT id, name, x1, y1, x2, y2, grp FROM zones ORDER BY id").all()
		hit = { at: now, zones: results || [] }
		zoneCache.set(env.DB, hit)
	}
	return hit.zones
}
// true when one of the object texts sits in a locked area
export async function inLockedZone(env, texts) {
	const zones = await getZones(env)
	if (!zones.length) return false
	return texts.some((text) => {
		const p = String(text).split(";")
		const x = parseFloat(p[1]) / CELL, y = parseFloat(p[2]) / CELL
		return zones.some((z) => x >= z.x1 && x < z.x2 && y >= z.y1 && y < z.y2)
	})
}

// ---------- the player's side ----------
// what only this player is told: why they are banned, and the oldest warning they have not closed yet
export async function playerNotes(env, user) {
	const warning = await env.DB.prepare("SELECT id, text FROM warnings WHERE account_id = ? AND seen = 0 ORDER BY id LIMIT 1").bind(user.account_id).first()
	return {
		banReason: user.banned ? user.ban_reason || null : null,
		banUntil: user.banned ? user.ban_until || null : null,
		warning: warning || null,
	}
}
export const closeWarning = (env, accountId, id) =>
	env.DB.prepare("UPDATE warnings SET seen = 1 WHERE id = ? AND account_id = ?").bind(Math.floor(+id) || 0, accountId).run()

// ---------- admin log ----------
const QUIET = new Set(["players", "activity", "audit", "backups", "reports", "stats", "exportLevel", "importGroupNames"])
export async function logAction(env, by, b) {
	if (QUIET.has(b.action)) return
	await ensureMod(env)
	const { action, texts, names, target, ...rest } = b
	let who = ""
	if (target) who = target.everyone ? "everyone" : (target.names || []).slice(0, 10).join(", ") + (target.names?.length > 10 ? ` +${target.names.length - 10}` : "")
	if (b.username) who = String(b.username)
	delete rest.username
	delete rest.todo
	const extra = Object.entries(rest).filter(([, v]) => v !== "" && v != null).map(([k, v]) => `${k}=${String(v).slice(0, 60)}`).join(" ")
	const name = action === "bulk" ? String(b.todo) : String(action)
	await env.DB.prepare("INSERT INTO audit(at,by,action,detail) VALUES(?,?,?,?)").bind(Date.now(), by, name.slice(0, 30), [who, extra].filter(Boolean).join(" · ").slice(0, 400)).run()
}

// ---------- backups ----------
async function makeBackup(env, by, name) {
	const made = await env.DB.prepare("INSERT INTO backups(name,at,by) VALUES(?,?,?) RETURNING id").bind(name, Date.now(), by).first()
	await env.DB.batch([
		env.DB.prepare("INSERT INTO backup_objects(backup_id,id,chunk,data,account_id,username,placed_at) SELECT ?, id, chunk, data, account_id, username, placed_at FROM objects").bind(made.id),
		env.DB.prepare("UPDATE backups SET count = (SELECT COUNT(*) FROM backup_objects WHERE backup_id = ?) WHERE id = ?").bind(made.id, made.id),
		// only the newest ones are kept
		env.DB.prepare(`DELETE FROM backups WHERE id NOT IN (SELECT id FROM backups ORDER BY id DESC LIMIT ${MAX_BACKUPS})`),
		env.DB.prepare("DELETE FROM backup_objects WHERE backup_id NOT IN (SELECT id FROM backups)"),
	])
}

export const MOD_ACTIONS = new Set(["activity", "zoneAdd", "zoneRemove", "backups", "backup", "restore", "backupDelete", "audit"])

export async function modAction(env, u, b) {
	await ensureMod(env)
	const id = Math.floor(+b.id) || 0
	switch (b.action) {
		case "activity": {
			const user = await env.DB.prepare("SELECT account_id, username, created_at createdAt FROM users WHERE lower(username) = lower(?)").bind(String(b.username || "").trim()).first()
			if (!user) return err(404, "User not found")
			const [totals, recent] = await Promise.all([
				env.DB.prepare("SELECT kind, COUNT(*) n, MAX(at) last FROM obj_history WHERE account_id = ? GROUP BY kind").bind(user.account_id).all(),
				env.DB.prepare("SELECT kind, data, at FROM obj_history WHERE account_id = ? ORDER BY at DESC, id DESC LIMIT 25").bind(user.account_id).all(),
			])
			const n = { place: 0, delete: 0, edit: 0 }
			let last = 0
			for (const t of totals.results || []) {
				n[t.kind === "place" || t.kind === "delete" ? t.kind : "edit"] += t.n
				last = Math.max(last, t.last)
			}
			return json({
				username: user.username,
				createdAt: user.createdAt,
				placed: n.place,
				deleted: n.delete,
				edited: n.edit,
				last: last || null,
				recent: (recent.results || []).map((r) => {
					const p = String(r.data || "").split(";")
					return { kind: r.kind, at: r.at, x: parseFloat(p[1]) || 0, y: parseFloat(p[2]) || 0 }
				}),
			})
		}
		case "zoneAdd": {
			// a painted area arrives as rectangles; they stay together under the id of the first one
			const rects = cleanRects(b.rects ?? [[b.x1, b.y1, b.x2, b.y2]])
			if (!rects) return err(400, "Paint a smaller area")
			if ((await getZones(env)).length + rects.length > 200) return err(400, "Too many locked areas, unlock some first")
			const name = String(b.name || "").trim().slice(0, 40) || "Locked area"
			const insert = (r, grp) => env.DB.prepare("INSERT INTO zones(name,x1,y1,x2,y2,grp) VALUES(?,?,?,?,?,?) RETURNING id").bind(name, ...r, grp)
			const first = await insert(rects[0], null).first()
			if (rects.length > 1) await env.DB.batch(rects.slice(1).map((r) => insert(r, first.id)))
			zoneCache.delete(env.DB)
			return json({ ok: true })
		}
		case "zoneRemove":
			await env.DB.prepare("DELETE FROM zones WHERE id = ? OR grp = ?").bind(id, id).run()
			zoneCache.delete(env.DB)
			return json({ ok: true })
		case "backups": {
			const { results } = await env.DB.prepare("SELECT id, name, at, by, count FROM backups ORDER BY id DESC").all()
			return json({ backups: results || [] })
		}
		case "backup":
			await makeBackup(env, u.username, String(b.name || "").trim().slice(0, 40) || "Backup")
			return json({ ok: true })
		case "backupDelete":
			await env.DB.batch([env.DB.prepare("DELETE FROM backups WHERE id = ?").bind(id), env.DB.prepare("DELETE FROM backup_objects WHERE backup_id = ?").bind(id)])
			return json({ ok: true })
		case "restore": {
			const found = await env.DB.prepare("SELECT count FROM backups WHERE id = ?").bind(id).first()
			if (!found) return err(404, "Backup not found")
			// keep what is there now, so a restore can be undone (copied first: making room may drop the oldest backup)
			await env.DB.prepare("CREATE TABLE IF NOT EXISTS restore_tmp AS SELECT * FROM backup_objects WHERE 0").run()
			await env.DB.batch([env.DB.prepare("DELETE FROM restore_tmp"), env.DB.prepare("INSERT INTO restore_tmp SELECT * FROM backup_objects WHERE backup_id = ?").bind(id)])
			await makeBackup(env, u.username, "Before restore")
			await env.DB.batch([
				env.DB.prepare("DELETE FROM objects"),
				env.DB.prepare("INSERT INTO objects(id,chunk,data,account_id,username,placed_at) SELECT id, chunk, data, account_id, username, placed_at FROM restore_tmp"),
				env.DB.prepare("DELETE FROM changes"),
				env.DB.prepare("DELETE FROM restore_tmp"),
				// every open page reloads
				env.DB.prepare("INSERT INTO settings(k,v) VALUES('reloadId',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(String(Date.now())),
			])
			return json({ ok: true, count: found.count })
		}
		case "audit": {
			const { results } = await env.DB.prepare("SELECT at, by, action, detail FROM audit ORDER BY id DESC LIMIT 100").all()
			return json({ log: results || [] })
		}
	}
}
