// Desk's icon, each size from app.ico itself (every size there is drawn on its own, pixel-sharp: make_icons.py), and
// its badge, the way Windows shows one: on the taskbar button as an overlay (ITaskbarList3, Windows 7 and newer) and
// on the tray icon; the window's own icon stays Desk's. (Never one icon read once and drawn into another size: on a
// scaled screen that showed a corner of it, white, under the badge.)
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace DeskApp {
  static class Icons {
    // All its sizes: Windows takes each size it shows (title bar, taskbar, Alt+Tab) from it.
    public static Icon App() { using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("app.ico")) return new Icon(s); }
    // The size n from app.ico (the nearest one, when it has no n).
    public static Icon App(int n) { using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("app.ico")) return new Icon(s, n, n); }

    // The tray's: Desk's icon at the tray's size, with the count on a black circle at its lower right.
    public static Icon Tray(int count) {
      int n = SystemInformation.SmallIconSize.Width;
      using (var bmp = new Bitmap(n, n)) using (var g = Graphics.FromImage(bmp)) using (var app = App(n)) {
        g.Clear(Color.Transparent); g.DrawIcon(app, new Rectangle(0, 0, n, n));
        if (count > 0) Dot(g, count, n, n * 5 / 8);
        return Make(bmp);
      }
    }
    // The taskbar's overlay: just the count on a black circle (Windows puts it at the button's lower right).
    public static Icon Overlay(int count) {
      int n = SystemInformation.SmallIconSize.Width;
      using (var bmp = new Bitmap(n, n)) using (var g = Graphics.FromImage(bmp)) { g.Clear(Color.Transparent); Dot(g, count, n, n); return Make(bmp); }
    }
    static void Dot(Graphics g, int count, int n, int d) {
      g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
      var r = new RectangleF(n - d, n - d, d, d); g.FillEllipse(Brushes.Black, r);
      string text = count > 99 ? "99+" : count.ToString();
      using (var font = new Font("Arial", d * (text.Length > 2 ? 0.34f : text.Length > 1 ? 0.48f : 0.62f), FontStyle.Bold, GraphicsUnit.Pixel))
      using (var format = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
        g.DrawString(text, font, Brushes.White, r, format);
    }
    static Icon Make(Bitmap bmp) { var h = bmp.GetHicon(); try { return (Icon)Icon.FromHandle(h).Clone(); } finally { DestroyIcon(h); } }
    [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr h);

    // The taskbar button's overlay (null: none). Only once the button exists: Window calls it again on TaskbarButtonCreated.
    static ITaskbarList3 bar;
    public static void SetOverlay(IntPtr hwnd, Icon icon, string text) {
      try {
        if (bar == null) { bar = (ITaskbarList3)new CTaskbarList(); bar.HrInit(); }
        bar.SetOverlayIcon(hwnd, icon == null ? IntPtr.Zero : icon.Handle, text ?? "");
      } catch (Exception e) { Program.Log("overlay: " + e.Message); }
    }
    public static readonly int ButtonCreated = RegisterWindowMessage("TaskbarButtonCreated");
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int RegisterWindowMessage(string name);

    [ComImport, Guid("56FDF344-FD6D-11d0-958A-006097C9A090")] class CTaskbarList { }
    // In its order (COM calls by place): ITaskbarList, ITaskbarList2, then ITaskbarList3 up to SetOverlayIcon.
    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("ea1afb91-9e28-4b86-90e9-9e9f8a5eefaf")]
    interface ITaskbarList3 {
      void HrInit(); void AddTab(IntPtr hwnd); void DeleteTab(IntPtr hwnd); void ActivateTab(IntPtr hwnd); void SetActiveAlt(IntPtr hwnd);
      void MarkFullscreenWindow(IntPtr hwnd, [MarshalAs(UnmanagedType.Bool)] bool full);
      void SetProgressValue(IntPtr hwnd, ulong done, ulong total); void SetProgressState(IntPtr hwnd, int state);
      void RegisterTab(IntPtr tab, IntPtr main); void UnregisterTab(IntPtr tab); void SetTabOrder(IntPtr tab, IntPtr before); void SetTabActive(IntPtr tab, IntPtr main, uint reserved);
      void ThumbBarAddButtons(IntPtr hwnd, uint count, IntPtr buttons); void ThumbBarUpdateButtons(IntPtr hwnd, uint count, IntPtr buttons); void ThumbBarSetImageList(IntPtr hwnd, IntPtr list);
      void SetOverlayIcon(IntPtr hwnd, IntPtr icon, [MarshalAs(UnmanagedType.LPWStr)] string text);
    }
  }
}
