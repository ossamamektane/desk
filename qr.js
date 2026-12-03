// QR codes, for Desk's "open it on your phone" (shell.js, on a wide screen). DeskQR(text) gives an <img> source:
// a black and white SVG with the code's quiet border, one square per module. Text in bytes (UTF-8), error correction
// level M (15% can be lost), the smallest version from 1 to 6 that holds it (up to 106 bytes; longer text: "").
// After Project Nayuki's QR Code generator (MIT License), cut down to what Desk needs.
(function () {
  "use strict";
  var ECC = [0, 10, 16, 26, 18, 24, 16], BLOCKS = [0, 1, 1, 1, 2, 2, 4]; // level M: per version, per block / blocks
  function mul(x, y) { var z = 0; for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; }
  function divisor(n) {
    var r = [], root = 1, i, j; for (i = 0; i < n - 1; i++) r.push(0); r.push(1);
    for (i = 0; i < n; i++) { for (j = 0; j < r.length; j++) { r[j] = mul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; } root = mul(root, 2); }
    return r;
  }
  function remainder(data, div) {
    var r = div.map(function () { return 0; });
    data.forEach(function (b) { var f = b ^ r.shift(); r.push(0); div.forEach(function (c, i) { r[i] ^= mul(c, f); }); });
    return r;
  }
  function rawModules(v) { var r = (16 * v + 128) * v + 64; if (v >= 2) { var n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; } return r; }
  function make(text) {
    var bytes = [], s = unescape(encodeURIComponent(String(text))), i, v;
    for (i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
    for (v = 1; v <= 6; v++) if (4 + 8 + 8 * bytes.length <= (Math.floor(rawModules(v) / 8) - ECC[v] * BLOCKS[v]) * 8) break;
    if (v > 6) return null;
    var cap = Math.floor(rawModules(v) / 8) - ECC[v] * BLOCKS[v], bits = [];
    var put = function (val, len) { for (var k = len - 1; k >= 0; k--) bits.push((val >>> k) & 1); };
    put(4, 4); put(bytes.length, 8); bytes.forEach(function (b) { put(b, 8); });
    put(0, Math.min(4, cap * 8 - bits.length)); put(0, (8 - bits.length % 8) % 8);
    var data = []; for (i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
    for (i = 0; data.length < cap; i++) data.push(i % 2 ? 0x11 : 0xec);
    // Blocks, each with its error correction, then interleaved.
    var nb = BLOCKS[v], ecc = ECC[v], raw = Math.floor(rawModules(v) / 8), short = nb - raw % nb, len = Math.floor(raw / nb), div = divisor(ecc), blocks = [], at = 0;
    for (i = 0; i < nb; i++) {
      var d = data.slice(at, at + len - ecc + (i < short ? 0 : 1)); at += d.length;
      var e = remainder(d, div); if (i < short) d.push(0); blocks.push(d.concat(e));
    }
    var all = [];
    for (i = 0; i < blocks[0].length; i++) for (var j = 0; j < nb; j++) if (i !== len - ecc || j >= short) all.push(blocks[j][i]);
    // The modules: finders, timing, alignment, format (reserved), then the data in two-wide columns, zigzag.
    var size = v * 4 + 17, m = [], fixed = [], y, x;
    for (y = 0; y < size; y++) { m.push([]); fixed.push([]); for (x = 0; x < size; x++) { m[y].push(false); fixed[y].push(false); } }
    var set = function (x, y, dark) { m[y][x] = dark; fixed[y][x] = true; };
    for (i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    [[3, 3], [size - 4, 3], [3, size - 4]].forEach(function (c) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var xx = c[0] + dx, yy = c[1] + dy, dist = Math.max(Math.abs(dx), Math.abs(dy));
        if (xx >= 0 && xx < size && yy >= 0 && yy < size) set(xx, yy, dist !== 2 && dist !== 4);
      }
    });
    if (v >= 2) for (var ay = -2; ay <= 2; ay++) for (var ax = -2; ax <= 2; ax++) set(size - 7 + ax, size - 7 + ay, Math.max(Math.abs(ax), Math.abs(ay)) !== 1);
    var format = function (mask) {
      var d = mask, r = d; for (var k = 0; k < 10; k++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      var b = ((d << 10) | r) ^ 0x5412, bit = function (n) { return ((b >>> n) & 1) === 1; };
      for (k = 0; k <= 5; k++) set(8, k, bit(k));
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (k = 9; k < 15; k++) set(14 - k, 8, bit(k));
      for (k = 0; k < 8; k++) set(size - 1 - k, 8, bit(k));
      for (k = 8; k < 15; k++) set(8, size - 15 + k, bit(k));
      set(8, size - 8, true);
    };
    format(0);
    var n = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) for (j = 0; j < 2; j++) {
        x = right - j; y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        if (!fixed[y][x] && n < all.length * 8) { m[y][x] = ((all[n >>> 3] >>> (7 - (n & 7))) & 1) === 1; n++; }
      }
    }
    // The mask that leaves the fewest look-alike patterns (the standard's penalty rules).
    var MASKS = [
      function (x, y) { return (x + y) % 2 === 0; }, function (x, y) { return y % 2 === 0; }, function (x) { return x % 3 === 0; },
      function (x, y) { return (x + y) % 3 === 0; }, function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; },
      function (x, y) { return x * y % 2 + x * y % 3 === 0; }, function (x, y) { return (x * y % 2 + x * y % 3) % 2 === 0; },
      function (x, y) { return ((x + y) % 2 + x * y % 3) % 2 === 0; }
    ];
    var flip = function (k) { for (var yy = 0; yy < size; yy++) for (var xx = 0; xx < size; xx++) if (!fixed[yy][xx] && MASKS[k](xx, yy)) m[yy][xx] = !m[yy][xx]; };
    var best = 0, bestScore = Infinity;
    for (var k = 0; k < 8; k++) { flip(k); format(k); var score = penalty(m, size); if (score < bestScore) { best = k; bestScore = score; } flip(k); }
    flip(best); format(best);
    return m;
  }
  function penalty(m, size) {
    var score = 0, dark = 0, x, y, line, i;
    var lines = []; for (y = 0; y < size; y++) { lines.push(m[y]); var col = []; for (x = 0; x < size; x++) col.push(m[x][y]); lines.push(col); }
    lines.forEach(function (l) {
      for (i = 0; i < size;) { var j = i; while (j < size && l[j] === l[i]) j++; if (j - i >= 5) score += 3 + (j - i - 5); i = j; }
      // 1:1:3:1:1 (a finder's look) with 4 light on one side; the code's edge counts as light.
      var at = function (k) { return k >= 0 && k < size && l[k]; };
      for (i = -4; i < size; i++) {
        if (at(i) && !at(i + 1) && at(i + 2) && at(i + 3) && at(i + 4) && !at(i + 5) && at(i + 6)) {
          if (!at(i - 1) && !at(i - 2) && !at(i - 3) && !at(i - 4)) score += 40;
          if (!at(i + 7) && !at(i + 8) && !at(i + 9) && !at(i + 10)) score += 40;
        }
      }
    });
    for (y = 0; y < size - 1; y++) for (x = 0; x < size - 1; x++) if (m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) score += 3;
    for (y = 0; y < size; y++) for (x = 0; x < size; x++) if (m[y][x]) dark++;
    line = size * size; score += (Math.ceil(Math.abs(dark * 20 - line * 10) / line) - 1) * 10;
    return score;
  }
  window.DeskQR = function (text) {
    var m = make(text); if (!m) return "";
    var size = m.length, path = "";
    for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) if (m[y][x]) path += "M" + (x + 4) + " " + (y + 4) + "h1v1h-1z";
    var w = size + 8;
    return "data:image/svg+xml," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 " + w + " " + w + "' shape-rendering='crispEdges'><rect width='" + w + "' height='" + w + "' fill='#fff'/><path d='" + path + "' fill='#000'/></svg>");
  };
  window.DeskQR.modules = function (text) { var m = make(text); return m ? m.length + 8 : 0; };
})();
