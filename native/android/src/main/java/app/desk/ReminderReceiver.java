package app.desk;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

// A reminder's time came: shows it (Reminders), then sets the next ones.
public final class ReminderReceiver extends BroadcastReceiver {
    @SuppressWarnings("deprecation")
    @Override public void onReceive(Context c, Intent i) {
        String app = text(i, "app"), id = text(i, "id"), title = text(i, "title").trim(), body = text(i, "body").trim(), sub = text(i, "sub");
        Reminders.channels(c);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, Reminders.CHANNEL) : new Notification.Builder(c);
        Intent open = new Intent(c, MainActivity.class).putExtra("app", app).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        b.setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(title.isEmpty() ? Reminders.nameOf(c, app) : title)
            .setAutoCancel(true)
            .setWhen(i.getLongExtra("date", System.currentTimeMillis()))
            .setShowWhen(true)
            .setCategory(Notification.CATEGORY_REMINDER)
            .setContentIntent(PendingIntent.getActivity(c, (app + "|" + id).hashCode(), open, Reminders.flags(PendingIntent.FLAG_UPDATE_CURRENT)));
        if (!body.isEmpty()) b.setContentText(body).setStyle(new Notification.BigTextStyle().bigText(body));
        if (!sub.isEmpty() && !title.isEmpty() && !title.equalsIgnoreCase(sub)) b.setSubText(sub);
        if (Build.VERSION.SDK_INT < 26) b.setDefaults(Notification.DEFAULT_ALL).setPriority(Notification.PRIORITY_HIGH);
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) try { nm.notify(app + "|" + id, 1, b.build()); } catch (SecurityException e) { }
        Reminders.schedule(c);
    }

    private static String text(Intent i, String key) { String s = i.getStringExtra(key); return s == null ? "" : s; }
}
