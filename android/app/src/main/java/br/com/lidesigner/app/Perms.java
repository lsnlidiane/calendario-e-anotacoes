package br.com.lidesigner.app;
import android.annotation.SuppressLint;
import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;

/** Permissões da ligação, pedidas uma de cada vez. */
final class Perms {
  private Perms() {}
  static boolean notif(Context c) { return c.getSystemService(NotificationManager.class).areNotificationsEnabled(); }
  static boolean exact(Context c) { return Build.VERSION.SDK_INT < 31 || c.getSystemService(AlarmManager.class).canScheduleExactAlarms(); }
  static boolean full(Context c) { return Build.VERSION.SDK_INT < 34 || c.getSystemService(NotificationManager.class).canUseFullScreenIntent(); }
  static boolean batt(Context c) { return c.getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(c.getPackageName()); }
  static boolean over(Context c) { return Settings.canDrawOverlays(c); }
  static String missing(Context c) {
    StringBuilder s = new StringBuilder(); if (!notif(c)) s.append(", notificações"); if (!exact(c)) s.append(", alarmes"); if (!full(c)) s.append(", tela cheia"); if (!over(c)) s.append(", aparecer por cima dos outros apps"); if (!batt(c)) s.append(", funcionar com o app fechado");
    return s.length() == 0 ? "" : s.substring(2);
  }
  @SuppressLint("BatteryLife")
  static void askNext(Activity a) {
    Uri p = Uri.parse("package:" + a.getPackageName());
    try {
      if (!notif(a)) {
        if (Build.VERSION.SDK_INT >= 33 && !Agenda.sp(a).getBoolean("askedN", false)) { Agenda.sp(a).edit().putBoolean("askedN", true).apply(); a.requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 3); }
        else a.startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, a.getPackageName()));
      } else if (!exact(a)) a.startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, p));
      else if (!full(a)) a.startActivity(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, p));
      else if (!over(a)) a.startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, p));
      else if (!batt(a)) a.startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, p));
    } catch (ActivityNotFoundException e) { a.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, p)); }
  }
}
