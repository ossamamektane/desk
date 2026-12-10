// Installed once, for this user only (no admin, nothing outside the user's own folders), like most Windows apps:
// the downloaded .exe copies itself to %LOCALAPPDATA%\Programs\NAME and starts from there, so it's in the Start menu
// (search it, pin it to Start or the taskbar), in Settings > Apps > Installed apps (to remove it), and opens at
// sign-in from there. A newer download, opened, replaces it (the one running quits first). The old file in Downloads
// can be deleted. One app id (AppUserModelID) for the window, its taskbar button, its shortcut and its notifications.
using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace DeskApp {
  static class Install {
    public static string Dir, Exe, Lnk, Id;
    const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\";
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";

    public static void Paths() {
      var file = new string(Program.Name.Where(c => !Path.GetInvalidFileNameChars().Contains(c)).ToArray()).Trim();
      if (file.Length == 0) file = "Desk";
      Dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", file);
      Exe = Path.Combine(Dir, file + ".exe");
      Lnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), file + ".lnk");
      var id = new string(Program.Name.Where(c => char.IsLetterOrDigit(c) && c < 128).ToArray());
      Id = "Desk.App." + (id.Length == 0 ? "Desk" : id);
      try { SetCurrentProcessExplicitAppUserModelID(Id); } catch { }
    }

    public static bool Here() { return string.Equals(Path.GetFullPath(Application.ExecutablePath), Path.GetFullPath(Exe), StringComparison.OrdinalIgnoreCase); }

    // Started from anywhere else (Downloads): copies itself in (when it's another build), then starts that copy.
    // False when it couldn't (a message said why).
    public static bool CopyAndStart(string[] args) {
      var self = Application.ExecutablePath; bool fresh = !File.Exists(Exe);
      if (fresh || !Same(self, Exe)) {
        Quit();
        Directory.CreateDirectory(Dir);
        var tmp = Exe + ".new"; Exception last = null;
        for (int i = 0; i < 40; i++) {
          try { File.Copy(self, tmp, true); if (File.Exists(Exe)) File.Delete(Exe); File.Move(tmp, Exe); last = null; break; }
          catch (Exception e) { last = e; Thread.Sleep(250); }
        }
        if (last != null) {
          Program.Log("install: " + last.Message);
          MessageBox.Show("Couldn't install " + Program.Name + ": " + last.Message + "\n\nQuit " + Program.Name + " from its icon by the clock, then open this file again.", Program.Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
          return false;
        }
        Program.Log("installed " + Exe);
      }
      Process.Start(new ProcessStartInfo(Exe, string.Join(" ", args.Concat(fresh ? new[] { "--installed" } : new string[0]).ToArray())) { UseShellExecute = false, WorkingDirectory = Dir });
      return true;
    }

    // Each start from its place: the Start menu entry and Settings' entry say where it is and which build.
    public static void Register() {
      try { Shortcut(); } catch (Exception e) { Program.Log("shortcut: " + e.Message); }
      try {
        using (var k = Registry.CurrentUser.CreateSubKey(UninstallKey + Id)) {
          k.SetValue("DisplayName", Program.Name); k.SetValue("DisplayIcon", "\"" + Exe + "\",0");
          k.SetValue("DisplayVersion", typeof(Install).Assembly.GetName().Version.ToString()); k.SetValue("Publisher", Program.Name);
          k.SetValue("InstallLocation", Dir); k.SetValue("UninstallString", "\"" + Exe + "\" --uninstall"); k.SetValue("QuietUninstallString", "\"" + Exe + "\" --uninstall");
          k.SetValue("NoModify", 1, RegistryValueKind.DWord); k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
          k.SetValue("EstimatedSize", (int)(new FileInfo(Exe).Length / 1024), RegistryValueKind.DWord);
        }
      } catch (Exception e) { Program.Log("register: " + e.Message); }
    }

    // Settings > Apps > Uninstall (Windows asks first): the running one quits, then the app, its entries and its data
    // on this PC go (what's synced stays in the repository's data).
    public static void Remove() {
      Quit(); Thread.Sleep(1500);
      try { if (File.Exists(Lnk)) File.Delete(Lnk); } catch (Exception e) { Program.Log("uninstall: " + e.Message); }
      try { Registry.CurrentUser.DeleteSubKeyTree(UninstallKey + Id, false); } catch { }
      try { using (var k = Registry.CurrentUser.CreateSubKey(RunKey)) k.DeleteValue(Program.Name, false); } catch { }
      // This file can't delete itself while it runs: a hidden cmd does once it has ended.
      var cmd = "/c ping -n 4 127.0.0.1 >nul & rmdir /s /q \"" + Dir + "\" & rmdir /s /q \"" + Program.Home + "\"";
      Process.Start(new ProcessStartInfo("cmd.exe", cmd) { CreateNoWindow = true, UseShellExecute = false, WindowStyle = ProcessWindowStyle.Hidden, WorkingDirectory = Path.GetTempPath() });
    }

    // The running one (if any) quits: before it's replaced or removed.
    static void Quit() {
      try { EventWaitHandle q; if (EventWaitHandle.TryOpenExisting(QuitName, out q)) using (q) q.Set(); } catch { }
    }
    public static string QuitName { get { return "Local\\" + Program.Name + ".desk.quit"; } }

    static bool Same(string a, string b) {
      try {
        if (new FileInfo(a).Length != new FileInfo(b).Length) return false;
        using (var fa = File.OpenRead(a)) using (var fb = File.OpenRead(b)) {
          var x = new byte[65536]; var y = new byte[65536]; int n;
          while ((n = fa.Read(x, 0, x.Length)) > 0) { int m = 0; while (m < n) { int r = fb.Read(y, m, n - m); if (r <= 0) return false; m += r; } for (int i = 0; i < n; i++) if (x[i] != y[i]) return false; }
        }
        return true;
      } catch { return false; }
    }

    static void Shortcut() {
      var link = (IShellLinkW)new CShellLink();
      link.SetPath(Exe); link.SetWorkingDirectory(Dir); link.SetIconLocation(Exe, 0); link.SetDescription(Program.Name);
      var store = (IPropertyStore)link; var key = new PropertyKey { fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), pid = 5 };
      var pv = new PropVariant { vt = 31, p = Marshal.StringToCoTaskMemUni(Id) };
      try { store.SetValue(ref key, ref pv); store.Commit(); } finally { Marshal.FreeCoTaskMem(pv.p); }
      Directory.CreateDirectory(Path.GetDirectoryName(Lnk));
      ((System.Runtime.InteropServices.ComTypes.IPersistFile)link).Save(Lnk, true);
      Marshal.ReleaseComObject(link);
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SetCurrentProcessExplicitAppUserModelID(string id);
    [ComImport, Guid("00021401-0000-0000-C000-000000000046")] class CShellLink { }
    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")]
    interface IShellLinkW {
      void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder file, int max, IntPtr data, int flags);
      void GetIDList(out IntPtr pidl);
      void SetIDList(IntPtr pidl);
      void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder name, int max);
      void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string name);
      void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder dir, int max);
      void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string dir);
      void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder args, int max);
      void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string args);
      void GetHotkey(out short key);
      void SetHotkey(short key);
      void GetShowCmd(out int cmd);
      void SetShowCmd(int cmd);
      void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int max, out int index);
      void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path, int index);
      void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path, int reserved);
      void Resolve(IntPtr hwnd, int flags);
      void SetPath([MarshalAs(UnmanagedType.LPWStr)] string file);
    }
    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99")]
    interface IPropertyStore {
      void GetCount(out uint count);
      void GetAt(uint index, out PropertyKey key);
      void GetValue(ref PropertyKey key, IntPtr value);
      void SetValue(ref PropertyKey key, ref PropVariant value);
      void Commit();
    }
    [StructLayout(LayoutKind.Sequential, Pack = 4)] struct PropertyKey { public Guid fmtid; public uint pid; }
    // A PROPVARIANT holding a string (VT_LPWSTR): 16 bytes on 32- and 64-bit Windows alike.
    [StructLayout(LayoutKind.Explicit, Size = 16)] struct PropVariant { [FieldOffset(0)] public ushort vt; [FieldOffset(8)] public IntPtr p; }
  }
}
