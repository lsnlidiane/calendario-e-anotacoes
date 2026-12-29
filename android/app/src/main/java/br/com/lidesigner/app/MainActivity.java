package br.com.lidesigner.app;
import android.app.Activity;
import android.content.*;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import androidx.webkit.JavaScriptReplyProxy;
import org.json.*;
import java.io.OutputStream;
import java.lang.ref.WeakReference;

public class MainActivity extends Activity {
  static volatile boolean visible; private static WeakReference<MainActivity> cur = new WeakReference<>(null);
  private WebView w; private JavaScriptReplyProxy page; private ValueCallback<Uri[]> files; private boolean asking; private PermissionRequest camera; private GeolocationPermissions.Callback geoCb; private String geoOrigin;

  /** App aberto na memória: manda as respostas pendentes para a página. */
  static boolean push() {
    MainActivity a = cur.get(); if (a == null || !visible || a.page == null) return false;
    a.runOnUiThread(() -> { try { a.page.postMessage(new JSONObject().put("t", "pendentes").put("l", Agenda.pending(a)).toString()); } catch (JSONException e) { /* ok */ } }); return true;
  }
  protected void onCreate(Bundle b) {
    super.onCreate(b); cur = new WeakReference<>(this); Notify.channels(this); bars();
    if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);
    w = Web.setup(this, new WebView(this), this::on);
    w.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl(); if ("https".equals(u.getScheme()) && Web.HOST.equals(u.getHost())) return false;
        if (r.isForMainFrame()) { open(u); return true; } return false;
      }
      @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
        if (r.isForMainFrame()) { page = null; v.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'><body style='font:17px/1.5 sans-serif;text-align:center;padding:38vh 28px 0;color:#444'><b>Sem internet</b><br>Conecte o celular e abra o LiDesigner de novo.</body>", "text/html", "utf-8", null); }
      }
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; }
    });
    w.setWebChromeClient(new WebChromeClient() {
      /* câmera: só para o próprio LiDesigner e só vídeo (código de barras dos livros) */
      @Override public void onPermissionRequest(PermissionRequest r) {
        if (!("https://" + Web.HOST).equals(r.getOrigin().toString().replaceAll("/$", "")) || r.getResources().length != 1 || !PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r.getResources()[0])) { r.deny(); return; }
        if (checkSelfPermission(android.Manifest.permission.CAMERA) == android.content.pm.PackageManager.PERMISSION_GRANTED) { r.grant(r.getResources()); return; }
        if (camera != null) camera.deny(); camera = r; requestPermissions(new String[]{android.Manifest.permission.CAMERA}, 21);
      }
      @Override public void onPermissionRequestCanceled(PermissionRequest r) { if (camera == r) camera = null; }
      /* localização: só para o próprio LiDesigner (previsão do tempo de onde ela está), aproximada */
      @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
        if (!("https://" + Web.HOST).equals(String.valueOf(origin).replaceAll("/$", ""))) { cb.invoke(origin, false, false); return; }
        if (checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION) == android.content.pm.PackageManager.PERMISSION_GRANTED) { cb.invoke(origin, true, false); return; }
        geoCb = cb; geoOrigin = origin; requestPermissions(new String[]{android.Manifest.permission.ACCESS_COARSE_LOCATION}, 22);
      }
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (files != null) files.onReceiveValue(null); files = cb;
        try { startActivityForResult(p.createIntent(), 11); } catch (ActivityNotFoundException e) { files = null; return false; } return true;
      }
    });
    setContentView(w);
    if (b == null || w.restoreState(b) == null) go(getIntent());
    Agenda.schedule(this);
  }
  private void go(Intent i) {
    Uri u = i == null ? null : i.getData();
    if (u != null && "lidesigner".equals(u.getScheme()) && "foco".equals(u.getHost())) {
      if (page != null) try { page.postMessage(new JSONObject().put("t", "ir").put("v", "foco").toString()); return; } catch (JSONException e) { /* recarrega */ }
      page = null; w.loadUrl(Web.HOME + "#v=foco"); return;
    }
    String code = u != null && "lidesigner".equals(u.getScheme()) ? u.getQueryParameter("code") : null;
    page = null; w.loadUrl(code != null && code.matches("[\\w-]{10,200}") ? Web.HOME + "?code=" + code : Web.HOME);
  }
  protected void onNewIntent(Intent i) { super.onNewIntent(i); if (i.getData() != null) go(i); }
  protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); w.saveState(o); }
  protected void onResume() { super.onResume(); visible = true; w.onResume(); if (page != null) Web.info(this, page); if (Agenda.pending(this).length() > 0) push(); if (asking && Perms.missing(this).isEmpty()) { asking = false; toast("Pronto! As ligações estão liberadas."); } }
  protected void onPause() { visible = false; CookieManager.getInstance().flush(); super.onPause(); }
  protected void onDestroy() { if (cur.get() == this) cur.clear(); if (w != null) w.destroy(); super.onDestroy(); }
  public void onConfigurationChanged(Configuration n) { super.onConfigurationChanged(n); bars(); }
  private void bars() {
    boolean d = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES; int c = d ? 0xFF191919 : Color.WHITE;
    getWindow().setStatusBarColor(c); getWindow().setNavigationBarColor(c); getWindow().getDecorView().setSystemUiVisibility(d ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
  }
  private void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_LONG).show(); }
  private void open(Uri u) {
    String s = u.getScheme(); if (s == null || !(s.equals("https") || s.equals("http") || s.equals("mailto") || s.equals("tel"))) return;
    try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)); } catch (ActivityNotFoundException e) { toast("Não achei um app para abrir este link."); }
  }
  private void on(JSONObject m, JavaScriptReplyProxy r) {
    page = r;
    switch (m.optString("t")) {
      case "abrir": open(Uri.parse(m.optString("u"))); break;
      case "permissoes": asking = true; Perms.askNext(this); break;
      case "teste": Agenda.sp(this).edit().putLong("test", System.currentTimeMillis() + 10000).commit(); Agenda.schedule(this); break;
      case "voltar": moveTaskToBack(true); break;
      case "baixar": save(m.optString("n"), m.optString("m"), m.optString("d")); break;
      case "widget": Bichos.save(this, m); break;
      case "compartilhar": share(m.optString("n"), m.optString("m"), m.optString("d")); break;
      default: break;
    }
  }
  private void save(String name, String mime, String b64) {
    try {
      byte[] data = Base64.decode(b64, Base64.DEFAULT); name = name.replaceAll("[\\\\/:*?\"<>|]", "-");
      if (Build.VERSION.SDK_INT < 29) { pending = data; startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, name), 12); return; }
      ContentValues v = new ContentValues(); v.put(MediaStore.Downloads.DISPLAY_NAME, name); v.put(MediaStore.Downloads.MIME_TYPE, mime);
      write(getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v), data); toast("Salvo em Downloads: " + name);
    } catch (Exception e) { toast("Não consegui salvar o arquivo."); }
  }
  private void share(String name, String mime, String b64) {
    try {
      byte[] data = Base64.decode(b64, Base64.DEFAULT); name = name.replaceAll("[\\\\/:*?\"<>|]", "-").replaceAll("^\\.+", ""); if (name.isEmpty()) name = "arquivo";
      Uri u = Partilha.put(this, name, data); if (mime == null || mime.isEmpty()) mime = "application/octet-stream";
      Intent i = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
      i.setClipData(ClipData.newRawUri(name, u));
      startActivity(Intent.createChooser(i, "Compartilhar " + name).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
    } catch (Exception e) { toast("Não consegui compartilhar o arquivo."); }
  }
  private byte[] pending;
  private void write(Uri u, byte[] d) throws Exception { try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(d); } }
  protected void onActivityResult(int q, int res, Intent d) {
    if (q == 11 && files != null) { files.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, d)); files = null; }
    if (q == 12 && res == RESULT_OK && d != null && pending != null) try { write(d.getData(), pending); toast("Arquivo salvo."); } catch (Exception e) { toast("Não consegui salvar o arquivo."); }
  }
  public void onRequestPermissionsResult(int q, String[] p, int[] g) {
    if (q == 22) { GeolocationPermissions.Callback cb = geoCb; geoCb = null; if (cb != null) cb.invoke(geoOrigin, g.length > 0 && g[0] == 0, false); return; }
    if (q == 21) { PermissionRequest r = camera; camera = null; if (r != null) { if (g.length > 0 && g[0] == 0) r.grant(r.getResources()); else r.deny(); } return; }
    if (page != null) Web.info(this, page); if (g.length > 0 && g[0] == 0 && asking) Perms.askNext(this); }
  @Override public void onBackPressed() {
    if (page != null) try { page.postMessage(new JSONObject().put("t", "voltar").toString()); return; } catch (JSONException e) { /* segue */ }
    moveTaskToBack(true);
  }
}
