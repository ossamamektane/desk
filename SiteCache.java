package app.desk;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Map;

// The site's files, kept on the phone, so Desk opens at once and without internet (like the Mac and iPhone apps' copy).
// - A file with ?v=N in its address (scripts, an app's page): the kept copy when there is one (a new version has a
//   new address, so it's never old), else downloaded and kept.
// - Anything else (Desk's page, manifest, icons): from the internet when it answers within a few seconds (so
//   changes show at once), else the kept copy.
// - Update checks (?check=) always go to the internet. Other websites (GitHub, the voices) are never touched.
// Files not used for 60 days are deleted.
final class SiteCache {
    private final File dir;
    private final String site;
    private final ConnectivityManager net;

    SiteCache(Context c, String site) {
        this.site = site;
        dir = new File(c.getFilesDir(), "site");
        if (!dir.isDirectory()) dir.mkdirs();
        net = (ConnectivityManager) c.getSystemService(Context.CONNECTIVITY_SERVICE);
        new Thread(new Runnable() { @Override public void run() { prune(); } }).start();
    }

    // Called by the WebView for every request (on its own threads). null: the WebView loads it as usual.
    WebResourceResponse answer(String method, String url) {
        if (site.isEmpty() || !"GET".equalsIgnoreCase(method) || url == null || !url.startsWith(site)) return null;
        int hash = url.indexOf('#');
        if (hash >= 0) url = url.substring(0, hash);
        String path = url.substring(site.length()), query = "";
        int q = path.indexOf('?');
        if (q >= 0) { query = path.substring(q + 1); path = path.substring(0, q); }
        if (("&" + query).contains("&check=")) return null;
        if (path.isEmpty() || path.endsWith("/")) path += "index.html";
        boolean versioned = ("&" + query).matches(".*&v=\\d+(&.*)?");
        File exact = file(versioned ? path + "?" + query : path), any = file(path);
        if (versioned && exact.isFile()) return respond(path, exact);
        if (versioned || online()) {
            try {
                byte[] body = download(url, versioned);
                if (body == null) return null; // not there (404...): the WebView asks itself and shows what the site says
                keep(exact, body);
                if (versioned) keep(any, body);
                return respond(path, new ByteArrayInputStream(body));
            } catch (IOException e) {
                // No answer: the kept copy.
            }
        }
        if (exact.isFile()) return respond(path, exact);
        if (any.isFile()) return respond(path, any);
        return null;
    }

    private boolean online() {
        if (net == null) return true;
        try { NetworkInfo n = net.getActiveNetworkInfo(); return n != null && n.isConnected(); } catch (RuntimeException e) { return true; }
    }

    // The file's bytes, or null when the site doesn't answer 200. IOException: no answer at all (or too slow).
    private static byte[] download(String url, boolean patient) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setConnectTimeout(patient ? 15000 : 4000);
            c.setReadTimeout(patient ? 20000 : 8000);
            c.setUseCaches(false);
            c.setRequestProperty("Cache-Control", "no-cache");
            if (c.getResponseCode() != 200) return null;
            InputStream in = c.getInputStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[16384];
            for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
            in.close();
            return out.toByteArray();
        } finally {
            c.disconnect();
        }
    }

    private void keep(File f, byte[] body) {
        try {
            File part = File.createTempFile("new", ".part", dir);
            FileOutputStream out = new FileOutputStream(part);
            try { out.write(body); } finally { out.close(); }
            if (!part.renameTo(f)) part.delete();
        } catch (IOException e) { }
    }

    private File file(String key) {
        try {
            StringBuilder s = new StringBuilder();
            for (byte b : MessageDigest.getInstance("SHA-1").digest(key.getBytes("UTF-8"))) s.append(String.format("%02x", b));
            return new File(dir, s.toString());
        } catch (Exception e) {
            return new File(dir, Integer.toHexString(key.hashCode()));
        }
    }

    private WebResourceResponse respond(String path, File f) {
        try {
            f.setLastModified(System.currentTimeMillis());
            return respond(path, new FileInputStream(f));
        } catch (IOException e) {
            return null;
        }
    }

    private static WebResourceResponse respond(String path, InputStream body) {
        String type = type(path);
        Map<String, String> headers = new HashMap<String, String>();
        headers.put("Cache-Control", "no-cache");
        return new WebResourceResponse(type, type.startsWith("image/") ? null : "utf-8", 200, "OK", headers, body);
    }

    private static String type(String path) {
        String p = path.toLowerCase();
        String ext = p.lastIndexOf('.') < 0 ? "" : p.substring(p.lastIndexOf('.') + 1);
        if (ext.equals("html") || ext.equals("htm")) return "text/html";
        if (ext.equals("js")) return "text/javascript";
        if (ext.equals("json")) return "application/json";
        if (ext.equals("webmanifest")) return "application/manifest+json";
        if (ext.equals("css")) return "text/css";
        if (ext.equals("png")) return "image/png";
        if (ext.equals("jpg") || ext.equals("jpeg")) return "image/jpeg";
        if (ext.equals("gif")) return "image/gif";
        if (ext.equals("svg")) return "image/svg+xml";
        if (ext.equals("ico")) return "image/x-icon";
        if (ext.equals("webp")) return "image/webp";
        return "text/plain";
    }

    private void prune() {
        File[] files = dir.listFiles();
        if (files == null) return;
        long now = System.currentTimeMillis(), unused = now - 60L * 24 * 3600 * 1000, stale = now - 3600 * 1000;
        for (File f : files) if (f.lastModified() < unused || (f.getName().endsWith(".part") && f.lastModified() < stale)) f.delete();
    }
}
