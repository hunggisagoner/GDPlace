import { anyProfane, objectWords } from "./profanity.js";
// GD Place – Cloudflare Worker + D1
// Replaces all of Firebase (Auth, Realtime DB, Cloud Functions) from the original.
import { ensureGifts, applyEvents, claimPlace, spendBonus, giftAction, GIFT_ACTIONS, pick, publicEvent } from "./gifts.js"
import { ensureMod, getZones, inLockedZone, playerNotes, closeWarning, logAction, modAction, MOD_ACTIONS } from "./mod.js"
import { ensureCommunity, markSeen, chatList, chatSend, leaderboard, report, placedInfo, communityAction, COMMUNITY_ACTIONS } from "./community.js"
import { sendDueNotices, noticeAction, NOTICE_ACTIONS } from "./notices.js"
import OBJECTS from "../src/objects.json";
import DEFAULT_COLORS from "../src/defaultColors.json";

const GD_SECRET = "Wmfv3899gc9"; // public secret of the GD client
const GJP2_SALT = "mI29fmAnxgTs";
const SESSION_TTL = 30 * 24 * 3600 * 1000;

// ---- level constants (same as src/editor/nodes.ts) ----
const CHUNK = 20 * 30;
// default size of the build area, in grid cells (admins can change it in the Admin panel)
const DEFAULT_LEVEL_W = Math.round(250 * 10.3761348898);
const DEFAULT_LEVEL_H = 80;

const OBJ_BY_ID = new Map(OBJECTS.map((o) => [o.id, o]));


// ---------- security ----------
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-eval' https://static.cloudflareinsights.com", // PixiJS 6 uses new Function()
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "media-src 'self' blob: data:",
  "connect-src 'self' https://cloudflareinsights.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

function withSecurityHeaders(res, req) {
  if (res.status === 101) return res; // a WebSocket upgrade must be passed on untouched
  const r = new Response(res.body, res); // assets responses are immutable, so copy
  r.headers.set("Content-Security-Policy", CSP);
  r.headers.set("X-Content-Type-Options", "nosniff");
  r.headers.set("X-Frame-Options", "SAMEORIGIN"); // the playtest runs in a same-origin iframe
  r.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  r.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  r.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  if (new URL(req.url).protocol === "https:")
    r.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  return r;
}

// Blocks cross-site POSTs (CSRF) on top of SameSite=Lax: the Origin header must match this site.
function sameOrigin(req) {
  if (req.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = req.headers.get("origin");
  if (!origin) return true; // same-origin fetches from some browsers omit it
  try {
    return new URL(origin).host === new URL(req.url).host;
  } catch {
    return false;
  }
}

// Optional Cloudflare Rate Limiting binding (see wrangler.jsonc "ratelimits").
// Without the binding, a small in-memory limiter (per worker instance) still slows down password guessing.
const fallbackHits = new Map();
function fallbackLimited(key, limit = 10, windowMs = 60000) {
  const now = Date.now();
  const hits = (fallbackHits.get(key) || []).filter((t) => now - t < windowMs);
  hits.push(now);
  fallbackHits.set(key, hits);
  if (fallbackHits.size > 5000) for (const [k, v] of fallbackHits) if (!v.some((t) => now - t < windowMs)) fallbackHits.delete(k);
  return hits.length > limit;
}
async function rateLimited(env, binding, key) {
  if (!env[binding]) return fallbackLimited(binding + ":" + key);
  try {
    const { success } = await env[binding].limit({ key });
    return !success;
  } catch {
    return false;
  }
}
const clientIp = (req) => req.headers.get("cf-connecting-ip") || "unknown";

// ---------- utilities ----------
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });
// `error` is the short generic message shown to the player; `detail` is the technical reason, only printed in the browser console
// 401 for a request without a valid session; the detail (console only) says whether a cookie arrived at all
const unauth = (req) =>
  err(401, "User is not authenticated", getCookies(req, "gdp_session").length ? "a session cookie arrived but no open session matches it (expired or removed)" : "no session cookie in the request (the browser did not send it)");
const err = (status, error, detail) => json(detail ? { error, detail: String(detail).slice(0, 300) } : { error }, status);

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const digest = async (algo, s) => hex(await crypto.subtle.digest(algo, new TextEncoder().encode(s)));
const randHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));

// ---------- configuration ----------
// GD_SERVER can hold several addresses separated by commas: they are tried in order until one is not blocked.
// If RobTop's server blocks Cloudflare IPs, point GD_SERVER at a proxy (e.g. dankmeme01/GDProxy,
// https://github.com/dankmeme01/gdproxy) and set the GD_PROXY_TOKEN secret if the proxy needs an Authorization header.
const gdServers = (env) =>
  String(env.GD_SERVER || "https://www.boomlings.com/database")
    .split(",")
    .map((x) => x.trim().replace(/\/$/, ""))
    // never send the GD password over plain http
    .filter((x) => x.startsWith("https://"));
// a Vercel proxy (gd-proxy/api/gd.js) takes the GD path in ?p=; any other server gets the normal /database/<path>
const gdUrl = (server, path) => (/vercel\.app|\/api\/gd$/.test(server) ? `${server.replace(/\/api\/gd$/, "")}/api/gd?p=${path}` : `${server}/${path}`);
const gdHeaders = (env) => {
  const h = { "content-type": "application/x-www-form-urlencoded", "user-agent": "" };
  if (env.GD_PROXY_TOKEN) h.authorization = String(env.GD_PROXY_TOKEN);
  return h;
};
const looksBlocked = (res, text) => res.status === 403 || res.status === 429 || res.status >= 500 || /error code|1020|1015|1008|cloudflare|banned|<html/i.test(text);
// Virtual admin account: logs in with the name "admin" and the password in the secret ADMIN_PW, without Geometry Dash.
// Its account id is negative, so it can never clash with a real GD account. Switched off when ADMIN_PW is missing or
// shorter than 12 characters (a login password is at most 40 characters). Set it with: npx wrangler secret put ADMIN_PW
const VIRTUAL_ADMIN_ID = -1;
const VIRTUAL_ADMIN_NAME = "admin";
const virtualAdminEnabled = (env) => typeof env.ADMIN_PW === "string" && env.ADMIN_PW.length >= 12 && env.ADMIN_PW.length <= 40;
// compares two strings in constant time (through their SHA-256 digests)
async function safeEqual(a, b) {
  const [x, y] = await Promise.all([digest("SHA-256", a), digest("SHA-256", b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}
const adminNames = (env) =>
  String(env.ADMIN_USERS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
// ADMIN_USERS entries are GD usernames ("Name") or, safer, GD account ids ("id:12345").
// A username can change hands (GD renames), an account id never does.
const isOwner = (env, accountId, username) => {
  if (accountId === VIRTUAL_ADMIN_ID) return true; // the virtual "admin" account (secret ADMIN_PW) is always an owner
  const list = adminNames(env);
  return list.includes(String(username).toLowerCase()) || list.includes(`id:${accountId}`);
};

// settings change rarely: keep them a few seconds in memory instead of reading the table on every /api/state (each client polls it)
const SETTINGS_TTL = 3000;
let settingsCache = { at: 0, v: null };
async function getSettings(env) {
  const now = Date.now();
  if (settingsCache.v && now - settingsCache.at < SETTINGS_TTL) return settingsCache.v;
  const v = await loadSettings(env);
  settingsCache = { at: now, v };
  return v;
}
async function loadSettings(env) {
  const { results } = await env.DB.prepare("SELECT k, v FROM settings").all();
  const m = Object.fromEntries(results.map((r) => [r.k, r.v]));
  const num = (k, d) => (m[k] !== undefined && m[k] !== "" && !Number.isNaN(+m[k]) ? +m[k] : d);
  return {
    placeTimer: num("placeTimer", +env.PLACE_TIMER || 300),
    deleteTimer: num("deleteTimer", +env.DELETE_TIMER || 300),
    canEdit: m.canEdit !== "0",
    maintenanceText: m.maintenanceText || null,
    chunkObjectLimit: num("chunkObjectLimit", +env.CHUNK_OBJECT_LIMIT || 1500),
    chunkObjectLimitCustom: m.chunkObjectLimit !== undefined && m.chunkObjectLimit !== "" ? +m.chunkObjectLimit : null,
    streamLink: m.streamLink || null,
    reloadId: m.reloadId || null,
    levelWidth: num("levelWidth", DEFAULT_LEVEL_W),
    levelHeight: num("levelHeight", DEFAULT_LEVEL_H),
    levelStartMode: num("levelStartMode", 0), // gamemode of the playtest when the level has no Start Pos (0 cube .. 5 spider)
    levelStartSpeed: num("levelStartSpeed", 0), // speed of the playtest without a Start Pos (0 = 1x, 1 = 0.5x, 2 = 2x, 3 = 3x, 4 = 4x)
    levelName: m.levelName || "gdplace",
    levelChannels: m.levelChannels || "",
    globalMessage: m.globalMessage ? { id: m.globalMessageId || "0", text: m.globalMessage } : null,
    BG_CHANGES: m.BG_CHANGES ? JSON.parse(m.BG_CHANGES) : DEFAULT_COLORS.BG_CHANGES,
    GROUND_CHANGES: m.GROUND_CHANGES ? JSON.parse(m.GROUND_CHANGES) : DEFAULT_COLORS.GROUND_CHANGES,
  };
}

// ---------- GD API ----------
async function gdLogin(env, username, password) {
  const gjp2 = await digest("SHA-1", password + GJP2_SALT);
  const body = () =>
    new URLSearchParams({
      udid: "S" + Math.floor(Math.random() * 1e9),
      userName: username,
      password, // old server
      gjp2, // server 2.2
      secret: GD_SECRET,
    });
  let lastRaw = "";
  let blocked = false;
  for (const server of gdServers(env)) {
    try {
      const res = await fetch(gdUrl(server, "accounts/loginGJAccount.php"), {
        method: "POST",
        headers: gdHeaders(env),
        body: body(),
      });
      const text = (await res.text()).trim();
      if (/^\d+,\d+$/.test(text)) {
        const [accountID, userID] = text.split(",").map(Number);
        return { ok: true, accountID, userID, server };
      }
      lastRaw = text;
      if (looksBlocked(res, text)) {
        blocked = true;
        // for diagnosis (visible in the Cloudflare logs / wrangler tail): which server answered what. No credentials here.
        console.warn(`GD login blocked: ${server} -> HTTP ${res.status} ${text.replace(/\s+/g, " ").slice(0, 120)}`);
        continue; // try the next server
      }
      return { ok: false, raw: text, blocked: false }; // GD replied clearly (wrong name/password...)
    } catch (e) {
      blocked = true;
      lastRaw = String(e);
      console.warn(`GD login failed: ${server} -> ${lastRaw.slice(0, 120)}`);
    }
  }
  return { ok: false, raw: lastRaw, blocked };
}

// Canonical (correctly capitalised) account name – on failure, use the username that was typed.
async function gdUserName(env, accountID, fallback, server) {
  try {
    const res = await fetch(gdUrl(server || gdServers(env)[0], "getGJUserInfo20.php"), {
      method: "POST",
      headers: gdHeaders(env),
      body: new URLSearchParams({ targetAccountID: String(accountID), secret: GD_SECRET }),
    });
    const parts = (await res.text()).split(":");
    for (let i = 0; i + 1 < parts.length; i += 2) if (parts[i] === "1" && parts[i + 1]) return parts[i + 1];
  } catch {}
  return fallback;
}

// ---------- session ----------
// every cookie called `name` in the request, in order. A browser can hold two of them (an older one set with another Domain / Path
// still travels along), and the first one is not always the valid one.
function getCookies(req, name) {
  const out = [];
  for (const part of (req.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) out.push(part.slice(i + 1).trim());
  }
  return out;
}
function getCookie(req, name) {
  const m = (req.headers.get("cookie") || "").match(new RegExp("(?:^|; )" + name + "=([^;]+)"));
  return m ? m[1] : null;
}
const cookie = (token, maxAge, secure) =>
  `gdp_session=${token}; Path=/; HttpOnly;${secure ? " Secure;" : ""} SameSite=Lax; Max-Age=${maxAge}`;
const isHttps = (req) => new URL(req.url).protocol === "https:";

async function auth(req, env) {
  for (const token of getCookies(req, "gdp_session").slice(0, 4)) {
    const row = await authToken(env, token);
    if (row) return row;
  }
  return null;
}
async function authToken(env, token) {
  if (!token) return null;
  await ensureGifts(env);
  await ensureMod(env);
  const row = await env.DB.prepare(
    `SELECT u.account_id, u.username,
            COALESCE(p.last_placed,0) last_placed, COALESCE(p.last_deleted,0) last_deleted,
            COALESCE(p.banned,0) banned, COALESCE(p.is_admin,0) is_admin,
            p.place_timer, p.delete_timer, p.display_color, u.created_at, COALESCE(t.turns,0) bonus,
            m.ban_until, m.ban_reason, COALESCE(m.hidden,0) hidden,
            EXISTS(SELECT 1 FROM mod_roles r WHERE r.account_id = u.account_id) moderator
       FROM sessions s
       JOIN users u ON u.account_id = s.account_id
       LEFT JOIN profiles p ON p.account_id = u.account_id
       LEFT JOIN bonus_turns t ON t.account_id = u.account_id
       LEFT JOIN mod_state m ON m.account_id = u.account_id
      WHERE s.token_hash = ? AND s.expires_at > ?`
  )
    .bind(await digest("SHA-256", token), Date.now())
    .first();
  if (!row) return null;
  // "owner" = listed in ADMIN_USERS (wrangler.jsonc). Owners are always admins and can't be demoted/banned from the panel.
  row.owner = isOwner(env, row.account_id, row.username);
  row.admin = !!row.is_admin || row.owner;
  row.moderator = !row.admin && !!row.moderator;
  // a timed ban that is over lifts itself
  if (row.banned && row.ban_until && row.ban_until <= Date.now()) {
    await env.DB.prepare("UPDATE profiles SET banned = 0 WHERE account_id = ?").bind(row.account_id).run();
    row.banned = 0;
  }
  await applyEvents(env, row, await getSettings(env));
  return row;
}

// shape sent to the client (matches UserProperties in src/backend/auth.ts)
const publicUser = (u) => ({
  uid: String(u.account_id),
  username: u.username,
  lastPlaced: u.last_placed,
  lastDeleted: u.last_deleted,
  placeTimer: u.place_timer ?? null, // 0 is a real value: no cooldown (enables the secret swipe tool)
  deleteTimer: u.delete_timer || null,
  bonusTurns: u.bonus || 0,
  admin: !!u.admin,
  banned: !!u.banned,
  moderator: !!u.moderator,
  displayColor: u.display_color || null,
});

// ---------- handlers ----------
async function login(req, env) {
  if (await rateLimited(env, "LOGIN_LIMITER", clientIp(req)))
    return err(429, "Too many login attempts, try again in a minute");
  const { username, password } = await req.json().catch(() => ({}));
  if (typeof username !== "string" || typeof password !== "string" || !username || !password || username.length > 20 || password.length > 40)
    return err(400, "Missing or malformed username / password");
  let r;
  const virtual = virtualAdminEnabled(env) && username.trim().toLowerCase() === VIRTUAL_ADMIN_NAME;
  if (virtual) {
    // the name "admin" is reserved for the virtual account while ADMIN_PW is set: it never goes to GD
    if (!(await safeEqual(password, env.ADMIN_PW))) return err(401, "Wrong username or password");
    r = { ok: true, accountID: VIRTUAL_ADMIN_ID, userID: VIRTUAL_ADMIN_ID, server: null };
  } else {
    try {
      r = await gdLogin(env, username.trim(), password);
    } catch (e) {
      return err(502, "Login failed, please try again later", e);
    }
  }
  if (!r.ok) {
    return r.blocked
      ? err(502, "Login server is blocked right now. The site owner needs to set up the GD proxy (see gd-proxy/README.md)", `Geometry Dash servers are unreachable or blocking this server (set GD_SERVER to a proxy): ${r.raw}`)
      : err(401, "Wrong username or password", `GD replied: ${r.raw}`);
  }
  const name = virtual ? VIRTUAL_ADMIN_NAME : await gdUserName(env, r.accountID, username.trim(), r.server);
  const now = Date.now();
  const token = randHex(32);
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO users(account_id,user_id,username,last_action,created_at) VALUES(?,?,?,0,?)
       ON CONFLICT(account_id) DO UPDATE SET username=excluded.username, user_id=excluded.user_id`
    ).bind(r.accountID, r.userID, name, now),
    env.DB.prepare("INSERT OR IGNORE INTO profiles(account_id) VALUES(?)").bind(r.accountID),
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
    // at most 10 open sessions per account: the oldest ones are closed
    env.DB.prepare(
      "DELETE FROM sessions WHERE account_id = ? AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE account_id = ? ORDER BY expires_at DESC LIMIT 9)"
    ).bind(r.accountID, r.accountID),
    env.DB.prepare("INSERT INTO sessions(token_hash,account_id,expires_at) VALUES(?,?,?)").bind(
      await digest("SHA-256", token),
      r.accountID,
      now + SESSION_TTL
    ),
  ]);
  const u = await auth(new Request(req.url, { headers: { cookie: `gdp_session=${token}` } }), env);
  return json({ serverTime: Date.now(), me: publicUser(u) }, 200, {
    "set-cookie": cookie(token, SESSION_TTL / 1000, isHttps(req)),
  });
}

async function logout(req, env) {
  const t = getCookie(req, "gdp_session");
  if (t) await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await digest("SHA-256", t)).run();
  return json({ ok: true }, 200, { "set-cookie": cookie("", 0, isHttps(req)) });
}

// Every open page asks for /api/state every 5 s, and counting the whole history table each time gets slow as the
// level grows. The three totals are shared for a few seconds per worker instance.
// The totals ("placed" / "deleted") used to be COUNT(*) over the whole obj_history table, which reads every row each time.
// Now they are kept as a running total in settings ("hist_counts" = {wm, p, d}): only the rows added after the watermark `wm`
// are read, and the update is a compare-and-swap so two instances never count the same rows twice.
const COUNTS_TTL = 60000;
const countsCaches = new WeakMap(); // one cache per database binding
async function historyTotals(env) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await env.DB.prepare("SELECT v FROM settings WHERE k='hist_counts'").first();
    let cur = null;
    try {
      cur = row ? JSON.parse(row.v) : null;
    } catch {}
    const wm = cur ? cur.wm : 0;
    const d = await env.DB.prepare(
      "SELECT COALESCE(MAX(id),0) m, COALESCE(SUM(kind='place'),0) p, COALESCE(SUM(kind='delete'),0) d FROM obj_history WHERE id > ?"
    )
      .bind(wm)
      .first();
    const next = { wm: Math.max(wm, d.m), p: (cur ? cur.p : 0) + d.p, d: (cur ? cur.d : 0) + d.d };
    if (cur && d.m === 0) return cur; // nothing new: no write at all
    const res = cur
      ? await env.DB.prepare("UPDATE settings SET v=? WHERE k='hist_counts' AND v=?").bind(JSON.stringify(next), row.v).run()
      : await env.DB.prepare("INSERT OR IGNORE INTO settings(k,v) VALUES('hist_counts',?)").bind(JSON.stringify(next)).run();
    if (res.meta.changes > 0) return next; // we won the update
    // another instance updated it first: read again
  }
  return null;
}
async function getCounts(env) {
  const now = Date.now();
  let countsCache = countsCaches.get(env.DB);
  if (!countsCache) countsCaches.set(env.DB, (countsCache = { at: 0, v: null }));
  if (countsCache.v && now - countsCache.at < COUNTS_TTL) return countsCache.v;
  const [uc, h] = await Promise.all([env.DB.prepare("SELECT COUNT(*) n FROM profiles").first(), historyTotals(env)]);
  const fallback = countsCache.v ? { tp: countsCache.v.tp, td: countsCache.v.td } : { tp: { n: 0 }, td: { n: 0 } };
  countsCache.at = now;
  countsCache.v = { uc, tp: h ? { n: h.p } : fallback.tp, td: h ? { n: h.d } : fallback.td };
  return countsCache.v;
}

async function state(req, env) {
  if (await sendDueNotices(env).catch((e) => (console.error("planned message failed", e), false))) settingsCache.at = 0;
  const [st, user, { uc, tp, td }, sq] = await Promise.all([
    getSettings(env),
    auth(req, env),
    getCounts(env),
    env.DB.prepare("SELECT seq FROM sqlite_sequence WHERE name='changes'").first(),
  ]);
  let ownBadge = 0;
  if (user) {
    await markSeen(env, user.account_id).catch(() => {});
    await ensureBadges(env).catch(() => {});
    const badgeRow = await env.DB.prepare("SELECT badge FROM badges WHERE account_id = ?").bind(user.account_id).first().catch(() => null);
    ownBadge = badgeRow ? badgeRow.badge : 0;
  }
  const now = Date.now();
  return json({
    serverTime: now,
    seq: sq ? sq.seq : 0,
    editorState: {
      placeTimer: st.placeTimer,
      deleteTimer: st.deleteTimer,
      canEdit: st.canEdit,
      notice: st.canEdit ? null : st.maintenanceText,
    },
    userCount: uc.n,
    totalPlaced: tp.n,
    totalDeleted: td.n,
    streamLink: st.streamLink,
    message: st.globalMessage,
    // only admins get the raw values they can edit, so the panel can show them after a refresh
    adminSettings: user && user.admin ? { chunkObjectLimit: st.chunkObjectLimitCustom, maintenanceText: st.maintenanceText } : null,
    level: { width: st.levelWidth, height: st.levelHeight, startMode: st.levelStartMode, startSpeed: st.levelStartSpeed, name: st.levelName, channels: st.levelChannels },
    reloadId: st.reloadId,
    colors: { BG_CHANGES: st.BG_CHANGES, GROUND_CHANGES: st.GROUND_CHANGES },
    zones: await getZones(env),
    event: await publicEvent(env),
    me: user ? { ...publicUser(user), badge: ownBadge, ...(await playerNotes(env, user)) } : null,
  });
}

const CHUNK_RE = /^\d{1,4},\d{1,3}$/; // 4 digits: admins can make the level up to 20000 cells wide

async function chunk(url, env) {
  const c = url.searchParams.get("c") || "";
  if (!CHUNK_RE.test(c)) return err(400, "Invalid chunk");
  const [{ results }, sq] = await Promise.all([
    env.DB.prepare("SELECT id, data FROM objects WHERE chunk = ?").bind(c).all(),
    env.DB.prepare("SELECT seq FROM sqlite_sequence WHERE name='changes'").first(),
  ]);
  const objects = {};
  for (const r of results) objects[r.id] = r.data;
  return json({ seq: sq ? sq.seq : 0, objects });
}

async function changes(url, env) {
  const since = Math.max(0, parseInt(url.searchParams.get("since")) || 0);
  const LIMIT = 500;
  const [{ results }, sq] = await Promise.all([
    env.DB.prepare("SELECT seq, chunk, key, kind, data, by FROM changes WHERE seq > ? ORDER BY seq LIMIT ?")
      .bind(since, LIMIT)
      .all(),
    env.DB.prepare("SELECT seq FROM sqlite_sequence WHERE name='changes'").first(),
  ]);
  const head = sq ? sq.seq : 0;
  // client is too far behind (log was pruned) -> tell it to reset and reload the chunks it is viewing
  const reset = since < head && (results.length === 0 || results[0].seq > since + 1);
  const last = results.length ? results[results.length - 1].seq : since;
  return json({ seq: reset ? head : last, head, more: results.length === LIMIT, reset, changes: reset ? [] : results });
}

async function placedBy(url, env) {
  const key = parseInt(url.searchParams.get("key"));
  if (!Number.isInteger(key)) return json({ username: null });
  return placedInfo(env, key);
}

// The badges table is created on first use, so an existing database works without re-running schema.sql.
let badgesReady = null;
function ensureBadges(env) {
  badgesReady ||= env.DB.prepare("CREATE TABLE IF NOT EXISTS badges (account_id INTEGER PRIMARY KEY, badge INTEGER NOT NULL)")
    .run()
    .catch((e) => {
      badgesReady = null; // try again next time
      throw e;
    });
  return badgesReady;
}

async function userColor(url, env) {
  await ensureBadges(env);
  const name = (url.searchParams.get("u") || "").slice(0, 32);
  if (!name) return json({ color: null });
  const r = await env.DB.prepare(
    `SELECT p.display_color c, b.badge badge
       FROM users u LEFT JOIN profiles p ON p.account_id = u.account_id
                    LEFT JOIN badges b ON b.account_id = u.account_id
      WHERE lower(u.username) = lower(?)`
  )
    .bind(name)
    .first();
  return json({ color: r ? r.c : null, badge: r && r.badge ? r.badge : 0 });
}

const liveRoom = (env) => env.LIVE.get(env.LIVE.idFromName("level"));

// joins the live room of the playtest. Only logged in players that are not banned are shown to others;
// guests and banned players can still watch.
async function live(req, env) {
  if ((req.headers.get("upgrade") || "").toLowerCase() !== "websocket") return err(426, "WebSocket only");
  if (!sameOrigin(req)) return err(403, "Cross-site request blocked");
  if (!env.LIVE) return err(503, "Multiplayer is not available");
  const u = await auth(req, env);
  const info = { account: u ? u.account_id : 0, player: !!u && !u.banned && !u.hidden };
  if (info.player) {
    await ensureBadges(env);
    const badge = await env.DB.prepare("SELECT badge FROM badges WHERE account_id = ?").bind(u.account_id).first();
    Object.assign(info, { name: u.username, color: u.display_color || null, badge: badge ? badge.badge : 0 });
  }
  return liveRoom(env).fetch(new Request("https://live/join", { headers: { upgrade: "websocket", "x-live": encodeURIComponent(JSON.stringify(info)) } }));
}

const LIVE_MODES = new Set(["cube", "ship", "ball", "ufo", "wave", "robot", "spider", "swing"]);
const LIVE_LIMIT = 100;

// one room for the level: passes each player's position on to everybody else (nothing is stored)
export class LiveRoom {
  constructor(ctx) {
    this.ctx = ctx;
    this.counts = new WeakMap();
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/kick") {
      const accounts = new Set(String(url.searchParams.get("account")).split(",").map(Number));
      for (const ws of this.ctx.getWebSockets()) if (accounts.has(ws.deserializeAttachment().account)) this.drop(ws);
      return new Response("ok");
    }
    const info = JSON.parse(decodeURIComponent(req.headers.get("x-live")));
    // one connection per account
    if (info.account) for (const ws of this.ctx.getWebSockets()) if (ws.deserializeAttachment().account === info.account) this.drop(ws);
    if (this.ctx.getWebSockets().length >= LIVE_LIMIT) return new Response("Full", { status: 503 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    info.id = crypto.getRandomValues(new Uint32Array(1))[0];
    const players = this.ctx.getWebSockets().filter((ws) => ws !== server).map((ws) => ws.deserializeAttachment()).filter((a) => a.player).map((a) => this.publicInfo(a));
    server.serializeAttachment(info);
    server.send(JSON.stringify({ t: "hi", players }));
    if (info.player) this.broadcast(server, { t: "join", p: this.publicInfo(info) });
    return new Response(null, { status: 101, webSocket: client });
  }

  publicInfo(a) {
    return { id: a.id, name: a.name, badge: a.badge, color: a.color, s: a.s || null };
  }

  broadcast(from, message) {
    const text = JSON.stringify(message);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === from) continue;
      try {
        ws.send(text);
      } catch {} // already closing
    }
  }

  drop(ws) {
    this.leave(ws);
    try {
      ws.close(1000, "bye");
    } catch {}
  }

  leave(ws) {
    const a = ws.deserializeAttachment();
    if (!a || !a.player) return;
    ws.serializeAttachment({ ...a, player: false });
    this.broadcast(ws, { t: "leave", id: a.id });
  }

  webSocketMessage(ws, message) {
    const a = ws.deserializeAttachment();
    if (!a.player || typeof message !== "string" || message.length > 200) return;
    const now = Date.now();
    let count = this.counts.get(ws);
    if (!count || now - count.at > 1000) this.counts.set(ws, (count = { at: now, n: 0 }));
    if (++count.n > 30) return;
    let s;
    try {
      s = JSON.parse(message).s;
    } catch {
      return;
    }
    if (s !== null && !(Array.isArray(s) && s.length === 5 && [s[0], s[1], s[2], s[4]].every(Number.isFinite) && LIVE_MODES.has(s[3]))) return;
    ws.serializeAttachment({ ...a, s });
    this.broadcast(ws, { t: "s", id: a.id, s });
  }

  webSocketClose(ws) {
    this.drop(ws);
  }

  webSocketError(ws) {
    this.leave(ws);
  }
}

const FieldForCompare = (field) => (!field || field === "0,0,0" ? "0" : field);

const MAX_OBJECT_TEXT = 360; // 10 groups and every optional field still fit

// ---------- object validation (ported from cloudfunctions/functions/src/index.ts) ----------
function validateObject(props, st, isAdmin = false) {
  if (props.length < 13 || props.length > 22) return "Invalid object"; // 13 fields (+ optional z layer, Start Pos mode and speed): no extra data smuggled into the level
  if (props.length >= 14 && !/^(-[1-4]|[0-5])$/.test(props[13])) return "Invalid object zLayer";
  if (props.length > 14) {
    // optional fields 14/15 exist for Start Pos (31: gamemode 0-5, speed 0-4), the colour trigger (899: target 0-1, fade 0-9),
    // the toggle trigger (1049: target group 0-999, on 0-1) and the move trigger (901: target group 0-999, move 0-99), the alpha trigger (1007: target group, opacity 0-10 + 11 * fade 0-4), the pulse trigger (1006: target group, colour 0-9 + 10 * fade-out time 0-9) and the spawn trigger (1268: target group, delay 0-9);
    // field 16 is the object's group id (0-999) for every object
    const lim = { 31: [5, 4], 899: [1, 9], 29: [0, 9], 30: [0, 9], 900: [0, 9], 1049: [999, 1], 901: [999, 99], 1007: [999, 54], 1006: [9999, 99], 1268: [999, 9] }[props[0]] || (OBJ_BY_ID.get(parseInt(props[0]))?.category === "triggers" ? [999, 99] : undefined); // every other trigger: free target group + value
    if (
      props.length < 16 ||
      !(props[0] === "1006" ? /^\d{1,4}$/ : /^\d{1,3}$/).test(props[14]) || // a pulse may aim at a special channel (1000+)
      !/^\d{1,2}$/.test(props[15]) ||
      (lim ? +props[14] > lim[0] || +props[15] > lim[1] : props[14] !== "0" || props[15] !== "0") ||
      (props.length >= 17 && !/^\d{1,3}$/.test(props[16]))
    )
      return "Invalid object options";
    // field 17 is the editor layer (0-9999), field 18 the text of a text object (914): URI-encoded, 1-40 characters
    if (props.length >= 18 && !/^\d{1,4}$/.test(props[17])) return "Invalid object editor layer";
    if (props.length >= 21 && !/^\d{1,4},\d{1,4},\d{1,7}(,(\d{1,3}(\.\d{1,3}){0,8})?,\d{1,4},\d{1,3},\d{1,4}(,(\d{1,3}(\.\d{1,3}){0,9})?(,\d{1,4})?)?)?$/.test(props[20])) return "Invalid object options";
    if (props.length === 22) {
      const shapeParts = props[21].split(",");
      const shapeNumber = /^-?\d{1,3}(\.\d{1,2})?$/;
      if ((shapeParts.length !== 2 && shapeParts.length !== 3 && shapeParts.length !== 4 && shapeParts.length !== 10) || !shapeParts.every((part) => shapeNumber.test(part))) return "Invalid object shape";
      const [scaleX, scaleY, ...cornerOffsets] = shapeParts.map(parseFloat);
      if (scaleX < 0.1 || scaleX > 10 || scaleY < 0.1 || scaleY > 10 || cornerOffsets.some((offset) => Math.abs(offset) > 120)) return "Invalid object shape";
    }
    if (props.length >= 20 && props[19] !== "") {
      if (OBJ_BY_ID.get(parseInt(props[0]))?.category !== "triggers" && ![914, 29, 30, 31, 900, 12, 13, 47, 111, 745, 1331, 660, 1933, 36, 84, 141, 1022, 1330, 1333, 1704, 1751, 3004, 3027, 1594, 2902].includes(parseInt(props[0]))) return "Invalid object trigger values";
      if (!/^-?\d{1,5}(\.\d{1,2})?(,-?\d{1,5}(\.\d{1,2})?){0,31}$/.test(props[19])) return "Invalid object trigger values";
      if (props[18] !== "" && props[0] !== "914") return "Invalid object text"; // a text object keeps its kerning here
    }
    if (props.length >= 19 && props[18] !== "") {
      let text = "";
      try {
        text = decodeURIComponent(props[18]);
      } catch {}
      if (props[0] !== "914" || !/^[A-Za-z0-9%._~!*'()-]{1,200}$/.test(props[18]) || text.length < 1 || text.length > 40 || /[\u0000-\u001f]/.test(text))
        return "Invalid object text";
    }
  }
  const [id, x, y, rotation, flip, scale, zOrder, mainColor, mainBlending, mainOpacity, detailColor, detailBlending, detailOpacity] =
    props;
  // every number must really be a number: parseFloat("5abc") is 5, which used to let junk text into the level
  const NUM = /^-?\d+(\.\d+)?(e[+-]?\d+)?$/i;
  if (!/^\d{1,5}$/.test(id)) return "Invalid object id";
  if (![x, y, rotation, scale, mainOpacity, detailOpacity].every((v) => NUM.test(v))) return "Invalid object number";
  if (!/^-?\d{1,3}$/.test(zOrder)) return "Invalid object zOrder";
  const found = OBJ_BY_ID.get(parseInt(id));
  if (!found) return "Invalid object id";
  if (found.adminOnly && !isAdmin) return "Only admins can place this object";
  const fx = parseFloat(x),
    fy = parseFloat(y);
  if (!(fx >= 0 && fx <= st.levelWidth * 30 && fy >= 0 && fy <= st.levelHeight * 30)) return "Invalid object position";
  const rot = parseFloat(rotation);
  if (!Number.isFinite(rot) || rot !== Math.round(rot)) return "Invalid object rotation";
  if (flip !== "0" && flip !== "1") return "Invalid object flip";
  const sc = parseFloat(scale);
  if (!(sc >= 0.5 && sc <= 2)) return "Invalid object scale";
  const z = parseInt(zOrder);
  if (!(z >= -1 && z <= 121)) return "Invalid object zOrder";
  for (const [color, blending, opacity] of [
    [mainColor, mainBlending, mainOpacity],
    [detailColor, detailBlending, detailOpacity],
  ]) {
    if (!found.tintable && (color !== "ffffff" || blending !== "0" || opacity !== "1")) return "Invalid object mainColor";
    if (!/^[0-9a-f]{6}$/i.test(color)) return "Invalid object mainColor";
    if (blending !== "0" && blending !== "1") return "Invalid object mainBlending";
    if (blending === "1" && color === "000000") return "Invalid object mainColor (invisible)";
    const op = parseFloat(opacity);
    if (!(op >= 0.2 && op <= 1)) return "Invalid object mainOpacity";
  }
  return null;
}

// shared checks before placing / deleting; returns an error Response or null
function gate(u, st, now) {
  if (!st.canEdit) return err(403, st.maintenanceText || "Editing is disabled");
  if (u.banned) return err(403, "User banned"); // admins too: a banned admin can't keep building
  return null;
}

// no-cooldown players (personal place timer 0 / swipe tool): cap how many objects they can add / delete / recolor in 10 s
const NO_COOLDOWN_FLOOD = 300;

// A request may arrive a little early (clock / network jitter): up to 5 s, but never more than half of the timer.
// (A fixed 5 s made every cooldown of 5 s or less meaningless: the player could act without any wait.)
const LOCKED = "This area is locked by an admin";

const cooldownGrace = (timer) => Math.min(5, Math.floor(timer / 2));

// Objects per chunk, for the "too many objects" limit. Counting a nearly full chunk reads up to ~1500 index rows on every
// placement, so the count is remembered for a short time and raised optimistically by what is placed meanwhile. It is
// re-counted for real when it is old, or when the chunk is more than 80% full, so the limit stays accurate where it matters.
const CHUNK_COUNT_TTL = 20000;
const chunkCountCache = new Map();
async function chunkCount(env, chunk, limit, adding) {
  const now = Date.now();
  const c = chunkCountCache.get(chunk);
  let n;
  if (c && now - c.at < CHUNK_COUNT_TTL && c.n + adding < limit * 0.8) n = c.n;
  else {
    n = (await env.DB.prepare("SELECT COUNT(*) n FROM objects WHERE chunk = ?").bind(chunk).first()).n;
    if (chunkCountCache.size > 5000) chunkCountCache.clear();
  }
  chunkCountCache.set(chunk, { n: n + adding, at: c && n === c.n ? c.at : now });
  return n;
}

// ---------- Group IDs: names and use counts, the same for every player ----------
let groupNamesReady = null;
function ensureGroupNames(env) {
  groupNamesReady ||= env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS group_names (group_id INTEGER PRIMARY KEY, name TEXT NOT NULL, account_id INTEGER NOT NULL, at INTEGER NOT NULL)"
  )
    .run()
    .catch((e) => {
      groupNamesReady = null; // try again next time
      throw e;
    });
  return groupNamesReady;
}

// counting reads every object, so each instance keeps the result for a short while
let usageCache = { at: 0, usage: {} };
async function groupUsage(env) {
  if (Date.now() - usageCache.at < 20000) return usageCache.usage;
  const { results } = await env.DB.prepare("SELECT data FROM objects").all();
  const usage = {};
  const count = (v) => {
    const id = +v;
    if (id >= 1 && id <= 999) usage[id] = (usage[id] || 0) + 1;
  };
  for (const { data } of results) {
    const f = data.split(";");
    count(f[16]);
    (f[20]?.split(",")[3] || "").split(".").forEach(count);
    if (["901", "1006", "1007", "1049", "1268"].includes(f[0])) count(f[14]); // the trigger's target group
  }
  usageCache = { at: Date.now(), usage };
  return usage;
}

async function groups(env) {
  await ensureGroupNames(env);
  const { results } = await env.DB.prepare("SELECT group_id, name FROM group_names").all();
  return json({ names: Object.fromEntries(results.map((r) => [r.group_id, r.name])), usage: await groupUsage(env) });
}

const cleanGroupName = (name) => name.normalize("NFC").replace(/[\p{C}]/gu, "").replace(/\s+/g, " ").trim();

// names that came with an imported level: the same rules, and a name that is already set is never replaced
async function importGroupNames(env, accountId, names) {
  await ensureGroupNames(env);
  const { results } = await env.DB.prepare("SELECT group_id, name FROM group_names").all();
  const ids = new Set(results.map((r) => r.group_id));
  const used = new Set(results.map((r) => r.name.toLowerCase()));
  const statements = [];
  for (const [key, value] of Object.entries(names).slice(0, 999)) {
    const id = Number(key);
    if (!Number.isInteger(id) || id < 1 || id > 999 || typeof value !== "string" || ids.has(id)) continue;
    const clean = cleanGroupName(value);
    if (!clean || clean.length > 20 || !/^[\x20-\x7e]+$/.test(clean) || used.has(clean.toLowerCase())) continue;
    if (await anyProfane(env, [clean])) continue;
    used.add(clean.toLowerCase());
    statements.push(env.DB.prepare("INSERT OR IGNORE INTO group_names(group_id,name,account_id,at) VALUES(?,?,?,?)").bind(id, clean, accountId, Date.now()));
  }
  for (let i = 0; i < statements.length; i += 50) await env.DB.batch(statements.slice(i, i + 50));
  return statements.length;
}

// any logged-in player may name, rename or clear (empty name) a group
async function groupName(req, env) {
  const u = await auth(req, env);
  if (!u) return unauth(req);
  if (u.banned) return err(403, "You are banned");
  const { id, name } = await req.json().catch(() => ({}));
  if (!Number.isInteger(id) || id < 1 || id > 999 || typeof name !== "string") return err(400, "Invalid name");
  if (await rateLimited(env, "LOGIN_LIMITER", "groupname:" + u.account_id)) return err(429, "Too many changes, wait a minute");
  await ensureGroupNames(env);
  const clean = cleanGroupName(name);
  if (!clean) {
    await env.DB.prepare("DELETE FROM group_names WHERE group_id = ?").bind(id).run();
    return json({ ok: true });
  }
  if (clean.length > 20) return err(400, "Name is too long");
  // only plain ASCII: the game font has no Vietnamese letters, emoji and the like
  if (!/^[\x20-\x7e]+$/.test(clean)) return err(400, "Use letters without accents, numbers and symbols only");
  if (await anyProfane(env, [clean])) return err(400, "That name is not allowed");
  const { results } = await env.DB.prepare("SELECT group_id, name FROM group_names WHERE group_id <> ?").bind(id).all();
  const taken = results.find((r) => r.name.toLowerCase() === clean.toLowerCase());
  if (taken) return err(400, `Name used by ID ${taken.group_id}`);
  await env.DB.prepare(
    "INSERT INTO group_names(group_id,name,account_id,at) VALUES(?,?,?,?) ON CONFLICT(group_id) DO UPDATE SET name=excluded.name, account_id=excluded.account_id, at=excluded.at"
  )
    .bind(id, clean, u.account_id, Date.now())
    .run();
  return json({ ok: true });
}

// colour of one colour channel (1-999), shared by the whole map: every logged in player may change it
async function channelColour(req, env) {
  const u = await auth(req, env);
  if (!u) return unauth(req);
  const { channel, hex } = await req.json().catch(() => ({}));
  if (!Number.isInteger(channel) || channel < 1 || channel > 999 || typeof hex !== "string" || !/^[0-9a-f]{6}$/.test(hex)) return err(400, "Invalid colour");
  const st = await getSettings(env);
  const g = gate(u, st, Date.now());
  if (g) return g;
  if (!u.admin && fallbackLimited("channel:" + u.account_id, 30)) return err(429, "Slow down! Too many colour changes");
  const row = await env.DB.prepare("SELECT v FROM settings WHERE k = 'levelChannels'").first();
  const table = new Map((row && row.v ? row.v.split(",") : []).map((e) => e.split(":")));
  table.set(String(channel), hex);
  if (table.size > 200) return err(400, "All colour channels are in use");
  const value = [...table].map(([k, v]) => `${k}:${v}`).join(",");
  await env.DB.prepare("INSERT INTO settings(k,v) VALUES('levelChannels',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(value).run();
  settingsCache.at = 0;
  return json({ ok: true, channels: value });
}

async function place(req, env, ctx) {
  const u = await auth(req, env);
  if (!u) return unauth(req);
  const { text } = await req.json().catch(() => ({}));
  if (typeof text !== "string" || text.length > MAX_OBJECT_TEXT) return err(400, "Invalid object");
  const props = text.split(";");
  const st = await getSettings(env);
  const bad = validateObject(props, st, !!u.admin);
  if (bad) return err(400, bad);
  if (await anyProfane(env, [objectWords(text)])) return err(400, "That text is not allowed");
  if (!u.admin && (await inLockedZone(env, [text]))) return err(403, LOCKED);

  const now = Date.now();
  const g = gate(u, st, now);
  if (g) return g;

  const cx = Math.floor(parseFloat(props[1]) / CHUNK);
  const cy = Math.floor(parseFloat(props[2]) / CHUNK);
  const chunkName = `${cx},${cy}`;

  const cnt = { n: await chunkCount(env, chunkName, st.chunkObjectLimit, 1) };
  if (cnt.n >= st.chunkObjectLimit && !u.admin)
    return err(429, "There are too many objects in this area! Maybe delete one instead?");

  // claim the turn (atomic). Everyone (admins too) uses their personal timer, or the global default when none is set.
  // A personal timer of 0 means "no cooldown".
  const timer = u.place_timer ?? st.placeTimer;
  const hasCooldown = timer > 0;
  let turn = null;
  if (hasCooldown) {
    turn = await claimPlace(env, u, now, timer, cooldownGrace(timer));
    if (!turn) return err(429, "Object placed before cooldown");
  } else {
    // no cooldown (personal timer 0 / swipe): still cap the speed so nobody can flood the database
    const recent = await env.DB.prepare("SELECT COUNT(*) n FROM changes WHERE kind = 'add' AND by = ? AND at > ?")
      .bind(u.username, now - 10000)
      .first();
    if (recent.n >= NO_COOLDOWN_FLOOD) return err(429, "Slow down! Too many objects too fast");
  }

  let key;
  try {
    const ins = await env.DB.prepare(
      "INSERT INTO objects(chunk,data,account_id,username,placed_at) VALUES(?,?,?,?,?) RETURNING id"
    )
      .bind(chunkName, text, u.account_id, u.username, now)
      .first();
    key = String(ins.id);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO changes(chunk,key,kind,data,by,at) VALUES(?,?,'add',?,?,?)").bind(chunkName, key, text, u.username, now),
      env.DB.prepare("INSERT INTO obj_history(kind,key,chunk,data,account_id,username,at) VALUES('place',?,?,?,?,?,?)").bind(
        key, chunkName, text, u.account_id, u.username, now
      ),
    ]);
  } catch (e) {
    if (turn) await turn.refund();
    return err(500, "Database error");
  }
  if (Math.random() < 0.02) ctx.waitUntil(pruneChanges(env));
  return json({ ok: true, key, serverTime: now, lastPlaced: turn ? turn.lastPlaced : u.last_placed, bonusTurns: turn ? turn.bonusTurns : u.bonus });
}


// Batch placement used by the editor's local staging queue. One cooldown claim covers
// the whole batch, but every object is validated and attributed independently.
async function placeBatch(req, env, ctx) {
  const u = await auth(req, env);
  if (!u) return unauth(req);
  const body = await req.json().catch(() => ({}));
  const texts = body?.texts;
  if (!Array.isArray(texts) || texts.length < 1 || texts.length > 100)
    return err(400, "A placement batch must contain between 1 and 100 objects");

  const st = await getSettings(env);
  const now = Date.now();
  const g = gate(u, st, now);
  if (g) return g;

  const prepared = [];
  const countsByChunk = new Map();
  for (const text of texts) {
    if (typeof text !== "string" || text.length > MAX_OBJECT_TEXT)
      return err(400, "Invalid object");
    const props = text.split(";");
    const bad = validateObject(props, st, !!u.admin);
    if (bad) return err(400, bad);
    const cx = Math.floor(parseFloat(props[1]) / CHUNK);
    const cy = Math.floor(parseFloat(props[2]) / CHUNK);
    const chunk = `${cx},${cy}`;
    prepared.push({ text, chunk });
    countsByChunk.set(chunk, (countsByChunk.get(chunk) || 0) + 1);
  }

  if (await anyProfane(env, texts.map(objectWords))) return err(400, "That text is not allowed");
  if (!u.admin && (await inLockedZone(env, texts))) return err(403, LOCKED);

  if (!u.admin) {
    for (const [chunk, addCount] of countsByChunk) {
      const cnt = { n: await chunkCount(env, chunk, st.chunkObjectLimit, addCount) };
      if (cnt.n + addCount > st.chunkObjectLimit)
        return err(429, "There are too many objects in this area! Maybe delete one instead?");
    }
  }

  const timer = u.place_timer ?? st.placeTimer;
  const hasCooldown = timer > 0;
  // with a cooldown the first object uses the turn, every further one costs a bonus turn
  const extra = hasCooldown ? texts.length - 1 : 0;
  if (extra > u.bonus) return err(403, u.bonus ? "Not enough bonus turns" : "You can only place one object at a time");
  let turn = null;
  if (hasCooldown) {
    turn = await claimPlace(env, u, now, timer, cooldownGrace(timer));
    if (!turn) return err(429, "Object placed before cooldown");
    if (extra) {
      const giveBack = await spendBonus(env, u, extra);
      if (!giveBack) {
        await turn.refund();
        return err(403, "Not enough bonus turns");
      }
      const first = turn;
      turn = {
        lastPlaced: first.lastPlaced,
        bonusTurns: Math.max(first.bonusTurns - extra, 0),
        refund: async () => (await giveBack(), first.refund()),
      };
    }
  } else {
    const recent = await env.DB.prepare(
      "SELECT COUNT(*) n FROM changes WHERE kind = 'add' AND by = ? AND at > ?"
    ).bind(u.username, now - 10000).first();
    if (recent.n + prepared.length > NO_COOLDOWN_FLOOD)
      return err(429, "Slow down! Too many objects too fast");
  }

  let inserted = [];
  try {
    // D1 allows at most 100 bound parameters per statement. One row = 5 parameters, so a single multi-row INSERT
    // of more than 20 objects always failed with "Database error". Split into statements of 19 rows
    // (95 parameters) and run them in ONE db.batch (a single atomic transaction).
    const ROWS_PER_INSERT = 19;
    const insertStatements = [];
    for (let i = 0; i < prepared.length; i += ROWS_PER_INSERT) {
      const group = prepared.slice(i, i + ROWS_PER_INSERT);
      const values = group.map(() => "(?,?,?,?,?)").join(",");
      const binds = [];
      for (const item of group) binds.push(item.chunk, item.text, u.account_id, u.username, now);
      insertStatements.push(
        env.DB.prepare(`INSERT INTO objects(chunk,data,account_id,username,placed_at) VALUES ${values} RETURNING id, chunk, data`).bind(...binds)
      );
    }
    const results = await env.DB.batch(insertStatements);
    inserted = results.flatMap((r) => r.results || []);
    if (inserted.length !== prepared.length) throw new Error("Batch insert incomplete");

    const statements = [];
    for (const row of inserted) {
      const key = String(row.id);
      statements.push(
        env.DB.prepare("INSERT INTO changes(chunk,key,kind,data,by,at) VALUES(?,?,'add',?,?,?)")
          .bind(row.chunk, key, row.data, u.username, now),
        env.DB.prepare("INSERT INTO obj_history(kind,key,chunk,data,account_id,username,at) VALUES('place',?,?,?,?,?,?)")
          .bind(key, row.chunk, row.data, u.account_id, u.username, now)
      );
    }
    await env.DB.batch(statements);
  } catch (e) {
    if (inserted.length) {
      const marks = inserted.map(() => "?").join(",");
      await env.DB.prepare(`DELETE FROM objects WHERE id IN (${marks})`)
        .bind(...inserted.map((r) => r.id)).run().catch(() => {});
    }
    if (turn) await turn.refund();
    console.error("Batch placement failed", e);
    return err(500, "Database error");
  }

  if (Math.random() < 0.02) ctx.waitUntil(pruneChanges(env));
  return json({
    ok: true,
    serverTime: now,
    lastPlaced: turn ? turn.lastPlaced : u.last_placed,
    bonusTurns: turn ? turn.bonusTurns : u.bonus,
    objects: inserted.map((row) => ({ key: String(row.id), chunk: row.chunk, text: row.data }))
  });
}

async function remove(req, env, ctx) {
  const u = await auth(req, env);
  if (!u) return unauth(req);
  const { objId, chunkId } = await req.json().catch(() => ({}));
  const id = parseInt(objId);
  if (!Number.isInteger(id) || id < 1) return err(400, "Object id not provided");
  if (typeof chunkId !== "string" || !CHUNK_RE.test(chunkId)) return err(400, "Invalid chunk");

  const st = await getSettings(env);
  const now = Date.now();
  const g = gate(u, st, now);
  if (g) return g;

  const obj = await env.DB.prepare("SELECT data FROM objects WHERE id = ? AND chunk = ?").bind(id, chunkId).first();
  if (!obj) return err(404, "Object not found (maybe someone already deleted it)");
  if (!u.admin && (await inLockedZone(env, [obj.data]))) return err(403, LOCKED);

  if (!u.admin) {
    const timer = u.delete_timer || st.deleteTimer;
    const claim = await env.DB.prepare("UPDATE profiles SET last_deleted = ? WHERE account_id = ? AND last_deleted <= ?")
      .bind(now, u.account_id, now - (timer - cooldownGrace(timer)) * 1000)
      .run();
    if (!claim.meta.changes) return err(429, "Object deleted before cooldown");
  }

  const del = await env.DB.prepare("DELETE FROM objects WHERE id = ? AND chunk = ?").bind(id, chunkId).run();
  if (!del.meta.changes) return err(404, "Object not found (maybe someone already deleted it)");
  await env.DB.batch([
    env.DB.prepare("INSERT INTO changes(chunk,key,kind,data,by,at) VALUES(?,?,'del',?,?,?)").bind(chunkId, String(id), obj.data, u.username, now),
    env.DB.prepare("INSERT INTO obj_history(kind,key,chunk,data,account_id,username,at) VALUES('delete',?,?,?,?,?,?)").bind(
      String(id), chunkId, obj.data, u.account_id, u.username, now
    ),
  ]);
  if (Math.random() < 0.02) ctx.waitUntil(pruneChanges(env));
  return json({ ok: true, serverTime: now, lastDeleted: u.admin ? u.last_deleted : now });
}

// Batch delete: one request, one delete-cooldown claim for the whole batch.
// Deleting more than one object at once is only for no-cooldown players (personal place timer = 0).
async function removeBatch(req, env, ctx) {
  const u = await auth(req, env);
  if (!u) return unauth(req);
  const body = await req.json().catch(() => ({}));
  const items = body?.items;
  if (!Array.isArray(items) || items.length < 1 || items.length > 100)
    return err(400, "A delete batch must contain between 1 and 100 objects");

  const st = await getSettings(env);
  const now = Date.now();
  const g = gate(u, st, now);
  if (g) return g;

  const noCooldown = u.place_timer === 0;
  const wanted = new Map(); // id -> chunk
  for (const it of items) {
    const id = parseInt(it?.objId);
    if (!Number.isInteger(id) || id < 1) return err(400, "Object id not provided");
    if (typeof it?.chunkId !== "string" || !CHUNK_RE.test(it.chunkId)) return err(400, "Invalid chunk");
    wanted.set(id, it.chunkId);
  }
  if (!noCooldown && wanted.size - 1 > u.bonus)
    return err(403, u.bonus ? "Not enough bonus turns" : "Deleting several objects at once is not allowed");

  const ids = [...wanted.keys()];
  const marks = ids.map(() => "?").join(",");
  const found = (await env.DB.prepare(`SELECT id, chunk, data FROM objects WHERE id IN (${marks})`).bind(...ids).all()).results || [];
  const valid = found.filter((r) => wanted.get(r.id) === r.chunk);
  if (!valid.length) return err(404, "Object not found (maybe someone already deleted it)");
  if (!u.admin && (await inLockedZone(env, valid.map((r) => r.data)))) return err(403, LOCKED);

  let claimed = false;
  let giveBack = null; // returns bonus turns paid for extra objects
  const extra = noCooldown ? 0 : valid.length - 1;
  if (!u.admin) {
    if (noCooldown) {
      const recent = await env.DB.prepare("SELECT COUNT(*) n FROM changes WHERE kind = 'del' AND by = ? AND at > ?")
        .bind(u.username, now - 10000)
        .first();
      if (recent.n + valid.length > NO_COOLDOWN_FLOOD) return err(429, "Slow down! Too many objects too fast");
    }
    const timer = u.delete_timer || st.deleteTimer;
    const claim = await env.DB.prepare("UPDATE profiles SET last_deleted = ? WHERE account_id = ? AND last_deleted <= ?")
      .bind(now, u.account_id, now - (timer - cooldownGrace(timer)) * 1000)
      .run();
    if (!claim.meta.changes) return err(429, "Object deleted before cooldown");
    claimed = true;
  }
  if (extra) {
    giveBack = await spendBonus(env, u, extra);
    if (!giveBack) {
      if (claimed) await env.DB.prepare("UPDATE profiles SET last_deleted = ? WHERE account_id = ?").bind(u.last_deleted, u.account_id).run().catch(() => {});
      return err(403, "Not enough bonus turns");
    }
  }

  let deleted = [];
  try {
    const vids = valid.map((r) => r.id);
    const vmarks = vids.map(() => "?").join(",");
    const del = await env.DB.prepare(`DELETE FROM objects WHERE id IN (${vmarks}) RETURNING id, chunk, data`).bind(...vids).all();
    deleted = del.results || [];
    const statements = [];
    for (const row of deleted) {
      const key = String(row.id);
      statements.push(
        env.DB.prepare("INSERT INTO changes(chunk,key,kind,data,by,at) VALUES(?,?,'del',?,?,?)").bind(row.chunk, key, row.data, u.username, now),
        env.DB.prepare("INSERT INTO obj_history(kind,key,chunk,data,account_id,username,at) VALUES('delete',?,?,?,?,?,?)").bind(
          key, row.chunk, row.data, u.account_id, u.username, now
        )
      );
    }
    if (statements.length) await env.DB.batch(statements);
  } catch (e) {
    console.error("Batch delete failed", e);
    if (giveBack && !deleted.length) await giveBack();
    if (claimed && !deleted.length)
      await env.DB.prepare("UPDATE profiles SET last_deleted = ? WHERE account_id = ?").bind(u.last_deleted, u.account_id).run().catch(() => {});
    return err(500, "Database error");
  }
  // somebody else removed some of them meanwhile: those are not paid for
  const unused = giveBack ? extra - Math.max(deleted.length - 1, 0) : 0;
  if (unused) await giveBack(unused);
  if (!deleted.length) {
    if (claimed)
      await env.DB.prepare("UPDATE profiles SET last_deleted = ? WHERE account_id = ?").bind(u.last_deleted, u.account_id).run().catch(() => {});
    return err(404, "Object not found (maybe someone already deleted it)");
  }
  if (Math.random() < 0.02) ctx.waitUntil(pruneChanges(env));
  return json({
    ok: true,
    serverTime: now,
    lastDeleted: u.admin ? u.last_deleted : now,
    bonusTurns: giveBack ? u.bonus - extra + unused : u.bonus,
    deleted: deleted.map((r) => ({ key: String(r.id), chunk: r.chunk })),
  });
}

// Batch recolor (multi-select): only for no-cooldown players. Only the colour / blending / opacity
// fields may change: id, position, rotation, flip, scale and layer must stay exactly as stored.

const FREE_EDIT_FIELDS = new Set([6, 13, 16, 17]);
// Edit Group also writes extra groups, editor layer 2 and Config 2 into field 20 (after the channels and option flags)
// and pads the fields before it. Still free as long as only those change (Group Parent belongs to Edit Group too)
function sameButExtras(i, a, b) {
  if (i === 18 || i === 19) return !a && !b;
  if (i !== 20) return false;
  const key = (v) => {
    const [main = "0", detail = "0", flags = "0"] = (v || "").split(",");
    return `${main},${detail},${+flags & ~(1 << 9)}`;
  };
  return key(a) === key(b);
}
const COLOUR_TRIGGER_IDS = new Set(["899", "29", "30", "900"]);
const COLOUR_TRIGGER_FREE_FIELDS = new Set([6, 7, 8, 9, 13, 16, 17]);

async function updateBatch(req, env, ctx) {
  const u = await auth(req, env);
  if (!u) return unauth(req);
  const body = await req.json().catch(() => ({}));
  const items = body?.items;
  if (!Array.isArray(items) || items.length < 1 || items.length > 100)
    return err(400, "An update batch must contain between 1 and 100 objects");

  const st = await getSettings(env);
  const now = Date.now();
  const g = gate(u, st, now);
  if (g) return g;

  const wanted = new Map(); // id -> { chunk, text }
  for (const it of items) {
    const id = parseInt(it?.objId);
    if (!Number.isInteger(id) || id < 1) return err(400, "Object id not provided");
    if (typeof it?.chunkId !== "string" || !CHUNK_RE.test(it.chunkId)) return err(400, "Invalid chunk");
    if (typeof it?.text !== "string" || it.text.length > MAX_OBJECT_TEXT) return err(400, "Invalid object");
    const bad = validateObject(it.text.split(";"), st, !!u.admin);
    if (bad) return err(400, bad);
    wanted.set(id, { chunk: it.chunkId, text: it.text, transform: it.transform === true, props: it.props === true });
  }

  if (await anyProfane(env, [...wanted.values()].map((w) => objectWords(w.text)))) return err(400, "That text is not allowed");

  const timer = u.place_timer ?? st.placeTimer;
  const hasCooldown = timer > 0;
  if (hasCooldown) {
    for (const w of wanted.values()) if (!w.transform && !w.props) return err(403, "You can only move, rotate, flip, scale or edit objects");
  }
  const recent = await env.DB.prepare("SELECT COUNT(*) n FROM changes WHERE kind IN ('add','upd') AND by = ? AND at > ?")
    .bind(u.username, now - 10000)
    .first();
  if (recent.n + wanted.size > NO_COOLDOWN_FLOOD) return err(429, "Slow down! Too many objects too fast");
  let costly = false;
  let turn = null;

  const ids = [...wanted.keys()];
  const marks = ids.map(() => "?").join(",");
  const found = (await env.DB.prepare(`SELECT id, chunk, data FROM objects WHERE id IN (${marks})`).bind(...ids).all()).results || [];
  const statements = [];
  const updated = [];
  for (const row of found) {
    const w = wanted.get(row.id);
    if (!w || w.chunk !== row.chunk) continue;
    const oldP = row.data.split(";");
    const newP = w.text.split(";");
    // fields 0..6 = id;x;y;rotation;flip;scale;zOrder. A transform edit may change fields 1..5 (position, rotation, flip, scale); id, z order and every other field stay as stored.
    const fixedFrom = w.props ? (COLOUR_TRIGGER_IDS.has(oldP[0]) ? [0, 1, 2, 3, 4, 5, 10, 11, 12] : [0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12]) : w.transform ? [0, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20] : [0, 1, 2, 3, 4, 5, 6, 13, 14, 15, 16, 17, 18, 19, 20, 21];
    if (
      oldP.length < 13 || oldP.length > 22 ||
      fixedFrom.some((i) => FieldForCompare(oldP[i]) !== FieldForCompare(newP[i]))
    )
      return err(400, w.transform ? "Only position, rotation, flip and scale can be changed" : "Only the colours can be changed");
    if (row.data === w.text) continue;
    if (!u.admin && (await inLockedZone(env, [row.data, w.text]))) return err(403, LOCKED); // neither out of nor into a locked area
    if (!(w.props && [...newP.keys(), ...oldP.keys()].every((i) => (COLOUR_TRIGGER_IDS.has(oldP[0]) ? COLOUR_TRIGGER_FREE_FIELDS : FREE_EDIT_FIELDS).has(i) || (oldP[i] ?? "0") === (newP[i] ?? "0") || (!COLOUR_TRIGGER_IDS.has(oldP[0]) && sameButExtras(i, oldP[i], newP[i]))))) costly = true;
    const key = String(row.id);
    const newChunk = w.transform && !w.props ? `${Math.floor(parseFloat(newP[1]) / CHUNK)},${Math.floor(parseFloat(newP[2]) / CHUNK)}` : row.chunk;
    if (!CHUNK_RE.test(newChunk)) return err(400, "Invalid position");
    const kind = w.props || w.transform ? "transform" : "recolor";
    if (newChunk === row.chunk) {
      statements.push(
        env.DB.prepare("UPDATE objects SET data = ? WHERE id = ? AND chunk = ?").bind(w.text, row.id, row.chunk),
        env.DB.prepare("INSERT INTO changes(chunk,key,kind,data,by,at) VALUES(?,?,'upd',?,?,?)").bind(row.chunk, key, w.text, u.username, now)
      );
    } else {
      statements.push(
        env.DB.prepare("UPDATE objects SET data = ?, chunk = ? WHERE id = ? AND chunk = ?").bind(w.text, newChunk, row.id, row.chunk),
        env.DB.prepare("INSERT INTO changes(chunk,key,kind,data,by,at) VALUES(?,?,'del',?,?,?)").bind(row.chunk, key, row.data, u.username, now),
        env.DB.prepare("INSERT INTO changes(chunk,key,kind,data,by,at) VALUES(?,?,'add',?,?,?)").bind(newChunk, key, w.text, u.username, now)
      );
    }
    statements.push(
      env.DB.prepare("INSERT INTO obj_history(kind,key,chunk,data,account_id,username,at) VALUES(?,?,?,?,?,?,?)").bind(
        kind, key, newChunk, w.text, u.account_id, u.username, now
      )
    );
    updated.push({ key, chunk: newChunk, text: w.text });
  }
  if (!found.length) return err(404, "Object not found (maybe someone already deleted it)");
  if (hasCooldown && costly && statements.length) {
    turn = await claimPlace(env, u, now, timer, cooldownGrace(timer));
    if (!turn) return err(429, "Object placed before cooldown");
  }
  if (statements.length) {
    try {
      await env.DB.batch(statements);
    } catch (e) {
      console.error("Batch update failed", e);
      if (turn) await turn.refund();
      return err(500, "Database error");
    }
  }
  if (Math.random() < 0.02) ctx.waitUntil(pruneChanges(env));
  return json({ ok: true, serverTime: now, updated, lastPlaced: turn ? turn.lastPlaced : u.last_placed, bonusTurns: turn ? turn.bonusTurns : u.bonus });
}

const pruneChanges = (env) => env.DB.prepare("DELETE FROM changes WHERE at < ?").bind(Date.now() - 6 * 3600 * 1000).run();

// ---------- admin ----------
const SETTING_KEYS = new Set(["placeTimer", "deleteTimer", "canEdit", "maintenanceText", "chunkObjectLimit", "streamLink", "levelWidth", "levelHeight", "levelStartMode", "levelStartSpeed", "levelName", "levelChannels"]);

// Validates the value of a global setting. Returns an error string, or null when it is fine ("" = reset to default).
function validateSetting(key, value) {
  const v = value === null || value === undefined ? "" : String(value).trim();
  if (v === "") return null;
  const int = (min, max) => (/^\d{1,9}$/.test(v) && +v >= min && +v <= max ? null : `Must be a whole number from ${min} to ${max}`);
  switch (key) {
    case "placeTimer":
    case "deleteTimer":
      return int(0, 604800); // up to 7 days
    case "chunkObjectLimit":
      return int(1, 100000);
    case "levelWidth": // build area size in grid cells
      return int(10, 20000);
    case "levelHeight":
      return int(10, 2000);
    case "levelStartMode":
      return int(0, 5);
    case "levelStartSpeed":
      return int(0, 4);
    case "levelChannels":
      return /^\d{1,3}:[0-9a-f]{6}(,\d{1,3}:[0-9a-f]{6}){0,199}$/.test(v) ? null : "Channels look like 1:ff0000,2:00ff00";
    case "levelName":
      return /^[A-Za-z0-9 _-]{1,30}$/.test(v) ? null : "Use 1-30 letters, digits, spaces, - or _";
    case "maintenanceText":
      return v.length <= 120 ? null : "Keep the notice under 120 letters";
    case "canEdit":
      return v === "0" || v === "1" ? null : "Must be 0 or 1";
    case "streamLink": {
      if (v.length > 300) return "Link is too long";
      try {
        const p = new URL(v);
        if (p.protocol !== "https:" && p.protocol !== "http:") return "Link must start with https:// or http://";
        if (!p.hostname || p.username || p.password) return "Not a valid public link";
        return null;
      } catch {
        return "Not a valid link. Include https:// or http://";
      }
    }
  }
  return "Unknown setting";
}

// Name colour: "rrggbb", "rrggbb rrggbb ..." (old format) or the advanced gradient JSON of src/utils/nameStyle.ts.
// Returns an error string, or null when it is fine ("" = reset).
function validateNameStyle(c) {
  if (!c) return null;
  if (c[0] !== "{") {
    return /^[0-9a-f]{6}( [0-9a-f]{6}){0,7}$/.test(c) ? null : "Colour must be hex like ff00ff or 'ff00ff 00ffff'";
  }
  if (c.length > 600) return "Gradient is too long";
  let j;
  try {
    j = JSON.parse(c);
  } catch {
    return "Gradient is not valid JSON";
  }
  const inRange = (v, min, max) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
  if (!j || typeof j !== "object" || Array.isArray(j)) return "Invalid gradient";
  if (!["linear", "radial", "conic"].includes(j.t)) return "Gradient type must be linear, radial or conic";
  if (!inRange(j.a, -3600, 3600)) return "Rotation must be between -3600 and 3600";
  if (!inRange(j.x, 0, 100) || !inRange(j.y, 0, 100)) return "Centre must be between 0% and 100%";
  if (!inRange(j.s, -720, 720)) return "Spin must be between -720 and 720 degrees per second";
  if (!(j.r === 0 || j.r === 1 || typeof j.r === "boolean")) return "Invalid repeat flag";
  if (!inRange(j.l, 1, 400)) return "Repeat length must be between 1% and 400%";
  if (!Array.isArray(j.st) || j.st.length < 1 || j.st.length > 8) return "A gradient needs 1 to 8 colours";
  for (const p of j.st) {
    if (!Array.isArray(p) || p.length !== 2 || !/^[0-9a-f]{6}$/.test(String(p[0])) || !inRange(p[1], 0, 100)) return "Invalid colour stop";
  }
  return null;
}

// Ban, admin rights, badge or name colour for many players at once: { todo, target: { everyone, names, before } }.
// The rules are the same as for one player; whoever they protect is skipped.
async function bulk(env, u, b) {
  const who = pick(b.target);
  if (who.error) return err(400, who.error);
  const todo = String(b.todo);
  if (!["ban", "unban", "makeAdmin", "removeAdmin", "badge", "color", "warn", "hide", "show", "reset", "mute", "unmute", "makeMod", "removeMod"].includes(todo)) return err(400, "Unknown action");
  if (todo.endsWith("Mod") && !u.admin) return err(403, "Admins only");
  if (todo === "makeMod" && b.target.everyone) return err(400, "Choose the moderators one by one");
  if (todo.endsWith("Admin") && !u.owner) return err(403, "Only owners can add or remove admins");
  if (todo === "makeAdmin" && b.target.everyone) return err(400, "Choose the new admins one by one");
  const color = String(b.color || "").trim().toLowerCase();
  const badge = Math.floor(+b.badge);
  if (todo === "color") {
    const bad = validateNameStyle(color);
    if (bad) return err(400, bad);
  }
  if (todo === "badge") {
    if (!(badge >= 0 && badge <= 4)) return err(400, "Invalid badge");
    await ensureBadges(env);
  }
  await ensureMod(env);
  await ensureCommunity(env);
  const message = String(b.text ?? "").trim().slice(0, 300);
  if (todo === "warn" && !message) return err(400, "Write the warning first");
  const minutes = Math.floor(+b.minutes || 0); // 0 = until unbanned
  if (todo === "ban" && !(minutes >= 0 && minutes <= 525600)) return err(400, "A ban lasts at most a year");
  if (todo === "reset") await ensureBadges(env);
  const { results } = await env.DB.prepare(
    `SELECT users.account_id, users.username, COALESCE(p.is_admin,0) is_admin FROM users LEFT JOIN profiles p ON p.account_id = users.account_id WHERE ${who.sql}`
  ).bind(...who.binds).all();
  const ids = (results || [])
    .filter((t) => {
      const owner = isOwner(env, t.account_id, t.username);
      const self = t.account_id === u.account_id;
      const admin = owner || !!t.is_admin;
      if (todo === "ban" || todo === "hide" || todo === "reset" || todo === "warn" || todo === "mute") return !self && !owner && (!admin || u.owner);
      if (todo === "unban" || todo === "show") return !admin || u.owner;
      if (todo === "removeAdmin") return !self && !owner;
      if (todo === "makeAdmin") return !owner;
      return true;
    })
    .map((t) => t.account_id);
  if (!ids.length) return err(404, "Nobody to change (owners, admins and yourself are protected)");
  const run = (text) => (marks) => env.DB.prepare(text.replace("?ids", marks));
  const now = Date.now();
  const where = "WHERE account_id IN (?ids)";
  const users = "SELECT account_id";
  const setState = (cols, values, update) => (marks) =>
    env.DB.prepare(`INSERT INTO mod_state(account_id,${cols}) SELECT account_id, ${values.map(() => "?").join(",")} FROM users WHERE account_id IN (${marks}) ON CONFLICT(account_id) DO UPDATE SET ${update}`);
  const steps = [];
  const add = (make, ...first) => steps.push({ make, first });
  if (todo === "ban" || todo === "unban") {
    add(run(`UPDATE profiles SET banned = ${todo === "ban" ? 1 : 0} ${where}`));
    const until = todo === "ban" && minutes ? now + minutes * 60000 : null;
    const reason = todo === "ban" ? message || null : null;
    add(setState("ban_until,ban_reason", [until, reason], "ban_until = excluded.ban_until, ban_reason = excluded.ban_reason"), until, reason);
  }
  if (todo === "hide" || todo === "show") add(setState("hidden", [1], "hidden = excluded.hidden"), todo === "hide" ? 1 : 0);
  if (todo === "makeAdmin" || todo === "removeAdmin") add(run(`UPDATE profiles SET is_admin = ${todo === "makeAdmin" ? 1 : 0} ${where}`));
  if (todo === "color") add(run(`UPDATE profiles SET display_color = ? ${where}`), color || null);
  if (todo === "badge" && badge === 0) add(run(`DELETE FROM badges ${where}`));
  if (todo === "badge" && badge) add(run(`INSERT INTO badges (account_id, badge) ${users}, ? FROM users ${where} ON CONFLICT(account_id) DO UPDATE SET badge = excluded.badge`), badge);
  if (todo === "reset") {
    add(run(`UPDATE profiles SET display_color = NULL ${where}`));
    add(run(`DELETE FROM badges ${where}`));
  }
  if (todo === "mute") add(run(`INSERT OR IGNORE INTO chat_mutes(account_id) ${users} FROM users ${where}`));
  if (todo === "unmute") add(run(`DELETE FROM chat_mutes ${where}`));
  if (todo === "makeMod") add(run(`INSERT OR IGNORE INTO mod_roles(account_id) ${users} FROM users ${where}`));
  if (todo === "removeMod") add(run(`DELETE FROM mod_roles ${where}`));
  if (todo === "warn") add(run(`INSERT INTO warnings(account_id,text,at) ${users}, ?, ? FROM users ${where}`), message, now);
  const batch = [];
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    for (const step of steps) batch.push(step.make(part.map(() => "?").join(",")).bind(...step.first, ...part));
  }
  await env.DB.batch(batch);
  // take banned players out of the live playtest right away
  if ((todo === "ban" || todo === "hide") && env.LIVE) await liveRoom(env).fetch(`https://live/kick?account=${ids.join(",")}`);
  return json({ ok: true, count: ids.length });
}

// Target of an admin action with the flags needed for the permission rules.
async function findTarget(env, username) {
  const r = await env.DB.prepare(
    `SELECT u.account_id, u.username, COALESCE(p.is_admin,0) is_admin, COALESCE(p.banned,0) banned
       FROM users u LEFT JOIN profiles p ON p.account_id = u.account_id
      WHERE lower(u.username) = lower(?)`
  )
    .bind(String(username || "").trim())
    .first();
  if (!r) return null;
  r.owner = isOwner(env, r.account_id, r.username);
  r.admin = !!r.is_admin || r.owner;
  return r;
}

async function findAccount(env, username) {
  const r = await env.DB.prepare("SELECT account_id FROM users WHERE lower(username) = lower(?)")
    .bind(String(username || "").trim())
    .first();
  return r ? r.account_id : null;
}

async function admin(req, env) {
  const u = await auth(req, env);
  if (!u) return unauth(req);
  if (!u.admin && !u.moderator) return err(403, "Admins only");
  if (u.banned) return err(403, "You are banned");
  const b = await req.json().catch(() => ({}));
  // moderators look after players; everything else is for admins
  if (!u.admin && !(MODERATOR_ACTIONS.has(b.action) || (b.action === "bulk" && MODERATOR_TODOS.has(b.todo)))) return err(403, "Admins only");

  const res = await adminAction(env, u, b);
  // everything that changed something is written to the admin log
  if (res.ok) await logAction(env, u.username, b).catch((e) => console.error("admin log failed", e));
  return res;
}

async function adminAction(env, u, b) {
  if (NOTICE_ACTIONS.has(b.action)) return noticeAction(env, b);
  if (COMMUNITY_ACTIONS.has(b.action)) return communityAction(env, b);
  if (GIFT_ACTIONS.has(b.action)) return giftAction(env, b);
  if (MOD_ACTIONS.has(b.action)) return modAction(env, u, b);
  if (b.action === "bulk") return bulk(env, u, b);
  switch (b.action) {
    case "set": {
      if (!SETTING_KEYS.has(b.key)) return err(400, "Unknown setting");
      const bad = validateSetting(b.key, b.value);
      if (bad) return err(400, bad);
      const v = typeof b.value === "string" ? b.value.trim() : b.value;
      if (v === null || v === undefined || v === "") await env.DB.prepare("DELETE FROM settings WHERE k = ?").bind(b.key).run();
      else await env.DB.prepare("INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(b.key, String(v)).run();
      return json({ ok: true });
    }
    case "exportLevel": {
      // every object of the level (for the .gmd export)
      const { results } = await env.DB.prepare("SELECT data FROM objects ORDER BY id").all();
      return json({ objects: results.map((r) => r.data) });
    }
    case "importGroupNames": {
      if (!b.names || typeof b.names !== "object") return err(400, "No names");
      return json({ added: await importGroupNames(env, u.account_id, b.names) });
    }
    case "importLevel": {
      // admin level import (.gdlvl / .gmd parsed in the browser). Up to 95 objects per request; the objects that
      // do not pass the normal object checks (unknown id, outside the build area ...) are skipped and counted.
      const texts = b.texts;
      if (!Array.isArray(texts) || texts.length < 1 || texts.length > 95) return err(400, "Send 1 to 95 objects at a time");
      const st = await getSettings(env);
      const now = Date.now();
      const good = [];
      let skipped = 0;
      for (const text of texts) {
        if (typeof text !== "string" || text.length > MAX_OBJECT_TEXT) { skipped++; continue; }
        const props = text.split(";");
        if (validateObject(props, st, true)) { skipped++; continue; }
        good.push({ text, chunk: `${Math.floor(parseFloat(props[1]) / CHUNK)},${Math.floor(parseFloat(props[2]) / CHUNK)}` });
      }
      if (b.clear === true) {
        await env.DB.prepare("DELETE FROM objects").run();
        await env.DB.prepare("DELETE FROM changes").run();
      }
      let imported = 0;
      try {
        for (let i = 0; i < good.length; i += 19) { // 19 rows x 5 binds stays under D1's 100 parameters per statement
          const group = good.slice(i, i + 19);
          const binds = [];
          for (const item of group) binds.push(item.chunk, item.text, u.account_id, u.username, now);
          const res = await env.DB.prepare(
            `INSERT INTO objects(chunk,data,account_id,username,placed_at) VALUES ${group.map(() => "(?,?,?,?,?)").join(",")} RETURNING id, chunk, data`
          ).bind(...binds).run();
          const rows = res.results || [];
          imported += rows.length;
          await env.DB.batch(
            rows.flatMap((row) => [
              env.DB.prepare("INSERT INTO changes(chunk,key,kind,data,by,at) VALUES(?,?,'add',?,?,?)").bind(row.chunk, String(row.id), row.data, u.username, now),
              env.DB.prepare("INSERT INTO obj_history(kind,key,chunk,data,account_id,username,at) VALUES('place',?,?,?,?,?,?)").bind(String(row.id), row.chunk, row.data, u.account_id, u.username, now),
            ])
          );
        }
      } catch (e) {
        console.error("Level import failed", e);
        return err(500, "Database error");
      }
      return json({ ok: true, imported, skipped });
    }
    case "reloadAll": {
      // every open page notices the new id on its next state refresh and reloads (keeping its progress)
      await env.DB.prepare("INSERT INTO settings(k,v) VALUES('reloadId',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(String(Date.now())).run();
      return json({ ok: true });
    }
    case "broadcast": {
      const text = String(b.text ?? "").trim().slice(0, 300);
      if (!text) return err(400, "Message is empty");
      const stmt = "INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v";
      await env.DB.batch([
        env.DB.prepare(stmt).bind("globalMessage", text),
        env.DB.prepare(stmt).bind("globalMessageId", String(Date.now())),
      ]);
      return json({ ok: true });
    }
    case "clearBroadcast": {
      await env.DB.prepare("DELETE FROM settings WHERE k IN ('globalMessage','globalMessageId')").run();
      return json({ ok: true });
    }
    case "ban":
    case "unban": {
      const t = await findTarget(env, b.username);
      if (!t) return err(404, "User not found (they must have logged in once)");
      if (b.action === "ban") {
        if (t.account_id === u.account_id) return err(400, "You can't ban yourself");
        if (t.owner) return err(403, `${t.username} is an owner and can't be banned`);
      }
      if (t.admin && !u.owner) return err(403, "Only owners can ban or unban admins");
      await env.DB.prepare("UPDATE profiles SET banned = ? WHERE account_id = ?").bind(b.action === "ban" ? 1 : 0, t.account_id).run();
      // take a banned player out of the live playtest right away
      if (b.action === "ban" && env.LIVE) await liveRoom(env).fetch(`https://live/kick?account=${t.account_id}`);
      return json({ ok: true });
    }
    case "color": {
      const id = await findAccount(env, b.username);
      if (!id) return err(404, "User not found");
      const c = String(b.color || "").trim().toLowerCase();
      const badColor = validateNameStyle(c);
      if (badColor) return err(400, badColor);
      await env.DB.prepare("UPDATE profiles SET display_color = ? WHERE account_id = ?").bind(c || null, id).run();
      return json({ ok: true });
    }
    case "badge": {
      await ensureBadges(env);
      // 0 = none, 1 moderator, 2 elder moderator, 3 leaderboard moderator, 4 rate advisor
      const id = await findAccount(env, b.username);
      if (!id) return err(404, "User not found");
      const n = Math.floor(+b.badge);
      if (!Number.isInteger(n) || n < 0 || n > 4) return err(400, "Invalid badge");
      if (n === 0) await env.DB.prepare("DELETE FROM badges WHERE account_id = ?").bind(id).run();
      else await env.DB.prepare("INSERT INTO badges (account_id, badge) VALUES (?, ?) ON CONFLICT(account_id) DO UPDATE SET badge = excluded.badge").bind(id, n).run();
      return json({ ok: true });
    }
    case "userTimer": {
      const id = await findAccount(env, b.username);
      if (!id) return err(404, "User not found");
      // empty = default (NULL). The personal place timer may be 0 (no cooldown); the delete timer keeps "0 = default".
      const n = (x, zeroOk) => {
        if (x === "" || x == null) return null;
        const v = Math.floor(+x);
        if (!Number.isFinite(v) || v < 0) return null;
        return v === 0 && !zeroOk ? null : Math.min(v, 604800);
      };
      await env.DB.prepare("UPDATE profiles SET place_timer = ?, delete_timer = ? WHERE account_id = ?")
        .bind(n(b.placeTimer, true), n(b.deleteTimer, false), id)
        .run();
      return json({ ok: true });
    }
    case "makeAdmin":
    case "removeAdmin": {
      if (!u.owner) return err(403, "Only owners can add or remove admins");
      const t = await findTarget(env, b.username);
      if (!t) return err(404, "User not found");
      if (t.owner) return err(400, `${t.username} is an owner (ADMIN_USERS in wrangler.jsonc) and always stays admin`);
      if (b.action === "removeAdmin" && t.account_id === u.account_id) return err(400, "You can't remove your own admin rights");
      await env.DB.prepare("UPDATE profiles SET is_admin = ? WHERE account_id = ?").bind(b.action === "makeAdmin" ? 1 : 0, t.account_id).run();
      return json({ ok: true });
    }
    default:
      return err(400, "Unknown action");
  }
}

const MODERATOR_ACTIONS = new Set(["players", "activity", "reports", "reportDone", "chatDelete", "stats"]);
const MODERATOR_TODOS = new Set(["ban", "unban", "warn", "hide", "show", "mute", "unmute"]);

// ---------- router ----------
export default {
  async fetch(req, env, ctx) {
    return withSecurityHeaders(await handle(req, env, ctx), req);
  },
};

const MAX_BODY = 64 * 1024;

async function handle(req, env, ctx) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    try {
      const p = url.pathname;
      const post = req.method === "POST";
      if (post && !sameOrigin(req)) return err(403, "Cross-site request blocked");
      if (post) {
        // the biggest legitimate request (100 objects) is about 25 KB: refuse anything much larger before parsing it
        const declared = +(req.headers.get("content-length") || 0);
        if (declared > MAX_BODY) return err(413, "Request too large");
        const text = await req.text();
        if (text.length > MAX_BODY) return err(413, "Request too large");
        req = new Request(req.url, { method: "POST", headers: req.headers, body: text });
      }
      if (p === "/api/live") return await live(req, env);
      if (p === "/api/state") return await state(req, env);
      if (p === "/api/chunk") return await chunk(url, env);
      if (p === "/api/changes") return await changes(url, env);
      if (p === "/api/placed") return await placedBy(url, env);
      if (p === "/api/color") return await userColor(url, env);
      if (p === "/api/groups") return await groups(env);
      if (p === "/api/channel" && post) return await channelColour(req, env);
      if (p === "/api/group-name" && post) return await groupName(req, env);
      if (p === "/api/login" && post) return await login(req, env);
      if (p === "/api/logout" && post) return await logout(req, env);
      if (p === "/api/place" && post) return await place(req, env, ctx);
      if (p === "/api/place-batch" && post) return await placeBatch(req, env, ctx);
      if (p === "/api/delete" && post) return await remove(req, env, ctx);
      if (p === "/api/delete-batch" && post) return await removeBatch(req, env, ctx);
      if (p === "/api/update-batch" && post) return await updateBatch(req, env, ctx);
      if (p === "/api/chat" && !post) {
        await ensureBadges(env);
        return await chatList(env);
      }
      if (p === "/api/chat" && post) {
        const u = await auth(req, env);
        if (!u) return unauth(req);
        return await chatSend(env, u, (await req.json().catch(() => ({}))).text, (t) => anyProfane(env, [t]));
      }
      if (p === "/api/leaderboard") return await leaderboard(env, url.searchParams.get("span"));
      if (p === "/api/report" && post) {
        const u = await auth(req, env);
        if (!u) return unauth(req);
        return await report(env, u, await req.json().catch(() => ({})));
      }
      if (p === "/api/warning-seen" && post) {
        const u = await auth(req, env);
        if (!u) return unauth(req);
        await closeWarning(env, u.account_id, (await req.json().catch(() => ({}))).id);
        return json({ ok: true });
      }
      if (p === "/api/admin" && post) {
        const res = await admin(req, env);
        settingsCache.at = 0; // an admin may have changed a setting: re-read it on the next request of this instance
        return res;
      }
      return err(404, "Not found");
    } catch (e) {
      console.error(e);
      return err(500, "Something went wrong, please try again", e && e.message ? e.message : e);
    }
}
