package br.com.lidesigner.app;
import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.os.*;
import android.webkit.WebView;
import org.json.*;

/** Leva "Feito" e "Adiar" para a conta com o app fechado, usando a própria página do LiDesigner. */
public class SendService extends Service {
  static volatile boolean on; private WebView w; private final Handler h = new Handler(Looper.getMainLooper());
  static void start(Context c) {
    if (Agenda.pending(c).length() == 0 || on) return;
    if (MainActivity.push()) return; /* app aberto: ele mesmo resolve */
    try { on = true; c.startForegroundService(new Intent(c, SendService.class)); } catch (RuntimeException e) { on = false; /* fica guardado; tenta na próxima consulta */ }
  }
  public IBinder onBind(Intent i) { return null; }
  public int onStartCommand(Intent i, int f, int s) {
    Notify.channels(this);
    Notification n = new Notification.Builder(this, Agenda.CH_BG).setSmallIcon(R.drawable.ic_check).setContentTitle("Salvando na nuvem").build();
    try { if (Build.VERSION.SDK_INT >= 29) startForeground(4, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC); else startForeground(4, n); } catch (RuntimeException e) { stopSelf(); return START_NOT_STICKY; }
    if (w == null) try {
      w = Web.setup(this, new WebView(this), (m, r) -> { if ("ok".equals(m.optString("t")) && Agenda.pending(this).length() == 0) h.postDelayed(this::stopSelf, 1500); });
      w.setWebViewClient(new android.webkit.WebViewClient()); w.layout(0, 0, 400, 800); w.loadUrl(Web.HOME);
    } catch (RuntimeException e) { stopSelf(); }
    h.postDelayed(this::stopSelf, 60000); return START_NOT_STICKY;
  }
  public void onDestroy() { h.removeCallbacksAndMessages(null); on = false; if (w != null) { w.destroy(); w = null; } super.onDestroy(); }
}
