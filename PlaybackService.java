package app.desk;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

// Something playing (Reader): keeps the app running with the screen off, and shows it in a notification and on the
// lock screen with Previous, Pause or Play, and Next (headphone buttons too), like music apps.
// The page tells it (keys.js passes its Media Session on); the buttons go back to the page (MainActivity.media).
// Paused: the notification stays, with Play, until it's swiped away or the app closes.
public final class PlaybackService extends Service {
    static final String CHANNEL = "playing";
    private static final int ID = 7;
    private static PlaybackService running;
    private MediaSession session;
    private PowerManager.WakeLock wake;
    private boolean on;
    private String title = "", app = "", appId = "";

    static void update(Context c, boolean on, String title, String app, String appId) {
        PlaybackService s = running;
        if (s != null) { s.show(on, title, app, appId); return; }
        if (!on) return;
        Intent i = new Intent(c, PlaybackService.class).putExtra("on", true).putExtra("title", title).putExtra("app", app).putExtra("appId", appId);
        try { if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i); } catch (RuntimeException e) { }
    }

    static void end(Context c) {
        try { c.stopService(new Intent(c, PlaybackService.class)); } catch (RuntimeException e) { }
    }

    @SuppressWarnings("deprecation")
    @Override public void onCreate() {
        super.onCreate();
        running = this;
        session = new MediaSession(this, "Desk");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { MainActivity.media("play"); }
            @Override public void onPause() { MainActivity.media("pause"); }
            @Override public void onStop() { MainActivity.media("pause"); }
            @Override public void onSkipToNext() { MainActivity.media("nexttrack"); }
            @Override public void onSkipToPrevious() { MainActivity.media("previoustrack"); }
        });
        if (Build.VERSION.SDK_INT < 26) session.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "desk:playing");
        wake.setReferenceCounted(false);
    }

    @Override public int onStartCommand(Intent i, int flags, int startId) {
        String action = i == null ? null : i.getStringExtra("action");
        if (i == null || "close".equals(action)) { stopSelf(); return START_NOT_STICKY; }
        if (action != null) {
            MainActivity.media(action);
            if (MainActivity.current == null) stopSelf();
            return START_NOT_STICKY;
        }
        show(i.getBooleanExtra("on", false), i.getStringExtra("title"), i.getStringExtra("app"), i.getStringExtra("appId"));
        return START_NOT_STICKY;
    }

    private void show(boolean playing, String t, String a, String id) {
        on = playing;
        title = t == null ? "" : t;
        app = a == null ? "" : a;
        appId = id == null ? "" : id;
        session.setMetadata(new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title.isEmpty() ? app : title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, app).build());
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP
                | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS)
            .setState(on ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, PlaybackState.PLAYBACK_POSITION_UNKNOWN, on ? 1f : 0f).build());
        session.setActive(true);
        Notification n = notification();
        if (on) {
            wake.acquire(4 * 60 * 60 * 1000L);
            try {
                if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
                else startForeground(ID, n);
            } catch (RuntimeException e) { post(n); }
        } else {
            if (wake.isHeld()) wake.release();
            stopForegroundKeepingNotification();
            post(n);
        }
    }

    @SuppressWarnings("deprecation")
    private void stopForegroundKeepingNotification() {
        if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_DETACH); else stopForeground(false);
    }

    private void post(Notification n) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) try { nm.notify(ID, n); } catch (SecurityException e) { }
    }

    @SuppressWarnings("deprecation")
    private Notification notification() {
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        Intent open = new Intent(this, MainActivity.class).putExtra("app", appId).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        b.setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(title.isEmpty() ? app : title)
            .setContentText(app)
            .setContentIntent(PendingIntent.getActivity(this, 70, open, Reminders.flags(PendingIntent.FLAG_UPDATE_CURRENT)))
            .setDeleteIntent(button("close"))
            .setOngoing(on)
            .setShowWhen(false)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .addAction(android.R.drawable.ic_media_previous, "Previous", button("previoustrack"))
            .addAction(on ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play, on ? "Pause" : "Play", button(on ? "pause" : "play"))
            .addAction(android.R.drawable.ic_media_next, "Next", button("nexttrack"))
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2));
        return b.build();
    }

    private PendingIntent button(String action) {
        return PendingIntent.getService(this, action.hashCode(), new Intent(this, PlaybackService.class).putExtra("action", action), Reminders.flags(PendingIntent.FLAG_UPDATE_CURRENT));
    }

    // The app was swiped away: nothing plays any more.
    @Override public void onTaskRemoved(Intent rootIntent) { stopSelf(); }

    @Override public void onDestroy() {
        running = null;
        if (wake.isHeld()) wake.release();
        session.setActive(false);
        session.release();
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(ID);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent i) { return null; }
}
