package br.com.lidesigner.app;
import android.content.*;

public class AlarmReceiver extends BroadcastReceiver {
  public void onReceive(Context c, Intent i) {
    String a = String.valueOf(i.getAction()), id = i.getStringExtra("id");
    if (a.equals(Agenda.FIRE)) { Agenda.fire(c); return; }
    if (a.equals("parar")) { c.stopService(new Intent(c, RingService.class)); CallActivity.close(); return; } /* para o toque; fica o aviso de ligação perdida com Feito e Adiar */
    if (a.equals("feito") || a.equals("adiar")) { RingService.answered = true; c.stopService(new Intent(c, RingService.class)); CallActivity.close(); if (id != null) Agenda.act(c, id, a); return; }
    if (a.equals(Agenda.POLL)) {
      final PendingResult r = goAsync();
      new Thread(() -> { try { Cloud.poll(c); } finally { Agenda.schedule(c); if (Agenda.sp(c).getBoolean("linked", false)) SendService.start(c); r.finish(); } }).start();
    }
  }
}
