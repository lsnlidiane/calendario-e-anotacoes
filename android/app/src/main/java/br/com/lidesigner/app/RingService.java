package br.com.lidesigner.app;
import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.media.*;
import android.os.*;
import org.json.JSONObject;

/** Toca e vibra como uma ligação por até 1 minuto e abre a tela cheia. */
public class RingService extends Service {
  static volatile boolean on, answered;
  private MediaPlayer mp; private Vibrator vib; private PowerManager.WakeLock wl; private final Handler h = new Handler(Looper.getMainLooper());
  private String id = "", title = ""; private long at;

  static void start(Context c, JSONObject t) {
    Intent i = new Intent(c, RingService.class).putExtra("id", t.optString("id")).putExtra("t", t.optString("t")).putExtra("at", t.optLong("at"));
    try { on = true; answered = false; c.startForegroundService(i); }
    catch (RuntimeException e) { on = false; Notify.missed(c, t.optString("id"), t.optString("t"), t.optLong("at")); }
  }
  static Intent screen(Context c, String id, String t, long at) {
    return new Intent(c, CallActivity.class).putExtra("id", id).putExtra("t", t).putExtra("at", at).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
  }
  public IBinder onBind(Intent i) { return null; }
  public int onStartCommand(Intent i, int f, int s) {
    if (i == null) { stopSelf(); return START_NOT_STICKY; }
    id = i.getStringExtra("id"); title = i.getStringExtra("t"); at = i.getLongExtra("at", 0);
    Notify.channels(this);
    PendingIntent full = PendingIntent.getActivity(this, 7, screen(this, id, title, at), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    /* em uso, com a tela de ligação abrindo por cima, o aviso do topo fica quieto para não cobrir */
    boolean direct = (MainActivity.visible || Perms.over(this)) && getSystemService(PowerManager.class).isInteractive() && !getSystemService(KeyguardManager.class).isKeyguardLocked();
    Notification.Builder nb = Notify.base(this, direct ? Agenda.CH_ON : Agenda.CH_CALL, id, title, "LiDesigner está ligando · " + Notify.when(at)).setCategory(Notification.CATEGORY_CALL).setPriority(Notification.PRIORITY_MAX)
      .setVisibility(Notification.VISIBILITY_PUBLIC).setOngoing(true).setContentIntent(full);
    Notification n = (direct ? nb : nb.setFullScreenIntent(full, true)).build();
    try {
      if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK); else startForeground(1, n);
    } catch (RuntimeException e) { Notify.missed(this, id, title, at); stopSelf(); return START_NOT_STICKY; }
    getSystemService(NotificationManager.class).cancel(id, 2);
    /* em uso: com a permissão, a tela de ligação abre por cima do que estiver aberto */
    if (direct || Perms.over(this)) try { startActivity(screen(this, id, title, at)); } catch (RuntimeException e) { /* fica o aviso no topo */ }
    wl = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "lidesigner:ligacao"); wl.acquire(70000);
    ring(); h.postDelayed(this::stopSelf, 60000);
    return START_NOT_STICKY;
  }
  private void ring() {
    AudioAttributes aa = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
    for (int type : new int[]{RingtoneManager.TYPE_RINGTONE, RingtoneManager.TYPE_ALARM, RingtoneManager.TYPE_NOTIFICATION}) {
      android.net.Uri u = RingtoneManager.getActualDefaultRingtoneUri(this, type); if (u == null) continue;
      MediaPlayer m = new MediaPlayer();
      try { m.setAudioAttributes(aa); m.setDataSource(this, u); m.setLooping(true); m.prepare(); m.start(); mp = m; break; } catch (Exception e) { m.release(); }
    }
    vib = getSystemService(Vibrator.class);
    if (vib != null) vib.vibrate(VibrationEffect.createWaveform(new long[]{0, 900, 700}, 0), aa);
  }
  void quiet() { if (mp != null) { try { mp.stop(); } catch (IllegalStateException e) { /* já parou */ } mp.release(); mp = null; } if (vib != null) vib.cancel(); }
  public void onDestroy() {
    h.removeCallbacksAndMessages(null); quiet(); on = false; if (wl != null && wl.isHeld()) wl.release();
    stopForeground(STOP_FOREGROUND_REMOVE); CallActivity.close();
    if (!answered && !id.isEmpty()) Notify.missed(this, id, title, at);
    Agenda.schedule(this); super.onDestroy();
  }
}
