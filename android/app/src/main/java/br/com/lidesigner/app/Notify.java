package br.com.lidesigner.app;
import android.app.*;
import android.content.*;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.*;

final class Notify {
  private Notify() {}
  static void channels(Context c) {
    NotificationManager nm = c.getSystemService(NotificationManager.class);
    NotificationChannel a = new NotificationChannel(Agenda.CH_CALL, "Ligações das tarefas", NotificationManager.IMPORTANCE_HIGH);
    a.setSound(null, null); a.enableVibration(false); a.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC); a.setDescription("Tela de ligação na hora da tarefa");
    NotificationChannel b = new NotificationChannel(Agenda.CH_REM, "Lembretes", NotificationManager.IMPORTANCE_HIGH);
    b.setVibrationPattern(new long[]{0, 400, 200, 400}); b.setDescription("Avisos antes da hora e ligações perdidas");
    NotificationChannel d = new NotificationChannel(Agenda.CH_BG, "Salvando na nuvem", NotificationManager.IMPORTANCE_MIN);
    nm.createNotificationChannel(a); nm.createNotificationChannel(b); nm.createNotificationChannel(d);
    NotificationChannel e = new NotificationChannel(Agenda.CH_ON, "Ligação com o celular em uso", NotificationManager.IMPORTANCE_LOW); nm.createNotificationChannel(e);
  }
  static String when(long at) {
    Calendar d = Calendar.getInstance(), n = Calendar.getInstance(); d.setTimeInMillis(at);
    String h = new SimpleDateFormat("HH:mm", Locale.ROOT).format(new Date(at));
    boolean today = d.get(Calendar.YEAR) == n.get(Calendar.YEAR) && d.get(Calendar.DAY_OF_YEAR) == n.get(Calendar.DAY_OF_YEAR);
    return today ? "Hoje às " + h : new SimpleDateFormat("dd/MM", Locale.ROOT).format(new Date(at)) + " às " + h;
  }
  static PendingIntent action(Context c, String id, String a) {
    Intent i = new Intent(c, AlarmReceiver.class).setAction(a).putExtra("id", id).setData(android.net.Uri.fromParts("tarefa", id, a));
    return PendingIntent.getBroadcast(c, 5, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
  }
  static Notification.Builder base(Context c, String ch, String id, String title, String text) {
    Notification.Builder b = new Notification.Builder(c, ch).setSmallIcon(R.drawable.ic_bell).setColor(0xFF2D6CC9).setContentTitle(title).setContentText(text)
      .setContentIntent(PendingIntent.getActivity(c, 8, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));
    b.addAction(new Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(c, R.drawable.ic_check), Agenda.isEvent(id) ? "Entendi" : "Feito", action(c, id, "feito")).build());
    b.addAction(new Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(c, R.drawable.ic_clock), Agenda.isEvent(id) ? "Adiar 10 min" : "Adiar 1 hora", action(c, id, "adiar")).build());
    return b;
  }
  private static void show(Context c, String id, Notification n) { try { c.getSystemService(NotificationManager.class).notify(id, 2, n); } catch (SecurityException e) { /* sem permissão */ } }
  static void reminder(Context c, JSONObject t) {
    channels(c); show(c, t.optString("id"), base(c, Agenda.CH_REM, t.optString("id"), t.optString("t"), when(t.optLong("at"))).setAutoCancel(true).build());
  }
  static void missed(Context c, String id, String title, long at) {
    if ("teste".equals(id)) return;
    Notification.Builder b = base(c, Agenda.CH_REM, id, title, "Ligação perdida · " + when(at)).setOngoing(true).setOnlyAlertOnce(true);
    if (Agenda.isEvent(id)) b.setTimeoutAfter(3 * 3600000L); /* evento passa; o aviso some sozinho */
    channels(c); show(c, id, b.build());
  }
}
