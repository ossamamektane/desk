// Windows notifications that stay in the Notification Center (Windows 8, 10 and 11): Windows's own toasts, sent as
// Desk (its Start menu shortcut carries Desk's app ID: Install.cs), so each stays listed there until you clear it, and
// clicking one, while Desk runs, does what clicking the notification does. A tray balloon (Windows 7, or if Windows
// refuses the toast) is only shown, then gone. Called through Windows's own interfaces (combase.dll), so the app
// still needs only .NET 4.5 and runs on Windows 7.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Security;

namespace DeskApp {
  static class Toast {
    [DllImport("combase.dll")] static extern int WindowsCreateString([MarshalAs(UnmanagedType.LPWStr)] string s, int length, out IntPtr hstring);
    [DllImport("combase.dll")] static extern int WindowsDeleteString(IntPtr hstring);
    [DllImport("combase.dll")] static extern int RoGetActivationFactory(IntPtr classId, ref Guid iid, out IntPtr factory);
    [DllImport("combase.dll")] static extern int RoActivateInstance(IntPtr classId, out IntPtr instance);

    [ComImport, Guid("50AC103F-D235-4598-BBEF-98FE4D1A3AD4"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
    interface IToastNotificationManagerStatics {
      [PreserveSig] int CreateToastNotifier(out IntPtr notifier);
      [PreserveSig] int CreateToastNotifierWithId(IntPtr appId, out IntPtr notifier);
    }
    [ComImport, Guid("75927B93-03F3-41EC-91D3-6E5BAC1B38E7"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
    interface IToastNotifier { [PreserveSig] int Show(IntPtr notification); }
    [ComImport, Guid("04124B20-82C6-4229-B109-FD9ED4662B53"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
    interface IToastNotificationFactory { [PreserveSig] int CreateToastNotification(IntPtr content, out IntPtr notification); }
    [ComImport, Guid("6CD0E74E-EE65-4489-9EBF-CA43E87BA637"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
    interface IXmlDocumentIO { [PreserveSig] int LoadXml(IntPtr xml); }
    [ComImport, Guid("997E2675-059E-4E60-8B06-1760917C8B80"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
    interface IToastNotification {
      [PreserveSig] int get_Content(out IntPtr content);
      [PreserveSig] int put_ExpirationTime(IntPtr value);
      [PreserveSig] int get_ExpirationTime(out IntPtr value);
      [PreserveSig] int add_Dismissed(IntPtr handler, out long token);
      [PreserveSig] int remove_Dismissed(long token);
      [PreserveSig] int add_Activated(IntPtr handler, out long token);
    }
    // TypedEventHandler<ToastNotification, object>: Windows calls Invoke when the toast is clicked.
    [ComVisible(true), Guid("AB54DE2D-97D9-5528-B6AD-105AFE156530"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IActivated { [PreserveSig] int Invoke(IntPtr sender, IntPtr args); }
    [ComVisible(true), ClassInterface(ClassInterfaceType.None)]
    public sealed class Activated : IActivated {
      readonly Action click; public Activated(Action click) { this.click = click; }
      public int Invoke(IntPtr sender, IntPtr args) { try { click(); } catch (Exception e) { Program.Log("toast click: " + e.Message); } return 0; }
    }
    static readonly List<Activated> clicks = new List<Activated>(); // kept, so they're there when a toast is clicked later
    static readonly Guid XmlDocumentIid = new Guid("F7F3A506-1E87-42D6-BCFB-B8C809FA5494"), NotificationIid = new Guid("997E2675-059E-4E60-8B06-1760917C8B80");

    static IntPtr H(string s) { IntPtr h; Must(WindowsCreateString(s, s.Length, out h), "string"); return h; }
    static void Must(int hr, string what) { if (hr < 0) throw new COMException("toast " + what + " 0x" + hr.ToString("X8"), hr); }
    static T As<T>(IntPtr p) { return (T)Marshal.GetObjectForIUnknown(p); }
    static object Factory(string cls, Guid iid) {
      IntPtr h = H(cls), f; try { Must(RoGetActivationFactory(h, ref iid, out f), cls); } finally { WindowsDeleteString(h); }
      try { return Marshal.GetObjectForIUnknown(f); } finally { Marshal.Release(f); }
    }

    // Whether this Windows makes Desk's toasts (asked once: Windows 8 and newer do; Windows 7 has none).
    static int works; // 0 not asked, 1 yes, 2 no
    public static bool Works() {
      if (works == 0) { try { Notifier(); works = 1; } catch (Exception e) { works = 2; Program.Log("toast: none here, balloons instead: " + e.Message); } }
      return works == 1;
    }
    // Shows it; false when Windows has no toasts (Windows 7) or refused it (the caller shows a balloon instead).
    public static bool Show(string title, string body, Action click) {
      try { Send(title, body, click); return true; }
      catch (Exception e) { Program.Log("toast: " + e.GetType().Name + " " + e.Message); return false; }
    }
    // --check: Windows makes Desk's notifier and a toast for it (not shown: the build has no one to see it).
    public static string Check() {
      var toast = Make("Desk", "Check", null); Marshal.Release(toast);
      Notifier(); return "ready";
    }

    static IToastNotifier Notifier() {
      var manager = (IToastNotificationManagerStatics)Factory("Windows.UI.Notifications.ToastNotificationManager", typeof(IToastNotificationManagerStatics).GUID);
      IntPtr id = H(Install.Id), n; try { Must(manager.CreateToastNotifierWithId(id, out n), "notifier"); } finally { WindowsDeleteString(id); }
      try { return As<IToastNotifier>(n); } finally { Marshal.Release(n); }
    }
    // The toast: title and text (ToastText02, which Windows 8 and newer all show), clicks go to `click`.
    static IntPtr Make(string title, string body, Action click) {
      string xml = "<toast><visual><binding template=\"ToastText02\"><text id=\"1\">" + SecurityElement.Escape(title ?? "") + "</text><text id=\"2\">" + SecurityElement.Escape(body ?? "") + "</text></binding></visual></toast>";
      IntPtr cls = H("Windows.Data.Xml.Dom.XmlDocument"), doc, docIface, text = H(xml), toast;
      try { Must(RoActivateInstance(cls, out doc), "xml"); } finally { WindowsDeleteString(cls); }
      try {
        try { Must(As<IXmlDocumentIO>(doc).LoadXml(text), "load"); } finally { WindowsDeleteString(text); }
        var iid = XmlDocumentIid; Must(Marshal.QueryInterface(doc, ref iid, out docIface), "document");
        var factory = (IToastNotificationFactory)Factory("Windows.UI.Notifications.ToastNotification", typeof(IToastNotificationFactory).GUID);
        try { Must(factory.CreateToastNotification(docIface, out toast), "create"); } finally { Marshal.Release(docIface); }
      } finally { Marshal.Release(doc); }
      if (click != null) {
        var handler = new Activated(click); IntPtr h = Marshal.GetComInterfaceForObject(handler, typeof(IActivated)); long token;
        try { if (As<IToastNotification>(toast).add_Activated(h, out token) >= 0) { lock (clicks) { clicks.Add(handler); if (clicks.Count > 50) clicks.RemoveAt(0); } } } finally { Marshal.Release(h); }
      }
      return toast;
    }
    static void Send(string title, string body, Action click) {
      IntPtr toast = Make(title, body, click);
      try { Must(Notifier().Show(toast), "show"); } finally { Marshal.Release(toast); }
    }
  }
}
