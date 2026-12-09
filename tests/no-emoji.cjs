// Desk draws no emoji: no character a phone may show as a colored picture (◀ ▶ ✓ ❤ ☀ …, or real emoji), written out
// or as \u escapes, in any page, script, style, doc or native app source. A line that only reads such characters from
// what someone typed (never shows them) says so with "emoji-ok: input". Run: node tests/no-emoji.cjs
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, ".."), skip = /(^|\/)(node_modules|\.git|tests|fonts|vendor|build|dist)(\/|$)/, ext = /\.(js|mjs|cjs|html|css|swift|kt|java|cs|xml|json|md)$/;
// Emoji-capable: Unicode's Emoji property, but not plain digits, # and * (keycaps), nor © ® ™ (ordinary text everywhere).
const bad = (ch) => /\p{Emoji}/u.test(ch) && !/[0-9#*\u00a9\u00ae\u2122]/.test(ch);
const hits = [];
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name), rel = path.relative(root, p);
  if (skip.test(rel)) continue; if (e.isDirectory()) walk(p); else if (ext.test(e.name) && !/\.min\./.test(e.name)) check(p, rel); } };
function check(p, rel) {
  fs.readFileSync(p, "utf8").split("\n").forEach((line, i) => {
    if (/emoji-ok: input/.test(line)) return;
    for (const ch of line) if (bad(ch)) hits.push(rel + ":" + (i + 1) + " " + ch + " U+" + ch.codePointAt(0).toString(16).toUpperCase());
    for (const m of line.matchAll(/\\u\{?([0-9a-fA-F]{4,6})\}?|&#x([0-9a-fA-F]+);|&#(\d+);/g)) { const cp = parseInt(m[1] || m[2] || m[3], m[3] ? 10 : 16); if (cp >= 0xd800 && cp <= 0xdfff) continue; const ch = String.fromCodePoint(cp); if (bad(ch)) hits.push(rel + ":" + (i + 1) + " " + m[0]); }
  });
}
walk(root);
if (hits.length) { console.log("FAIL emoji-style characters:\n" + hits.join("\n")); process.exit(1); }
console.log("PASS no emoji-style characters anywhere in Desk"); process.exit(0);
