# Makes the app icons from icon.txt (Desk's icon as text, one character per pixel) or a square picture of any size
# (icon.png). Run by the GitHub workflow.
#   python3 make_icons.py icon.txt apple       iPhone/iPad and Mac
#   python3 make_icons.py icon.txt android     Android
#   python3 make_icons.py icon.txt picture     the site's icon.png (1024 by 1024), drawn from icon.txt
#   python3 make_icons.py icon.txt windows     Windows (windows/app.ico: every size Windows shows, each drawn on its own)
#   From icon.txt every size is drawn on its own, whole pixels only, so even the smallest stays sharp.
#   iPhone/iPad: the picture as it is (iOS rounds the corners itself).
#   Mac: the picture on a rounded white tile with a soft shadow, like other Mac apps.
#   Android: the picture as it is (old phones), and for Android 8 and newer the same picture on a layer the phone
#   shapes itself (circle, rounded square), its letter as big as on iPhone; plus the notification icon: the
#   letter alone, white on clear (Android colors it).
import json, os, sys
from PIL import Image, ImageDraw, ImageFilter

path = sys.argv[1] if len(sys.argv) > 1 else "icon.png"
which = sys.argv[2] if len(sys.argv) > 2 else "apple"
here = os.path.dirname(os.path.abspath(__file__))
# icon.txt: its rows of # and . (lines starting with "# " are notes). The letter is 568 of 1024 tall, in the middle.
rows = [l.rstrip("\n") for l in open(path) if l.strip() and not l.startswith("# ")] if path.endswith(".txt") else None
src = None if rows else Image.open(path).convert("RGBA")

def pixels(img, size, height, at=(0, 0), color="black"):
    # The letter drawn on img in a size-by-size square at at, about height tall, each pixel a whole number of pixels.
    n = max(1, round(height / len(rows))); w = max(len(r) for r in rows) * n
    x0, y0 = at[0] + (size - w) // 2, at[1] + (size - n * len(rows)) // 2
    d = ImageDraw.Draw(img)
    for y, r in enumerate(rows):
        for x, ch in enumerate(r):
            if ch == "#": d.rectangle((x0 + x * n, y0 + y * n, x0 + (x + 1) * n - 1, y0 + (y + 1) * n - 1), fill=color)
    return img

def flat(size):
    if rows: return pixels(Image.new("RGB", (size, size), "white"), size, size * 568 / 1024)
    bg = Image.new("RGBA", src.size, "white")
    bg.alpha_composite(src)
    return bg.convert("RGB").resize((size, size), Image.LANCZOS)

def mac(size):
    S = 1024
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    box, radius = (100, 100, 924, 924), 185
    shadow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((100, 112, 924, 936), radius, fill=(0, 0, 0, 80))
    out.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(14)))
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle(box, radius, fill=255)
    tile = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    tile.paste(Image.new("RGBA", (824, 824), "white") if rows else flat(824).convert("RGBA"), (100, 100))
    out.paste(tile, (0, 0), mask)
    out = out.resize((size, size), Image.LANCZOS)
    # From icon.txt the letter goes on after, drawn at this size, so it stays sharp.
    if rows: inner = round(824 * size / S); pixels(out, inner, inner * 568 / 1024, (round(100 * size / S),) * 2)
    return out

def write(folder, images):
    d = os.path.join(here, folder, "Assets.xcassets", "AppIcon.appiconset")
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(here, folder, "Assets.xcassets", "Contents.json"), "w") as f:
        json.dump({"info": {"version": 1, "author": "xcode"}}, f)
    entries = []
    for name, img, entry in images:
        img.save(os.path.join(d, name))
        entries.append(dict(entry, filename=name))
    with open(os.path.join(d, "Contents.json"), "w") as f:
        json.dump({"images": entries, "info": {"version": 1, "author": "xcode"}}, f, indent=1)

def letter(size):
    if rows:  # the letter as big as fits in 84% (20 of 24 dp), whole pixels, white on clear
        img = Image.new("RGBA", (size, size), (255, 255, 255, 0))
        n = max(1, int(size * 0.84 // max(len(rows), max(len(r) for r in rows))))
        return pixels(img, size, n * len(rows), color=(255, 255, 255, 255))
    alpha = flat(1024).convert("L").point(lambda v: 255 - v)  # the dark letter opaque, the white clear
    box = alpha.getbbox() or (0, 0, 1024, 1024)
    half = max(box[2] - box[0], box[3] - box[1]) / 2 / 0.84  # the letter fills 84% (20 of 24 dp)
    cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
    a = alpha.crop((round(cx - half), round(cy - half), round(cx + half), round(cy + half))).resize((size, size), Image.LANCZOS)
    out = Image.new("RGBA", (size, size), (255, 255, 255, 0))
    out.putalpha(a)
    return out

def android():
    res = os.path.join(here, "android", "src", "main", "res")
    for name, scale in (("mdpi", 1), ("hdpi", 1.5), ("xhdpi", 2), ("xxhdpi", 3), ("xxxhdpi", 4)):
        d = os.path.join(res, "mipmap-" + name)
        os.makedirs(d, exist_ok=True)
        flat(round(48 * scale)).save(os.path.join(d, "ic_launcher.png"))
        layer = Image.new("RGB", (round(108 * scale),) * 2, "white")
        layer.paste(flat(round(72 * scale)), (round(18 * scale),) * 2)
        layer.save(os.path.join(d, "ic_launcher_foreground.png"))
        d = os.path.join(res, "drawable-" + name)
        os.makedirs(d, exist_ok=True)
        letter(round(24 * scale)).save(os.path.join(d, "ic_stat.png"))
    d = os.path.join(res, "mipmap-anydpi-v26")
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, "ic_launcher.xml"), "w") as f:
        f.write('<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
                '    <background android:drawable="@android:color/white" />\n    <foreground android:drawable="@mipmap/ic_launcher_foreground" />\n</adaptive-icon>\n')

def windows():
    # An .ico, one image per size, each drawn on its own so the taskbar's and the tray's stay sharp. Every size under
    # 256 is a 32-bit bitmap (what every Windows reads, 7 included); 256 is a 32-bit PNG. (A 24-bit PNG, without alpha,
    # isn't read at all: Windows then shows its blank app icon instead.)
    import io, struct
    sizes = (16, 20, 24, 32, 40, 48, 64, 256)
    blobs = []
    for n in sizes:
        img = flat(n).convert("RGBA")
        if n == 256: b = io.BytesIO(); img.save(b, "PNG"); blobs.append(b.getvalue()); continue
        mask_row = ((n + 31) // 32) * 4
        info = struct.pack("<IiiHHIIiiII", 40, n, n * 2, 1, 32, 0, n * n * 4 + mask_row * n, 0, 0, 0, 0)
        r, g, bl, a = img.split()
        bgra = Image.merge("RGBA", (bl, g, r, a)).transpose(Image.FLIP_TOP_BOTTOM).tobytes()
        blobs.append(info + bgra + b"\0" * (mask_row * n))
    head = struct.pack("<HHH", 0, 1, len(sizes)); at = 6 + 16 * len(sizes); table = b""
    for n, blob in zip(sizes, blobs):
        table += struct.pack("<BBBBHHII", n % 256, n % 256, 0, 0, 1, 32, len(blob), at); at += len(blob)
    with open(os.path.join(here, "windows", "app.ico"), "wb") as f: f.write(head + table + b"".join(blobs))

if which == "picture":
    flat(1024).save(os.path.join(here, "..", "icon.png"), optimize=True)
elif which == "android":
    android()
elif which == "windows":
    windows()
else:
    write("iOS", [("icon-1024.png", flat(1024), {"idiom": "universal", "platform": "ios", "size": "1024x1024"})])
    mac_images = []
    for pt in (16, 32, 128, 256, 512):
        for scale in (1, 2):
            mac_images.append(("mac-%d@%dx.png" % (pt, scale), mac(pt * scale), {"idiom": "mac", "size": "%dx%d" % (pt, pt), "scale": "%dx" % scale}))
    write("Mac", mac_images)
print(which, "icons made")
