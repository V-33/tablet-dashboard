package io.github.v33.dashboard;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.Ringtone;
import android.media.RingtoneManager;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Rings for the reminders you set, also when the screen is off or the app is closed. The list stays in the app's private storage. */
public final class Reminders extends BroadcastReceiver {
  private static final String CHANNEL = "reminders", RING = "ring"; private static final long OLD = 12 * 3600 * 1000L;
  private static SharedPreferences saved(Context c) { return c.getSharedPreferences("reminders", 0); }
  private static JSONArray list(Context c) { try { return new JSONArray(saved(c).getString("list", "[]")); } catch (JSONException e) { return new JSONArray(); } }

  static synchronized void set(Context c, String list) {
    try { new JSONArray(list); } catch (JSONException e) { return; }
    SharedPreferences.Editor e = saved(c).edit().putString("list", list); if (!saved(c).contains("last")) e.putLong("last", System.currentTimeMillis() - 60000); e.commit(); next(c);
  }
  /** One alarm at a time: the earliest reminder that has not rung. */
  private static void next(Context c) {
    long first = Long.MAX_VALUE, last = saved(c).getLong("last", 0); JSONArray all = list(c);
    for (int i = 0; i < all.length(); i++) { long at = all.optJSONObject(i) == null ? 0 : all.optJSONObject(i).optLong("at"); if (at > last && at < first) first = at; }
    AlarmManager alarms = c.getSystemService(AlarmManager.class); PendingIntent ring = PendingIntent.getBroadcast(c, 0, new Intent(c, Reminders.class).setAction(RING), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    alarms.cancel(ring); if (first != Long.MAX_VALUE) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, first, ring);
  }
  @Override public void onReceive(Context c, Intent i) {
    synchronized (Reminders.class) {
      long now = System.currentTimeMillis(), last = saved(c).getLong("last", now); JSONArray all = list(c); boolean chime = false;
      if (last > now) last = now; // the clock was set back
      for (int n = 0; n < all.length(); n++) {
        JSONObject r = all.optJSONObject(n); if (r == null) continue; long at = r.optLong("at"); if (at <= last || at > now || now - at > OLD) continue;
        if (MainActivity.open) chime = true; else show(c, r);
      }
      saved(c).edit().putLong("last", now).commit(); next(c);
      if (chime) try { Ringtone t = RingtoneManager.getRingtone(c.getApplicationContext(), RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)); if (t != null) t.play(); } catch (RuntimeException e) { /* no sound set */ }
    }
  }
  private static void show(Context c, JSONObject r) {
    NotificationManager m = c.getSystemService(NotificationManager.class); m.createNotificationChannel(new NotificationChannel(CHANNEL, "Reminders", NotificationManager.IMPORTANCE_HIGH));
    PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE);
    m.notify(r.optString("key"), 1, new Notification.Builder(c, CHANNEL).setSmallIcon(R("bell", c)).setContentTitle(r.optString("title")).setContentText(r.optString("text")).setContentIntent(open).setAutoCancel(true)
      .setCategory(Notification.CATEGORY_REMINDER).setVisibility(Notification.VISIBILITY_PRIVATE).setWhen(r.optLong("at")).setShowWhen(true).build());
  }
  private static int R(String name, Context c) { return c.getResources().getIdentifier(name, "drawable", c.getPackageName()); }
  static void clear(Context c) { c.getSystemService(NotificationManager.class).cancelAll(); }
}
