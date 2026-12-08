# Windows app

`FILE.exe` in the repository's Releases ("apps"), built by the Apps workflow on GitHub's Windows computers
(`build.sh`). One file, nothing to install: it shows the site (`OWNER.github.io/REPO/`, from the repository's name)
in a window with Microsoft's WebView2 (part of Windows 10 and 11; on an older Windows it offers the download). The site
is loaded live, so a site change never needs a new `.exe`.

- **Data:** the site's own storage, kept in `%LOCALAPPDATA%\NAME\WebView2`, like a browser's; synced as on the web.
- **Reminders:** the site's notifications (`Notification`, in every frame) are shown by Windows from the tray icon;
  a click opens the window (and does what the notification's click does). Closing the window keeps it running by the
  clock, so reminders still come; **Quit** is in that icon's menu. It opens at sign-in (hidden, by the clock) from its
  first start; **Open at Sign-In** in that menu turns it off.
- **Links** that aren't the site open in the default browser.
- **No connection** when it opens: a plain page says so, and it tries again every 15 seconds and when the network
  comes back.
- Not signed (no paid certificate): Windows may warn the first time: **More info › Run anyway**.
- Started again while open: the open one comes to the front. Its window's place and size are kept.

Checked only by the build (GitHub has no screen to run it on): try a new build on a real PC.
