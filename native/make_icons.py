# Makes the app icons from the site's icon.png (square, any size). Run by the GitHub workflow.
#   python3 make_icons.py ../icon.png apple     iPhone/iPad and Mac
#   python3 make_icons.py ../icon.png android   Android
#   iPhone/iPad: the picture as it is (iOS rounds the corners itself).
#   Mac: the picture on a rounded white tile with a soft shadow, like other Mac apps.
#   Android: the picture as it is (old phones), and for Android 8 and newer the same picture on a layer the phone
#   shapes itself (circle, rounded square), its letter as big as on iPhone; plus the notification icon: the
#   letter alone, white on clear (Android colors it).
import json, os, sys
from PIL import Image, ImageDraw, ImageFilter

src = Image.open(sys.argv[1] if len(sys.argv) > 1 else "icon.png").convert("RGBA")
which = sys.argv[2] if len(sys.argv) > 2 else "apple"
here = os.path.dirname(os.path.abspath(__file__))

def flat(size):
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
    tile.paste(flat(824).convert("RGBA"), (100, 100))
    out.paste(tile, (0, 0), mask)
    return out.resize((size, size), Image.LANCZOS)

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

if which == "android":
    android()
else:
    write("iOS", [("icon-1024.png", flat(1024), {"idiom": "universal", "platform": "ios", "size": "1024x1024"})])
    mac_images = []
    for pt in (16, 32, 128, 256, 512):
        for scale in (1, 2):
            mac_images.append(("mac-%d@%dx.png" % (pt, scale), mac(pt * scale), {"idiom": "mac", "size": "%dx%d" % (pt, pt), "scale": "%dx" % scale}))
    write("Mac", mac_images)
print(which, "icons made")
