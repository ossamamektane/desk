// Checks a fresh build on GitHub's Windows computer: the app opened the site, and every page and app frame has the
// app's notifications (permission "granted", shown from the tray). Run by the workflow after build.sh, with the app
// started with WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222: node native/windows/try.js
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let page = null;
  for (let i = 0; i < 60 && !page; i++) {
    await wait(2000);
    try { page = (await (await fetch("http://127.0.0.1:9222/json")).json()).find((t) => t.type === "page" && /^https:\/\//.test(t.url)); } catch (e) {}
  }
  if (!page) { console.log("::error::The Windows app didn't open the site."); process.exit(1); }
  console.log("Opened " + page.url + " (" + page.title + ")");
  await wait(8000); // the apps' frames open in the background
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  const ask = (expression) => new Promise((r) => { ws.onmessage = (m) => r(JSON.parse(m.data)); ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, returnByValue: true } })); });
  const res = await ask("JSON.stringify([['desk',Notification.permission]].concat([].slice.call(document.querySelectorAll('iframe[name]')).map(function(f){try{return [f.name,f.contentWindow.Notification.permission]}catch(e){return [f.name,'?']}})))");
  const list = JSON.parse(res.result.result.value || "[]");
  console.log("Notifications: " + list.map((x) => x.join(" ")).join(", "));
  ws.close();
  const off = list.filter((x) => x[1] !== "granted");
  if (list.length < 2 || off.length) { console.log("::error::Notifications aren't the app's in: " + (off.map((x) => x[0]).join(", ") || "the apps' frames")); process.exit(1); }
  process.exit(0);
})().catch((e) => { console.log("::error::" + e.message); process.exit(1); });
