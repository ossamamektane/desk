// Desk's clock: one time zone on every device (Casablanca, or the one picked in Sync > TIME, zone.js), whatever the
// device's own is set to. Loaded first in
// Desk and in every app, it makes the browser's Date (hours, days, "today", what Date(y, m, d, h) means, written
// dates) and Intl's date formats work in that zone (Casablanca: UTC+1, UTC+0 in Ramadan, as Morocco does). The moment
// itself (getTime(), what's saved and synced) never changes, so devices in any zone agree to the minute.
// And one time: a device whose clock is off (set by hand: often an hour) still has the real time here. Desk measures
// its clock against the worker's (zone.js, at every start) and keeps the difference (desk-clock, ms the device is
// ahead); Date.now() and new Date() take it off, in Desk and every app, so all devices agree on now. Off by less than
// 30 seconds (what the measuring can tell apart) counts as right. Date.deskOffset() is that difference, for what runs
// by the device's own clock (the Mac, iPhone and Windows apps' reminders: their times are given in it).
(function () {
  "use strict";
  var ZONE = "Africa/Casablanca", N = window.Date, P = N.prototype;
  if (N.deskZone) return;
  var skew = 0, readSkew = function () { try { var v = +localStorage.getItem("desk-clock") || 0; skew = Math.abs(v) >= 3e4 && Math.abs(v) < 7 * 864e5 ? v : 0; } catch (e) { skew = 0; } };
  readSkew(); try { window.addEventListener("storage", function (e) { if (e.key === "desk-clock" || e.key === null) readSkew(); }); } catch (e) {}
  var now = function () { return N.now() - skew; };
  // The picked zone (shell-zone: { zone, at }, synced in Desk's file by keys.js); a name this browser doesn't know: Casablanca.
  try { var picked = JSON.parse(localStorage.getItem("shell-zone") || "null"); if (picked && picked.zone) { new Intl.DateTimeFormat("en", { timeZone: picked.zone }); ZONE = picked.zone; } } catch (e) {}
  var parts;
  try { parts = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }); }
  catch (e) { N.now = (function (raw) { var f = function () { return raw() - skew; }; f.raw = raw; return f; })(N.now); N.deskOffset = function () { return skew; }; N.deskZone = "device"; return; } // no time zones here: the device's own zone, the real time
  var O = {}; ["getTime", "setTime", "getTimezoneOffset", "toLocaleString", "toLocaleDateString", "toLocaleTimeString",
    "getUTCFullYear", "getUTCMonth", "getUTCDate", "getUTCDay", "getUTCHours", "getUTCMinutes", "getUTCSeconds", "getUTCMilliseconds",
    "setUTCFullYear", "setUTCMonth", "setUTCDate", "setUTCHours", "setUTCMinutes", "setUTCSeconds", "setUTCMilliseconds"].forEach(function (k) { O[k] = P[k]; });
  var time = function (d) { return O.getTime.call(d); };
  // Casablanca's offset from UTC at moment t, in ms; it only changes on the quarter hour, so it's kept by quarter hour.
  var seen = {}, count = 0;
  function off(t) {
    var k = Math.floor(t / 9e5); if (seen[k] !== undefined) return seen[k];
    var v = {}, p = parts.formatToParts(new N(k * 9e5));
    for (var i = 0; i < p.length; i++) v[p[i].type] = +p[i].value;
    var o = N.UTC(v.year, v.month - 1, v.day, v.hour % 24, v.minute, v.second) - k * 9e5;
    if (++count > 4000) { seen = {}; count = 0; }
    return (seen[k] = o);
  }
  // Casablanca's wall clock for moment t, as a plain UTC date (read with getUTC...), and back again.
  var wall = function (t) { return new N(t + off(t)); };
  var moment = function (w) { var t = w - off(w); return w - off(t); };
  // Getters: the wall clock's.
  [["getFullYear", "getUTCFullYear"], ["getMonth", "getUTCMonth"], ["getDate", "getUTCDate"], ["getDay", "getUTCDay"],
    ["getHours", "getUTCHours"], ["getMinutes", "getUTCMinutes"], ["getSeconds", "getUTCSeconds"], ["getMilliseconds", "getUTCMilliseconds"]].forEach(function (g) {
    P[g[0]] = function () { var t = time(this); return t !== t ? NaN : O[g[1]].call(wall(t)); };
  });
  P.getYear = function () { return this.getFullYear() - 1900; };
  P.getTimezoneOffset = function () { var t = time(this); return t !== t ? NaN : -off(t) / 6e4; };
  // Setters: change the wall clock, then find the moment it shows.
  [["setFullYear", "setUTCFullYear"], ["setMonth", "setUTCMonth"], ["setDate", "setUTCDate"], ["setHours", "setUTCHours"],
    ["setMinutes", "setUTCMinutes"], ["setSeconds", "setUTCSeconds"], ["setMilliseconds", "setUTCMilliseconds"]].forEach(function (s) {
    P[s[0]] = function () {
      var t = time(this), w = t !== t ? (s[0] === "setFullYear" ? new N(0) : new N(NaN)) : wall(t);
      O[s[1]].apply(w, arguments); var m = time(w);
      return O.setTime.call(this, m !== m ? NaN : moment(m));
    };
  });
  // Written out: "Sat Dec 05 2026 11:41:05 GMT+0100 (Casablanca)", like the browser's own, and in Casablanca.
  var CITY = ZONE.split("/").pop().replace(/_/g, " ");
  var pad = function (n) { return (n < 10 ? "0" : "") + n; }, DAYS = "Sun Mon Tue Wed Thu Fri Sat".split(" "), MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  var dateText = function (w) { var y = O.getUTCFullYear.call(w); return DAYS[O.getUTCDay.call(w)] + " " + MONTHS[O.getUTCMonth.call(w)] + " " + pad(O.getUTCDate.call(w)) + " " + (y < 0 ? "-" : "") + ("000" + Math.abs(y)).slice(-4); };
  var timeText = function (t, w) { var o = off(t) / 6e4, a = Math.abs(o); return pad(O.getUTCHours.call(w)) + ":" + pad(O.getUTCMinutes.call(w)) + ":" + pad(O.getUTCSeconds.call(w)) + " GMT" + (o < 0 ? "-" : "+") + pad(Math.floor(a / 60)) + pad(a % 60) + " (" + CITY + ")"; };
  P.toString = function () { var t = time(this); if (t !== t) return "Invalid Date"; var w = wall(t); return dateText(w) + " " + timeText(t, w); };
  P.toDateString = function () { var t = time(this); return t !== t ? "Invalid Date" : dateText(wall(t)); };
  P.toTimeString = function () { var t = time(this); return t !== t ? "Invalid Date" : timeText(t, wall(t)); };
  var zoned = function (o) { var c = {}, k; if (o) for (k in o) c[k] = o[k]; if (c.timeZone == null) c.timeZone = ZONE; return c; };
  ["toLocaleString", "toLocaleDateString", "toLocaleTimeString"].forEach(function (k) { P[k] = function (l, o) { return O[k].call(this, l, zoned(o)); }; });
  // Intl's date formats: Casablanca unless asked for another zone.
  var F = Intl.DateTimeFormat;
  var Z = function (l, o) { return new F(l, zoned(o)); };
  Z.prototype = F.prototype; Z.supportedLocalesOf = F.supportedLocalesOf;
  Intl.DateTimeFormat = Z;
  // Reading a date that names no zone ("2026-12-05T08:00", "Dec 5 2026 8:00") means Casablanca's clock. A bare
  // "2026-12-05" stays midnight UTC, as everywhere; one with Z or +01:00 is that moment.
  function parse(s) {
    var t = N.parse(s); if (t !== t) return t;
    s = String(s).trim();
    if (/^[+-]?\d{4,6}(-\d\d(-\d\d)?)?$/.test(s) || /(Z|[+-]\d\d:?\d\d|\b(GMT|UTC|UT)\b[^)]*)$/i.test(s.replace(/\s*\([^)]*\)$/, ""))) return t;
    return moment(t - O.getTimezoneOffset.call(new N(t)) * 6e4);
  }
  // Date itself: Date(y, m, d, h...) is that time in Casablanca; everything else as before.
  function D(y, m, d, h, mi, s, ms) {
    if (!(this instanceof D)) return new N(now()).toString();
    var n = arguments.length, t;
    if (n === 0) t = now();
    else if (n === 1) t = typeof y === "string" ? parse(y) : y instanceof N ? time(y) : new N(y).getTime();
    else {
      var w = new N(0); O.setUTCFullYear.call(w, +y, +m, n > 2 ? +d : 1); O.setUTCHours.call(w, n > 3 ? +h : 0, n > 4 ? +mi : 0, n > 5 ? +s : 0, n > 6 ? +ms : 0);
      if (y >= 0 && y <= 99 && Math.floor(y) == y) O.setUTCFullYear.call(w, 1900 + +y);
      var v = time(w); t = v !== v ? NaN : moment(v);
    }
    return new N(t);
  }
  D.prototype = P; D.now = now; D.now.raw = function () { return N.now(); }; D.deskOffset = function () { return skew; }; D.UTC = N.UTC; D.parse = parse; D.deskZone = ZONE;
  try { Object.defineProperty(P, "constructor", { value: D, writable: true, configurable: true }); } catch (e) {}
  window.Date = D;
})();
