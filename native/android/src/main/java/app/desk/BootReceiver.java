package app.desk;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

// After a restart, an update of the app or a clock change, Android forgets the alarms: they're set again.
public final class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) { Reminders.schedule(c); }
}
