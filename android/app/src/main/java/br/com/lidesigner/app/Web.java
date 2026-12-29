package br.com.lidesigner.app;
import android.annotation.SuppressLint;
import android.content.Context;
import android.webkit.*;
import androidx.webkit.*;
import org.json.*;
import java.util.Collections;

/** Página do LiDesigner dentro do app e a conversa com ela (só com o endereço oficial). */
final class Web {
  static final String HOST = "app.lidesigner.com.br", HOME = "https://" + HOST + "/";
  interface Handler { void on(JSONObject m, JavaScriptReplyProxy r) throws JSONException; }
  private Web() {}
  @SuppressLint("SetJavaScriptEnabled")
  static WebView setup(Context c, WebView w, Handler h) {
    WebSettings s = w.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setGeolocationEnabled(true); s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setTextZoom(100); s.setUserAgentString(s.getUserAgentString() + " LiDesignerApp/" + BuildConfig.VERSION_NAME);
    final Context app = c.getApplicationContext();
    if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))
      WebViewCompat.addWebMessageListener(w, "LiApp", Collections.singleton("https://" + HOST), (view, msg, origin, main, reply) -> {
        if (!main || msg.getData() == null) return;
        try {
          JSONObject m = new JSONObject(msg.getData());
          switch (m.optString("t")) {
            case "tarefas": Agenda.setTasks(app, m.getJSONArray("l").toString()); break;
            case "ligado": Agenda.sp(app).edit().putBoolean("linked", true).apply(); break;
            case "sair": if (Agenda.sp(app).getBoolean("linked", false)) { Agenda.clear(app); info(app, reply); } break;
            case "ok": Agenda.confirmed(app, m.getJSONArray("l")); break;
            case "ola": info(app, reply); reply.postMessage(new JSONObject().put("t", "pendentes").put("l", Agenda.pending(app)).toString()); break;
            default: break;
          }
          h.on(m, reply);
        } catch (JSONException e) { /* mensagem que não é nossa */ }
      });
    return w;
  }
  static void info(Context c, JavaScriptReplyProxy r) {
    try { String f = Perms.missing(c); r.postMessage(new JSONObject().put("t", "info").put("h", Agenda.tokenHash(c)).put("m", android.os.Build.MANUFACTURER + " " + android.os.Build.MODEL).put("ok", f.isEmpty()).put("f", f).put("v", BuildConfig.VERSION_CODE).toString()); }
    catch (JSONException e) { /* sem valores inválidos */ }
  }
}
