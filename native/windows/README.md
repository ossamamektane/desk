# Windows app

`FILE.exe` in the repository's Releases ("apps"), built by the Apps workflow on GitHub's Windows computers
(`build.sh`). One file: opened, it installs itself for this user (no admin) in `%LOCALAPPDATA%\Programs\NAME`, in
the Start menu (search it, pin it) and in Settings > Apps > Installed apps (Uninstall removes it, its entries and its
data on this PC), then starts from there; the downloaded file can be deleted. A newer download, opened, replaces it
(`Install.cs`). It shows the site (`OWNER.github.io/REPO/`, from the repository's name)
in a window with Microsoft's WebView2. The site is loaded live, so a site change never needs a new `.exe`.

- **Windows 7 (SP1) to 11:** WebView2 is part of 10 and 11; on 7, 8 and 8.1 the app offers its download (there
  WebView2 stays at 109, the last for them, which is enough). It needs .NET 4.5 or later: part of 8 to 11; on 7
  Windows offers it. So `Desk.csproj` keeps .NET 4.5 and WebView2 1.0.1518 (109's time): a newer one may not start
  on those Windows.

- **Data:** the site's own storage, kept in `%LOCALAPPDATA%\NAME\WebView2`, like a browser's; synced as on the web.
- **Reminders:** Routine sends its next reminders to the Windows app, which keeps the timer running even when the WebView is hidden. They appear as tray notifications; simultaneous reminders are combined. The app remembers delivered reminder IDs to avoid repeating them after a restart. It catches recent reminders after sleep, but does not promise delivery while the computer sleeps or Windows suppresses notifications. Other apps can also send their own notifications.
- **Badge:** the tray and window icon show the number of things needing attention (up to 99+). The tray tooltip has the full number. Right-click the tray icon and choose **Test Notification** to check Windows can show one.
- Closing the window keeps Desk running by the clock. **Quit** in the tray menu ends it; **Open at Sign-In** controls starting it after sign-in. The PC must be running, and Windows notification settings or Focus can suppress a balloon.
- **Links** that aren't the site open in the default browser.
- **No connection** when it opens: a plain page says so, and it tries again every 15 seconds and when the network
  comes back.
- Not signed (no paid certificate): Windows may warn the first time: **More info › Run anyway**.
- Started again while open: the open one comes to the front. Its window's place and size are kept.

The build checks that it installs itself, that removing it leaves nothing, that its icon is Desk's, that a reminder message reaches the Windows notification call and that the badge changes. GitHub cannot confirm that a person actually saw the balloon; test on a real PC.
