package app.desk;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Iterator;
import java.util.List;

// Reminders from any app, as real notifications: they ring when the app is closed, and after a restart (BootReceiver).
// An app sends { type: "reminders", items: [{ id, date (ms), title, body }] }. Each app's list is kept, so one app never
// touches another's, and the next 60 of all of them are set as alarms (again after each one rings).
// Like on iPhone: the title is the thing itself, the body one short detail, the app's name only when more than one
// app has reminders. Tapping one opens its app.
final class Reminders {
    static final String PREFS = "desk", CHANNEL = "reminders";
    private static final int MOST = 60;

    static void set(Context c, String app, JSONArray items) {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONObject all = json(p.getString("reminders", "{}"));
        // Aims replaced Goals; do not keep the old schedule alongside the new one.
        if ("aims".equals(app)) all.remove("goals");
        JSONArray kept = new JSONArray();
        for (int i = 0; items != null && i < items.length(); i++) {
            JSONObject it = items.optJSONObject(i);
            if (it == null || it.optString("id").isEmpty() || it.optLong("date") <= 0) continue;
            try { kept.put(new JSONObject().put("id", it.optString("id")).put("date", it.optLong("date")).put("title", it.optString("title")).put("body", it.optString("body"))); }
            catch (JSONException e) { }
        }
        if (kept.length() == 0) all.remove(app);
        else try { all.put(app, kept); } catch (JSONException e) { }
        p.edit().putString("reminders", all.toString()).apply();
        schedule(c);
    }

    // The apps' names, as Desk lists them (apps.js): { id, name }.
    static void names(Context c, JSONArray apps) {
        JSONObject names = new JSONObject();
        for (int i = 0; apps != null && i < apps.length(); i++) {
            JSONObject a = apps.optJSONObject(i);
            if (a != null && !a.optString("id").isEmpty()) try { names.put(a.optString("id"), a.optString("name", a.optString("id"))); } catch (JSONException e) { }
        }
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("names", names.toString()).apply();
    }

    static String nameOf(Context c, String app) {
        String n = json(c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("names", "{}")).optString(app, "");
        if (!n.isEmpty()) return n;
        if (app.isEmpty() || "desk".equals(app)) return c.getString(R.string.app_name);
        return app.substring(0, 1).toUpperCase() + app.substring(1);
    }

    // The next 60 of every app's reminders, as alarms (the ones set before are taken back first).
    static void schedule(Context c) {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        AlarmManager alarms = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) return;
        for (int code = 1, before = p.getInt("alarms", 0); code <= before; code++) {
            PendingIntent old = PendingIntent.getBroadcast(c, code, new Intent(c, ReminderReceiver.class), flags(PendingIntent.FLAG_NO_CREATE));
            if (old != null) { alarms.cancel(old); old.cancel(); }
        }
        JSONObject all = json(p.getString("reminders", "{}"));
        long now = System.currentTimeMillis();
        List<JSONObject> next = new ArrayList<JSONObject>();
        int appsWith = 0;
        for (Iterator<String> keys = all.keys(); keys.hasNext(); ) {
            String app = keys.next();
            JSONArray list = all.optJSONArray(app);
            boolean any = false;
            for (int i = 0; list != null && i < list.length(); i++) {
                JSONObject it = list.optJSONObject(i);
                if (it == null || it.optLong("date") <= now) continue;
                try { next.add(new JSONObject(it.toString()).put("app", app)); any = true; } catch (JSONException e) { }
            }
            if (any) appsWith++;
        }
        Collections.sort(next, new Comparator<JSONObject>() {
            @Override public int compare(JSONObject a, JSONObject b) { return Long.compare(a.optLong("date"), b.optLong("date")); }
        });
        int n = Math.min(MOST, next.size());
        for (int i = 0; i < n; i++) {
            JSONObject it = next.get(i);
            String app = it.optString("app");
            Intent intent = new Intent(c, ReminderReceiver.class)
                .putExtra("app", app).putExtra("id", it.optString("id")).putExtra("date", it.optLong("date"))
                .putExtra("title", it.optString("title")).putExtra("body", it.optString("body"))
                .putExtra("sub", appsWith > 1 ? nameOf(c, app) : "");
            alarm(alarms, it.optLong("date"), PendingIntent.getBroadcast(c, i + 1, intent, flags(PendingIntent.FLAG_UPDATE_CURRENT)));
        }
        p.edit().putInt("alarms", n).apply();
    }

    // On time (exact) when Android allows it, else as close as it allows.
    private static void alarm(AlarmManager alarms, long at, PendingIntent pi) {
        try {
            if (Build.VERSION.SDK_INT >= 31 && !alarms.canScheduleExactAlarms()) alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            else if (Build.VERSION.SDK_INT >= 23) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            else alarms.setExact(AlarmManager.RTC_WAKEUP, at, pi);
        } catch (SecurityException e) {
            alarms.set(AlarmManager.RTC_WAKEUP, at, pi);
        }
    }

    static int flags(int f) { return Build.VERSION.SDK_INT >= 23 ? f | PendingIntent.FLAG_IMMUTABLE : f; }

    // Android 8 and newer: the two kinds of notification, each with its own switch in Settings.
    static void channels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Reminders", NotificationManager.IMPORTANCE_HIGH));
        NotificationChannel playing = new NotificationChannel(PlaybackService.CHANNEL, "Playing", NotificationManager.IMPORTANCE_LOW);
        playing.setShowBadge(false);
        nm.createNotificationChannel(playing);
    }

    static JSONObject json(String s) {
        try { return new JSONObject(s); } catch (JSONException e) { return new JSONObject(); }
    }
}
