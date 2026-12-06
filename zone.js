// Sync > TIME: the time zone Desk and every app use (time.js), Casablanca unless another is picked. It follows you
// to every device (shell-zone: { zone, at }, in Desk's file through keys.js), so hours never mix up between them.
// Picking one reloads Desk so every app uses it; one picked on another device is used here at the next start, or
// right away while Sync is open.
(function () {
  var KEY = "shell-zone", HOME = "Africa/Casablanca", $ = function (id) { return document.getElementById(id); };
  var box = $("zone"); if (!box) return;
  var city = function (z) { return z.split("/").pop().replace(/_/g, " "); };
  var region = function (z) { return z.indexOf("/") > 0 ? z.split("/")[0].replace(/_/g, " ") : ""; };
  function picked() { try { var v = JSON.parse(localStorage.getItem(KEY) || "null"); return v && v.zone ? v.zone : HOME; } catch (e) { return HOME; } }
  // Every zone this browser knows, by region then city; just the city ("Casablanca"), with its region only when
  // two share a name.
  var zones = []; try { zones = Intl.supportedValuesOf("timeZone"); } catch (e) {}
  if (zones.indexOf(HOME) < 0) zones.unshift(HOME);
  var now = Date.deskZone || HOME; if (zones.indexOf(now) < 0) zones.unshift(now);
  var twice = {}; zones.forEach(function (z) { twice[city(z)] = (twice[city(z)] || 0) + 1; });
  box.innerHTML = zones.map(function (z) { var r = region(z); return '<option value="' + z + '">' + city(z) + (r && twice[city(z)] > 1 ? " (" + r + ")" : "") + "</option>"; }).join("");
  box.value = now;
  // The time there now, so you see it's right ("11:41", "Saturday").
  function note() { var d = new Date(); $("zoneNote").innerHTML = ""; $("zoneNote").append(d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), document.createElement("br"), d.toLocaleDateString([], { weekday: "long" })); }
  note(); setInterval(note, 30000);
  box.addEventListener("change", function () {
    if (box.value === now) return;
    try { localStorage.setItem(KEY, JSON.stringify({ zone: box.value, at: Date.now() })); } catch (e) {}
    if (window.Keys) Keys.shareNow();
    setTimeout(function () { location.reload(); }, 600); // a moment to send it to Desk's file
  });
  // Picked on another device: used now if Sync is open (nothing being edited), else at the next start.
  if (window.Keys) Keys.onChange(function () { if (picked() !== now && !$("syncView").hidden && !document.hidden) location.reload(); });
})();
