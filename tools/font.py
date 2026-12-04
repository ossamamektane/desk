# Builds look.js (Desk's look: the pixel font, controls and menus) from tools/look.src.js.
# Edit look.src.js, never look.js (this script rewrites it). The pixel pictures (check, radio, arrows) are in
# look.src.js as they are; the ones below only fill @@...@@ marks if a picture is put back as one.
# The font: the 13px bitmaps of Wine's free Tahoma (LGPL), each pixel a square. Download them first:
#   https://gitlab.winehq.org/wine/wine/-/raw/master/fonts/tahoma.sfd   -> /tmp/wtahoma.sfd
#   https://gitlab.winehq.org/wine/wine/-/raw/master/fonts/tahomabd.sfd -> /tmp/wtahomabd.sfd
# Then, from the site's folder: python3 tools/font.py   (and python3 tools/versions.py .)
# SIZE: the bitmaps to use (the sfd files have 8-16px). Change look.src.js's 13px/26px with it.
import base64, io, json, os, sys
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
SIZE, P = 13, 100
SRC = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def parse(path, size):
    L = open(path, encoding="latin-1").read().split("\n")
    i = next(k for k, l in enumerate(L) if l.startswith("BitmapFont: %d " % size))
    asc, desc = map(int, L[i].split()[3:5])
    g, k = {}, i + 1
    while k < len(L) and not L[k].startswith(("BitmapFont:", "EndBitmapFont")):
        l = L[k]
        if l.startswith("BDFChar:"):
            _, enc, w, x0, x1, y0, y1 = list(map(int, l.split()[1:8]))
            k += 1; data = ""
            while k < len(L) and not L[k].startswith(("BDFChar:", "BitmapFont", "EndBitmapFont", "BDFRefChar")): data += L[k].strip(); k += 1
            rows = []
            if x1 >= x0 and y1 >= y0:
                bpr, n = (x1 - x0 + 8) // 8, y1 - y0 + 1
                raw = (base64.a85decode(data) if data else b"").ljust(bpr * n, b"\0")
                for r in range(n):
                    bits = int.from_bytes(raw[r * bpr:(r + 1) * bpr], "big")
                    rows.append([(bits >> (bpr * 8 - 1 - c)) & 1 for c in range(x1 - x0 + 1)])
            g[enc] = (w, x0, y1, rows); continue
        k += 1
    return asc, desc, g

def woff(path, style):
    asc, desc, g = parse(path, SIZE)
    if 32 not in g and 160 in g: g[32] = g[160]  # the bitmaps have no plain space
    order, cmap, glyphs, widths = [".notdef"], {}, {".notdef": TTGlyphPen(None).glyph()}, {".notdef": 5 * P}
    for enc, (w, x0, ytop, rows) in sorted(g.items()):
        if enc < 0: continue
        n = "u%04X" % enc; order.append(n); cmap[enc] = n; pen = TTGlyphPen(None)
        for r, row in enumerate(rows):
            y, c = ytop - r, 0
            while c < len(row):
                if row[c]:
                    s = c
                    while c < len(row) and row[c]: c += 1
                    X0, X1, Y0, Y1 = (x0 + s) * P, (x0 + c) * P, y * P, (y + 1) * P
                    pen.moveTo((X0, Y0)); pen.lineTo((X0, Y1)); pen.lineTo((X1, Y1)); pen.lineTo((X1, Y0)); pen.closePath()
                else: c += 1
        glyphs[n] = pen.glyph(); widths[n] = w * P
    fb = FontBuilder(SIZE * P, isTTF=True); fb.setupGlyphOrder(order); fb.setupCharacterMap(cmap); fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics({n: (widths[n], getattr(glyphs[n], "xMin", 0) or 0) for n in order})
    fb.setupHorizontalHeader(ascent=asc * P, descent=-desc * P)
    fb.setupNameTable({"familyName": "Desk 2005", "styleName": style})
    fb.setupOS2(sTypoAscender=asc * P, sTypoDescender=-desc * P, usWinAscent=asc * P, usWinDescent=desc * P, usWeightClass=700 if style == "Bold" else 400)
    fb.setupPost(); fb.font.flavor = "woff"; out = io.BytesIO(); fb.save(out)
    return base64.b64encode(out.getvalue()).decode()

# Pixel pictures (1 unit = 1px): "#" is black.
def svg(rows, fill="#000"):
    rects = ""
    for y, row in enumerate(rows):
        x = 0
        while x < len(row):
            if row[x] == "#":
                s = x
                while x < len(row) and row[x] == "#": x += 1
                rects += "<rect x='%d' y='%d' width='%d' height='%d'/>" % (s, y, x - s, 1)
            else: x += 1
    t = "<svg xmlns='http://www.w3.org/2000/svg' width='%d' height='%d' shape-rendering='crispEdges' fill='%s'>%s</svg>" % (len(rows[0]), len(rows), fill, rects)
    return "data:image/svg+xml," + t.replace("#", "%23").replace("<", "%3C").replace(">", "%3E")
CHECK = ["...........", "........#..", ".......##..", "#.....###..", "##...###...", "###.###....", ".#####.....", "..###......", "...#.......", "..........."]
RING = ["....#####....", "..##.....##..", ".#.........#.", ".#.........#.", "#...........#", "#...........#", "#...........#", "#...........#", "#...........#", ".#.........#.", ".#.........#.", "..##.....##..", "....#####...."]
DOT = ["....#####....", "..##.....##..", ".#.........#.", ".#...###...#.", "#...#####...#", "#..#######..#", "#..#######..#", "#..#######..#", "#...#####...#", ".#...###...#.", ".#.........#.", "..##.....##..", "....#####...."]
ARROW = ["#######", ".#####.", "..###..", "...#..."]

js = open(os.path.join(root, "tools", "look.src.js")).read()
for k, v in {"@@R@@": woff(os.path.join(SRC, "wtahoma.sfd"), "Regular"), "@@B@@": woff(os.path.join(SRC, "wtahomabd.sfd"), "Bold"),
             "@@check@@": svg(CHECK), "@@radioOff@@": svg(RING), "@@radioOn@@": svg(DOT), "@@arrow@@": svg(ARROW), "@@arrowGray@@": svg(ARROW, "#8e8e93")}.items():
    js = js.replace(k, v)
open(os.path.join(root, "look.js"), "w").write(js)
print("look.js", len(js))
