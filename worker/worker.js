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
// Any page may call it (CORS only limits browsers): it speaks, and saves only the apps' data files.
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Accept, If-None-Match", "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS", "Access-Control-Expose-Headers": "X-Words, X-Engine, ETag, X-RateLimit-Remaining", "Access-Control-Max-Age": "86400" };

export default {
  async fetch(req, env) {
    // Any failure still answers with CORS, so the apps can show the reason.
    try { return await handle(req, env); }
    catch (e) { return new Response(JSON.stringify({ message: "Worker error: " + String(e && e.message || e) }), { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }); }
  },
};
async function handle(req, env) {
  {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    const url = new URL(req.url);
    // Opening the address in a browser: says if it's set up.
    if (url.pathname === "/" && req.method === "GET") return new Response("Desk's worker is running.\nAI voices: open " + url.origin + "/tts?text=Hello to hear one.\nGitHub token: " + (env.GITHUB_TOKEN ? "set." : "missing (Settings > Variables and Secrets > add Secret GITHUB_TOKEN)."), { headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8" } });
    if (url.pathname === "/token" && req.method === "GET") return token(url.searchParams.get("repo") || "", env);
    if (url.pathname.startsWith("/github/")) return github(req, url, env);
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
async function github(req, url, env) {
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
