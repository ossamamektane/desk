package app.desk;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.OutputStream;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

// Desk for Android: one screen with the Desk website (BuildConfig.SITE), like the Mac and iPhone apps.
// - Opens at once and offline: the site's files are kept on the phone (SiteCache). Site changes never need a new app.
// - The pages talk to it through DeskAndroid (keys.js makes it look like the Mac and iPhone apps): reminders
//   (Reminders), notification permission, saving a file, opening links, what's playing (PlaybackService).
// - Back: closes what's open in the app (an editor, a text), then goes to Apps, then leaves.
// - In the background the page rests (no timers), unless something is playing.
// - Android's WebView comes from the Play Store; one older than Chrome 80 can't run the apps: the app says so,
//   with a link to update it (or Open Anyway).
public final class MainActivity extends Activity {
    static MainActivity current;
    private static final int PICK_FILE = 1, SAVE_FILE = 2, ASK_NOTIFY = 3, OLDEST_CHROME = 80;
    private final Handler main = new Handler(Looper.getMainLooper());
    private WebView web;
    private SiteCache cache;
    private SharedPreferences prefs;
    private ValueCallback<Uri[]> picking;
    private String exportText = "";
    private boolean resumed, playing;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        current = this;
        prefs = getSharedPreferences(Reminders.PREFS, MODE_PRIVATE);
        cache = new SiteCache(this, BuildConfig.SITE);
        Reminders.channels(this);
        makeWebView();
        if (BuildConfig.SITE.isEmpty()) message(name() + " Can't Open", "It was built without the site's address.", "");
        else if (chromeVersion() < OLDEST_CHROME && !prefs.getBoolean("oldWebViewOk", false)) oldWebView();
        else open(getIntent());
    }

    private String name() { return getString(R.string.app_name); }

    private void makeWebView() {
        web = new WebView(this);
        web.setBackgroundColor(0xFFF2F2F7);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "DeskAndroid");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        if (Build.VERSION.SDK_INT >= 24) ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest r) { return cache.answer(r.getMethod(), r.getUrl().toString()); }
        });
        setContentView(web);
    }

    // The site, or the app a notification is about (#routine).
    private void open(Intent intent) {
        String app = intent == null ? null : intent.getStringExtra("app");
        web.loadUrl(BuildConfig.SITE + (isApp(app) ? "#" + app : ""));
    }
    private static boolean isApp(String id) { return id != null && id.matches("[a-z0-9-]+") && !"desk".equals(id); }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String app = intent.getStringExtra("app");
        if (isApp(app) && web != null) web.evaluateJavascript("location.hash = '#" + app + "'", null);
    }

    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        if (web != null) { web.onResume(); web.resumeTimers(); }
        reportPermission();
        inFrames("routineNative", "w.routineNative.resume && w.routineNative.resume();");
    }

    @Override protected void onPause() {
        super.onPause();
        resumed = false;
        restIfIdle();
    }

    private void restIfIdle() { if (web != null && !resumed && !playing) { web.onPause(); web.pauseTimers(); } }

    @Override protected void onDestroy() {
        if (current == this) current = null;
        PlaybackService.end(this);
        drop();
        super.onDestroy();
    }

    private void drop() {
        if (web == null) return;
        if (web.getParent() instanceof ViewGroup) ((ViewGroup) web.getParent()).removeView(web);
        web.destroy();
        web = null;
    }

    @Override public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript("!!(window.consigliere && consigliere.back && consigliere.back())", new ValueCallback<String>() {
            @Override public void onReceiveValue(String handled) { if (!"true".equals(handled)) moveTaskToBack(true); }
        });
    }

    // Runs js (about w: Desk's window and each app's frame) in every window that has `name`.
    private void inFrames(String name, String js) {
        if (web == null) return;
        web.evaluateJavascript("(function(){var ws=[window],i;for(i=0;i<window.frames.length;i++)ws.push(window.frames[i]);"
            + "ws.forEach(function(w){try{if(w." + name + "){" + js + "}}catch(e){}});})()", null);
    }

    // ---------- Messages from the pages (keys.js: DeskAndroid.post(app, json)) ----------
    public final class Bridge {
        @JavascriptInterface public String app() {
            try { return new JSONObject().put("platform", "android").put("shell", BuildConfig.SHELL).put("site", BuildConfig.SITE).put("build", BuildConfig.VERSION_CODE).toString(); }
            catch (JSONException e) { return "{\"platform\":\"android\"}"; }
        }
        @JavascriptInterface public void post(final String from, final String json) {
            main.post(new Runnable() { @Override public void run() { onPageMessage(from == null ? "" : from, json); } });
        }
    }

    private void onPageMessage(String from, String json) {
        JSONObject m;
        try { m = new JSONObject(json); } catch (Exception e) { return; }
        String type = m.optString("type");
        if ("apps".equals(type)) Reminders.names(this, m.optJSONArray("apps"));
        else if ("reminders".equals(type)) Reminders.set(this, from, m.optJSONArray("items"));
        else if ("ready".equals(type)) reportPermission();
        else if ("askPermission".equals(type)) askPermission();
        else if ("export".equals(type)) export(m.optString("name", "export.json"), m.optString("text", ""));
        else if ("open".equals(type)) leave(Uri.parse(m.optString("url", "")));
        else if ("checkSite".equals(type) && web != null) web.evaluateJavascript("window.consigliere && consigliere.updateReady && consigliere.updateReady()", null);
        else if ("playing".equals(type)) setPlaying(from, m.optBoolean("on"), m.optString("title", ""));
        // "store", "unstore" (the Mac and iPhone apps keep the pages' storage; Android's WebView keeps its own),
        // "badge" (Android has no number on app icons for this) and "audioMix" (iPhone only): nothing to do.
    }

    // ---------- Notifications ----------
    private boolean notifyAllowed() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        return Build.VERSION.SDK_INT < 24 || nm == null || nm.areNotificationsEnabled();
    }
    private void reportPermission() {
        String p = notifyAllowed() ? "granted" : Build.VERSION.SDK_INT >= 33 && !prefs.getBoolean("askedNotify", false) ? "default" : "denied";
        inFrames("routineNative", "w.routineNative.permission('" + p + "');");
    }
    private void askPermission() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                && (!prefs.getBoolean("askedNotify", false) || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) {
            prefs.edit().putBoolean("askedNotify", true).apply();
            requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, ASK_NOTIFY);
            return;
        }
        // Turned off: Android won't ask again, so this app's notification settings open.
        if (!notifyAllowed() && Build.VERSION.SDK_INT >= 26) {
            try { startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())); } catch (RuntimeException e) { }
        }
        reportPermission();
    }
    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        if (code == ASK_NOTIFY) reportPermission();
    }

    // ---------- Playing (Reader) ----------
    private void setPlaying(String from, boolean on, String title) {
        playing = on;
        PlaybackService.update(this, on, title, Reminders.nameOf(this, from), from);
        restIfIdle();
    }
    // From the notification's buttons, the lock screen and headphones: play, pause, previoustrack, nexttrack.
    static void media(String action) {
        MainActivity a = current;
        if (a == null || a.web == null || action == null || !action.matches("[a-z]+")) return;
        a.web.onResume();
        a.web.resumeTimers();
        a.inFrames("deskMedia", "w.deskMedia('" + action + "');");
    }

    // ---------- Files ----------
    private void export(String fileName, String text) {
        exportText = text;
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(fileName.endsWith(".json") ? "application/json" : "text/plain").putExtra(Intent.EXTRA_TITLE, fileName);
        try { startActivityForResult(i, SAVE_FILE); }
        catch (RuntimeException e) {
            // No Files app: share it instead.
            try { startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), fileName)); } catch (RuntimeException e2) { }
        }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == PICK_FILE) {
            if (picking != null) picking.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            picking = null;
        } else if (code == SAVE_FILE) {
            if (result == RESULT_OK && data != null && data.getData() != null) {
                try {
                    OutputStream out = getContentResolver().openOutputStream(data.getData());
                    if (out != null) { out.write(exportText.getBytes("UTF-8")); out.close(); }
                } catch (Exception e) { }
            }
            exportText = "";
        }
    }

    private final class Chrome extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (picking != null) picking.onReceiveValue(null);
            picking = callback;
            try { startActivityForResult(params.createIntent(), PICK_FILE); return true; }
            catch (RuntimeException e) {
                try { startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK_FILE); return true; }
                catch (RuntimeException e2) { picking = null; return false; }
            }
        }
    }

    // ---------- Pages and links ----------
    // Links to other websites open in the browser; the site's own pages stay here. desk:open (Try Again) and
    // desk:anyway (Open Anyway) come from the app's own messages.
    private boolean leave(Uri u) {
        String s = u.toString(), scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase();
        if ("desk".equals(scheme)) {
            if ("anyway".equals(u.getSchemeSpecificPart())) prefs.edit().putBoolean("oldWebViewOk", true).apply();
            open(getIntent());
            return true;
        }
        if (s.startsWith(BuildConfig.SITE) || scheme.equals("about") || scheme.equals("data") || scheme.equals("blob") || scheme.equals("javascript")) return false;
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (RuntimeException e) { }
        return true;
    }

    private final class Client extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) { return leave(request.getUrl()); }
        @SuppressWarnings("deprecation")
        @Override public boolean shouldOverrideUrlLoading(WebView view, String url) { return leave(Uri.parse(url)); }
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            return cache.answer(request.getMethod(), request.getUrl().toString());
        }
        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) cantOpen();
        }
        @SuppressWarnings("deprecation")
        @Override public void onReceivedError(WebView view, int code, String description, String url) {
            if (Build.VERSION.SDK_INT < 23) cantOpen();
        }
        @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (request.isForMainFrame() && response.getStatusCode() >= 400) cantOpen();
        }
        // The page's process stopped (low memory): a new one, and the site again.
        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view == web) { drop(); makeWebView(); open(null); }
            return true;
        }
    }

    private void cantOpen() {
        message(name() + " Can't Open", "Connect to the internet once. After that it opens without it too.",
            "<p><button type=\"button\" onclick=\"location.href='desk:open'\">Try Again</button></p>");
    }

    private void oldWebView() {
        message("Update Android System WebView", name() + " needs version " + OLDEST_CHROME + " or newer. It's free in the Play Store.",
            "<p><a href=\"https://play.google.com/store/apps/details?id=com.google.android.webview\">Android System WebView</a></p>"
            + "<p><button type=\"button\" onclick=\"location.href='desk:anyway'\">Open Anyway</button></p>");
    }

    // The app's own message, in the site's look (plain HTML, the light gray page, centered).
    private void message(String title, String text, String more) {
        String html = "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"></head>"
            + "<body bgcolor=\"#f2f2f7\"><table width=\"100%\" height=\"90%\"><tr><td align=\"center\" valign=\"middle\">"
            + "<font size=\"5\"><b>" + escape(title) + "</b></font><p><small>" + escape(text) + "</small></p>" + more
            + "</td></tr></table></body></html>";
        web.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
    }
    private static String escape(String s) { return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"); }

    // The WebView's Chrome version (from its user agent); unknown counts as new enough.
    private int chromeVersion() {
        try {
            Matcher m = Pattern.compile("Chrome/(\\d+)").matcher(WebSettings.getDefaultUserAgent(this));
            return m.find() ? Integer.parseInt(m.group(1)) : Integer.MAX_VALUE;
        } catch (RuntimeException e) { return Integer.MAX_VALUE; }
    }
}
