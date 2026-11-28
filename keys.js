// Desk's keys, in one place for Desk and every app (each app loads ../../keys.js).
// - The GitHub token: entered once per device in Desk > Apps > Sync. It's never in the code, and it
//   can't sync (it's what syncs), so each device keeps its own. Change it there and every app uses the new one.
// - The repository the apps save their data in (owner/name): read from the site's address
//   (OWNER.github.io/NAME/ = OWNER/NAME; newer Mac and iPhone apps tell it in ROUTINE_APP.site). Where there's no
//   site address (older Mac and iPhone apps), it's found with the token: the repository the token can save to
//   (the one named like Desk if there are several). Nothing to type.
// Keys.onChange(fn) runs fn when either key changes, also when it was changed in another frame or tab.
(function () {
  "use strict";
  var NAMES = { token: "consigliere-github-token", repo: "consigliere-github-repo" }, listeners = [];
  function stored(name) { try { return (localStorage.getItem(NAMES[name]) || "").trim(); } catch (e) { return ""; } }
  // keys.js sits at the site's root, so its folder is the site.
  var me = document.currentScript && document.currentScript.src, root = new URL("./", me || location.href);
  // https://OWNER.github.io/NAME/ -> OWNER/NAME; https://OWNER.github.io/ -> OWNER/OWNER.github.io.
  function repoOf(url) {
    try {
      var u = new URL(url), m = /^([^.]+)\.github\.io$/i.exec(u.hostname); if (!m) return "";
      var name = u.pathname.split("/").filter(Boolean)[0];
      return m[1] + "/" + (name || m[1] + ".github.io");
    } catch (e) { return ""; }
  }
  var app = window.ROUTINE_APP || {}, fromSite = repoOf(root.href) || (app.site ? repoOf(app.site) : "");
  function repo() { return fromSite || stored("repo"); }
  // Finding the repository with the token (only the top page does it; it tells the apps' frames).
  // problem: "" | "finding" | "token" (wrong or expired) | "none" (it can't save to any repository) | "offline" | "server".
  var problem = "", finding = false;
  function find() {
    if (fromSite || window.parent !== window || finding) return;
    var t = stored("token"); if (!t) { problem = ""; return; }
    if (stored("repo")) return;
    if (!navigator.onLine) { problem = "offline"; changed(); return; }
    finding = true; problem = "finding"; changed();
    // Named like the app (Desk), or its first name until the repository is renamed (README: Names).
    var names = [((document.querySelector('meta[name="apple-mobile-web-app-title"]') || {}).content || "").toLowerCase(), "consigliere"];
    fetch("https://api.github.com/user/repos?per_page=100&sort=pushed", { cache: "no-store", headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + t } })
      .then(function (r) { if (r.status === 401) throw new Error("token"); if (!r.ok) throw new Error("server"); return r.json(); })
      .then(function (list) {
        var can = (list || []).filter(function (x) { return x && x.permissions && x.permissions.push; });
        var named = function (n) { return can.filter(function (x) { return x.name.toLowerCase() === n; })[0]; };
        var pick = named(names[0]) || named(names[1]) || (can.length === 1 ? can[0] : can.filter(function (x) { return x.has_pages; })[0]);
        if (!pick) throw new Error("none");
        finding = false; problem = ""; save("repo", pick.full_name);
      })
      .catch(function (e) { finding = false; problem = /^(token|none)$/.test(e.message) ? e.message : navigator.onLine ? "server" : "offline"; changed(); });
  }
  addEventListener("online", find);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && problem && problem !== "finding") find(); });
  // The site's address for a repository (where the Mac and iPhone apps check for updates).
  function site() {
    var r = repo().split("/"); if (r.length !== 2) return app.site || "";
    return /\.github\.io$/i.test(r[1]) ? "https://" + r[1].toLowerCase() + "/" : "https://" + r[0].toLowerCase() + ".github.io/" + r[1] + "/";
  }
  function changed() { for (var i = 0; i < listeners.length; i++) try { listeners[i](); } catch (e) {} }
  // Saves a key (empty = remove it). The Mac and iPhone apps keep one copy of the storage per frame, so the
  // apps' frames get the new value too, and a message tells them to use it.
  function save(name, value) {
    value = String(value || "").trim();
    var put = function (ls) { if (value) ls.setItem(NAMES[name], value); else ls.removeItem(NAMES[name]); };
    // A new token may reach another repository: found again.
    if (name === "token" && !fromSite) { try { localStorage.removeItem(NAMES.repo); } catch (e) {} for (var j = 0; j < window.frames.length; j++) try { window.frames[j].localStorage.removeItem(NAMES.repo); } catch (e) {} }
    try { put(localStorage); } catch (e) {}
    for (var i = 0; i < window.frames.length; i++) {
      try { if (window.frames[i].localStorage !== localStorage) put(window.frames[i].localStorage); } catch (e) {}
      try { window.frames[i].postMessage({ consigliere: "keys" }, "*"); } catch (e) {}
    }
    changed();
    if (name === "token") find();
  }
  addEventListener("storage", function (e) { if (e.key === NAMES.token || e.key === NAMES.repo || e.key === null) changed(); });
  addEventListener("message", function (e) { if (e.source === window.parent && e.source !== window && e.data && e.data.consigliere === "keys") changed(); });
  // A key's box: shows what's saved. Typing changes nothing yet: Save lights up, and only Save uses the new
  // value (Enter saves, Escape puts the saved one back). The line under it says what's in use right now.
  // Returns fill(): call it when the saved value changed elsewhere.
  function field(input, button, note, saved, store, inUse) {
    var show = function () { var dirty = input.value.trim() !== saved(); button.disabled = !dirty; note.textContent = inUse() + (dirty ? " Not saved." : ""); };
    var fill = function () { if (document.activeElement !== input) input.value = saved(); show(); };
    input.addEventListener("input", show);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); if (!button.disabled) button.click(); }
      else if (e.key === "Escape") { e.stopPropagation(); input.value = saved(); show(); input.blur(); }
    });
    button.addEventListener("click", function () { store(input.value.trim()); input.value = saved(); show(); });
    fill(); return fill;
  }
  window.Keys = {
    token: function () { return stored("token"); }, repo: repo, problem: function () { return problem; },
    site: site, root: root.href, save: save, field: field,
    onChange: function (fn) { listeners.push(fn); }
  };
  find();
})();
