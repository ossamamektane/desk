// Desk apps (Mac, iPhone, iPad): the part shared by the Mac app and the iPhone/iPad app.
// The app is a window around the Desk website (the shell and every app in apps.js).
// It never needs rebuilding for changes to the site:
// - The page is shown from the app's own copy (desk://app/...), so it opens instantly and offline.
// - Names: the app's address (desk://) and folder (Application Support/Desk) come from its name (APP_NAME, from the
//   site's manifest.json), never written here. Renamed, the next start moves the folder and the saved notes from the
//   previous ones by itself (moveToNewAddress), so nothing keeps an old name and nothing saved is lost.
// - Site: on opening, on coming back, and every 5 minutes, the app downloads the site's files: index.html
//   and what it uses, then every app folder listed in apps.js (its index.html and what that uses).
//   If anything changed it swaps in the new copy and Desk reloads when idle (shell.updateReady).
// - Safety: a new copy must say "ready" within 20 seconds; if it doesn't (broken update), the app goes
//   back to the previous copy and skips that version until the site changes again.
// - Data: localStorage lives in the app (storage.json plus a backup of the last good one), so the data
//   never depends on the browser engine keeping it. The page reads it fresh on every load.
// - Reminders (from Routine) are real notifications (they ring when the app is closed); the badge is the Today count.
//   Messages come from Routine's frame ("routine" handler); calls back go to that same frame (appFrame).
// - Own folder, named like the app (data and site copy). The old Routine apps' folders (old name list below): their
//   data is copied over once, then that folder is never touched again, so an old Routine app still on
//   the Mac can't change Desk.
// - Only a Desk copy is ever shown or kept (its index.html loads shell.js); anything else is ignored.
// SHELL: the apps' build. It goes up by itself when anything in native/ changes (tools/versions.py, Android's code too):
// Routine reads it from the site and offers the new app in Settings.
// SITE (the site's address) is written by build.sh into Shared/Site.swift, from the repository's name.
import Foundation
import WebKit
import UserNotifications
import CryptoKit

let SHELL = 21
// The app's name: "name" in the site's manifest.json (build.sh gives it to Xcode). Menus and the window title use it.
let APP_NAME = (Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String) ?? (Bundle.main.object(forInfoDictionaryKey: "CFBundleName") as? String) ?? "Desk"
// The app's address: its name in small letters and digits ("Desk": desk://app/). A name WebKit keeps for itself gets "app" added.
let APP_SCHEME: String = {
    let s = String(APP_NAME.lowercased().filter { $0.isASCII && ($0.isLetter || $0.isNumber) })
    let first = s.first.map { $0.isLetter } ?? false
    return !first || ["http", "https", "file", "about", "data", "blob", "javascript", "ftp", "ws", "wss"].contains(s) ? s + "app" : s
}()

@MainActor
final class Core: NSObject, WKScriptMessageHandler, WKNavigationDelegate, WKURLSchemeHandler {
    let platform: String
    var web: WKWebView!
    // Filled in by the Mac or iPhone part.
    var onBadge: (Int) -> Void = { _ in }
    var onExport: (String, String) -> Void = { _, _ in }
    var onOpen: (URL) -> Void = { _ in }
    var onSiteChanged: () -> Void = {}
    var isActive: () -> Bool = { true }
    var onAudioMix: (Bool) -> Void = { _ in }
    let notifier = Notifier()

    private var store: [String: String] = [:]
    private var saveLater: DispatchWorkItem?
    private let dir: URL
    private let fetcher = SiteFetcher()
    private var awaitingReady = false
    private var loadCount = 0
    private var checking = false
    private var lastCheck = Date.distantPast
    private var timer: Timer?
    private var pollTimer: Timer?
    private let defaults = UserDefaults.standard
    // The frame Routine runs in (inside Desk), learned from its messages. Calls to routineNative go there.
    private var appFrame: WKFrameInfo?

    private var storeURL: URL { dir.appendingPathComponent("storage.json") }
    private var backupURL: URL { dir.appendingPathComponent("storage-backup.json") }
    private var siteDir: URL { dir.appendingPathComponent("site", isDirectory: true) }
    private var currentDir: URL { siteDir.appendingPathComponent("current", isDirectory: true) }
    private var previousDir: URL { siteDir.appendingPathComponent("previous", isDirectory: true) }
    private var bundleDir: URL { Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true) }
    // The copy being shown: the newest download, or the one inside the app.
    var root: URL { SiteFetcher.isDesk(try? Data(contentsOf: currentDir.appendingPathComponent("index.html"))) ? currentDir : bundleDir }

    init(platform: String) {
        self.platform = platform
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        // The folder is named like the app; the one used before (kept in "folder") moves to it once. If moving fails,
        // the old one stays in use (nothing lost) and the next start tries again.
        let fm = FileManager.default, ud = UserDefaults.standard
        let named = support.appendingPathComponent(APP_NAME, isDirectory: true)
        let before = support.appendingPathComponent(ud.string(forKey: "folder") ?? "Consigliere", isDirectory: true) // old name: the folder before names came from APP_NAME
        if before.path != named.path && !fm.fileExists(atPath: named.path) && fm.fileExists(atPath: before.path) { try? fm.moveItem(at: before, to: named) }
        if fm.fileExists(atPath: named.path) || !fm.fileExists(atPath: before.path) { dir = named; ud.set(APP_NAME, forKey: "folder") } else { dir = before }
        super.init()
        try? fm.createDirectory(at: siteDir, withIntermediateDirectories: true)
        // First start: bring the old Routine app's data (only the data, never its site copy).
        // (Newest first: the first builds of this app, then Routine's.)
        for oldName in ["RightHand", "Routine"] { // old name: the first apps' folders, only read
            let old = support.appendingPathComponent(oldName, isDirectory: true)
            for name in ["storage.json", "storage-backup.json"] where !fm.fileExists(atPath: dir.appendingPathComponent(name).path) {
                try? fm.copyItem(at: old.appendingPathComponent(name), to: dir.appendingPathComponent(name))
            }
        }
        loadStore()
    }

    // ---------- Saved data ----------
    private func loadStore() {
        let fm = FileManager.default
        if let d = try? Data(contentsOf: storeURL), let s = try? JSONDecoder().decode([String: String].self, from: d) {
            store = s
            try? fm.removeItem(at: backupURL)
            try? fm.copyItem(at: storeURL, to: backupURL)
        } else if let d = try? Data(contentsOf: backupURL), let s = try? JSONDecoder().decode([String: String].self, from: d) {
            store = s
        }
    }
    private func storeJSON() -> String {
        guard let d = try? JSONEncoder().encode(store), let s = String(data: d, encoding: .utf8) else { return "{}" }
        return s
    }
    func saveSoon() {
        saveLater?.cancel()
        let work = DispatchWorkItem { [weak self] in self?.saveNow() }
        saveLater = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3, execute: work)
    }
    func saveNow() {
        saveLater?.cancel()
        saveLater = nil
        if let d = try? JSONEncoder().encode(store) { try? d.write(to: storeURL, options: .atomic) }
    }
    // The page asks for the data with prompt("routine:storage") (see bridge.js), so it is always current.
    func answerPrompt(_ text: String) -> String? {
        if text == "routine:storage" { return storeJSON() }
        if text == "routine:moved" { return (try? String(contentsOf: movedURL, encoding: .utf8)) ?? "{}" }
        return nil
    }

    // ---------- Web view ----------
    func makeWebView() -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(self, forURLScheme: APP_SCHEME)
        if oldScheme != APP_SCHEME { config.setURLSchemeHandler(self, forURLScheme: oldScheme) } // only to move the notes saved there
        config.userContentController.add(self, name: "routine")
        // Notes: plays the next part by itself, also inline on iPhone.
        config.mediaTypesRequiringUserActionForPlayback = []
        #if os(iOS)
        config.allowsInlineMediaPlayback = true
        #endif
        // Keep the page's timers running when the window is hidden or in the background (sync, badge, reminders).
        if #available(macOS 14.0, iOS 17.0, *) { config.preferences.inactiveSchedulingPolicy = .none }
        let w = WKWebView(frame: .zero, configuration: config)
        w.navigationDelegate = self
        // No link previews: a long press or a firm click on a row (a note, a task) shows its address in a bubble
        // (its address) instead of acting. Desk's rows are buttons, not pages to peek at.
        w.allowsLinkPreview = false
        if #available(macOS 13.3, iOS 16.4, *) { w.isInspectable = true }
        web = w
        refreshScript()
        return w
    }
    // Before the page runs: the data (as a fallback for prompt) and bridge.js.
    private func refreshScript() {
        let c = web.configuration.userContentController
        c.removeAllUserScripts()
        let bridge = (try? String(contentsOf: bundleDir.appendingPathComponent("bridge.js"), encoding: .utf8)) ?? ""
        let source = "var ROUTINE_SAVED = " + storeJSON() + ";\nvar ROUTINE_APP = {\"platform\":\"" + platform + "\",\"shell\":" + String(SHELL) + ",\"site\":\"" + SITE + "\"};\n" + bridge
        c.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: false)) // every app frame
    }
    func load() {
        refreshScript()
        if moving == .failed || oldScheme == APP_SCHEME { web.load(URLRequest(url: URL(string: (moving == .failed ? oldScheme : APP_SCHEME) + "://app/index.html")!)); return }
        moveToNewAddress()
    }

    // ---------- A new address (the app renamed) ----------
    // The address Desk used before (kept in "scheme"; before that setting existed it was Desk's first name).
    private var oldScheme: String { defaults.string(forKey: "scheme") ?? "consigliere" } // old name: the address before names came from APP_NAME
    // localStorage lives in the app (storage.json), so it doesn't care about the address. Notes keeps its notes in
    // IndexedDB, which belongs to the address: once, a page at the old address reads every database out (moveOut),
    // the app keeps them in moved-notes.json, and a page at the new one writes them in (moveIn, never over something
    // already there). Only then is the new address kept ("scheme"). Anything failing or taking over 20 seconds: Desk
    // opens at the old address this time, nothing lost, and tries again next start. The old address's data is never erased.
    private enum Moving { case no, out, into, failed }
    private var moving = Moving.no
    private var movedURL: URL { dir.appendingPathComponent("moved-notes.json") }
    private static let MOVE_OUT = """
    <!doctype html><meta charset="utf-8"><script>
    (async () => {
      const send = (m) => window.webkit.messageHandlers.routine.postMessage(m);
      try {
        const all = {}, list = indexedDB.databases ? await indexedDB.databases() : [{ name: "notes" }];
        for (const { name } of list) {
          if (!name) continue;
          const db = await new Promise((ok, no) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
          const stores = {};
          for (const s of db.objectStoreNames) stores[s] = await new Promise((ok, no) => {
            const os = db.transaction(s, "readonly").objectStore(s), keys = os.getAllKeys(), values = os.getAll();
            values.onsuccess = () => ok(keys.result.map((k, i) => [k, values.result[i]])); values.onerror = () => no(values.error);
          });
          all[name] = { version: db.version, stores }; db.close();
        }
        send({ type: "moveOut", data: JSON.stringify(all) });
      } catch (e) { send({ type: "moveOut", error: String(e) }); }
    })();
    </script>
    """
    private static let MOVE_IN = """
    <!doctype html><meta charset="utf-8"><script>
    (async () => {
      const send = (m) => window.webkit.messageHandlers.routine.postMessage(m);
      try {
        const all = JSON.parse(window.prompt("routine:moved") || "{}");
        for (const name of Object.keys(all)) {
          const { version, stores } = all[name];
          if (!Object.keys(stores).length) continue; // never an empty database: the app would find no store in it
          const db = await new Promise((ok, no) => {
            const r = indexedDB.open(name, version || 1);
            r.onupgradeneeded = () => { for (const s of Object.keys(stores)) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
            r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
          });
          for (const s of Object.keys(stores)) {
            if (!db.objectStoreNames.contains(s)) continue;
            await new Promise((ok, no) => {
              const t = db.transaction(s, "readwrite"), os = t.objectStore(s);
              for (const [k, v] of stores[s]) { const g = os.getKey(k); g.onsuccess = () => { if (g.result === undefined) os.put(v, k); }; }
              t.oncomplete = ok; t.onerror = () => no(t.error);
            });
          }
          db.close();
        }
        send({ type: "moveIn" });
      } catch (e) { send({ type: "moveIn", error: String(e) }); }
    })();
    </script>
    """
    private func moveToNewAddress() {
        moving = .out
        web.load(URLRequest(url: URL(string: oldScheme + "://app/move-out")!))
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in
            guard let self = self, self.moving == .out || self.moving == .into else { return }
            self.moveFailed()
        }
    }
    private func moveFailed() { moving = .failed; load() }
    private func moved(_ type: String, _ body: [String: Any]) {
        if body["error"] != nil { if moving == .out || moving == .into { moveFailed() }; return }
        if type == "moveOut", moving == .out {
            guard let text = body["data"] as? String, (try? text.write(to: movedURL, atomically: true, encoding: .utf8)) != nil else { moveFailed(); return }
            moving = .into
            web.load(URLRequest(url: URL(string: APP_SCHEME + "://app/move-in")!))
        } else if type == "moveIn", moving == .into {
            moving = .no; defaults.set(APP_SCHEME, forKey: "scheme"); load()
        }
    }
    func start() {
        load()
        notifier.onTap = { [weak self] app in self?.onTapNotification(); self?.openApp(app) }
        UNUserNotificationCenter.current().delegate = notifier
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in self?.checkSite(force: true) }
        timer = Timer.scheduledTimer(timeInterval: 300, target: self, selector: #selector(everyFiveMinutes), userInfo: nil, repeats: true)
        // Every 5 seconds the page asks GitHub for changes from other devices (works with the window hidden too).
        pollTimer = Timer.scheduledTimer(timeInterval: 5, target: self, selector: #selector(poll), userInfo: nil, repeats: true)
    }
    var onTapNotification: () -> Void = {}
    @objc private func everyFiveMinutes() { checkSite() }
    @objc private func poll() { callApp("window.routineNative && routineNative.poll && routineNative.poll()") }
    // Runs JavaScript in Routine's frame (or the main page before Routine has said anything).
    func callApp(_ js: String) {
        guard let web = web else { return }
        if #available(macOS 11.0, iOS 14.0, *), let f = appFrame { web.evaluateJavaScript(js, in: f, in: .page, completionHandler: nil) }
        else { web.evaluateJavaScript(js, completionHandler: nil) }
    }
    // Coming back to the app: catch up on the time, sync, and look for a newer site.
    func resume() {
        callApp("window.routineNative && routineNative.resume && routineNative.resume()")
        reportPermission()
        checkSite()
    }

    // Serves the copy's files (APP_SCHEME://app/...). Never cached.
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        if url.path == "/move-out" || url.path == "/move-in" {
            let data = Data((url.path == "/move-out" ? Core.MOVE_OUT : Core.MOVE_IN).utf8)
            task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Length": String(data.count)])!)
            task.didReceive(data); task.didFinish(); return
        }
        // URLComponents keeps the last "/" of a folder (url.path drops it, which made apps/routine/ a 404).
        var path = (URLComponents(url: url, resolvingAgainstBaseURL: false)?.percentEncodedPath ?? url.path).removingPercentEncoding ?? url.path
        if !path.hasPrefix("/") { path = "/" + path }
        if path.hasSuffix("/") { path += "index.html" } // a folder: its index.html
        let base = root.standardizedFileURL
        var file = base.appendingPathComponent(String(path.dropFirst())).standardizedFileURL
        var isFolder: ObjCBool = false
        if FileManager.default.fileExists(atPath: file.path, isDirectory: &isFolder), isFolder.boolValue { file = file.appendingPathComponent("index.html") }
        let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "json": "application/json; charset=utf-8",
                     "css": "text/css; charset=utf-8", "png": "image/png", "jpg": "image/jpeg", "svg": "image/svg+xml", "ico": "image/x-icon", "txt": "text/plain; charset=utf-8"]
        if file.path.hasPrefix(base.path), let data = try? Data(contentsOf: file) {
            let headers = ["Content-Type": types[file.pathExtension.lowercased()] ?? "application/octet-stream", "Cache-Control": "no-store", "Content-Length": String(data.count)]
            task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
            task.didReceive(data)
        } else {
            task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: ["Content-Length": "0"])!)
            task.didReceive(Data())
        }
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    // A new page load (not a #tab change): a copy that was never confirmed must say "ready" in time.
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        loadCount += 1
        appFrame = nil
        awaitingReady = root == currentDir && defaults.string(forKey: "goodSite") != hashOf(dir: currentDir)
        if awaitingReady { watch(loadCount, tries: 0) }
    }
    private func watch(_ n: Int, tries: Int) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in
            guard let self = self, n == self.loadCount, self.awaitingReady else { return }
            if !self.isActive() && tries < 100 { self.watch(n, tries: tries + 1); return }
            self.rollBack()
        }
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { reportPermission() }
    // If the page's process stops (low memory), show it again.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load() }
    // Links to websites open in the browser; the app's own pages stay here.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        let scheme = (url.scheme ?? "").lowercased()
        if scheme == APP_SCHEME || scheme == oldScheme || scheme == "about" || scheme == "blob" || scheme == "data" { decisionHandler(.allow); return }
        onOpen(url)
        decisionHandler(.cancel)
    }

    // ---------- Messages from the page (toNative in app.js, bridge.js) ----------
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
        if appOf(message.frameInfo) == "routine", ["ready", "reminders", "badge", "askPermission", "export", "checkSite"].contains(type) { appFrame = message.frameInfo } // Routine's frame
        switch type {
        case "moveOut", "moveIn":
            moved(type, body)
        case "store":
            if let k = body["key"] as? String, let v = body["value"] as? String { store[k] = v; saveSoon() }
        case "unstore":
            if let k = body["key"] as? String { store.removeValue(forKey: k); saveSoon() }
        case "ready":
            if awaitingReady { awaitingReady = false; defaults.set(hashOf(dir: currentDir), forKey: "goodSite") }
        case "reminders":
            setReminders(app: appOf(message.frameInfo), body["items"] as? [[String: Any]] ?? [])
        case "apps":
            apps = (body["apps"] as? [[String: Any]] ?? []).compactMap { (a: [String: Any]) -> (id: String, name: String, path: String)? in
                guard let id = a["id"] as? String, let path = a["path"] as? String else { return nil }
                return (id: id, name: a["name"] as? String ?? id, path: path)
            }
        case "badge":
            // The shell sends the total of every app; an app on its own (an older shell) sends its own count.
            badges[appOf(message.frameInfo)] = max(0, (body["count"] as? NSNumber)?.intValue ?? 0)
            let total = badges.values.reduce(0, +)
            onBadge(total)
            // The number on the icon needs notifications allowed (macOS and iOS): ask once, the first time there is one.
            if total > 0 { UNUserNotificationCenter.current().getNotificationSettings { st in
                if st.authorizationStatus == .notDetermined {
                    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in DispatchQueue.main.async { self.onBadge(total); self.reportPermission() } }
                }
            } }
        case "askPermission":
            UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in
                DispatchQueue.main.async { self.reportPermission() }
            }
        case "export":
            onExport(body["name"] as? String ?? "routine.json", body["text"] as? String ?? "")
        case "open":
            if let s = body["url"] as? String, let url = URL(string: s) { onOpen(url) }
        case "checkSite":
            checkSite(force: true)
        case "audioMix":
            // Notes's "Play With Other Audio": share the sound with videos and music (iPhone).
            onAudioMix((body["on"] as? Bool) ?? false)
        default:
            break
        }
    }

    // ---------- Notifications (any app) ----------
    // An app sends { type: "reminders", items: [{ id, date (ms), title, body }] } and { type: "badge", count }.
    // The app is known from the frame it comes from (apps/ID/), so apps never need to say who they are
    // and one app's list never touches another's. Each list is kept (saved), so an app that isn't open
    // keeps its reminders. All lists together: the next 60 (the system's limit is 64).
    // How they look (one design for every app):
    //   Title: the thing itself ("Drink Coffee"). Body: one short detail, or nothing ("Tomorrow at 9:00 AM · 120 MAD").
    //   The app's name is added (as the subtitle) only when more than one app has reminders, so you can tell them apart.
    //   Grouped by app. Tapping one opens that app.
    private var badges: [String: Int] = [:]
    private var reminders: [String: [[String: Any]]] = {
        guard let d = UserDefaults.standard.data(forKey: "reminders"), let r = try? JSONSerialization.jsonObject(with: d) as? [String: [[String: Any]]] else { return [:] }
        return r
    }()
    // The apps, as the shell lists them (from apps.js): { id, name, path }. Nothing about the apps is written here.
    private var apps: [(id: String, name: String, path: String)] = []
    // Which app a frame is: the one whose folder its address is in ("shell" for Desk's own page).
    private func appOf(_ frame: WKFrameInfo) -> String {
        let path = String((URLComponents(url: frame.request.url ?? URL(fileURLWithPath: "/"), resolvingAgainstBaseURL: false)?.percentEncodedPath ?? "/").dropFirst())
        if let a = apps.filter({ !$0.path.isEmpty && path.hasPrefix($0.path) }).max(by: { $0.path.count < $1.path.count }) { return a.id }
        let parts = path.split(separator: "/").map(String.init) // before the shell has said: apps/ID/
        return parts.count >= 2 && parts[0] == "apps" ? parts[1] : "shell"
    }
    private func nameOf(_ app: String) -> String {
        if let a = apps.first(where: { $0.id == app }) { return a.name }
        return app == "shell" ? APP_NAME : app.prefix(1).uppercased() + app.dropFirst()
    }
    private func setReminders(app: String, _ items: [[String: Any]]) {
        // The former Goals app is now Aims. Retire its saved schedule when Aims sends its own.
        if app == "aims" { reminders.removeValue(forKey: "goals") }
        reminders[app] = items.filter { ($0["id"] as? String) != nil && ($0["date"] as? NSNumber) != nil }
            .map { ["id": $0["id"] as! String, "date": $0["date"] as! NSNumber, "title": $0["title"] as? String ?? "", "body": $0["body"] as? String ?? ""] }
        if reminders[app]!.isEmpty { reminders.removeValue(forKey: app) }
        if let d = try? JSONSerialization.data(withJSONObject: reminders) { defaults.set(d, forKey: "reminders") }
        schedule()
    }
    private func schedule() {
        let center = UNUserNotificationCenter.current()
        center.removeAllPendingNotificationRequests()
        let now = Date().timeIntervalSince1970 * 1000
        let upcoming = { (item: [String: Any]) -> Bool in ((item["date"] as? NSNumber)?.doubleValue ?? 0) > now }
        let many = reminders.values.filter { list in list.contains(where: upcoming) }.count > 1
        let all = reminders.flatMap { app, list in list.map { (app, $0) } }
            .filter { upcoming($0.1) }
            .sorted { (($0.1["date"] as? NSNumber)?.doubleValue ?? 0) < (($1.1["date"] as? NSNumber)?.doubleValue ?? 0) }
        for (app, item) in all.prefix(60) {
            let date = Date(timeIntervalSince1970: ((item["date"] as? NSNumber)?.doubleValue ?? 0) / 1000)
            let content = UNMutableNotificationContent()
            let title = (item["title"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            content.title = title.isEmpty ? nameOf(app) : title
            content.body = (item["body"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if many && !title.isEmpty && title.caseInsensitiveCompare(nameOf(app)) != .orderedSame { content.subtitle = nameOf(app) }
            content.sound = .default
            content.threadIdentifier = app
            content.userInfo = ["app": app]
            let when = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: date)
            center.add(UNNotificationRequest(identifier: app + "|" + (item["id"] as? String ?? ""), content: content, trigger: UNCalendarNotificationTrigger(dateMatching: when, repeats: false)), withCompletionHandler: nil)
        }
    }
    // A notification was tapped: show its app.
    func openApp(_ app: String) {
        guard app != "shell", app.range(of: "^[a-z0-9-]+$", options: .regularExpression) != nil else { return }
        web.evaluateJavaScript("location.hash = '#" + app + "'", completionHandler: nil)
    }
    // Tells the page whether notifications are allowed ("granted", "denied" or "default").
    func reportPermission() {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            let p: String
            switch settings.authorizationStatus {
            case .authorized, .provisional: p = "granted"
            case .denied: p = "denied"
            default: p = "default"
            }
            DispatchQueue.main.async { self.callApp("window.routineNative && routineNative.permission('" + p + "')") }
        }
    }

    // ---------- Site updates ----------
    func checkSite(force: Bool = false) {
        if checking || (!force && Date().timeIntervalSince(lastCheck) < 120) { return }
        checking = true
        lastCheck = Date()
        let fetcher = self.fetcher, siteDir = self.siteDir, current = root, bad = defaults.string(forKey: "badSite") ?? ""
        DispatchQueue.global(qos: .utility).async {
            let fresh = fetcher.download(site: SITE, into: siteDir, comparedWith: current, skipHash: bad)
            DispatchQueue.main.async {
                self.checking = false
                if let fresh = fresh { self.install(fresh) }
            }
        }
    }
    private func install(_ fresh: URL) {
        let fm = FileManager.default
        try? fm.removeItem(at: previousDir)
        if fm.fileExists(atPath: currentDir.path) { try? fm.moveItem(at: currentDir, to: previousDir) }
        do { try fm.moveItem(at: fresh, to: currentDir) } catch {
            try? fm.removeItem(at: fresh)
            if fm.fileExists(atPath: previousDir.path) { try? fm.moveItem(at: previousDir, to: currentDir) }
            return
        }
        onSiteChanged()
        // Desk reloads (all apps) when idle: nothing touched, no editor open, nothing playing (shell.js).
        web.evaluateJavaScript("window.shell && shell.updateReady ? shell.updateReady() : location.reload()", completionHandler: nil)
    }
    // The new copy didn't start: go back to the previous one and skip this version.
    private func rollBack() {
        let fm = FileManager.default
        defaults.set(hashOf(dir: currentDir), forKey: "badSite")
        try? fm.removeItem(at: currentDir)
        if fm.fileExists(atPath: previousDir.path) { try? fm.moveItem(at: previousDir, to: currentDir) }
        awaitingReady = false
        onSiteChanged()
        load()
    }
}

// Downloads the site (index.html and every file it uses, then every app folder in apps.js) into a new folder.
// Returns nil when nothing changed, when offline, or when a needed file is missing.
final class Box: @unchecked Sendable { var data: Data? }
final class SiteFetcher {
    private let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData
        c.urlCache = nil
        c.timeoutIntervalForRequest = 20
        c.timeoutIntervalForResource = 60
        return URLSession(configuration: c)
    }()

    private func get(_ site: String, _ path: String) -> Data? {
        let encoded = path.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? path
        guard let url = URL(string: site + encoded + "?t=" + String(Int(Date().timeIntervalSince1970 * 1000))) else { return nil }
        var request = URLRequest(url: url)
        request.cachePolicy = .reloadIgnoringLocalAndRemoteCacheData
        let result = Box()
        let done = DispatchSemaphore(value: 0)
        session.dataTask(with: request) { data, response, _ in
            if let r = response as? HTTPURLResponse, r.statusCode == 200, let data = data { result.data = data }
            done.signal()
        }.resume()
        _ = done.wait(timeout: .now() + 70)
        return result.data
    }

    // Files the page uses: src="..." are needed, href="..." (manifest, icon) are optional.
    static func references(_ html: String) -> [(String, Bool)] {
        guard let re = try? NSRegularExpression(pattern: "\\b(src|href)\\s*=\\s*[\"']([^\"']+)[\"']", options: [.caseInsensitive]) else { return [] }
        var out: [(String, Bool)] = [], seen = Set<String>()
        let ns = html as NSString
        for m in re.matches(in: html, range: NSRange(location: 0, length: ns.length)) {
            let attr = ns.substring(with: m.range(at: 1)).lowercased()
            var v = ns.substring(with: m.range(at: 2)).trimmingCharacters(in: .whitespaces)
            if let i = v.firstIndex(where: { $0 == "?" || $0 == "#" }) { v = String(v[..<i]) }
            if v.hasPrefix("./") { v = String(v.dropFirst(2)) }
            if v.isEmpty || v.contains(":") || v.hasPrefix("/") || v.hasSuffix("/") || seen.contains(v) { continue }
            seen.insert(v)
            out.append((v, attr == "src"))
        }
        return out
    }

    // One page (folder + index.html) and the files it uses. nil when a needed file is missing.
    private func page(_ site: String, _ folder: String) -> [String: Data]? {
        guard let index = get(site, folder + "index.html"), let html = String(data: index, encoding: .utf8), html.lowercased().contains("<html") else { return nil }
        var files: [String: Data] = [folder + "index.html": index]
        // A shared file (../../modal.js) is the site's own file: its path from the top, never above it.
        for (path, needed) in SiteFetcher.references(html) {
            guard let full = SiteFetcher.resolve(folder, path) else { continue }
            if files[full] != nil { continue }
            if let d = get(site, full) { files[full] = d } else if needed { return nil }
        }
        for extra in ["manifest.json", "icon.png"] where folder.isEmpty && files[extra] == nil { if let d = get(site, extra) { files[extra] = d } }
        return files
    }
    // folder + path with ".." and "." worked out; nil when it would leave the site.
    static func resolve(_ folder: String, _ path: String) -> String? {
        var parts: [String] = folder.split(separator: "/").map(String.init)
        for p in path.split(separator: "/").map(String.init) {
            if p == "." || p.isEmpty { continue }
            if p == ".." { if parts.isEmpty { return nil }; parts.removeLast() } else { parts.append(p) }
        }
        return parts.isEmpty ? nil : parts.joined(separator: "/")
    }
    // The app folders in apps.js: path: "apps/NAME/".
    static func appFolders(_ js: String) -> [String] {
        guard let re = try? NSRegularExpression(pattern: "\\bpath\\s*:\\s*[\"']([^\"']+/)[\"']", options: []) else { return [] }
        let ns = js as NSString
        return re.matches(in: js, range: NSRange(location: 0, length: ns.length)).map { ns.substring(with: $0.range(at: 1)) }
            .filter { !$0.contains(":") && !$0.contains("..") && !$0.hasPrefix("/") }
    }

    // Desk's own page (not an app's, not an old Routine copy): it loads shell.js.
    static func isDesk(_ index: Data?) -> Bool {
        guard let d = index, let html = String(data: d, encoding: .utf8) else { return false }
        return html.contains("shell.js")
    }
    func download(site: String, into parent: URL, comparedWith current: URL, skipHash: String) -> URL? {
        guard var files = page(site, ""), SiteFetcher.isDesk(files["index.html"]) else { return nil }
        // Every app. One that can't be downloaded keeps its current copy, so it never stops the others.
        for folder in SiteFetcher.appFolders(String(data: files["apps.js"] ?? Data(), encoding: .utf8) ?? "") {
            if let app = page(site, folder) { files.merge(app) { a, _ in a } }
            else { for (k, v) in SiteFetcher.copy(of: folder, in: current) { files[k] = v } }
        }
        // Nothing changed?
        if files.allSatisfy({ (try? Data(contentsOf: current.appendingPathComponent($0.key))) == $0.value }) { return nil }
        if hashOf(files: files) == skipHash { return nil }
        let fresh = parent.appendingPathComponent("new-" + UUID().uuidString, isDirectory: true)
        do {
            for (path, data) in files {
                let url = fresh.appendingPathComponent(path)
                try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
                try data.write(to: url, options: .atomic)
            }
        } catch {
            try? FileManager.default.removeItem(at: fresh)
            return nil
        }
        return fresh
    }
}

extension SiteFetcher {
    // The files of one folder in the current copy (used when that app can't be downloaded right now).
    static func copy(of folder: String, in current: URL) -> [String: Data] {
        var out: [String: Data] = [:]
        let dir = current.appendingPathComponent(folder, isDirectory: true)
        let base = dir.resolvingSymlinksInPath().standardizedFileURL.path
        if let e = FileManager.default.enumerator(at: dir, includingPropertiesForKeys: [.isRegularFileKey]) {
            for case let url as URL in e {
                guard (try? url.resourceValues(forKeys: [.isRegularFileKey]))?.isRegularFile == true, let d = try? Data(contentsOf: url) else { continue }
                var rel = url.resolvingSymlinksInPath().standardizedFileURL.path
                if rel.hasPrefix(base) { rel = String(rel.dropFirst(base.count)) }
                while rel.hasPrefix("/") { rel = String(rel.dropFirst()) }
                out[folder + rel] = d
            }
        }
        return out
    }
}

// One fingerprint for a set of files (used to remember good and broken versions).
func hashOf(files: [String: Data]) -> String {
    var h = SHA256()
    for key in files.keys.sorted() {
        h.update(data: Data(key.utf8))
        h.update(data: Data([0]))
        h.update(data: files[key]!)
    }
    return h.finalize().map { String(format: "%02x", $0) }.joined()
}
func hashOf(dir: URL) -> String {
    var files: [String: Data] = [:]
    let base = dir.resolvingSymlinksInPath().standardizedFileURL.path
    if let e = FileManager.default.enumerator(at: dir, includingPropertiesForKeys: [.isRegularFileKey]) {
        for case let url as URL in e {
            guard (try? url.resourceValues(forKeys: [.isRegularFileKey]))?.isRegularFile == true, let d = try? Data(contentsOf: url) else { continue }
            var rel = url.resolvingSymlinksInPath().standardizedFileURL.path
            if rel.hasPrefix(base) { rel = String(rel.dropFirst(base.count)) }
            while rel.hasPrefix("/") { rel = String(rel.dropFirst()) }
            files[rel] = d
        }
    }
    return hashOf(files: files)
}

// Shows reminders while the app is in front; tapping one opens the app.
final class Notifier: NSObject, UNUserNotificationCenterDelegate {
    var onTap: (String) -> Void = { _ in }
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .sound, .list])
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void) {
        let app = response.notification.request.content.userInfo["app"] as? String ?? ""
        DispatchQueue.main.async { self.onTap(app) }
        completionHandler()
    }
}
