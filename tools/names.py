# Each name is typed in one place only: "name" in a manifest.json ("short_name" only for a shorter Home Screen name). For Desk and every app in
# apps.js this writes it everywhere else it shows, and makes the icon from it:
# - index.html: <title> (name), the home-screen name (short_name), Desk's bar and its no-JavaScript line
# - apps.js: name: "..." of each app (the name in Desk's bar and on Apps)
# - icon.png: the first letter, black, in the pages' serif (Times New Roman), on white, 1024 x 1024
# Renaming one in its manifest renames it everywhere, icon included. Run on the site's folder: python3 tools/names.py .
import html, json, os, re, sys
from PIL import Image, ImageDraw, ImageFont
FONTS = ["/usr/share/fonts/msttcore/times.ttf", "/usr/share/fonts/truetype/msttcorefonts/Times_New_Roman.ttf",
         "/Library/Fonts/Times New Roman.ttf", "/System/Library/Fonts/Supplemental/Times New Roman.ttf",
         "/usr/share/fonts/liberation-serif/LiberationSerif-Regular.ttf", "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf"]
FONT = next(f for f in FONTS if os.path.exists(f))
S, CAP = 1024, 0.40  # canvas, letter height as a part of it
root = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else ".")
done = []

def names(folder):
    m = json.load(open(os.path.join(folder, "manifest.json"), encoding="utf-8"))
    name = str(m.get("name") or "").strip()
    if not name: sys.exit(os.path.join(folder, "manifest.json") + " needs a \"name\".")
    return name, str(m.get("short_name") or name).strip()

def write(path, text, old):
    if text != old:
        open(path, "w", encoding="utf-8").write(text); done.append(os.path.relpath(path, root))

def page(folder, name, short, desk):
    p = os.path.join(folder, "index.html"); old = open(p, encoding="utf-8").read(); n, s = html.escape(name), html.escape(short)
    t = re.sub(r"<title>[^<]*</title>", "<title>" + n + "</title>", old, count=1)
    t = re.sub(r'(<meta name="apple-mobile-web-app-title" content=")[^"]*(")', lambda m: m.group(1) + s + m.group(2), t, count=1)
    if desk:
        t = re.sub(r'(<b id="barTitle">)[^<]*(</b>)', lambda m: m.group(1) + n + m.group(2), t, count=1)
        t = re.sub(r"(<noscript><p[^>]*>)[^<]*?( needs JavaScript\.</p></noscript>)", lambda m: m.group(1) + n + m.group(2), t, count=1)
    write(p, t, old)

def icon(folder, short):
    letter = short[:1].upper() or "?"
    img = Image.new("RGB", (S, S), "white"); d = ImageDraw.Draw(img)
    f = ImageFont.truetype(FONT, 100); b = d.textbbox((0, 0), letter, font=f)
    f = ImageFont.truetype(FONT, int(100 * S * CAP / (b[3] - b[1]))); b = d.textbbox((0, 0), letter, font=f)
    d.text(((S - (b[2] - b[0])) / 2 - b[0], (S - (b[3] - b[1])) / 2 - b[1]), letter, font=f, fill="black")
    out = os.path.join(folder, "icon.png"); old = open(out, "rb").read() if os.path.exists(out) else b""
    img.save(out, optimize=True)
    if open(out, "rb").read() != old: done.append(os.path.relpath(out, root))
    return letter

shown = []
name, short = names(root); page(root, name, short, True); shown.append(name + " " + icon(root, short))
APPS = os.path.join(root, "apps.js"); apps_old = open(APPS, encoding="utf-8").read()
def entry(m):
    e = m.group(0); path = (re.search(r'\bpath:\s*"([^"]+)"', e) or [None, ""])[1]; folder = os.path.join(root, path)
    if not path or not os.path.isfile(os.path.join(folder, "manifest.json")): return e
    n, s = names(folder); page(folder, n, s, False); shown.append(n + " " + icon(folder, s))
    return re.sub(r'(\bname:\s*")[^"]*(")', lambda x: x.group(1) + n.replace("\\", "\\\\").replace('"', '\\"') + x.group(2), e, count=1)
write(APPS, re.sub(r"\{[^{}]*?\bpath:\s*\"[^\"]+\"[^{}]*?\}", entry, apps_old), apps_old)
print("names:", ", ".join(shown) + ("; changed: " + ", ".join(done) if done else ""))
