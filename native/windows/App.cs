// The Windows app: the site in a window (WebView2), like the Mac, iPhone and Android apps. One .exe, nothing to
// install: WebView2's files are inside it and unpacked on first start into %LOCALAPPDATA%\NAME (with the site's data:
// its storage, so everything stays between starts). Closing the window keeps it running by the clock (the tray), so
// reminders still come; it opens at sign-in (unless turned off there). The site is loaded live, so a change to the
// site needs no new .exe. Built by build.sh; see README.md.
using System;
using System.Diagnostics;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace DeskApp {
  static class Program {
    public static string Name = "Desk", Site = "", Home = "", Bin = "";
    public static bool Installed; // --installed: just copied in (Install), it says so once
    public static bool Check; // --check (the build's try.js): writes what each frame's Notification says to log.txt, then quits
    [STAThread]
    static void Main(string[] args) {
      var asm = Assembly.GetExecutingAssembly();
      Name = Read(asm, "name.txt") ?? "Desk"; Site = Read(asm, "site.txt") ?? "";
      Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Name);
      Bin = Path.Combine(Home, "bin", asm.GetName().Version.ToString());
      // Lives in one place (Install): from anywhere else it copies itself there and starts that; Settings removes it.
      Install.Paths();
      if (Array.IndexOf(args, "--uninstall") >= 0) { Install.Remove(); return; }
      if (!Install.Here()) { Install.CopyAndStart(args); return; }
      // Started again (a second double-click, or at sign-in while open): the running one comes to the front.
      bool first; var once = new Mutex(true, "Local\\" + Name + ".desk.app", out first);
      var show = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\" + Name + ".desk.show");
      if (!first) { show.Set(); return; }
      try { Directory.CreateDirectory(Home); Unpack(asm); }
      catch (Exception e) { Log("unpack: " + e); MessageBox.Show("Couldn't start: " + e.Message, Name, MessageBoxButtons.OK, MessageBoxIcon.Error); return; }
      Install.Register(); Installed = Array.IndexOf(args, "--installed") >= 0;
      Log("start " + asm.GetName().Version + ", " + Arch() + ", " + Site);
      Application.ThreadException += (s, e) => Log("error: " + e.Exception);
      AppDomain.CurrentDomain.UnhandledException += (s, e) => Log("error: " + e.ExceptionObject);
      AppDomain.CurrentDomain.AssemblyResolve += (s, e) => {
        var p = Path.Combine(Bin, new AssemblyName(e.Name).Name + ".dll");
        return File.Exists(p) ? Assembly.LoadFrom(p) : null;
      };
      Check = Array.IndexOf(args, "--check") >= 0;
      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      Run(Array.IndexOf(args, "--hidden") >= 0, show);
      GC.KeepAlive(once);
    }
    // Apart from Main, so WebView2 is first needed after AssemblyResolve is set.
    [MethodImpl(MethodImplOptions.NoInlining)]
    static void Run(bool hidden, EventWaitHandle show) { Application.Run(new Window(hidden, show)); }
    static string Read(Assembly a, string n) {
      using (var s = a.GetManifestResourceStream(n)) { if (s == null) return null; using (var r = new StreamReader(s)) return r.ReadToEnd().Trim(); }
    }
    // lib.X.dll -> bin\X.dll; x64.WebView2Loader.dll -> bin\x64\WebView2Loader.dll. Once per version.
    static void Unpack(Assembly a) {
      foreach (var n in a.GetManifestResourceNames()) {
        if (!n.EndsWith(".dll", StringComparison.OrdinalIgnoreCase)) continue;
        var dot = n.IndexOf('.'); var kind = n.Substring(0, dot); var file = n.Substring(dot + 1);
        var dir = kind == "lib" ? Bin : Path.Combine(Bin, kind); var to = Path.Combine(dir, file);
        if (File.Exists(to)) continue;
        Directory.CreateDirectory(dir);
        var tmp = to + "." + Process.GetCurrentProcess().Id + ".tmp";
        using (var s = a.GetManifestResourceStream(n)) using (var f = File.Create(tmp)) s.CopyTo(f);
        try { File.Move(tmp, to); } catch (IOException) { File.Delete(tmp); }
      }
    }
    // What went wrong, kept in %LOCALAPPDATA%\NAME\log.txt (the last 200 lines), for when it doesn't open.
    public static void Log(string line) {
      try {
        var p = Path.Combine(Home, "log.txt");
        var all = File.Exists(p) ? File.ReadAllLines(p) : new string[0];
        var keep = System.Linq.Enumerable.ToList(System.Linq.Enumerable.Skip(all, Math.Max(0, all.Length - 199)));
        keep.Add(DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + line);
        File.WriteAllLines(p, keep);
      } catch { }
    }
    public static string Arch() {
      if (!Environment.Is64BitProcess) return "x86";
      return string.Equals(Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE"), "ARM64", StringComparison.OrdinalIgnoreCase) ? "arm64" : "x64";
    }
    // A page, mail or download link that isn't the site: the default browser.
    public static void Open(string url) {
      try { if (url.StartsWith("https://") || url.StartsWith("http://") || url.StartsWith("mailto:")) Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { }
    }
  }

  class Window : Form {
    readonly Microsoft.Web.WebView2.WinForms.WebView2 web = new Microsoft.Web.WebView2.WinForms.WebView2 { Dock = DockStyle.Fill };
    readonly NotifyIcon tray = new NotifyIcon();
    readonly ToolStripMenuItem atSignIn;
    bool quitting, hidden, toldTray, scheduledTip;
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly Dictionary<string, Reminder> reminders = new Dictionary<string, Reminder>();
    Dictionary<string, long> fired = new Dictionary<string, long>();
    readonly System.Windows.Forms.Timer reminderTimer = new System.Windows.Forms.Timer { Interval = 1000 };
    DateTime lastTip = DateTime.MinValue;
    Icon trayIcon, overlay; string badgeText;
    class Reminder { public string id, title, body; public long date; }
    static long Now() { return (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds; }
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    string Saved(string name) { try { return File.ReadAllText(Path.Combine(Program.Home, name)).Trim(); } catch { return null; } }
    void Save(string name, string text) { try { File.WriteAllText(Path.Combine(Program.Home, name), text); } catch { } }

    public Window(bool startHidden, EventWaitHandle show) {
      hidden = startHidden;
      Text = Program.Name;
      try { Icon = Icons.App(); trayIcon = Icons.Tray(0); } catch (Exception e) { Program.Log("icon: " + e.Message); }
      // --check: the icon Windows read from the .exe is Desk's (white corners, a black letter), not its blank app icon.
      if (Program.Check) try { Program.Log("check toast " + Toast.Check()); } catch (Exception err) { Program.Log("check toast failed " + err.GetType().Name + " " + err.Message); }
      if (Program.Check) try { Program.Log("check icon " + Icons.Check()); } catch (Exception err) { Program.Log("check icon blank " + err.Message); }
      AutoScaleMode = AutoScaleMode.Dpi;
      BackColor = Color.White;
      StartPosition = FormStartPosition.Manual;
      var area = Screen.PrimaryScreen.WorkingArea;
      var size = new Size(Math.Min(1100, area.Width - 80), Math.Min(820, area.Height - 80));
      Bounds = new Rectangle(area.Left + (area.Width - size.Width) / 2, area.Top + (area.Height - size.Height) / 2, size.Width, size.Height);
      // Where it was last time, if that's still on a screen.
      var b = (Saved("window.txt") ?? "").Split(',');
      if (b.Length >= 5 && int.TryParse(b[0], out var x) && int.TryParse(b[1], out var y) && int.TryParse(b[2], out var w) && int.TryParse(b[3], out var h) && w > 200 && h > 200) {
        var r = new Rectangle(x, y, w, h);
        foreach (var s in Screen.AllScreens) if (s.WorkingArea.IntersectsWith(r)) { Bounds = r; if (b[4] == "max") WindowState = FormWindowState.Maximized; break; }
      }
      Controls.Add(web);

      // The tray: a click opens it; its menu: Open, Open at Sign-In, Quit.
      atSignIn = new ToolStripMenuItem("Open at Sign-In") { CheckOnClick = true };
      atSignIn.Click += (s, e) => SetSignIn(atSignIn.Checked);
      var menu = new ContextMenuStrip();
      menu.Items.Add("Open " + Program.Name, null, (s, e) => Bring());
      menu.Items.Add(atSignIn);
      menu.Items.Add(new ToolStripSeparator());
      menu.Items.Add("Quit", null, (s, e) => Quit());
      tray.Icon = trayIcon ?? Icon; tray.Text = Program.Name; tray.ContextMenuStrip = menu; tray.Visible = true;
      tray.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) Bring(); };
      tray.BalloonTipClicked += (s, e) => Clicked(scheduledTip);
      menu.Items.Insert(1, new ToolStripMenuItem("Test Notification", null, (s, e) => { scheduledTip = false; Notify(Program.Name, "Notifications are working."); }));
      try { fired = json.Deserialize<Dictionary<string, long>>(Saved("reminders-fired.json") ?? "{}") ?? new Dictionary<string, long>(); } catch { fired = new Dictionary<string, long>(); }
      reminderTimer.Tick += (s, e) => CheckReminders(); reminderTimer.Start();
      SystemEvents.PowerModeChanged += PowerChanged;
      // Opens at sign-in from the first start, so reminders come after a restart too; turned off in the menu, it stays off.
      var signIn = Saved("sign-in.txt");
      SetSignIn(signIn != "off");

      // A newer build being installed, or Settings removing it: this one quits.
      var quit = new EventWaitHandle(false, EventResetMode.AutoReset, Install.QuitName);
      ThreadPool.RegisterWaitForSingleObject(quit, (s, t) => { try { BeginInvoke((Action)Quit); } catch { } }, null, -1, false);
      if (Program.Installed) Notify(Program.Name + " is installed", "Open it from Start, or pin it to the taskbar. The downloaded file can be deleted.");
      if (Program.Check) Program.Log("check installed " + (Install.Here() && File.Exists(Install.Lnk) && Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\" + Install.Id) != null ? "yes" : "no"));
      ThreadPool.RegisterWaitForSingleObject(show, (s, t) => { try { BeginInvoke((Action)Bring); } catch { } }, null, -1, false);
      Load += (s, e) => Start();
      if (hidden) { Opacity = 0; ShowInTaskbar = false; }
    }

    void SetSignIn(bool on) {
      atSignIn.Checked = on; Save("sign-in.txt", on ? "on" : "off");
      try {
        using (var k = Registry.CurrentUser.CreateSubKey(RunKey)) {
          if (on) k.SetValue(Program.Name, "\"" + Application.ExecutablePath + "\" --hidden"); // its place now, if it was moved
          else k.DeleteValue(Program.Name, false);
        }
      } catch { }
    }

    async void Start() {
      try {
        Microsoft.Web.WebView2.Core.CoreWebView2Environment.SetLoaderDllFolderPath(Path.Combine(Program.Bin, Program.Arch()));
        var env = await Microsoft.Web.WebView2.Core.CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Home, "WebView2"));
        await web.EnsureCoreWebView2Async(env);
      } catch (Microsoft.Web.WebView2.Core.WebView2RuntimeNotFoundException) {
        Program.Log("no WebView2 runtime");
        if (MessageBox.Show(Program.Name + " needs Microsoft Edge WebView2 (part of Windows 10 and 11). Download it now?", Program.Name, MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
          Program.Open("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
        Quit(); return;
      } catch (Exception e) {
        Program.Log("webview: " + e);
        MessageBox.Show("Couldn't start: " + e.Message, Program.Name, MessageBoxButtons.OK, MessageBoxIcon.Error); Quit(); return;
      }
      var core = web.CoreWebView2;
      core.Settings.IsStatusBarEnabled = false;
      core.Settings.IsGeneralAutofillEnabled = true;
      core.Settings.IsPasswordAutosaveEnabled = false;
      // Notifications: the site's own (Notification), in every frame, shown by Windows from the tray.
      await core.AddScriptToExecuteOnDocumentCreatedAsync(@"(function(){var host;try{host=window.top.chrome&&window.top.chrome.webview}catch(e){}if(!host)return;
var N=function(title,o){o=o||{};var me=this;me.title=String(title||'');me.body=String(o.body||'');me.tag=String(o.tag||'');me.close=function(){};
try{window.top.__deskNote=me}catch(e){}try{host.postMessage({type:'notify',title:me.title,body:me.body})}catch(e){}};
N.permission='granted';N.requestPermission=function(cb){if(typeof cb==='function')try{cb('granted')}catch(e){}return Promise.resolve('granted')};
try{Object.defineProperty(window,'Notification',{value:N,configurable:true,writable:true})}catch(e){window.Notification=N}
window.DeskWindows={schedule:function(items){try{host.postMessage({type:'schedule',items:items})}catch(e){}},badge:function(count){try{host.postMessage({type:'badge',count:count})}catch(e){}}};})();");
      core.WebMessageReceived += (sender, e) => {
        try {
          var m = json.DeserializeObject(e.WebMessageAsJson) as Dictionary<string, object>;
          if (m == null || !m.ContainsKey("type")) return;
          var type = Convert.ToString(m["type"]);
          if (type == "notify") { scheduledTip = false; Notify(Value(m, "title"), Value(m, "body")); }
          else if (type == "schedule") SetReminders(m.ContainsKey("items") ? m["items"] as object[] : null);
          else if (type == "badge") { int n; if (int.TryParse(Value(m, "count"), out n)) SetBadge(Math.Max(0, n)); }
        } catch (Exception x) { Program.Log("notification message: " + x.Message); }
      };
      core.PermissionRequested += (s, e) => { if (e.PermissionKind == Microsoft.Web.WebView2.Core.CoreWebView2PermissionKind.Notifications) e.State = Microsoft.Web.WebView2.Core.CoreWebView2PermissionState.Allow; };
      core.NewWindowRequested += (s, e) => { e.Handled = true; Program.Open(e.Uri); };
      core.NavigationStarting += (s, e) => { if (!Ours(e.Uri)) { e.Cancel = true; Program.Open(e.Uri); } };
      core.DocumentTitleChanged += (s, e) => { var t = core.DocumentTitle; Text = string.IsNullOrWhiteSpace(t) || t.StartsWith("http") ? Program.Name : t; };
      core.ProcessFailed += (s, e) => { try { web.Reload(); } catch { } };
      // No internet when it opens (or the site is down): a plain page says so, and it tries again by itself.
      var retry = new System.Windows.Forms.Timer { Interval = 15000 };
      retry.Tick += (s, e) => { retry.Stop(); web.Source = new Uri(Program.Site); };
      var check = new System.Windows.Forms.Timer { Interval = 10000 }; // the apps' frames open in the background
      check.Tick += async (s, e) => {
        check.Stop();
        try {
          await core.ExecuteScriptAsync("(function(){var f=document.querySelector('iframe[name=routine]');if(f&&f.contentWindow.DeskWindows)f.contentWindow.DeskWindows.schedule([{id:'__desk_check_'+Date.now(),date:Date.now()+500,title:'Test',body:'Test'}]);if(window.DeskWindows)DeskWindows.badge(3)})()");
        } catch (Exception x) { Program.Log("check bridge: " + x.Message); }
        var finish = new System.Windows.Forms.Timer { Interval = 3000 };
        finish.Tick += async (a, b) => {
          finish.Stop(); finish.Dispose();
          try { Program.Log("check " + await core.ExecuteScriptAsync("JSON.stringify([['desk',Notification.permission]].concat([].slice.call(document.querySelectorAll('iframe[name]')).map(function(f){try{return [f.name,f.contentWindow.Notification.permission]}catch(e){return [f.name,'?']}})))")); }
          catch (Exception x) { Program.Log("check: " + x.Message); }
          Quit();
        };
        finish.Start();
      };
      core.NavigationCompleted += (s, e) => {
        if (!e.IsSuccess) Program.Log("not loaded: " + e.WebErrorStatus);
        else if (Program.Check && Ours(core.Source) && !check.Enabled) { Program.Log("opened " + core.Source); check.Start(); }
        if (e.IsSuccess || e.WebErrorStatus == Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus.OperationCanceled || !Ours(core.Source)) return;
        core.NavigateToString("<!DOCTYPE html><title>" + Program.Name + "</title><p align=\"center\">No connection. Trying again by itself.</p>");
        retry.Start();
      };
      System.Net.NetworkInformation.NetworkChange.NetworkAvailabilityChanged += (s, e) => { if (e.IsAvailable) try { BeginInvoke((Action)(() => { if (retry.Enabled) { retry.Stop(); web.Source = new Uri(Program.Site); } })); } catch { } };
      Program.Log("webview " + core.Environment.BrowserVersionString);
      web.Source = new Uri(Program.Site);
      if (hidden) BeginInvoke((Action)(() => { Hide(); Opacity = 1; ShowInTaskbar = true; }));
    }

    bool Ours(string url) => url.StartsWith(Program.Site, StringComparison.OrdinalIgnoreCase) || url.StartsWith("about:") || url.StartsWith("data:") || url.StartsWith("blob:") || url.TrimEnd('/') + "/" == Program.Site;

    static string Value(Dictionary<string, object> obj, string key) { object v; return obj.TryGetValue(key, out v) && v != null ? Convert.ToString(v) : ""; }
    void SetReminders(object[] items) {
      if (items == null || items.Length > 60) return; // A malformed message must not erase a valid plan.
      var next = new Dictionary<string, Reminder>();
      foreach (var item in items) {
        var o = item as Dictionary<string, object>; long when;
        if (o == null || !long.TryParse(Value(o, "date"), out when)) return;
        string id = Value(o, "id"), title = Value(o, "title"), body = Value(o, "body");
        if (id.Length == 0 || when <= 0) return;
        next[id] = new Reminder { id = id, date = when, title = title, body = body };
      }
      reminders.Clear(); foreach (var item in next) reminders[item.Key] = item.Value;
      CheckReminders();
    }
    void CheckReminders() {
      long now = Now();
      foreach (var key in fired.Where(x => x.Value < now - 3L * 86400000).Select(x => x.Key).ToArray()) fired.Remove(key);
      var due = reminders.Values.Where(x => x.date <= now && x.date > now - 90000 && !fired.ContainsKey(x.id)).OrderBy(x => x.date).ToArray();
      if (due.Length == 0) return;
      scheduledTip = true;
      if (Toast.Works()) {
        // Toasts stack: each reminder its own, worded by Routine (Say in apps/routine/app.js).
        try { foreach (var x in due) Notify(x.title, x.body); } catch (Exception e) { Program.Log("notification: " + e.Message); return; }
      } else {
        if ((DateTime.UtcNow - lastTip).TotalSeconds < 12) return; // a balloon replaces the one before it
        // One balloon per tray icon: several due together become one, said like Routine says several ("3 Reminders").
        string title = due.Length == 1 ? due[0].title : due.Length + " Reminders";
        var names = due.Select(x => x.title).ToList(); if (names.Count > 4) { names = names.Take(3).ToList(); names.Add((due.Length - 3) + " more"); }
        string body = due.Length == 1 ? due[0].body : due.All(x => x.title == "Reminder") ? "" : names.Count == 1 ? names[0] : string.Join(", ", names.Take(names.Count - 1).ToArray()) + " and " + names[names.Count - 1];
        lastTip = DateTime.UtcNow;
        try { Notify(title, body); } catch (Exception e) { Program.Log("notification: " + e.Message); return; }
      }
      // Only mark them delivered after Windows accepts the notification call.
      foreach (var item in due) fired[item.id] = item.date;
      try { File.WriteAllText(Path.Combine(Program.Home, "reminders-fired.json"), json.Serialize(fired)); } catch (Exception e) { Program.Log("reminder state: " + e.Message); }
      if (Program.Check) Program.Log("check delivered");
    }
    // The count: on the taskbar button (an overlay, as Windows badges) and on the tray icon; the tray's text says it too.
    void SetBadge(int count) {
      badgeText = count > 0 ? count + " to see" : "";
      Icon nextTray = null, nextOverlay = null;
      try { nextTray = Icons.Tray(count); if (count > 0) nextOverlay = Icons.Overlay(count); } catch (Exception e) { Program.Log("badge: " + e.Message); }
      if (nextTray != null) tray.Icon = nextTray; tray.Text = count > 0 ? Program.Name + " (" + count + ")" : Program.Name;
      if (IsHandleCreated) Icons.SetOverlay(Handle, nextOverlay, badgeText);
      var oldTray = trayIcon; trayIcon = nextTray ?? trayIcon; if (oldTray != null && oldTray != trayIcon) oldTray.Dispose();
      var oldOverlay = overlay; overlay = nextOverlay; if (oldOverlay != null) oldOverlay.Dispose();
      if (Program.Check && count == 3) Program.Log("check badge");
    }
    // Windows made (or remade, after Explorer restarts) the taskbar button: its badge goes back on.
    protected override void WndProc(ref Message m) {
      base.WndProc(ref m);
      if (m.Msg == Icons.ButtonCreated && overlay != null) Icons.SetOverlay(Handle, overlay, badgeText);
    }

    // Whether Windows shows notifications now (do not disturb, a full-screen app, a presentation hold them back): in log.txt.
    [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
    static readonly string[] States = { "", "no user", "full screen", "full screen game", "presentation", "on", "quiet hours (first hour)", "app full screen" };
    void Notify(string title, string body) {
      try { int st; if (SHQueryUserNotificationState(out st) == 0) Program.Log("notification (" + (st >= 0 && st < States.Length ? States[st] : st.ToString()) + "): " + title); } catch { }
      // A toast, kept in the Notification Center (Toast.cs); its click, like the balloon's, comes back here.
      bool scheduled = scheduledTip;
      if (Toast.Show(string.IsNullOrEmpty(title) ? Program.Name : title, body ?? "", () => { try { BeginInvoke((Action)(() => Clicked(scheduled))); } catch { } })) return;
      // Windows needs some text: a title alone is shown as the text.
      if (string.IsNullOrEmpty(body)) tray.ShowBalloonTip(10000, "", string.IsNullOrEmpty(title) ? Program.Name : title, ToolTipIcon.None);
      else tray.ShowBalloonTip(10000, title, body, ToolTipIcon.None);
    }

    // A notification clicked: Desk comes up, at Routine for a reminder, else as the page's notification says (onclick).
    void Clicked(bool scheduled) { Bring(); if (scheduled) Call("location.hash=\"#routine\""); else Call("try{var n=window.__deskNote;if(n&&n.onclick)n.onclick({target:n})}catch(e){}"); }

    void Call(string js) { try { web.CoreWebView2?.ExecuteScriptAsync(js); } catch { } }

    void Bring() {
      if (!Visible) Show();
      if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
      Activate(); BringToFront();
    }

    void PowerChanged(object sender, PowerModeChangedEventArgs e) {
      if (e.Mode != PowerModes.Resume || IsDisposed) return;
      try { BeginInvoke((Action)(() => {
        Call("try{var f=document.querySelector('iframe[name=routine]');if(f&&f.contentWindow.routineNative)f.contentWindow.routineNative.resume()}catch(e){}");
        CheckReminders();
      })); } catch { }
    }
    void Quit() { quitting = true; SystemEvents.PowerModeChanged -= PowerChanged; reminderTimer.Stop(); SaveBounds(); tray.Visible = false; Application.Exit(); }

    void SaveBounds() {
      if (!Visible || Opacity == 0) return;
      var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
      Save("window.txt", r.X + "," + r.Y + "," + r.Width + "," + r.Height + "," + (WindowState == FormWindowState.Maximized ? "max" : "normal"));
    }

    // Closing hides it by the clock, so reminders keep coming; Quit (its menu there) ends it.
    protected override void OnFormClosing(FormClosingEventArgs e) {
      if (!quitting && e.CloseReason == CloseReason.UserClosing) {
        e.Cancel = true; SaveBounds(); Hide();
        if (!toldTray) { toldTray = true; if (Saved("told-tray.txt") == null) { Save("told-tray.txt", "1"); tray.ShowBalloonTip(8000, Program.Name, "Still running here, for reminders. Quit from this icon.", ToolTipIcon.None); } }
        return;
      }
      tray.Visible = false;
      base.OnFormClosing(e);
    }
  }
}
