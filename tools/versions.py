# Gives every changed file a new ?v= number, so browsers and the apps never use an old copy. Nothing to bump by hand.
# Run on the site's folder (index.html, apps.js, apps/): python3 tools/versions.py .
# It also keeps apps.js's list in step with the folders in apps/ (adding or removing an app is just its folder).
# - versions.json remembers each file's content (a short hash) and its number.
# - Each file with ?v= in index.html or in an app's index.html: a new number when its content changed
#   (keys.js, used by every page, has one number everywhere).
# - Each app's folder: a new number when anything in it changed (the new ?v= numbers in its page included).
#   apps.js gets it ("v: N"), so apps.js changes too: Desk sees one new number, reloads when idle and opens
#   the app's newest page. Tests and notes (*.md) don't count: the site doesn't use them. (The worker, worker/, is
#   no app's: Cloudflare deploys it from GitHub.)
# - native/ (the apps' own code): when it changed, SHELL in native/Shared/Core.swift goes up by one. Routine reads
#   it from the site and offers the new app in Settings to older apps. What the build makes there doesn't count.
import hashlib, json, os, re, sys
from urllib.parse import urljoin, urlsplit

root = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else ".")
LEDGER = os.path.join(root, "versions.json")
ledger = json.load(open(LEDGER)) if os.path.exists(LEDGER) else {}
ledger.setdefault("files", {}); ledger.setdefault("apps", {})
REF = re.compile(r'((?:src|href)=")([^"?#]+)\?v=(\d+)(")')
ENTRY = re.compile(r'\{[^{}]*?\bpath:\s*"(apps/([^"/]+)/)"[^{}]*?\}')  # an app's line: its folder, whose name is its ID
SKIP_DIRS, SKIP_FILES = {"tests", ".git"}, {".DS_Store"}
changed = []

def digest(data): return hashlib.sha256(data).hexdigest()[:16]
def read(p): return open(p, "rb").read()
def number(table, key, h, floor):
    e = table.get(key)
    if e is None: table[key] = e = {"v": max(1, floor), "hash": h}
    elif e["hash"] != h: e["v"], e["hash"] = max(e["v"], floor) + 1, h; changed.append(key + " " + str(e["v"]))
    else: e["v"] = max(e["v"], floor)
    return e["v"]
def site_path(page, ref):
    p = os.path.normpath(os.path.join(os.path.dirname(page), ref))
    return os.path.relpath(p, root).replace(os.sep, "/") if p.startswith(root + os.sep) and os.path.isfile(p) else None

apps_js = os.path.join(root, "apps.js")
# The list follows the folders: an app folder (apps/NAME/index.html) without a line gets one at the end; a line
# whose folder is gone is dropped. Lines that stay keep their order and anything else in them (a name: "...").
def sync_list(text):
    m = re.search(r'(var APPS = \[)(.*?)(\n?\];)', text, re.S)
    if not m: return text
    have = [(e.group(0), e.group(2)) for e in ENTRY.finditer(m.group(2))]
    ids = [i for _, i in have]
    kept = [e for e, i in have if os.path.isfile(os.path.join(root, "apps", i, "index.html"))]
    base = os.path.join(root, "apps")
    added = ['{ path: "apps/' + d + '/" }' for d in sorted(os.listdir(base)) if d not in ids and os.path.isfile(os.path.join(base, d, "index.html"))] if os.path.isdir(base) else []
    if len(kept) == len(have) and not added: return text
    return text[:m.start()] + m.group(1) + "\n  " + ",\n  ".join(kept + added) + "\n];" + text[m.end():]
listed = open(apps_js).read(); synced = sync_list(listed)
if synced != listed: open(apps_js, "w").write(synced)
apps = ENTRY.findall(synced)
pages = [os.path.join(root, "index.html")] + [os.path.join(root, path, "index.html") for path, _ in apps]
pages = [p for p in pages if os.path.isfile(p)]

# Desk's icon: icon.png (drawn from native/icon.txt) is published under a name made from its content, icon-HASH.png,
# and every page and manifest.json name that copy. Safari keeps a site's icon by its address and ignores ?v=, so a
# new icon needs a new name to show everywhere at once. The old copy is deleted: one icon, never an outdated one.
ICON = os.path.join(root, "icon.png")
if os.path.isfile(ICON):
    icon_name = "icon-" + digest(read(ICON))[:10] + ".png"
    if not os.path.isfile(os.path.join(root, icon_name)):
        open(os.path.join(root, icon_name), "wb").write(read(ICON)); changed.append(icon_name)
    for f in os.listdir(root):
        if re.fullmatch(r"icon-[0-9a-f]+\.png", f) and f != icon_name: os.remove(os.path.join(root, f))
    ICON_REF = re.compile(r'((?:\.\./)*)icon(?:-[0-9a-f]+)?\.png(?:\?v=\d+)?(?=")')
    for f in pages + [os.path.join(root, "manifest.json")]:
        if not os.path.isfile(f): continue
        t = open(f).read(); n = ICON_REF.sub(lambda m: m.group(1) + icon_name, t)
        if n != t: open(f, "w").write(n)
    ledger["files"].pop("icon.png", None)


# Every file a page loads with ?v= (but apps.js: it changes below), with the biggest number it has now.
floors = {}
for page in pages:
    for m in REF.finditer(open(page).read()):
        sp = site_path(page, m.group(2))
        if sp and sp != "apps.js": floors[sp] = max(floors.get(sp, 0), int(m.group(3)))
versions = {sp: number(ledger["files"], sp, digest(read(os.path.join(root, sp))), floors[sp]) for sp in sorted(floors)}

def rewrite(page, versions):
    text = open(page).read()
    def put(m):
        sp = site_path(page, m.group(2))
        return m.group(1) + m.group(2) + "?v=" + str(versions[sp]) + m.group(4) if sp in versions else m.group(0)
    new = REF.sub(put, text)
    if new != text: open(page, "w").write(new)

for page in pages[1:]: rewrite(page, versions)

# Each app's folder.
def folder_hash(folder):
    h = hashlib.sha256()
    for d, dirs, files in os.walk(folder):
        dirs[:] = sorted(x for x in dirs if x not in SKIP_DIRS)
        for f in sorted(files):
            if f in SKIP_FILES or f.endswith(".md"): continue
            p = os.path.join(d, f); h.update(os.path.relpath(p, folder).encode() + b"\0" + read(p))
    return h.hexdigest()[:16]
app_v = {}
for path, app_id in apps:
    folder = os.path.join(root, path)
    if os.path.isdir(folder): app_v[app_id] = number(ledger["apps"], app_id, folder_hash(folder), 0)

# apps.js: "v: N" in each app's line.
text = open(apps_js).read()
def put_v(m):
    entry, app_id = m.group(0), m.group(2)
    if app_id not in app_v: return entry
    if re.search(r'\bv:\s*\d+', entry): return re.sub(r'\bv:\s*\d+', "v: " + str(app_v[app_id]), entry)
    return re.sub(r'\s*\}$', ", v: " + str(app_v[app_id]) + " }", entry)
new = ENTRY.sub(put_v, text)
if new != text: open(apps_js, "w").write(new)
for page in pages[:1]:
    floor = max([int(m.group(3)) for m in REF.finditer(open(page).read()) if site_path(page, m.group(2)) == "apps.js"] or [0])
    versions["apps.js"] = number(ledger["files"], "apps.js", digest(read(apps_js)), floor)
    rewrite(page, versions)

# The browser's complete offline copy follows the actual pages and their local script/link references.
# Only site files, never data-branch or remote requests. Include file content in the revision so a new
# worker cannot activate until every file of that version has downloaded successfully.
worker_path = os.path.join(root, "offline-worker.js")
if os.path.isfile(worker_path):
    assets = set()
    for page in pages:
        rel = os.path.relpath(page, root).replace(os.sep, "/")
        assets.add(rel)
        for ref in re.findall(r'<(?:script|link|img|source|audio|video)\b[^>]*?\b(?:src|href)="([^"]+)"', open(page).read(), re.I):
            parsed = urlsplit(urljoin("/" + rel, ref))
            if parsed.scheme or parsed.netloc or not parsed.path.startswith("/"): continue
            path = parsed.path.lstrip("/")
            if os.path.isfile(os.path.join(root, path)): assets.add(path + ("?" + parsed.query if parsed.query else ""))
    text = open(worker_path).read()
    template = re.sub(r'^var (?:REVISION|ASSETS) = .*?;$', '', text, flags=re.M)
    h = hashlib.sha256(template.encode())
    for asset in sorted(assets):
        h.update(asset.encode() + b"\0" + read(os.path.join(root, asset.split("?", 1)[0])))
    text = re.sub(r'^var REVISION = .*?;$', 'var REVISION = ' + json.dumps(h.hexdigest()[:16]) + ';', text, flags=re.M)
    text = re.sub(r'^var ASSETS = .*?;$', 'var ASSETS = ' + json.dumps(sorted(assets), separators=(',', ':')) + ';', text, flags=re.M)
    if text != open(worker_path).read(): open(worker_path, 'w').write(text); changed.append('offline-worker.js')

# native/: its source files (not what build.sh, Gradle or make_icons.py make there), SHELL's own number left out.
CORE = os.path.join(root, "native", "Shared", "Core.swift")
if os.path.isfile(CORE):
    SHELL = re.compile(r"let SHELL = (\d+)")
    h, native = hashlib.sha256(), os.path.join(root, "native")
    for d, dirs, files in os.walk(native):
        # windows/: the Windows app shows the site live and never reads SHELL (a new .exe is in Releases by itself).
        dirs[:] = sorted(x for x in dirs if x not in {"web", "build", "Payload", ".gradle", ".git"} and not x.endswith((".xcodeproj", ".xcassets")) and not (d == native and x == "windows"))
        for f in sorted(files):
            if not f.endswith((".swift", ".java", ".xml", ".gradle", ".properties", ".yml", ".sh", ".py", ".js", ".plist")) or f == "Site.swift": continue
            p = os.path.join(d, f); data = read(p)
            if p == CORE: data = SHELL.sub("let SHELL = N", data.decode("utf-8")).encode("utf-8")
            h.update(os.path.relpath(p, native).encode() + b"\0" + data)
    core = open(CORE, encoding="utf-8").read(); now = int(SHELL.search(core).group(1))
    shell = number(ledger.setdefault("native", {}), "SHELL", h.hexdigest()[:16], now)
    if shell != now: open(CORE, "w", encoding="utf-8").write(SHELL.sub("let SHELL = " + str(shell), core, count=1))

json.dump(ledger, open(LEDGER, "w"), indent=1, sort_keys=True); open(LEDGER, "a").write("\n")
print("versions:", ", ".join(changed) if changed else "nothing changed")
