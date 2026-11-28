// Consigliere's keys, in one place for Consigliere and every app (each app loads ../../keys.js).
// - The GitHub token: entered once per device in Consigliere > Apps > Sync. It's never in the code, and it
//   can't sync (it's what syncs), so each device keeps its own. Change it there and every app uses the new one.
// - The repository the apps save their data in (owner/name): read from the site's address
//   (OWNER.github.io/NAME/ = OWNER/NAME). The Mac and iPhone apps tell it in ROUTINE_APP.site.
//   A repository saved in Apps > Sync comes first.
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
  function repo() { return stored("repo") || fromSite; }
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
    try { put(localStorage); } catch (e) {}
    for (var i = 0; i < window.frames.length; i++) {
      try { if (window.frames[i].localStorage !== localStorage) put(window.frames[i].localStorage); } catch (e) {}
      try { window.frames[i].postMessage({ consigliere: "keys" }, "*"); } catch (e) {}
    }
    changed();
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
    token: function () { return stored("token"); }, repo: repo, repoFromSite: function () { return fromSite; }, savedRepo: function () { return stored("repo"); },
    site: site, root: root.href, save: save, field: field,
    onChange: function (fn) { listeners.push(fn); }
  };
})();
