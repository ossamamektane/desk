// Desk's worker (a free Cloudflare Worker): GitHub sync for every app, and Notes's AI voices.
// Cloudflare deploys this folder (worker/) by itself whenever it changes on GitHub (Workers Builds, see README.md):
// nothing is pasted into Cloudflare. Its one secret, GITHUB_TOKEN, is kept only in Cloudflare (Settings > Variables
// and Secrets), never in the code or on a device. Its address is its own (url.origin): nothing here names it.
// - Sync: /github/... is GitHub's API (api.github.com/...) with the token added. Only what the apps need, and only in
//   public repositories: their .json files on the "data" branch (read, save, and remove one with its sha: an app
//   that moved its file removes the old one), making that branch the first time, and the list of public repositories.
//   Desk's own data.json (it names the worker every device uses) can only be saved naming this worker, never removed.
//   An app's file (apps/ID/...) is saved only while that app is in the repository (apps/ID/ on its main branch), so a
//   device still running an older copy of a renamed or taken-out app can never bring its file back.
//   GET /token?repo=OWNER/NAME says if the token works: { token: "ok" | "missing" | "wrong" | "access" | "private" }.
// - AI voices: POST /tts { text, voice } turns text into speech with Microsoft's neural voices (Edge's Read Aloud).
//   Returns MP3; the X-Words header has each word's time, for following along.
// - Live: /live?repo=OWNER/NAME is a WebSocket every open Desk keeps. After a save through the worker (an app's, or
//   the AI's), each one connected for that repository gets { file } at once and syncs that app now, so a change on
//   one device shows on the others within a second or two, not at their next check. Only the file's name is sent.
// - AI: /ai is an MCP server for Claude, ChatGPT and the like: they read every app's things, add new ones and change
//   them (never delete), while Desk > Sync > AI is on; see "AI (MCP)" below.
// Any page may call it (CORS only limits browsers): it speaks, and saves only the apps' data files.
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Accept, If-None-Match", "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS", "Access-Control-Expose-Headers": "X-Words, X-Engine, ETag, X-RateLimit-Remaining, Date", "Access-Control-Max-Age": "86400" };

export default {
  async fetch(req, env, ctx) {
    // Any failure still answers with CORS, so the apps can show the reason.
    try { return await handle(req, env, ctx); }
    catch (e) { return new Response(JSON.stringify({ message: "Worker error: " + String(e && e.message || e) }), { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }); }
  },
};
async function handle(req, env, ctx) {
  {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    const url = new URL(req.url);
    // Opening the address in a browser: says if it's set up.
    if (url.pathname === "/" && req.method === "GET") return new Response("Desk's worker is running.\nAI voices: open " + url.origin + "/tts?text=Hello to hear one.\nGitHub token: " + (env.GITHUB_TOKEN ? "set." : "missing (Settings > Variables and Secrets > add Secret GITHUB_TOKEN)."), { headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8" } });
    if (url.pathname === "/token" && req.method === "GET") return token(url.searchParams.get("repo") || "", env);
    if (url.pathname.startsWith("/github/")) return github(req, url, env, ctx);
    if (url.pathname === "/live") return live(req, url, env);
    if (url.pathname === "/ai" || url.pathname === "/ai/") return mcp(req, env, ctx);
    if (url.pathname === "/tts" && (req.method === "POST" || req.method === "GET")) {
      try { return await tts(req.method === "POST" ? await req.json() : { text: url.searchParams.get("text") || "Hello.", voice: url.searchParams.get("voice") || undefined }, url.searchParams.has("debug")); }
      catch (e) { return new Response(JSON.stringify({ message: String(e && e.message || e) }), { status: 502, headers: { ...CORS, "Content-Type": "application/json" } }); }
    }
    return new Response('{"message":"Not allowed"}', { status: 404, headers: CORS });
  }
}

// ---------- Sync (GitHub) ----------
const DATA = "data", REPO = "[A-Za-z0-9-]+/[A-Za-z0-9._-]+", FILE = "/contents/(?:[A-Za-z0-9_-][A-Za-z0-9._-]*/)*[A-Za-z0-9_-][A-Za-z0-9._-]*\\.json";
// What the apps may ask: [method, path, check of the query or body]. The repository is the path's first group.
const GITHUB = [
  ["GET", new RegExp("^/repos/(" + REPO + ")" + FILE + "$"), (q) => q.get("ref") === DATA],
  ["PUT", new RegExp("^/repos/(" + REPO + ")" + FILE + "$"), (q, b) => b && b.branch === DATA],
  ["DELETE", new RegExp("^/repos/(" + REPO + ")" + FILE + "$"), (q, b) => b && b.branch === DATA && typeof b.sha === "string" && !!b.sha],
  ["GET", new RegExp("^/repos/(" + REPO + ")/branches/" + DATA + "$")],
  ["GET", new RegExp("^/repos/(" + REPO + ")$")],
  ["GET", new RegExp("^/repos/(" + REPO + ")/git/ref/heads/[A-Za-z0-9._/-]+$")],
  ["POST", new RegExp("^/repos/(" + REPO + ")/git/refs$"), (q, b) => b && b.ref === "refs/heads/" + DATA],
  ["GET", /^\/user\/repos$/],
];
const json = (o, status) => new Response(JSON.stringify(o), { status: status || 200, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const api = (method, path, env, body, extra) => fetch("https://api.github.com" + path, {
  method, body,
  headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + env.GITHUB_TOKEN, "User-Agent": "desk-worker", "X-GitHub-Api-Version": "2022-11-28", ...(body ? { "Content-Type": "application/json" } : {}), ...extra },
});
// Public or not, per repository (kept 10 minutes). null: GitHub didn't say (the request itself then answers why).
const seen = new Map();
async function isPublic(repo, env) {
  const k = repo.toLowerCase(), c = seen.get(k);
  if (c && Date.now() - c.at < 600000) return c.public;
  const r = await api("GET", "/repos/" + repo, env);
  if (r.status !== 200) return null;
  const pub = !(await r.json()).private; seen.set(k, { at: Date.now(), public: pub }); return pub;
}
async function github(req, url, env, ctx) {
  if (!env.GITHUB_TOKEN) return json({ message: "The worker has no GitHub token (secret GITHUB_TOKEN).", token: "missing" }, 401);
  const path = url.pathname.slice("/github".length), text = ["PUT", "POST", "DELETE"].includes(req.method) ? await req.text() : undefined;
  let body = null; try { body = text ? JSON.parse(text) : null; } catch (e) { return json({ message: "Not JSON" }, 400); }
  let repo = "";
  const rule = GITHUB.find(([m, re, check]) => { const x = m === req.method && re.exec(path); if (!x || (check && !check(url.searchParams, body))) return false; repo = x[1] || ""; return true; });
  if (!rule) return json({ message: "Not allowed" }, 403);
  // Desk's own file (data.json at the top) tells every device which worker to use: it may only name this one, so
  // nobody can point your devices somewhere else through it.
  const deskFile = /^\/repos\/[^/]+\/[^/]+\/contents\/data\.json$/.test(path);
  if (deskFile && req.method === "DELETE") return json({ message: "Desk's file can't be removed." }, 403);
  if (deskFile && req.method === "PUT") {
    let named = ""; try { named = new URL(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(body.content), (c) => c.charCodeAt(0)))).worker).origin; } catch (e) {}
    if (named !== url.origin) return json({ message: "Desk's file can only name this worker." }, 403);
  }
  if (repo && (await isPublic(repo, env)) === false) return json({ message: "The worker only syncs public repositories.", token: "private" }, 403);
  const app = req.method === "PUT" && /^\/repos\/[^/]+\/[^/]+\/contents\/apps\/([^/]+)\//.exec(path);
  if (app && (await inRepository(repo, app[1], env)) === false) return json({ message: "There's no app " + app[1] + " in the repository any more, so its data isn't saved. Open Desk again to get the newest version.", gone: true }, 410);
  const tag = req.headers.get("If-None-Match"), r = await api(req.method, path + url.search, env, text, tag ? { "If-None-Match": tag } : {});
  const out = new Headers({ ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" });
  for (const h of ["ETag", "X-RateLimit-Remaining"]) if (r.headers.get(h)) out.set(h, r.headers.get(h));
  if (r.status === 304) return new Response(null, { status: 304, headers: out });
  const file = /\/contents\/(.+)$/.exec(path);
  if (repo && file && (req.method === "PUT" || req.method === "DELETE") && (r.status === 200 || r.status === 201)) changed(repo, file[1], env, ctx);
  let reply = await r.text();
  // The list of repositories: public ones only (the names of private ones stay private).
  if (!repo && r.status === 200) try { reply = JSON.stringify(JSON.parse(reply).filter((x) => x && !x.private)); } catch (e) {}
  return new Response(reply, { status: r.status, headers: out });
}
// Is apps/ID/ on the repository's main branch? null: GitHub didn't say (then the save goes ahead as usual).
async function inRepository(repo, id, env) {
  const r = await api("GET", "/repos/" + repo + "/contents/apps/" + id, env);
  return r.status === 200 ? true : r.status === 404 ? false : null;
}
async function token(repo, env) {
  if (!env.GITHUB_TOKEN) return json({ token: "missing" });
  if (!new RegExp("^" + REPO + "$").test(repo)) return json({ token: "access" });
  const r = await api("GET", "/repos/" + repo, env);
  if (r.status === 200) return json({ token: (await r.json()).private ? "private" : "ok" });
  return json({ token: r.status === 401 ? "wrong" : r.status === 403 || r.status === 404 ? "access" : "server" });
}

// ---------- Live ----------
// One Durable Object per repository (Live, below) holds the open Desks' WebSockets and passes a save on to all of them.
// Without its binding (LIVE, wrangler.jsonc) everything else works as before: devices see changes at their next check.
function changed(repo, file, env, ctx) {
  if (!env.LIVE) return Promise.resolve();
  const p = env.LIVE.get(env.LIVE.idFromName(repo.toLowerCase())).fetch("https://live/changed", { method: "POST", body: JSON.stringify({ file }) }).catch(() => {});
  if (ctx && ctx.waitUntil) ctx.waitUntil(p);
  return p;
}
async function live(req, url, env) {
  const repo = url.searchParams.get("repo") || "";
  if (!new RegExp("^" + REPO + "$").test(repo)) return json({ message: "Not allowed" }, 403);
  if (req.headers.get("Upgrade") !== "websocket") return json({ message: "Live is a WebSocket." }, 426);
  if (!env.LIVE) return json({ message: "Live isn't set up." }, 501);
  if (env.GITHUB_TOKEN && (await isPublic(repo, env)) === false) return json({ message: "The worker only syncs public repositories.", token: "private" }, 403);
  return env.LIVE.get(env.LIVE.idFromName(repo.toLowerCase())).fetch(req);
}
// Hibernating WebSockets: Cloudflare keeps them open (and answers each device's "ping" with "pong") without running
// anything, so a day of open Desks costs nothing; it wakes only to pass a save on.
export class Live {
  constructor(ctx) { this.ctx = ctx; try { ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong")); } catch (e) {} }
  async fetch(req) {
    if (new URL(req.url).pathname === "/changed") { const m = await req.text(); for (const ws of this.ctx.getWebSockets()) try { ws.send(m); } catch (e) {} return new Response("ok"); }
    const pair = new WebSocketPair(); this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  webSocketMessage() {}
  webSocketClose(ws, code) { try { ws.close(code === 1005 ? 1000 : code, "Closed"); } catch (e) {} }
}

// ---------- AI (MCP) ----------
// /ai: MCP over HTTP (JSON answers, no sessions, no sign-in, like the rest of the worker: see README.md, Security;
// the owner chose a short link over a secret one). It works while Desk's data.json says "ai": { "on": true }
// (Desk > Sync > AI, synced to every device), in the repository it finds by itself: the public one the token can
// save to, named desk (else one with a site). Kept a minute, so turning it off stops it within a minute.
// Notes has its own tools: they edit apps/notes/data.json in Notes's own format, as another device would (newer
// updatedAt, reading position back to the start), so every device merges it like any edit; imported texts are read only.
// Every other app says in apps/ID/ai.json (on main) what its things are and which fields may be set, how (type, enum,
// min...), and what a new one starts as; read_items, add_items and change_items follow it, for any app that has one.
// A change is stamped newer (modifiedAt), so every device merges it like an edit of its own; nothing is deleted.
const NOTES = "apps/notes/data.json", VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
let aiRepo = null;
const TOOLS = [
  { name: "list_notes", description: "List the notes and texts in Desk's Notes app: id, title, kind, last change, words. Optional query filters by title or text.", inputSchema: { type: "object", properties: { query: { type: "string" } } } },
  { name: "read_note", description: "Read one note or text (its title and plain text).", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "add_to_note", description: "Add text at the end of a note (new lines after what's there).", inputSchema: { type: "object", properties: { id: { type: "string" }, text: { type: "string" } }, required: ["id", "text"] } },
  { name: "change_in_note", description: "Replace one exact part of a note's text (it must appear exactly once, on one line) with new text.", inputSchema: { type: "object", properties: { id: { type: "string" }, find: { type: "string" }, replace: { type: "string" } }, required: ["id", "find", "replace"] } },
  { name: "rename_note", description: "Change a note's title.", inputSchema: { type: "object", properties: { id: { type: "string" }, title: { type: "string" } }, required: ["id", "title"] } },
  { name: "create_note", description: "Make a new note with a title and text.", inputSchema: { type: "object", properties: { title: { type: "string" }, text: { type: "string" } }, required: ["title"] } },
  { name: "list_apps", description: "Desk's other apps (Routine, Aims, Belongings, Shops...): what each holds, its settings (like its currency) and the fields of its things, with what each may be set to.", inputSchema: { type: "object", properties: {} } },
  { name: "read_items", description: "Read one app's things (id and fields, as JSON lines). Optional query filters by text.", inputSchema: { type: "object", properties: { app: { type: "string" }, query: { type: "string" } }, required: ["app"] } },
  { name: "add_items", description: "Add things to one app: each an object of its fields (list_apps).", inputSchema: { type: "object", properties: { app: { type: "string" }, items: { type: "array", items: { type: "object" } } }, required: ["app", "items"] } },
  { name: "change_items", description: "Change things in one app: each { id, set: { field: value } }. Only the fields given change.", inputSchema: { type: "object", properties: { app: { type: "string" }, changes: { type: "array", items: { type: "object", properties: { id: { type: "string" }, set: { type: "object" } }, required: ["id", "set"] } } }, required: ["app", "changes"] } },
];
const utf8b64 = (t) => { const u = new TextEncoder().encode(t); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
const b64utf8 = (t) => new TextDecoder().decode(Uint8Array.from(atob(String(t || "").replace(/\s/g, "")), (c) => c.charCodeAt(0)));
const escHTML = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
async function readFile(repo, path, env) {
  const r = await api("GET", "/repos/" + repo + "/contents/" + path + "?ref=" + DATA, env);
  if (r.status === 404) return null;
  if (r.status !== 200) throw new Error("GitHub said " + r.status);
  const j = await r.json();
  if (j.content || !j.size) return { sha: j.sha, data: JSON.parse(b64utf8(j.content)) };
  // Over 1 MB GitHub leaves content out: the file itself, as it is.
  const raw = await api("GET", "/repos/" + repo + "/contents/" + path + "?ref=" + DATA, env, undefined, { Accept: "application/vnd.github.raw" });
  if (raw.status !== 200) throw new Error("GitHub said " + raw.status);
  return { sha: j.sha, data: JSON.parse(await raw.text()) };
}
// The repository whose Desk file has AI on (null: none).
async function deskRepo(env) {
  if (aiRepo && Date.now() - aiRepo.at < 60000) return aiRepo.repo;
  const r = await api("GET", "/user/repos?per_page=100", env); if (r.status !== 200) throw new Error("GitHub said " + r.status);
  const rank = (x) => (String(x.name).toLowerCase() === "desk" ? 0 : x.has_pages ? 1 : 2);
  const list = (await r.json()).filter((x) => x && !x.private && x.permissions && x.permissions.push).sort((a, b) => rank(a) - rank(b));
  let repo = null;
  for (const x of list.slice(0, 5)) {
    const f = await readFile(x.full_name, "data.json", env).catch(() => null);
    if (f && f.data && f.data.ai && f.data.ai.on === true) { repo = x.full_name; break; }
  }
  aiRepo = { at: Date.now(), repo }; return repo;
}
// The apps with an ai.json on main: { id: { name, spec } }, kept a minute.
let aiSpecs = null;
async function appSpecs(repo, env) {
  if (aiSpecs && aiSpecs.repo === repo && Date.now() - aiSpecs.at < 60000) return aiSpecs.apps;
  const r = await api("GET", "/repos/" + repo + "/contents/apps", env); if (r.status !== 200) throw new Error("GitHub said " + r.status);
  const apps = {};
  for (const d of (await r.json()).filter((x) => x && x.type === "dir")) {
    const f = await api("GET", "/repos/" + repo + "/contents/apps/" + d.name + "/ai.json", env);
    if (f.status !== 200) continue;
    try { apps[d.name] = { name: d.name.charAt(0).toUpperCase() + d.name.slice(1), spec: JSON.parse(b64utf8((await f.json()).content)) }; } catch (e) {}
  }
  aiSpecs = { repo, at: Date.now(), apps }; return apps;
}
// "$now" and "$today" in an ai.json: the time and the day (UTC) of the change.
const fill = (v, now) => v === "$now" ? now : v === "$today" ? day(now) : Array.isArray(v) ? v.map((x) => fill(x, now)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, now)])) : v;
// A value as its field says (type, enum, min, max, null; an object's own fields; a list's items), or why not.
function checked(def, v, path) {
  const no = (why) => { throw new Error(path + " " + why + "."); };
  if (v === null) return def.null ? null : no("can't be empty");
  if (def.enum) return def.enum.includes(v) ? v : no("is one of " + def.enum.join(", "));
  const t = def.type;
  if (t === "string") return typeof v === "string" ? v.slice(0, 5000) : no("is text");
  if (t === "boolean") return typeof v === "boolean" ? v : no("is true or false");
  if (t === "number" || t === "integer") {
    if (typeof v !== "number" || !Number.isFinite(v) || (t === "integer" && !Number.isInteger(v))) no(t === "integer" ? "is a whole number" : "is a number");
    if (def.min != null && v < def.min) no("is at least " + def.min); if (def.max != null && v > def.max) no("is at most " + def.max); return v;
  }
  if (t === "day") return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) ? v : no("is a day, YYYY-MM-DD");
  if (t === "url") { let u = null; try { u = new URL(String(v).trim()); } catch (e) {} return u && /^https?:$/.test(u.protocol) && u.hostname && !u.username && !u.password ? u.href.replace(/\/$/, "") : no("is an address, https://..."); }
  if (t === "list") return Array.isArray(v) ? v.map((x, i) => checked(def.of, x, path + "[" + i + "]")) : no("is a list");
  if (t === "object") {
    if (!v || typeof v !== "object" || Array.isArray(v)) no("is an object");
    const out = {}; for (const [k, x] of Object.entries(v)) { if (!def.fields[k]) no("has no " + k + " (it has " + Object.keys(def.fields).join(", ") + ")"); out[k] = checked(def.fields[k], x, path + "." + k); }
    return out;
  }
  return no("can't be set");
}
// Sets the given fields on a thing (an object field: only the parts given), with what each sets along with it.
function setFields(item, set, spec, now) {
  if (!set || typeof set !== "object" || Array.isArray(set)) throw new Error("set is an object of fields.");
  for (const [k, v] of Object.entries(set)) {
    const def = spec.fields[k]; if (!def) throw new Error("There's no " + k + " to set (list_apps shows the fields).");
    const val = checked(def, v, k);
    item[k] = def.type === "object" && item[k] && typeof item[k] === "object" ? { ...item[k], ...val } : val;
    if (def.set && !(def.type === "boolean" && !val)) Object.assign(item, fill(def.set, now));
  }
}
// Reads an app's file, lets edit change it (returns what to say), and saves it with its sha; someone saved in
// between: again (up to 3 times).
async function saveFile(repo, path, env, what, message, edit) {
  for (let tries = 0; ; tries++) {
    const f = await readFile(repo, path, env); if (!f) throw new Error(what + " has no file yet: open " + what + " once with sync on.");
    const said = edit(f.data);
    const r = await api("PUT", "/repos/" + repo + "/contents/" + path, env, JSON.stringify({ message: "AI: " + message, branch: DATA, sha: f.sha, content: utf8b64(JSON.stringify(f.data, null, 1) + "\n") }));
    if (r.status === 200 || r.status === 201) { await changed(repo, path, env); return said + " Every open device shows it at once; the others when they open."; }
    if ((r.status !== 409 && r.status !== 422) || tries >= 2) throw new Error("Couldn't save (GitHub said " + r.status + ").");
  }
}
const short = (v) => Array.isArray(v) && v.length > 60 ? v.slice(-60) : v; // a long history: its last 60
async function useApp(name, a, repo, env) {
  const apps = await appSpecs(repo, env);
  if (name === "list_apps") {
    const out = ["Notes: notes and texts (list_notes, read_note, add_to_note, change_in_note, rename_note, create_note)."];
    for (const [id, x] of Object.entries(apps)) {
      const f = await readFile(repo, "apps/" + id + "/data.json", env).catch(() => null), s = x.spec;
      const n = f ? (f.data.items || []).filter((i) => i && !i.deletedAt && !skipped(i, s)).length : 0;
      const fields = Object.entries(s.fields).map(([k, d]) => "  " + k + ": " + describe(d)).join("\n");
      out.push(x.name + " (app: " + id + ", " + n + " things): " + s.about + (f && f.data.settings ? "\nSettings: " + JSON.stringify(f.data.settings) : "") + "\nFields:\n" + fields + (s.read && s.read.length ? "\nAlso shown (not set here): " + s.read.join(", ") : ""));
    }
    return out.join("\n\n");
  }
  const id = String(a.app || "").toLowerCase(), x = apps[id];
  if (!x) throw new Error("No app " + a.app + " (" + Object.keys(apps).join(", ") + "; notes have their own tools).");
  const s = x.spec, path = "apps/" + id + "/data.json";
  if (name === "read_items") {
    const f = await readFile(repo, path, env); if (!f) return x.name + " has nothing yet.";
    const q = String(a.query || "").toLowerCase(), keys = ["id", ...Object.keys(s.fields), ...(s.read || [])];
    const rows = (f.data.items || []).filter((i) => i && !i.deletedAt && !skipped(i, s)).map((i) => JSON.stringify(Object.fromEntries(keys.filter((k) => i[k] !== undefined).map((k) => [k, short(i[k])]))));
    const hit = rows.filter((r) => !q || r.toLowerCase().includes(q));
    return hit.length ? hit.join("\n") : "Nothing" + (q ? " matches." : " yet.");
  }
  return saveFile(repo, path, env, x.name, name.replace(/_/g, " ") + " in " + x.name, (file) => {
    const items = file.items = Array.isArray(file.items) ? file.items : [];
    let now = Math.max(Date.now(), ...items.map((i) => (i && i.modifiedAt) || 0)) + 1;
    if (name === "add_items") {
      if (!Array.isArray(a.items) || !a.items.length || a.items.length > 50) throw new Error("items is a list of 1 to 50 things.");
      const made = a.items.map((given) => {
        const item = { id: crypto.randomUUID(), [s.name]: "", ...fill(s.new || {}, now) };
        setFields(item, given, s, now);
        if (!String(item[s.name]).trim()) throw new Error("Each needs its " + s.name + ".");
        for (const [k, d] of Object.entries(s.fields)) if (item[k] === undefined && !d.null && d.type !== "boolean") throw new Error(item[s.name] + " needs its " + k + ".");
        item.modifiedAt = now++; return item;
      });
      items.push(...made); return "Added " + made.map((i) => i[s.name] + " (" + i.id + ")").join(", ") + ".";
    }
    if (!Array.isArray(a.changes) || !a.changes.length || a.changes.length > 100) throw new Error("changes is a list of 1 to 100 { id, set }.");
    const done = a.changes.map((c) => {
      const item = items.find((i) => i && i.id === (c && c.id) && !i.deletedAt && !skipped(i, s)); if (!item) throw new Error("No " + c.id + " in " + x.name + ".");
      setFields(item, c.set, s, now); item.modifiedAt = now++; return item[s.name];
    });
    return "Changed " + done.join(", ") + ".";
  });
}
const skipped = (i, s) => !!s.skip && Object.entries(s.skip).every(([k, v]) => i[k] === v);
const describe = (d) => (d.enum ? "one of " + d.enum.join(", ") : d.type === "list" ? "list of " + describe(d.of) : d.type === "object" ? "object { " + Object.entries(d.fields).map(([k, x]) => k + ": " + describe(x)).join("; ") + " }" : d.type + (d.min != null ? " ≥ " + d.min : "") + (d.max != null ? " ≤ " + d.max : "")) + (d.null ? " or null" : "") + (d.about ? " (" + d.about + ")" : "");
async function mcp(req, env, ctx) {
  if (req.method !== "POST") return new Response("Desk's apps for AI. Add this address as a custom connector in Claude or ChatGPT.\n", { status: 405, headers: { ...CORS, Allow: "POST", "Content-Type": "text/plain; charset=utf-8" } });
  if (!env.GITHUB_TOKEN) return json({ jsonrpc: "2.0", id: null, error: { code: -32000, message: "The worker has no GitHub token (secret GITHUB_TOKEN)." } }, 500);
  const repo = await deskRepo(env);
  if (!repo) return json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "AI is off (Desk > Sync > AI)." } }, 404);
  let body; try { body = await req.json(); } catch (e) { return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Not JSON" } }, 400); }
  const answers = [];
  for (const msg of Array.isArray(body) ? body : [body]) {
    if (!msg || msg.id === undefined || msg.id === null) continue; // notifications: nothing to answer
    try { answers.push({ jsonrpc: "2.0", id: msg.id, result: await rpc(msg.method, msg.params || {}, repo, env) }); }
    catch (e) { answers.push({ jsonrpc: "2.0", id: msg.id, error: { code: e.code || -32603, message: String(e && e.message || e) } }); }
  }
  if (!answers.length) return new Response(null, { status: 202, headers: CORS });
  return json(Array.isArray(body) ? answers : answers[0]);
}
// The app tools name the apps that have an ai.json now ("Routine (Tasks and bills that repeat...)"), and app is one of
// their ids, so an AI sees what it can edit without guessing; a new app shows up by itself.
const appsLine = (apps) => Object.values(apps).map((x) => x.name).join(", ") || "the other apps";
function toolsFor(apps) {
  const ids = Object.keys(apps), said = Object.values(apps).map((x) => x.name + " (" + String(x.spec.about || "").split(/[.;(]/)[0].trim() + ")").join(", ");
  return TOOLS.map((t) => {
    if (!/_apps|_items/.test(t.name) || !ids.length) return t;
    const u = JSON.parse(JSON.stringify(t));
    if (t.name === "list_apps") u.description = "Desk's apps besides Notes: " + said + ". What each holds, its settings (like its currency) and the fields of its things, with what each may be set to.";
    else { u.description += " Apps: " + appsLine(apps) + "."; u.inputSchema.properties.app = { type: "string", enum: ids }; }
    return u;
  });
}
async function rpc(method, p, repo, env) {
  if (method === "initialize") return { protocolVersion: VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: "Desk", version: "2" },
    instructions: "Desk's apps: Notes (its own tools) and " + appsLine(await appSpecs(repo, env).catch(() => ({}))) + " (list_apps first: what each holds and its fields; then read_items, add_items, change_items). Read before concluding or changing anything. Nothing can be deleted. Every device shows changes once it syncs." };
  if (method === "ping") return {};
  if (method === "tools/list") return { tools: toolsFor(await appSpecs(repo, env).catch(() => ({}))) };
  if (method === "tools/call") {
    const tool = TOOLS.find((t) => t.name === p.name); if (!tool) throw Object.assign(new Error("No tool " + p.name), { code: -32602 });
    try { return { content: [{ type: "text", text: await use(p.name, p.arguments || {}, repo, env) }] }; }
    catch (e) { return { content: [{ type: "text", text: String(e && e.message || e) }], isError: true }; }
  }
  throw Object.assign(new Error("No method " + method), { code: -32601 });
}
const words = (t) => (String(t || "").match(/\S+/g) || []).length;
// The day in Casablanca, like the apps (time.js).
const day = (ms) => ms ? new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Casablanca" }).format(ms) : "";
async function use(name, a, repo, env) {
  if (!/_note/.test(name)) return useApp(name, a, repo, env);
  const str = (v, what) => { if (typeof v !== "string") throw new Error(what + " is needed."); return v; };
  if (name === "list_notes" || name === "read_note") {
    const f = await readFile(repo, NOTES, env), docs = ((f && f.data.docs) || []).filter((d) => d && d.id && !d.deletedAt && typeof d.text === "string");
    if (name === "read_note") { const d = docs.find((x) => x.id === str(a.id, "id")); if (!d) throw new Error("No note " + a.id + "."); return "Title: " + (d.title || "Untitled") + "\n\n" + d.text; }
    const q = String(a.query || "").toLowerCase(), hit = docs.filter((d) => !q || (d.title || "").toLowerCase().includes(q) || d.text.toLowerCase().includes(q));
    return hit.length ? hit.sort((x, y) => (y.updatedAt || 0) - (x.updatedAt || 0)).map((d) => d.id + " · " + (d.title || "Untitled") + " · " + (d.isNote ? "note" : "text, read only") + (d.folder ? " · in " + d.folder : "") + " · " + day(d.updatedAt) + " · " + words(d.text) + " words").join("\n") : "No notes" + (q ? " match." : " yet.");
  }
  return saveFile(repo, NOTES, env, "Notes", name.replace(/_/g, " "), (file) => {
    const docs = file.docs = Array.isArray(file.docs) ? file.docs : [], now = Date.now();
    let said;
    if (name === "create_note") {
      const title = str(a.title, "title").trim() || "Untitled", text = String(a.text || "");
      const id = now.toString(36) + Math.random().toString(36).slice(2, 8);
      docs.push({ id, title, text, isNote: true, pos: { s: 0, c: 0 }, posAt: now, openedAt: now, createdAt: now, updatedAt: now });
      said = "Made note " + id + " (" + title + ").";
    } else {
      const d = docs.find((x) => x && x.id === str(a.id, "id") && !x.deletedAt);
      if (!d) throw new Error("No note " + a.id + ".");
      if (!d.isNote) throw new Error("That's an imported text: only notes can be changed.");
      const rich = typeof d.html === "string";
      if (name === "rename_note") { d.title = str(a.title, "title").trim() || "Untitled"; said = "Renamed to " + d.title + "."; }
      else if (name === "add_to_note") {
        const add = str(a.text, "text").replace(/\r\n?/g, "\n").replace(/^\n+|\n+$/g, ""); if (!add) throw new Error("Nothing to add.");
        d.text = d.text.replace(/\n+$/, "") ? d.text.replace(/\n+$/, "") + "\n" + add : add;
        if (rich) d.html += add.split("\n").map((l) => l ? "<p>" + escHTML(l) + "</p>" : "<p><br></p>").join("");
        said = "Added " + words(add) + " words at the end.";
      } else {
        const find = str(a.find, "find"), put = str(a.replace, "replace");
        if (!find || /\n/.test(find) || /\n/.test(put)) throw new Error("find and replace are one line each (change one line at a time; add_to_note adds lines).");
        const times = d.text.split(find).length - 1;
        if (times !== 1) throw new Error(times ? "That part is there " + times + " times: give more of it, so it's there once." : "That part isn't in the note (read_note shows its text).");
        if (rich) {
          const inHTML = d.html.split(escHTML(find)).length - 1;
          if (inHTML !== 1) throw new Error("That part has formatting inside (bold, a link...): change a smaller part.");
          d.html = d.html.replace(escHTML(find), () => escHTML(put));
        }
        d.text = d.text.replace(find, () => put);
        said = "Changed.";
      }
      d.updatedAt = Math.max(now, (d.updatedAt || 0) + 1); d.openedAt = now; d.pos = { s: 0, c: 0 }; d.posAt = d.updatedAt;
    }
    return said;
  });
}

// ---------- AI voices ----------
const TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4", EDGE = "143.0.3650.75";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" + EDGE.split(".")[0] + ".0.0.0 Safari/537.36 Edg/" + EDGE;
const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
const xml = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
// The rolling key Edge sends (changes every 5 minutes).
async function gec() {
  let ticks = Math.floor(Date.now() / 1000 + skew) + 11644473600;
  ticks -= ticks % 300;
  const s = BigInt(ticks) * 10000000n + TOKEN;
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}
// Two ways in, tried in order: Edge's Read Aloud (gives word times) and the Translator app's (no word times:
// Notes then spreads the words over the audio). /tts?text=Hello&debug shows what each one answered.
async function tts(body, debug) {
  const text = String(body.text || "").slice(0, 3000), voice = /^[a-z]{2,3}-[A-Z]{2}-[A-Za-z]+Neural$/.test(body.voice || "") ? body.voice : "en-US-AvaMultilingualNeural";
  if (!text.trim()) throw new Error("No text");
  const tried = [];
  for (const [name, f] of [["edge", edgeTTS], ["translator", translatorWS], ["translator-plain", translatorTTS]]) {
    try { const r = await f(text, voice); if (debug) tried.push(name + ": OK, " + r.audio.length + " bytes, " + r.words.length + " word times"); else return audioResponse(r, name); }
    catch (e) { tried.push(name + ": " + (e && e.message || e)); }
  }
  if (debug) return new Response(tried.join("\n"), { headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8" } });
  throw new Error("AI voice refused (" + tried.join("; ") + ")");
}
const audioResponse = (r, name) => new Response(r.audio, { headers: { ...CORS, "Content-Type": "audio/mpeg", "X-Words": encodeURIComponent(JSON.stringify(r.words)), "X-Engine": name } });
let skew = 0;
async function edgeTTS(text, voice, again) {
  const url = "https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=" + TOKEN + "&Sec-MS-GEC=" + await gec() + "&Sec-MS-GEC-Version=1-" + EDGE + "&ConnectionId=" + hex(16);
  const res = await fetch(url, { headers: { Upgrade: "websocket", Pragma: "no-cache", "Cache-Control": "no-cache", Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold", "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9", Cookie: "muid=" + hex(16).toUpperCase() + ";" } });
  const ws = res.webSocket;
  if (!ws) {
    // Clock off: use the server's time and try once more.
    const d = Date.parse(res.headers.get("Date") || "");
    if (res.status === 403 && !again && d) { skew = d / 1000 - Date.now() / 1000; return edgeTTS(text, voice, true); }
    throw new Error("refused (" + res.status + ")");
  }
  return talk(ws, text, voice);
}
// Speech over a WebSocket (same messages for both ways in): MP3 pieces plus word times.
async function talk(ws, text, voice, speech) {
  ws.accept();
  const when = new Date().toString();
  const audio = [], words = []; let closed = "";
  const done = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Voice service timed out")), 25000);
    ws.addEventListener("message", (ev) => {
      if (typeof ev.data === "string") {
        if (/Path:\s*turn\.end/i.test(ev.data)) { clearTimeout(timer); resolve(); }
        else if (/Path:\s*audio\.metadata/i.test(ev.data)) {
          try { const j = JSON.parse(ev.data.slice(ev.data.indexOf("\r\n\r\n") + 4)); for (const m of j.Metadata || []) if (m.Type === "WordBoundary") words.push([Math.round(m.Data.Offset / 10000), m.Data.text.Text]); } catch (e) {}
        }
      } else {
        const b = new Uint8Array(ev.data), n = (b[0] << 8) | b[1];
        const head = new TextDecoder().decode(b.subarray(2, 2 + n));
        if (/Path:\s*audio/i.test(head)) audio.push(b.subarray(2 + n));
      }
    });
    ws.addEventListener("close", (ev) => { clearTimeout(timer); closed = (ev.code || "") + " " + (ev.reason || ""); resolve(); });
    ws.addEventListener("error", () => { clearTimeout(timer); reject(new Error("Voice service error")); });
  });
  if (speech) {
    // The Speech service's own messages (what Microsoft's Speech SDK sends).
    const rid = hex(16), ts = new Date().toISOString(), lang = voice.split("-").slice(0, 2).join("-");
    const msg = (path, type, body) => "Path: " + path + "\r\nX-RequestId: " + rid + "\r\nX-Timestamp: " + ts + "\r\nContent-Type: " + type + "\r\n\r\n" + body;
    ws.send(msg("speech.config", "application/json", JSON.stringify({ context: { system: { name: "SpeechSDK", version: "1.34.0", build: "JavaScript", lang: "JavaScript" }, os: { platform: "Browser/Linux x86_64", name: "Mozilla", version: "5.0" } } })));
    ws.send(msg("synthesis.context", "application/json", JSON.stringify({ synthesis: { audio: { metadataOptions: { bookmarkEnabled: false, punctuationBoundaryEnabled: false, sentenceBoundaryEnabled: false, sessionEndEnabled: true, visemeEnabled: false, wordBoundaryEnabled: true }, outputFormat: "audio-24khz-48kbitrate-mono-mp3" }, language: { autoDetection: false } } })));
    ws.send(msg("ssml", "application/ssml+xml", "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='" + lang + "'><voice name='" + voice + "'>" + xml(text) + "</voice></speak>"));
  } else {
    ws.send("X-Timestamp:" + when + "\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n" +
      '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"true"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n');
    ws.send("X-RequestId:" + hex(16) + "\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:" + when + "Z\r\nPath:ssml\r\n\r\n" +
      "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='" + voice.split("-").slice(0, 2).join("-") + "'><voice name='" + voice + "'><prosody pitch='+0Hz' rate='+0%' volume='+0%'>" + xml(text) + "</prosody></voice></speak>");
  }
  await done;
  try { ws.close(); } catch (e) {}
  if (!audio.length) throw new Error("no audio came back" + (closed.trim() ? " (closed " + closed.trim() + ")" : ""));
  const size = audio.reduce((a, b) => a + b.length, 0), out = new Uint8Array(size);
  let at = 0; for (const a of audio) { out.set(a, at); at += a.length; }
  return { audio: out, words };
}

// The Microsoft Translator app's way in: a signed request gets a 10-minute key, then plain HTTPS.
const SIGN_KEY = "oik6PdDdMnOXemTbwvMn9de/h9lFnfBaCWbGMMZqqoSaQaqUOqjVGm5NqsmjcBI1x+sS9ugjB55HEJWRiFXYFw==";
let ep = null;
const b64 = (u8) => btoa(String.fromCharCode(...u8));
async function sign(u) {
  const date = new Date().toUTCString().replace(/GMT/, "").trim().toLowerCase() + " gmt", id = hex(16);
  const msg = ("MSTranslatorAndroidApp" + encodeURIComponent(u.split("://")[1]) + date + id).toLowerCase();
  const key = await crypto.subtle.importKey("raw", Uint8Array.from(atob(SIGN_KEY), (c) => c.charCodeAt(0)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg)));
  return "MSTranslatorAndroidApp::" + b64(sig) + "::" + date + "::" + id;
}
async function endpoint() {
  if (ep && ep.until > Date.now()) return ep;
  const u = "https://dev.microsofttranslator.com/apps/endpoint?api-version=1.0";
  const r = await fetch(u, { method: "POST", headers: { "Accept-Language": "en-US", "X-ClientVersion": "4.0.530a 5fe1dc6c", "X-UserId": "0f04d16a175c411e", "X-HomeGeographicRegion": "en-US", "X-ClientTraceId": crypto.randomUUID(), "X-MT-Signature": await sign(u), "User-Agent": "okhttp/4.5.0", "Content-Type": "application/json; charset=utf-8" }, body: "" });
  if (!r.ok) throw new Error("key refused (" + r.status + ")");
  const j = await r.json();
  if (!j.r || !j.t) throw new Error("no key came back");
  ep = { r: j.r, t: j.t, until: Date.now() + 8 * 60000 };
  return ep;
}
// Same key, the WebSocket way: gives word times too.
async function translatorWS(text, voice) {
  const e = await endpoint();
  let res;
  for (const auth of ["Bearer " + e.t, e.t]) {
    res = await fetch("https://" + e.r + ".tts.speech.microsoft.com/cognitiveservices/websocket/v1?X-ConnectionId=" + hex(16), { headers: { Upgrade: "websocket", Authorization: auth, "User-Agent": "okhttp/4.5.0" } });
    if (res.webSocket) return talk(res.webSocket, text, voice, true);
    if (res.status !== 401) break;
  }
  throw new Error("refused (" + res.status + ")");
}
// No word times this way, so each sentence is spoken on its own (4 at a time) and the MP3s are joined:
// every sentence then starts at its exact time (from its length: 48 kbit/s = 6 bytes a millisecond),
// and only the words inside a sentence are spread by their length.
async function translatorTTS(text, voice) {
  const parts = text.match(/[^.!?…\n]+(?:[.!?…]+["'”’)\]]*)?\s*|\n+/g) || [text];
  const out = new Array(parts.length), todo = parts.map((x, i) => i);
  const run = async () => { while (todo.length) { const i = todo.shift(); out[i] = /[\p{L}\p{N}]/u.test(parts[i]) ? await plainTTS(parts[i], voice) : new Uint8Array(0); } };
  await Promise.all([run(), run(), run(), run()]);
  const words = []; let ms = 0, at = 0;
  parts.forEach((part, i) => {
    const len = out[i].length / 6, re = /\S+/g, ws = []; let m, total = 0;
    while ((m = re.exec(part))) { ws.push([total, m[0]]); total += m[0].replace(/[^\p{L}\p{N}]/gu, "").length + 1 + (/[,;:]$/.test(m[0]) ? 3 : 0); }
    const lead = Math.min(120, len * 0.05), body = Math.max(0, len - lead - Math.min(250, len * 0.12));
    for (const [w0, w] of ws) words.push([Math.round(ms + lead + (total ? (w0 / total) * body : 0)), w]);
    ms += len;
  });
  const audio = new Uint8Array(out.reduce((a, b) => a + b.length, 0));
  for (const b of out) { audio.set(b, at); at += b.length; }
  return { audio, words };
}
async function plainTTS(text, voice) {
  const e = await endpoint(), lang = voice.split("-").slice(0, 2).join("-");
  const ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='" + lang + "'><voice name='" + voice + "'>" + xml(text.trim()) + "</voice></speak>";
  let r;
  for (const auth of [e.t, "Bearer " + e.t]) {
    r = await fetch("https://" + e.r + ".tts.speech.microsoft.com/cognitiveservices/v1", { method: "POST", headers: { Authorization: auth, "Content-Type": "application/ssml+xml", "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3", "User-Agent": "okhttp/4.5.0" }, body: ssml });
    if (r.status !== 401) break;
  }
  if (!r.ok) { if (r.status === 401) ep = null; throw new Error("refused (" + r.status + ")"); }
  return new Uint8Array(await r.arrayBuffer());
}
