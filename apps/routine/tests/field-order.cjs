// A field that turns others on or off comes before them (AGENTS.md): in Routine's task and bill editors, every
// choice (menus, checkboxes, radio buttons), tried from the initial state and one choice deep, only adds, removes, enables or
// disables fields below it. And the bill's order: Title, Amount, Repeat, Day, then Remind Me, Paid With, Count as Paid.
const { chromium } = require('/vercel/sandbox/node_modules/playwright'); const fs = require('fs'), path = require('path');
const WEB = path.join(__dirname, '..'), SITE = 'https://ossamamektane.github.io/desk/apps/routine/';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, timezoneId: 'UTC', locale: 'en-US' });
  await ctx.route('https://ossamamektane.github.io/**', (r) => { const u = new URL(r.request().url()); const f = u.pathname.replace(/^.*\/routine\//, '') || 'index.html'; let fp = path.join(WEB, f); if (u.pathname.endsWith('/desk/keys.js')) fp = path.join(WEB, '../../keys.js'); else if (u.pathname === '/desk/look.js') fp = path.join(WEB, '../../look.js'); if (!fs.existsSync(fp)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, contentType: f.endsWith('.js') ? 'text/javascript' : 'text/html', body: fs.readFileSync(fp) }); });
  await ctx.route(/api\.github\.com|raw\.githubusercontent|workers\.dev/, (r) => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); await p.addInitScript(() => { window.DESK_ANSWER = true; });
  await p.goto(SITE + '#today'); await p.waitForTimeout(500);
  const res = await p.evaluate(() => {
    const body = () => document.getElementById('editorBody');
    const key = (e) => e.dataset.tp ? 'tp:' + e.dataset.tp : e.dataset.e ? 'e:' + e.dataset.e + e.value : e.dataset.f + (e.type === 'checkbox' || e.type === 'radio' ? '|' + e.value : '');
    const all = () => [...body().querySelectorAll('[data-f],[data-tp],button[data-e]')].filter((e) => !(e.dataset.f && e.closest('[data-tp]')));
    const snap = () => all().map((e) => ({ k: key(e), f: e.dataset.f, off: !!e.disabled }));
    const find = (k) => all().find((e) => key(e) === k);
    const apply = (m) => { const e = find(m.k); if (!e) return false; if (e.tagName === 'SELECT') e.value = m.v; else e.checked = m.v; e.dispatchEvent(new Event('change', { bubbles: true })); return true; };
    const moves = () => { const out = [], seen = {};
      for (const e of all()) { if (e.disabled || !e.dataset.f || e.closest('[data-tp]')) continue;
        if (e.tagName === 'SELECT') { for (const o of e.options) if (o.value !== e.value) out.push({ k: key(e), v: o.value }); }
        else if (e.type === 'checkbox' || e.type === 'radio') { if (e.type === 'radio' && e.checked) continue; if (e.type === 'checkbox' && seen[e.dataset.f]) continue; seen[e.dataset.f] = 1; out.push({ k: key(e), v: e.type === 'radio' ? true : !e.checked }); } }
      return out; };
    const bad = [];
    for (const isBill of [false, true]) {
      const open = (path) => { const it = newItem(Date.now()); if (isBill) it.cost = 1; openEditor(it, true, isBill); for (const m of path) if (!apply(m)) return false; return true; };
      let level = [[]], tried = 0; const states = {};
      for (let depth = 0; depth < 2; depth++) {
        const next = [];
        for (const path of level) {
          if (!open(path)) continue; const sig = JSON.stringify(snap()); if (states[sig]) continue; states[sig] = 1;
          for (const m of moves()) {
            open(path); const before = snap(), at = before.findIndex((x) => x.k === m.k), f = before[at].f;
            const first = before.findIndex((x) => x.f === f); apply(m); const after = snap(); tried++;
            for (const [list, other, how] of [[before, after, 'removes'], [after, before, 'adds']]) list.forEach((x, i) => {
              if (x.f === f) return; const o = other.find((y) => y.k === x.k);
              const changed = !o ? how : o.off !== x.off ? (x.off ? 'enables' : 'disables') : null;
              if (!changed || (how === 'adds' && o)) return;
              const anchor = list === before ? first : after.findIndex((y) => y.f === f);
              if (anchor >= 0 && i < anchor) bad.push((isBill ? 'bill ' : 'task ') + JSON.stringify(path.map((q) => q.k + '=' + q.v)) + ': ' + m.k + '=' + m.v + ' ' + changed + ' ' + x.k + ' above it');
            });
            if (depth < 1) next.push(path.concat([m]));
          }
        }
        level = next;
      }
      bad.push('#' + (isBill ? 'bill' : 'task') + ' ' + tried);
    }
    const it = newItem(Date.now()); it.cost = 1; openEditor(it, true, true);
    const order = [...new Set(all().map((e) => e.dataset.f).filter(Boolean))].join();
    return { bad, order };
  });
  const counts = res.bad.filter((x) => x[0] === '#'), bad = res.bad.filter((x) => x[0] !== '#');
  ok(!bad.length, 'every choice only changes fields below it (' + counts.join(', ') + ' choices tried)' + (bad.length ? ':\n  ' + [...new Set(bad)].slice(0, 15).join('\n  ') : ''));
  ok(/^title,amount,billRepeat,.*reminder,payment,counted/.test(res.order), 'a bill: Title, Amount, Repeat and Day first, then Remind Me, Paid With, Count as Paid (' + res.order + ')');
  ok(!errs.length, 'no errors ' + errs.join('; '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
