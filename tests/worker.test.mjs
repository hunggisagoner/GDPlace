// Worker security + gameplay tests. Run from the project root:
//   node --no-warnings tests/worker.test.mjs        (needs Node 22.5+, no npm packages)
// It runs worker/index.js against an in-memory SQLite database that mimics D1, and a fake
// Geometry Dash server, so nothing real is contacted.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// plain Node needs import attributes for JSON (wrangler's bundler adds them itself), so test a patched copy
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "gdplace-test-"));
fs.mkdirSync(path.join(TMP, "worker")); fs.mkdirSync(path.join(TMP, "src"));
for (const f of fs.readdirSync(path.join(ROOT, "src"))) if (f.endsWith(".json")) fs.copyFileSync(path.join(ROOT, "src", f), path.join(TMP, "src", f));
fs.writeFileSync(
  path.join(TMP, "worker/index.js"),
  fs.readFileSync(path.join(ROOT, "worker/index.js"), "utf8").replace(/^(import .* from "\.\.\/src\/[^"]+\.json");?/gm, '$1 with { type: "json" };')
);
// the other worker modules index.js imports
for (const f of fs.readdirSync(path.join(ROOT, "worker"))) if (f.endsWith(".js") && f !== "index.js") fs.copyFileSync(path.join(ROOT, "worker", f), path.join(TMP, "worker", f));
const worker = (await import(pathToFileURL(path.join(TMP, "worker/index.js")).href)).default;
async function makeEnv(extra = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec(fs.readFileSync(path.join(ROOT, "schema.sql"), "utf8"));
  class Stmt {
    constructor(sql) { this.sql = sql; this.args = []; }
    bind(...a) { this.args = a; return this; }
    async first() { return db.prepare(this.sql).get(...this.args) ?? null; }
    async all() { return { results: db.prepare(this.sql).all(...this.args) }; }
    async run() { if (/RETURNING/i.test(this.sql)) { const rows = db.prepare(this.sql).all(...this.args); return { success: true, results: rows, meta: { changes: rows.length } }; } const r = db.prepare(this.sql).run(...this.args); return { success: true, meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } }; }
  }
  const DB = {
    prepare: (sql) => new Stmt(sql),
    batch: async (list) => { db.exec("BEGIN"); try { const out = []; for (const s of list) out.push(await s.run()); db.exec("COMMIT"); return out; } catch (e) { db.exec("ROLLBACK"); throw e; } },
    exec: async (sql) => db.exec(sql),
  };
  return { DB, db, ASSETS: { fetch: async () => new Response("<html>asset</html>", { headers: { "content-type": "text/html" } }) }, ADMIN_USERS: "Owner", PLACE_TIMER: "300", DELETE_TIMER: "300", CHUNK_OBJECT_LIMIT: "1500", GD_SERVER: "https://gd.test/database", ...extra };
}
// fake Geometry Dash server: accounts  name -> [accountID, userID, password]
const ACCOUNTS = { Owner: [1, 11, "pw1"], Alice: [2, 22, "pw2"], Bob: [3, 33, "pw3"], Eve: [4, 44, "pw4"] };
globalThis.fetch = async (url, init) => {
  const u = String(url); const p = new URLSearchParams(init?.body || "");
  if (u.endsWith("loginGJAccount.php")) {
    const a = ACCOUNTS[p.get("userName")];
    return new Response(a && a[2] === p.get("password") ? `${a[0]},${a[1]}` : "-11");
  }
  if (u.endsWith("getGJUserInfo20.php")) {
    const e = Object.entries(ACCOUNTS).find(([, v]) => String(v[0]) === p.get("targetAccountID"));
    return new Response(e ? `1:${e[0]}:2:${e[1][1]}` : "-1");
  }
  return new Response("", { status: 404 });
};
async function client(worker, env, origin = "https://site.test") {
  let cookie = "";
  const call = async (path, body, opts = {}) => {
    const headers = { "content-type": "application/json", ...(opts.ip ? { "cf-connecting-ip": opts.ip } : {}), ...(opts.noOrigin ? {} : { origin: opts.origin ?? origin }), ...(cookie && !opts.noCookie ? { cookie } : {}) };
    const res = await worker.fetch(new Request(origin + path, { method: body === undefined ? "GET" : "POST", headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {} });
    const sc = res.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
    let json = null; const text = await res.text(); try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, text, headers: res.headers };
  };
  return { call, login: (u) => call("/api/login", { username: u, password: ACCOUNTS[u][2] }), setCookie: (c) => (cookie = c), get cookie() { return cookie; } };
}

let pass = 0, fail = 0;
const t = (name, ok, extra = "") => { (ok ? pass++ : fail++); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "   <-- " + extra}`); };

const env = await makeEnv();
const owner = await client(worker, env), alice = await client(worker, env), bob = await client(worker, env), eve = await client(worker, env), anon = await client(worker, env);
for (const [c, n] of [[owner, "Owner"], [alice, "Alice"], [bob, "Bob"], [eve, "Eve"]]) { const r = await c.login(n); if (r.status !== 200) console.log("login failed", n, r.text); }
const A = (c, body, o) => c.call("/api/admin", body, o);
const me = async (c) => (await c.call("/api/state")).json?.me;

console.log("--- permissions ---");
t("anon cannot use admin", (await A(anon, { action: "ban", username: "Bob" })).status === 401);
t("normal user cannot use admin", (await A(eve, { action: "ban", username: "Bob" })).status === 403);
t("cross-site POST blocked", (await A(owner, { action: "set", key: "canEdit", value: "1" }, { origin: "https://evil.test" })).status === 403);

console.log("--- owner (ADMIN_USERS) self-protection ---");
t("owner cannot ban himself", (await A(owner, { action: "ban", username: "Owner" })).status >= 400, "self-ban succeeded");
t("owner cannot un-admin himself (env owner stays admin)", (await A(owner, { action: "removeAdmin", username: "Owner" })).status >= 400, "removeAdmin returned ok but he is still admin");
t("owner still admin & not banned", (await me(owner))?.admin === true && (await me(owner))?.banned === false);

console.log("--- admin hierarchy ---");
t("owner can make Alice admin", (await A(owner, { action: "makeAdmin", username: "Alice" })).status === 200);
t("Alice (admin) works", (await A(alice, { action: "set", key: "placeTimer", value: "120" })).status === 200);
t("level colour channels can be saved", (await A(owner, { action: "set", key: "levelChannels", value: "1:ff0000,2:00ff00" })).status === 200);
t("bad level colour channels are rejected", (await A(owner, { action: "set", key: "levelChannels", value: "x:zz" })).status === 400);
t("Alice cannot promote Bob (only owners)", (await A(alice, { action: "makeAdmin", username: "Bob" })).status >= 400, "admin could promote");
t("Alice cannot ban the owner", (await A(alice, { action: "ban", username: "Owner" })).status >= 400, "admin banned the owner");
t("Alice cannot ban herself", (await A(alice, { action: "ban", username: "Alice" })).status >= 400, "self-ban ok");
t("Alice cannot un-admin herself", (await A(alice, { action: "removeAdmin", username: "Alice" })).status >= 400);
t("owner removes Alice admin", (await A(owner, { action: "removeAdmin", username: "Alice" })).status === 200);
t("demoted Alice loses admin immediately", (await A(alice, { action: "set", key: "placeTimer", value: "1" })).status === 403, "still works after demotion");
t("demoted Alice cannot re-admin herself", (await A(alice, { action: "makeAdmin", username: "Alice" })).status === 403);

console.log("--- virtual admin account (ADMIN_PW) ---");
{
  const venv = await makeEnv({ ADMIN_PW: "correct-horse-battery" });
  const v = await client(worker, venv), v2 = await client(worker, venv), off = await client(worker, env);
  t("wrong ADMIN_PW is refused", (await v.call("/api/login", { username: "admin", password: "nope-nope-nope-1" }, { ip: "10.9.0.1" })).status === 401);
  t("the name is case-insensitive but the password is not", (await v.call("/api/login", { username: "ADMIN", password: "Correct-horse-battery" }, { ip: "10.9.0.1" })).status === 401);
  const ok = await v.call("/api/login", { username: "Admin", password: "correct-horse-battery" }, { ip: "10.9.0.1" });
  t("admin logs in with ADMIN_PW", ok.status === 200 && ok.json.me.username === "admin", ok.text);
  t("the virtual account is an admin", ok.json?.me?.admin === true);
  t("and can use the admin API", (await A(v, { action: "set", key: "placeTimer", value: "120" })).status === 200);
  t("it cannot be banned from the panel", (await A(v, { action: "ban", username: "admin" })).status >= 400);
  const vv = await v2.call("/api/login", { username: "admin", password: "correct-horse-battery" }, { ip: "10.9.0.2" });
  t("a second login works (same account)", vv.status === 200);
  const weak = await makeEnv({ ADMIN_PW: "short" });
  const w = await client(worker, weak);
  const wr = await w.call("/api/login", { username: "admin", password: "short" }, { ip: "10.9.0.3" });
  t("a short ADMIN_PW turns the feature off (goes to GD, which refuses)", wr.status !== 200, wr.text);
  const nopw = await off.call("/api/login", { username: "admin", password: "correct-horse-battery" }, { ip: "10.9.0.4" });
  t("without ADMIN_PW the name admin is a normal GD login", nopw.status !== 200, nopw.text);
}

console.log("--- admin level import ---");
const OBJ = (id, x, y) => `${id};${x};${y};0;0;1;0;ffffff;0;1;ffffff;0;1`;
t("normal user cannot import a level", (await A(eve, { action: "importLevel", texts: [OBJ(1, 45, 15)] })).status === 403);
const imp = await A(owner, { action: "importLevel", texts: [OBJ(1, 45, 15), OBJ(1, 75, 15), OBJ(99999, 1, 1), OBJ(1, 99999999, 1), "junk"] });
t("import keeps the valid objects and skips the rest", imp.status === 200 && imp.json.imported === 2 && imp.json.skipped === 3, imp.text);
t("imported objects are in the database", env.db.prepare("SELECT COUNT(*) n FROM objects").get().n === 2);
{
  // totals are a running count over the history rows added since the last read (no COUNT(*) of the whole table)
  const realNow = Date.now; Date.now = () => realNow() + 61000; // past the 60 s cache of the totals
  const s1 = (await owner.call("/api/state")).json;
  Date.now = realNow;
  const real = env.db.prepare("SELECT SUM(kind='place') p, SUM(kind='delete') d FROM obj_history").get();
  t("state totals equal the history table", s1.totalPlaced === (real.p || 0) && s1.totalDeleted === (real.d || 0), JSON.stringify([s1.totalPlaced, s1.totalDeleted, real]));
  const stored = JSON.parse(env.db.prepare("SELECT v FROM settings WHERE k='hist_counts'").get().v);
  t("the running total is stored with its watermark", stored.p === (real.p || 0) && stored.wm > 0, JSON.stringify(stored));
}
t("import is refused above 95 objects", (await A(owner, { action: "importLevel", texts: Array(96).fill(OBJ(1, 45, 15)) })).status === 400);
const rep = await A(owner, { action: "importLevel", clear: true, texts: [OBJ(1, 105, 15)] });
t("import with clear replaces the level", rep.status === 200 && env.db.prepare("SELECT COUNT(*) n FROM objects").get().n === 1, rep.text);
await A(owner, { action: "makeAdmin", username: "Alice" });
await A(owner, { action: "ban", username: "Alice" });
t("banned admin can't run admin commands", (await A(alice, { action: "unban", username: "Alice" })).status >= 400, "banned admin unbanned herself");
await A(owner, { action: "unban", username: "Alice" }); await A(owner, { action: "removeAdmin", username: "Alice" });

console.log("--- input validation ---");
t("javascript: stream link rejected", (await A(owner, { action: "set", key: "streamLink", value: "javascript:alert(1)" })).status === 400, "stored a javascript: URL");
t("https stream link accepted", (await A(owner, { action: "set", key: "streamLink", value: "https://twitch.tv/x" })).status === 200);
t("negative timer rejected", (await A(owner, { action: "set", key: "placeTimer", value: "-5" })).status === 400, "stored -5");
t("non-numeric timer rejected", (await A(owner, { action: "set", key: "placeTimer", value: "abc" })).status === 400);
t("huge chunk limit rejected", (await A(owner, { action: "set", key: "chunkObjectLimit", value: "999999999" })).status === 400);
t("canEdit only 0/1", (await A(owner, { action: "set", key: "canEdit", value: "maybe" })).status === 400);
t("SQL injection in username is harmless", (await A(owner, { action: "ban", username: "x'; DROP TABLE users;--" })).status === 404 && (await me(owner)) !== undefined);
t("settings key injection rejected", (await A(owner, { action: "set", key: "globalMessage", value: "hi" })).status === 400);
t("message too long is trimmed to 300", (await A(owner, { action: "broadcast", text: "a".repeat(5000) })).status === 200 && (await owner.call("/api/state")).json.message.text.length === 300);
t("broadcast visible to anon", (await anon.call("/api/state")).json.message?.text?.length === 300);
t("empty broadcast rejected", (await A(owner, { action: "broadcast", text: "   " })).status === 400);
t("non-admin cannot broadcast", (await A(eve, { action: "broadcast", text: "hi" })).status === 403);
t("admin settings hidden from normal user", (await eve.call("/api/state")).json.adminSettings == null);

console.log("--- headers / misc ---");
const r = await anon.call("/api/state");
t("security headers on API", !!r.headers.get("content-security-policy") && r.headers.get("x-frame-options") === "SAMEORIGIN" && r.headers.get("x-content-type-options") === "nosniff");
const asset = await worker.fetch(new Request("https://site.test/"), env, {});
t("security headers on pages", !!asset.headers.get("content-security-policy"));
const lg = await anon.call("/api/login", { username: 123, password: ["x"] });
t("login with wrong types -> 400 not 500", lg.status === 400, lg.status);
const bad = await anon.call("/api/login", { username: "Alice", password: "nope" });
t("wrong password -> 401 and no cookie", bad.status === 401 && !bad.headers.get("set-cookie"));
const ck = (await (await client(worker, env)).login("Eve"));
t("session cookie HttpOnly + SameSite", /HttpOnly/.test(ck.headers.get("set-cookie")) && /SameSite=Lax/.test(ck.headers.get("set-cookie")), ck.headers.get("set-cookie"));
t("logout invalidates session", (await eve.call("/api/logout", {})).status === 200 && (await eve.call("/api/admin", { action: "ban", username: "Bob" })).status === 401);
const hashed = env.db.prepare("SELECT token_hash FROM sessions LIMIT 1").get();
t("session tokens stored hashed", hashed && /^[0-9a-f]{64}$/.test(hashed.token_hash));

console.log("--- gameplay + rate limit ---");
const objs = JSON.parse(fs.readFileSync(path.join(TMP, "src/objects.json"), "utf8"));
const first = Array.isArray(objs) ? objs[0] : Object.values(objs)[0];
const oid = first.id ?? first.ID ?? Object.keys(objs)[0];
const obj = `${oid};100;100;0;0;1;0;ffffff;0;1;ffffff;0;1`;
const bob2 = await client(worker, env); await bob2.login("Bob");
t("player can place an object", (await bob2.call("/api/place", { text: obj })).status === 200);
t("cooldown enforced on 2nd place", (await bob2.call("/api/place", { text: obj })).status === 429);
await A(owner, { action: "ban", username: "Bob" });
t("banned player can't place", (await bob2.call("/api/place", { text: obj })).status === 403);
await A(owner, { action: "unban", username: "Bob" });
await A(owner, { action: "makeAdmin", username: "Bob" }); await A(owner, { action: "ban", username: "Bob" });
t("banned admin can't place either", (await bob2.call("/api/place", { text: obj })).status === 403);
await A(owner, { action: "unban", username: "Bob" }); await A(owner, { action: "removeAdmin", username: "Bob" });
const lim = await makeEnv({ LOGIN_LIMITER: { limit: async () => ({ success: false }) } });
const c3 = await client(worker, lim);
t("login rate limiter -> 429", (await c3.login("Alice")).status === 429);

console.log("--- hardening ---");
const envH = await makeEnv({ ADMIN_USERS: "id:2" }); // Alice (account 2) is owner by account id only
const aliceH = await client(worker, envH); await aliceH.login("Alice");
t("owner can be listed by account id (id:2)", (await aliceH.call("/api/admin", { action: "set", key: "placeTimer", value: "300" })).status === 200);
const bobH = await client(worker, envH); await bobH.login("Bob");
t("non-listed user is not owner", (await bobH.call("/api/admin", { action: "set", key: "placeTimer", value: "1" })).status === 403);
const okObj = (x) => `${oid};${x};100;0;0;1;0;ffffff;0;1;ffffff;0;1`;
t("object id with junk is rejected", (await bobH.call("/api/place", { text: `${oid}abc;100;100;0;0;1;0;ffffff;0;1;ffffff;0;1` })).status === 400);
t("object x with junk is rejected", (await bobH.call("/api/place", { text: okObj("100abc") })).status === 400);
const trigBase = (id, values, text = "") => `${id};100;100;0;0;1;0;ffffff;0;1;ffffff;0;1;0;3;0;0;0;${text};${values}`;
t("trigger values on a normal block are rejected", (await bobH.call("/api/place", { text: trigBase(oid, "1,2") })).status === 400);
t("trigger values with junk are rejected", (await bobH.call("/api/place", { text: trigBase(901, "1;2") })).status === 400);
t("trigger values with letters are rejected", (await bobH.call("/api/place", { text: trigBase(901, "abc") })).status === 400);
const extBase = (ext) => `${oid};100;100;0;0;1;0;ffffff;0;1;ffffff;0;1;0;0;0;0;0;;;${ext}`;
t("channels and object options on a normal block are accepted", (await owner.call("/api/place", { text: extBase("2,3,1024") })).status === 200);
t("junk channels and options are rejected", (await bobH.call("/api/place", { text: extBase("a,b,c") })).status === 400);
t("object with a bad z layer is rejected", (await bobH.call("/api/place", { text: okObj(150) + ";9" })).status === 400);
t("object with 15 fields is rejected", (await bobH.call("/api/place", { text: okObj(160) + ";1;1" })).status === 400);
t("ordinary object cannot carry trigger options", (await bobH.call("/api/place", { text: okObj(180) + ";0;5;1" })).status === 400);
t("group id above 999 is rejected", (await bobH.call("/api/place", { text: okObj(190) + ";0;0;0;1000" })).status === 400);
t("object zOrder with junk is rejected", (await bobH.call("/api/place", { text: `${oid};100;100;0;0;1;5x;ffffff;0;1;ffffff;0;1` })).status === 400);
await aliceH.call("/api/admin", { action: "set", key: "placeTimer", value: "4" });
t("short cooldown (4 s) first place ok", (await bobH.call("/api/place", { text: okObj(100) + ";2;0;0;7" })).status === 200); // also covers the optional fields: z layer and group id
t("short cooldown (4 s) is still enforced", (await bobH.call("/api/place", { text: okObj(130) })).status === 429);
const big = await anon.call("/api/login", { username: "x".repeat(70000), password: "y" });
t("oversized request body -> 413", big.status === 413, big.status);
const xs = await worker.fetch(new Request("https://site.test/api/logout", { method: "POST", headers: { "sec-fetch-site": "cross-site" }, body: "{}" }), env, {});
t("cross-site request blocked via Sec-Fetch-Site", xs.status === 403, xs.status);
t("Cross-Origin-Opener-Policy header set", (await anon.call("/api/state")).headers.get("cross-origin-opener-policy") === "same-origin");
const envN = await makeEnv(); // no LOGIN_LIMITER binding: the built-in limiter must still stop guessing
const guess = await client(worker, envN); let last = 0;
for (let i = 0; i < 14; i++) last = (await guess.call("/api/login", { username: "Alice", password: "wrong" })).status;
t("password guessing is limited even without the binding", last === 429, last);
const envS = await makeEnv({ LOGIN_LIMITER: { limit: async () => ({ success: true }) } });
for (let i = 0; i < 14; i++) { const c = await client(worker, envS); await c.login("Bob"); }
const nSess = envS.db.prepare("SELECT COUNT(*) n FROM sessions WHERE account_id = 3").get().n;
t("move trigger with free values is accepted", (await aliceH.call("/api/place", { text: trigBase(901, "-90.5,45,1.25") })).status === 200);
t("at most 10 sessions per account", nSess === 10, nSess);
console.log("--- bonus turns, group timers, events ---");
{
  const env = await makeEnv({ LOGIN_LIMITER: { limit: async () => ({ success: true }) } });
  const boss = await client(worker, env), ann = await client(worker, env), ben = await client(worker, env);
  for (const [c, n] of [[boss, "Owner"], [ann, "Alice"], [ben, "Bob"]]) { const r = await c.login(n); if (r.status !== 200) console.log("login", n, r.status, r.text) }
  const admin = (b) => boss.call("/api/admin", b);
  const put = (c, x) => c.call("/api/place", { text: `1;${x};105;0;0;1;0;ffffff;0;1;ffffff;0;1` });
  const turns = async (c) => (await me(c)).bonusTurns;
  env.db.exec("UPDATE users SET created_at = 1000 WHERE account_id = 2"); // Alice is an old account

  t("players cannot use the gift actions", (await ann.call("/api/admin", { action: "grant", turns: 5, target: { everyone: true } })).status === 403);
  t("first object uses the cooldown", (await put(ann, 100)).status === 200);
  t("second object has to wait", (await put(ann, 130)).status === 429);
  const g = await admin({ action: "grant", turns: 2, target: { names: ["alice"] } });
  t("turns are given by name", g.json?.count === 1 && (await turns(ann)) === 2 && (await turns(ben)) === 0, g.text);
  const p1 = await put(ann, 130);
  t("a bonus turn places during the cooldown", p1.status === 200 && p1.json.bonusTurns === 1, p1.text);
  await put(ann, 160);
  t("no turns left = wait again", (await put(ann, 190)).status === 429 && (await turns(ann)) === 0);
  await admin({ action: "grant", turns: 3, target: { everyone: true, before: 5000 } });
  t("a cut-off date leaves newer accounts out", (await turns(ann)) === 3 && (await turns(ben)) === 0);
  await admin({ action: "grant", turns: 1, target: { everyone: true } });
  t("turns add up", (await turns(ann)) === 4 && (await turns(ben)) === 1);
  await admin({ action: "revoke", target: { everyone: true } });
  t("turns can be taken back", (await turns(ann)) === 0 && (await turns(ben)) === 0);
  t("bad amounts are refused", (await admin({ action: "grant", turns: 0, target: { everyone: true } })).status === 400 && (await admin({ action: "grant", turns: 5, target: { names: [] } })).status === 400);

  await admin({ action: "groupTimer", target: { names: ["Alice", "Bob"] }, placeTimer: "40", deleteTimer: "50" });
  t("a group timer is set", (await me(ann)).placeTimer === 40 && (await me(ben)).deleteTimer === 50);
  await admin({ action: "groupTimer", target: { everyone: true }, placeTimer: "", deleteTimer: "" });
  t("and reset", (await me(ann)).placeTimer === null && (await me(ben)).deleteTimer === null);

  const ev = await admin({ action: "event", target: { everyone: true, before: 5000 }, placeTimer: "10", minutes: 30 });
  t("an event shortens the wait for old accounts only", ev.status === 200 && (await me(ann)).placeTimer === 10 && (await me(ben)).placeTimer === null, ev.text);
  const list = await admin({ action: "players" });
  t("the player list has turns and events", list.json.players.length === 3 && list.json.events.length === 1 && list.json.total === 3, list.text);
  await admin({ action: "eventStop", id: list.json.events[0].id });
  t("a stopped event ends", (await me(ann)).placeTimer === null);
  await admin({ action: "event", target: { names: ["Bob"] }, deleteTimer: "7", minutes: 5 });
  t("an event for chosen players", (await me(ben)).deleteTimer === 7 && (await me(ann)).deleteTimer === null);
  env.db.exec("UPDATE timer_events SET until = 1");
  t("the list drops ended events", (await admin({ action: "players" })).json.events.length === 0);

  const all = { everyone: true };
  const banned = (n) => env.db.prepare("SELECT p.banned b FROM users u JOIN profiles p ON p.account_id = u.account_id WHERE u.username = ?").get(n).b;
  const r = await admin({ action: "bulk", todo: "ban", target: all });
  t("banning everyone spares yourself and owners", r.status === 200 && r.json.count === 2 && banned("Owner") === 0 && banned("Alice") === 1 && banned("Bob") === 1, r.text);
  await admin({ action: "bulk", todo: "unban", target: all });
  t("and unban", banned("Bob") === 0);
  t("everyone cannot be made admin", (await admin({ action: "bulk", todo: "makeAdmin", target: all })).status === 400);
  t("bulk badge", (await admin({ action: "bulk", todo: "badge", badge: 2, target: all })).json.count === 3);
  t("bulk badge removed", (await admin({ action: "bulk", todo: "badge", badge: 0, target: { names: ["Bob"] } })).json.count === 1);
  t("bulk name colour", (await admin({ action: "bulk", todo: "color", color: "ff0000", target: all })).json.count === 3);
}

console.log("--- moderation, locked areas, backups, log ---");
{
  const env = await makeEnv({ LOGIN_LIMITER: { limit: async () => ({ success: true }) } });
  const boss = await client(worker, env), ann = await client(worker, env);
  await boss.login("Owner"); await ann.login("Alice");
  const admin = (b) => boss.call("/api/admin", b);
  const alice = { names: ["Alice"] };
  const put = (c, x) => c.call("/api/place", { text: `1;${x};105;0;0;1;0;ffffff;0;1;ffffff;0;1` });
  const count = () => env.db.prepare("SELECT COUNT(*) n FROM objects").get().n;
  await admin({ action: "groupTimer", target: alice, placeTimer: "0", deleteTimer: "" });

  await admin({ action: "bulk", todo: "ban", target: alice, minutes: 60, text: "spam" });
  const banned = await me(ann);
  t("a timed ban has a reason and an end", banned.banned && banned.banReason === "spam" && banned.banUntil > Date.now());
  env.db.exec("UPDATE mod_state SET ban_until = 1");
  t("and lifts itself", (await me(ann)).banned === false);

  await admin({ action: "bulk", todo: "warn", target: alice, text: "Be nice" });
  const w = (await me(ann)).warning;
  t("a warning reaches only that player", w?.text === "Be nice" && !(await me(boss)).warning);
  await ann.call("/api/warning-seen", { id: w.id });
  t("and stays closed", !(await me(ann)).warning);

  await put(boss, 10);
  await put(ann, 100); await put(ann, 130);
  const act = await admin({ action: "activity", username: "alice" });
  t("activity of a player", act.json.placed === 2 && act.json.recent.length === 2 && act.json.recent[0].x === 130, act.text);

  await admin({ action: "backup", name: "safe" });
  await admin({ action: "zoneAdd", name: "z", x1: 0, y1: 0, x2: 10, y2: 10 });
  t("players cannot build in a locked area", (await put(ann, 100)).status === 403 && (await put(ann, 900)).status === 200);
  await admin({ action: "groupTimer", target: { names: ["Owner"] }, placeTimer: "0", deleteTimer: "" });
  t("admins can", (await put(boss, 100)).status === 200);
  const zones = (await ann.call("/api/state")).json.zones;
  await admin({ action: "zoneRemove", id: zones[0].id });
  t("until it is removed", zones.length === 1 && (await put(ann, 100)).status === 200);

  const list = (await admin({ action: "backups" })).json.backups;
  const before = count();
  const r = await admin({ action: "restore", id: list[0].id });
  t("a backup is restored", r.status === 200 && count() === list[0].count && !!env.db.prepare("SELECT 1 FROM objects WHERE data LIKE '1;100;%'").get(), r.text);
  const after = (await admin({ action: "backups" })).json.backups;
  t("and what was there is kept", after.length === 2 && after[0].count === before);
  const log = (await admin({ action: "audit" })).json.log;
  t("admin actions are logged", log.some((l) => l.action === "ban" && l.detail.includes("Alice")) && log.some((l) => l.action === "restore") && !log.some((l) => l.action === "activity"));
  t("players cannot use the tools", (await ann.call("/api/admin", { action: "audit" })).status === 403);
}

console.log("--- chat, leaderboard, reports, planned events, moderators ---");
{
  const env = await makeEnv({ LOGIN_LIMITER: { limit: async () => ({ success: true }) } });
  const boss = await client(worker, env), ann = await client(worker, env), ben = await client(worker, env), guest = await client(worker, env);
  await boss.login("Owner"); await ann.login("Alice"); await ben.login("Bob");
  const admin = (b) => boss.call("/api/admin", b);
  const alice = { names: ["Alice"] };

  t("a player can chat", (await ann.call("/api/chat", { text: "hello" })).status === 200);
  t("not too fast", (await ann.call("/api/chat", { text: "again" })).status === 429);
  const list = await guest.call("/api/chat");
  t("everyone can read it", list.json.messages.length === 1 && list.json.messages[0].username === "Alice", list.text);
  t("guests cannot write", (await guest.call("/api/chat", { text: "x" })).status === 401);
  await admin({ action: "bulk", todo: "mute", target: alice });
  env.db.exec("UPDATE chat SET at = 0");
  t("a muted player cannot", (await ann.call("/api/chat", { text: "hi" })).status === 403);
  await admin({ action: "chatDelete", id: list.json.messages[0].id });
  t("a message can be removed", (await guest.call("/api/chat")).json.messages.length === 0);

  const key = (await ann.call("/api/place", { text: "1;100;105;0;0;1;0;ffffff;0;1;ffffff;0;1" })).json.key;
  const board = (await guest.call("/api/leaderboard?span=day")).json.top;
  t("leaderboard counts placements", board.length === 1 && board[0].username === "Alice" && board[0].n === 1);
  const info = (await guest.call("/api/placed?key=" + key)).json;
  t("block info has who, when and how many", info.username === "Alice" && info.at > 0 && info.blocks === 1);

  await ben.call("/api/report", { text: "look here", x: 100, y: 105 });
  const reports = (await admin({ action: "reports" })).json.reports;
  t("a report reaches staff", reports.length === 1 && reports[0].username === "Bob" && reports[0].x === 100);
  await admin({ action: "reportDone", id: reports[0].id });
  t("and can be closed", (await admin({ action: "reports" })).json.reports.length === 0);
  const stats = (await admin({ action: "stats" })).json;
  t("server numbers", stats.players === 3 && stats.objects === 1 && stats.bars.length === 24 && stats.bars[23] === 1, JSON.stringify(stats));
  t("top builders and who is online", stats.top[0]?.n === 1 && stats.onlineNames.length === stats.online, JSON.stringify(stats));
  const week = (await admin({ action: "stats", span: "week" })).json;
  t("numbers per day for a week", week.bars.length === 7 && week.bars[6] === 1, JSON.stringify(week.bars));

  t("players are not staff", (await ben.call("/api/admin", { action: "reports" })).status === 403);
  await admin({ action: "bulk", todo: "makeMod", target: { names: ["Bob"] } });
  t("a moderator is marked", (await me(ben)).moderator === true && !(await me(ben)).admin);
  t("can warn", (await ben.call("/api/admin", { action: "bulk", todo: "warn", target: alice, text: "hey" })).status === 200);
  t("cannot change settings", (await ben.call("/api/admin", { action: "set", key: "placeTimer", value: "1" })).status === 403);
  t("cannot give rights or turns", (await ben.call("/api/admin", { action: "bulk", todo: "makeAdmin", target: alice })).status === 403 && (await ben.call("/api/admin", { action: "grant", turns: 5, target: alice })).status === 403);
  t("cannot touch the owner", (await ben.call("/api/admin", { action: "bulk", todo: "ban", target: { names: ["Owner"] } })).status === 404);

  await admin({ action: "event", target: { everyone: true }, placeTimer: "10", minutes: 30, startAt: Date.now() + 3600000 });
  const st = (await ann.call("/api/state")).json;
  t("a planned event is announced but not active", st.event?.startsAt > Date.now() && st.me.placeTimer === null);
  env.db.exec(`UPDATE event_plans SET start_at = ${Date.now() - 86400000 - 60000}, daily = 1`);
  await admin({ action: "bulk", todo: "show", target: alice });
  await new Promise((r) => setTimeout(r, 3100)); // events are cached for 3 s
  t("a daily event runs again", (await me(ann)).placeTimer === 10);
  const plans = (await admin({ action: "players" })).json.plans;
  await admin({ action: "planStop", id: plans[0].id });
  t("and can be removed", plans.length === 1 && (await me(ann)).placeTimer === null);

  const add = () => {
    env.db.exec("INSERT INTO objects(chunk,data,account_id,username,placed_at) VALUES('0,0','',2,'Alice',1)");
    return { objId: env.db.prepare("SELECT MAX(id) id FROM objects").get().id, chunkId: "0,0" };
  };
  const turns = () => env.db.prepare("SELECT turns FROM bonus_turns WHERE account_id = 2").get()?.turns ?? 0;
  env.db.exec("INSERT INTO bonus_turns(account_id,turns) VALUES(2,3) ON CONFLICT(account_id) DO UPDATE SET turns = 3; UPDATE profiles SET last_deleted = 0, last_placed = 0 WHERE account_id = 2");
  t("more than the turns allow is refused", (await ann.call("/api/delete-batch", { items: [add(), add(), add(), add(), add()] })).status === 403 && turns() === 3);
  const gone = await ann.call("/api/delete-batch", { items: [add(), add(), add()] });
  t("extra deletes cost a bonus turn each", gone.status === 200 && gone.json.bonusTurns === 1 && turns() === 1, gone.text);
  const two = await ann.call("/api/place-batch", { texts: [obj, obj] });
  t("so do extra blocks", two.status === 200 && two.json.bonusTurns === 0 && turns() === 0, two.text);
  env.db.exec("UPDATE profiles SET last_deleted = 0, last_placed = 0 WHERE account_id = 2");
  t("without turns it is one at a time", (await ann.call("/api/place-batch", { texts: [obj, obj] })).status === 403 && (await ann.call("/api/delete-batch", { items: [add(), add()] })).status === 403);

  await admin({ action: "zoneAdd", name: "Art", rects: [[500, 0, 502, 1], [500, 1, 501, 3]] });
  let zs = (await ann.call("/api/state")).json.zones.filter((z) => z.name === "Art");
  t("a painted area is one group of rectangles", zs.length === 2 && zs.every((z) => (z.grp ?? z.id) === zs[0].id), JSON.stringify(zs));
  await admin({ action: "zoneRemove", id: zs[0].id });
  t("and is unlocked as a whole", !(await ann.call("/api/state")).json.zones.some((z) => z.name === "Art"));
  t("bad rectangles are refused", (await admin({ action: "zoneAdd", rects: [[5, 5, 1, 1]] })).status === 400);

  await ann.call("/api/report", { text: "bad art", target: "bob", rects: [[1, 2, 3, 4]] });
  const rep = (await admin({ action: "reports" })).json.reports[0];
  t("a report names the player and the area", rep.target === "Bob" && rep.rects[0].join() === "1,2,3,4" && rep.x === 30, JSON.stringify(rep));
  t("nobody reports themselves", (await ann.call("/api/report", { text: "x", target: "Alice" })).status === 400);

  env.db.exec("INSERT INTO objects(chunk,data,account_id,username,placed_at) VALUES('0,0','',2,'Alice'," + Date.now() + ")");
  const made = { key: env.db.prepare("SELECT MAX(id) id FROM objects").get().id };
  let who = (await ann.call(`/api/placed?key=${made.key}`)).json;
  t("a new block has its builder and no editor", who.username === "Alice" && who.editedBy === null, JSON.stringify(who));
  env.db.prepare("INSERT INTO obj_history(kind,key,chunk,data,account_id,username,at) VALUES('recolor',?,'0,0','',3,'Bob',?)").run(String(made.key), Date.now() + 1);
  who = (await ann.call(`/api/placed?key=${made.key}`)).json;
  t("then the last editor too", who.username === "Alice" && who.editedBy === "Bob", JSON.stringify(who));

  t("a planned message needs a future time", (await admin({ action: "noticePlan", text: "hi", at: Date.now() - 1000 })).status === 400);
  await admin({ action: "noticePlan", text: "later", at: Date.now() + 3600000, daily: true });
  t("it waits for its time", (await ann.call("/api/state")).json.message?.text !== "later");
  env.db.exec(`UPDATE notice_plans SET at = ${Date.now() - 1000}`);
  await new Promise((r) => setTimeout(r, 10100)); // the next due time is cached for 10 s
  t("then it is sent", (await ann.call("/api/state")).json.message?.text === "later");
  const notices = (await admin({ action: "notices" })).json.notices;
  t("a daily one moves to tomorrow", notices.length === 1 && notices[0].at > Date.now() + 80000000);
  await admin({ action: "noticeRemove", id: notices[0].id });
  t("and can be removed too", (await admin({ action: "notices" })).json.notices.length === 0);
  t("moderators cannot plan messages", (await ben.call("/api/admin", { action: "noticePlan", text: "x", at: Date.now() + 60000 })).status === 403);

  await admin({ action: "set", key: "maintenanceText", value: "Back soon" });
  await admin({ action: "set", key: "canEdit", value: "0" });
  const off = (await ann.call("/api/state")).json.editorState;
  t("maintenance notice reaches players", off.canEdit === false && off.notice === "Back soon", JSON.stringify(off));
  const refused = await ann.call("/api/place", { text: obj });
  t("and placing is refused with it", refused.status === 403 && refused.json.error === "Back soon", refused.text);
  await admin({ action: "set", key: "canEdit", value: "1" });
}

console.log(`\n${pass} passed, ${fail} failed`);

fs.rmSync(TMP, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
