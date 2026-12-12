// Checks a fresh build on GitHub's Windows computer: the app opened the site, and every page and app frame has the
// app's notifications (permission "granted", shown from the tray). Run by the workflow after build.sh, with the app
// started as "desk.exe --check", which writes "check [[frame, permission], ...]" to its log.txt and quits:
// node native/windows/try.js LOG
const fs = require("fs");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const log = process.argv[2], from = fs.existsSync(log) ? fs.readFileSync(log, "utf8").length : 0;
  let line = null;
  for (let i = 0; i < 90 && !line; i++) {
    await wait(2000);
    try { line = fs.readFileSync(log, "utf8").slice(from).split(/\r?\n/).find((l) => / check /.test(l) && l.includes("[[")); } catch (e) {}
  }
  if (!line) { console.log("::error::The Windows app didn't open the site."); process.exit(1); }
  const json = line.replace(/^.*? check /, "");
  let list = [];
  try { list = JSON.parse(JSON.parse(json)); } catch (e) { console.log("::error::" + line); process.exit(1); }
  console.log("Notifications: " + list.map((x) => x.join(" ")).join(", "));
  const off = list.filter((x) => x[1] !== "granted");
  if (list.length < 2 || off.length) { console.log("::error::Notifications aren't the app's in: " + (off.map((x) => x[0]).join(", ") || "the apps' frames")); process.exit(1); }
  const fresh = fs.readFileSync(log, "utf8").slice(from);
  if (!fresh.includes("check delivered") || !fresh.includes("check badge")) {
    console.log("::error::The Windows reminder or badge did not reach the app."); process.exit(1);
  }
  if (!fresh.includes("check installed yes")) { console.log("::error::The app didn't install itself (its folder, Start menu entry and Settings entry): native/windows/Install.cs."); process.exit(1); }
  const broke = fresh.split(/\r?\n/).filter((l) => / (icon|badge|overlay): /.test(l));
  if (broke.length) { console.log("::error::The app's icon or badge failed: " + broke.join(" | ")); process.exit(1); }
  if (!fresh.includes("check icon ours")) { console.log("::error::The app's icon isn't Desk's at every size: " + ((fresh.match(/check icon (.*)/) || [])[1] || "not checked") + " (native/make_icons.py windows, native/windows/Icons.cs)."); process.exit(1); }
  if (!fresh.includes("check toast ready")) { console.log("::error::Windows didn't make Desk's toast (kept in the Notification Center): " + ((fresh.match(/check toast (.*)/) || [])[1] || "not checked") + " (native/windows/Toast.cs)."); process.exit(1); }
  console.log("Reminder reached Windows; badge updated; the icon is Desk's; Windows makes its toasts.");
  process.exit(0);
})().catch((e) => { console.log("::error::" + e.message); process.exit(1); });
