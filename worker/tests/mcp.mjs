// The worker's AI part (fake GitHub): node worker/tests/mcp.mjs. /ai works only while Desk's data.json says AI is on,
// in the repository it finds (named desk); its tools read and change notes in Notes's own format, never delete.
const m = await import('../worker.js');
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };
const files = {}; let sha = 0, conflict = 0, puts = 0;
const put = (f, o) => { files[f] = { sha: 's' + (++sha), text: JSON.stringify(o) }; };
put('data.json', { app: 'Desk', worker: 'https://w.dev', ai: { on: false, at: 1 } });
put('apps/notes/data.json', { app: 'Notes', version: 1, extra: 'kept', shared: { rate: 1, modifiedAt: 5 }, docs: [
  { id: 'n1', title: 'Groceries', text: 'Milk\nBread', isNote: true, updatedAt: 10, pos: { s: 3, c: 2 }, posAt: 10 },
  { id: 'n2', title: 'Rich', text: 'Call Sam today\nBold part', html: '<p>Call Sam today</p><p><b>Bold</b> part</p>', isNote: true, updatedAt: 20 },
  { id: 't1', title: 'Book', text: 'Chapter one.', updatedAt: 30 },
  { id: 'gone', title: 'Old', text: '', isNote: true, deletedAt: 40, updatedAt: 40 }] });
globalThis.fetch = async (u, o = {}) => {
  u = new URL(String(u)); const h = o.headers || {};
  if (h.Authorization !== 'Bearer good') return new Response('{}', { status: 401 });
  if (u.pathname === '/user/repos') return new Response(JSON.stringify([{ name: 'other', full_name: 'me/other', private: false, permissions: { push: true } }, { name: 'desk', full_name: 'me/desk', private: false, permissions: { push: true } }]));
  if (u.pathname === '/repos/me/desk') return new Response(JSON.stringify({ private: false }));
  const f = (/^\/repos\/me\/desk\/contents\/(.+)$/.exec(u.pathname) || [])[1];
  if (f && (o.method || 'GET') === 'GET') return files[f] ? new Response(JSON.stringify({ sha: files[f].sha, content: Buffer.from(files[f].text).toString('base64') })) : new Response('{}', { status: 404 });
  if (f && o.method === 'PUT') {
    const b = JSON.parse(o.body); if (conflict) { conflict--; files[f].sha += 'x'; return new Response('{}', { status: 409 }); }
    if (b.branch !== 'data' || b.sha !== files[f].sha) return new Response('{}', { status: 409 });
    puts++; files[f] = { sha: 's' + (++sha), text: Buffer.from(b.content, 'base64').toString() }; return new Response('{}', { status: 200 });
  }
  return new Response('{}', { status: 404 });
};
let id = 0;
const call = (method, params, env = { GITHUB_TOKEN: 'good' }) => m.default.fetch(new Request('https://w.dev/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) }), env);
const tool = async (name, args) => { const r = await (await call('tools/call', { name, arguments: args })).json(); return { text: r.result.content[0].text, error: !!r.result.isError }; };
const notes = () => JSON.parse(files['apps/notes/data.json'].text);
const note = (i) => notes().docs.find((d) => d.id === i);

const later = () => { const real = Date.now; Date.now = () => real() + 61000; return () => { Date.now = real; }; };
let r = await call('initialize', {});
ok(r.status === 404 && /AI is off/.test((await r.json()).error.message), 'AI off in Desk: refused');
put('data.json', { app: 'Desk', worker: 'https://w.dev', ai: { on: true, at: 2 } }); let back = later();
r = await call('initialize', { protocolVersion: '2025-03-26' }); let j = await r.json();
ok(r.status === 200 && j.result.protocolVersion === '2025-03-26' && j.result.capabilities.tools && r.headers.get('Access-Control-Allow-Origin') === '*', 'initialize: its version, tools');
r = await m.default.fetch(new Request('https://w.dev/ai', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) }), { GITHUB_TOKEN: 'good' });
ok(r.status === 202, 'a notification: 202, nothing to say');
j = await (await call('tools/list', {})).json();
ok(j.result.tools.map((t) => t.name).join() === 'list_notes,read_note,add_to_note,change_in_note,rename_note,create_note', 'tools: no delete');
let t = await tool('list_notes', {});
ok(/^t1 · Book · text, read only/.test(t.text) && /n1 · Groceries · note/.test(t.text) && !/gone/.test(t.text), 'list: newest first, deleted ones left out: ' + t.text.split('\n')[0]);
ok((await tool('list_notes', { query: 'sam' })).text.startsWith('n2 '), 'list with a query');
ok((await tool('read_note', { id: 'n1' })).text === 'Title: Groceries\n\nMilk\nBread', 'read');
t = await tool('add_to_note', { id: 'n1', text: 'Eggs' }); let d = note('n1');
ok(!t.error && d.text === 'Milk\nBread\nEggs' && d.updatedAt > 10 && d.pos.s === 0 && d.posAt === d.updatedAt && notes().extra === 'kept' && notes().shared.modifiedAt === 5, 'add: at the end, newer, reading from the start, rest of the file kept');
t = await tool('add_to_note', { id: 'n2', text: 'New <line>' }); d = note('n2');
ok(d.html.endsWith('<p>New &lt;line&gt;</p>') && d.text.endsWith('\nNew <line>'), 'add to a formatted note: a new paragraph too');
t = await tool('change_in_note', { id: 'n2', find: 'Sam', replace: 'Alex' }); d = note('n2');
ok(!t.error && d.html.startsWith('<p>Call Alex today</p>') && d.text.startsWith('Call Alex today'), 'change: in the text and the formatting');
ok((await tool('change_in_note', { id: 'n2', find: 'Bold part', replace: 'x' })).error, 'change across formatting: refused, says why');
ok((await tool('change_in_note', { id: 'n1', find: 'Nope', replace: 'x' })).error && (await tool('change_in_note', { id: 't1', find: 'one', replace: 'two' })).error, 'not there / an imported text: refused');
await tool('rename_note', { id: 'n1', title: 'Shopping' }); ok(note('n1').title === 'Shopping', 'rename');
conflict = 1; t = await tool('create_note', { title: 'Ideas', text: 'First' });
const made = notes().docs.find((x) => x.title === 'Ideas');
ok(!t.error && made && made.isNote && made.text === 'First' && made.createdAt === made.updatedAt, 'create (after someone saved in between: tried again)');
ok(notes().docs.length === 5 && note('gone').deletedAt, 'nothing deleted');
// Turned off in Desk: the link stops (within a minute: the answer is kept that long).
put('data.json', { app: 'Desk', worker: 'https://w.dev', ai: { on: false, at: 3 } });
ok((await call('tools/list', {})).status === 200, 'just turned off: still works for up to a minute');
const back2 = later();
ok((await call('tools/list', {})).status === 404, 'a minute later: refused');
back2(); back();
ok((await m.default.fetch(new Request('https://w.dev/ai'), { GITHUB_TOKEN: 'good' })).status === 405, 'opened in a browser: says what it is (405)');
process.exit(fails ? 1 : 0);
