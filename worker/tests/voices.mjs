// Worker voice fallback check (fake Microsoft): node worker/tests/voices.mjs
const m = await import('../worker.js');
let calls = 0;
globalThis.fetch = async (u, o = {}) => {
  u = String(u);
  if (u.includes('speech.platform.bing.com')) return new Response('', { status: 403 });
  if (u.includes('/apps/endpoint')) return new Response(JSON.stringify({ r: 'westus', t: 'tok' }));
  if (u.includes('websocket')) return new Response('', { status: 400 });
  if (u.includes('/cognitiveservices/v1')) { calls++; const t = o.body.match(/>([^<]*)<\/voice>/)[1]; return new Response(new Uint8Array(t.length * 60 * 6)); } // 60 ms per char
};
let r = await m.default.fetch(new Request('https://x.dev/tts?text=' + encodeURIComponent('Hello there, friend. How are you today? Fine.') + '&debug'), {});
console.log(await r.text());
r = await m.default.fetch(new Request('https://x.dev/tts', { method: 'POST', body: JSON.stringify({ text: 'Hello there, friend. How are you today? Fine.' }) }), {});
console.log(r.status, r.headers.get('X-Engine'), JSON.stringify(JSON.parse(decodeURIComponent(r.headers.get('X-Words')))), calls);
