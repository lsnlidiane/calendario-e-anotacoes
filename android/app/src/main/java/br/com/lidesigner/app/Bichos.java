package br.com.lidesigner.app;
import android.app.*;
import android.appwidget.*;
import android.content.*;
import android.graphics.*;
import android.net.Uri;
import android.util.Base64;
import android.widget.RemoteViews;
import org.json.*;
import java.io.*;
import java.util.Calendar;

/** Widget da tela inicial: a ofensiva de leitura e os bichinhos (felizes, normais ou dormindo no horário dela),
 *  com o fundo do tempo do dia (Open-Meteo, buscado aqui mesmo de hora em hora ou mandado pela página). */
public final class Bichos extends AppWidgetProvider {
  static SharedPreferences sp(Context c) { return c.getSharedPreferences("bichos", 0); }
  static File img(Context c, String k) { File d = new File(c.getFilesDir(), "widget"); d.mkdirs(); return new File(d, k + ".png"); }

  /** Dados que a página manda (mensagem 'widget'). */
  static void save(Context c, JSONObject m) {
    try {
      for (String k : new String[]{"a", "b", "z", "aw", "bw", "zw"}) { String v = m.optString(k); if (v.isEmpty()) continue; try (OutputStream o = new FileOutputStream(img(c, k))) { o.write(Base64.decode(v, Base64.DEFAULT)); } }
      JSONObject h = m.optJSONObject("h");
      JSONObject wx = m.optJSONObject("wx"); SharedPreferences.Editor ed = sp(c).edit();
      if (wx != null) { ed.putString("wx", wx.toString()).putLong("wxat", System.currentTimeMillis()); if (wx.has("lat")) ed.putFloat("lat", (float) wx.optDouble("lat")).putFloat("lon", (float) wx.optDouble("lon")); }
      ed.apply();
      sp(c).edit().putInt("s", m.optInt("s")).putString("lh", m.optString("lh")).putString("h", h == null ? "" : h.toString()).putBoolean("ok", true).apply();
    } catch (Exception e) { /* fica a imagem anterior */ }
    refresh(c);
  }
  static void refresh(Context c) {
    AppWidgetManager m = AppWidgetManager.getInstance(c); int[] ids = m.getAppWidgetIds(new ComponentName(c, Bichos.class));
    if (ids.length > 0) draw(c, m, ids);
  }
  @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { draw(c, m, ids); }
  @Override public void onReceive(Context c, Intent i) {
    if ("br.com.lidesigner.app.BICHOS".equals(i.getAction())) refresh(c); else super.onReceive(c, i);
    if (System.currentTimeMillis() - sp(c).getLong("wxat", 0) > 50 * 60000L && !busy) { final PendingResult pr = goAsync(); busy = true; new Thread(() -> { try { fetch(c); } finally { busy = false; pr.finish(); } }).start(); }
  }
  private static volatile boolean busy = false;
  /** Previsão de hoje e amanhã: tipo de tempo, nascer e pôr do sol. Sem chave, gratuita. */
  static void fetch(Context c) {
    SharedPreferences p = sp(c); float lat = p.getFloat("lat", -23.6497f), lon = p.getFloat("lon", -46.6996f);
    try {
      java.net.HttpURLConnection h = (java.net.HttpURLConnection) new java.net.URL(String.format(java.util.Locale.US, "https://api.open-meteo.com/v1/forecast?latitude=%.4f&longitude=%.4f&hourly=weather_code&daily=weather_code,sunrise,sunset,precipitation_probability_max&timezone=America%%2FSao_Paulo&forecast_days=2", lat, lon)).openConnection();
      h.setConnectTimeout(10000); h.setReadTimeout(10000);
      if (h.getResponseCode() != 200) return;
      StringBuilder b = new StringBuilder(); try (BufferedReader r = new BufferedReader(new InputStreamReader(h.getInputStream(), "UTF-8"))) { String l; while ((l = r.readLine()) != null) b.append(l); }
      JSONObject d = new JSONObject(b.toString()).getJSONObject("daily"); JSONArray t = d.getJSONArray("time"), w = d.getJSONArray("weather_code"), sr = d.getJSONArray("sunrise"), ss = d.getJSONArray("sunset"), pp = d.optJSONArray("precipitation_probability_max");
      JSONArray days = new JSONArray(), hours = new JSONArray(); JSONObject hj = new JSONObject(b.toString()).optJSONObject("hourly");
      if (hj != null) { JSONArray ht = hj.getJSONArray("time"), hw = hj.getJSONArray("weather_code"); for (int i = 0; i < ht.length(); i++) hours.put(new JSONArray().put(ht.getString(i)).put(kind(hw.optInt(i)))); }
      for (int i = 0; i < t.length(); i++) days.put(new JSONObject().put("d", t.getString(i)).put("k", kind(w.optInt(i))).put("sr", sr.optString(i)).put("ss", ss.optString(i)).put("p", pp == null ? 0 : pp.optInt(i)));
      p.edit().putString("wx", new JSONObject().put("days", days).put("hours", hours).toString()).putLong("wxat", System.currentTimeMillis()).apply();
      refresh(c);
    } catch (Exception e) { /* sem rede: fica o fundo anterior */ }
  }
  static String kind(int c) {
    if (c <= 1) return "sol"; if (c == 2) return "parcial"; if (c >= 95) return "tempo";
    if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return "chuva"; return "nuvem";
  }
  private static long at(String v) { try { java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm", java.util.Locale.US); return f.parse(v).getTime(); } catch (Exception e) { return -1; } }
  /** O tempo de agora para o fundo: {tipo desta hora (ou do dia), nascer, pôr}; null se não houver previsão de hoje. */
  static String[] today(Context c) {
    try { JSONObject w = new JSONObject(sp(c).getString("wx", "{}")); JSONArray a = w.optJSONArray("days"); if (a == null) return null; Calendar k = Calendar.getInstance(); String td = day(k);
      String hr = td + String.format(java.util.Locale.US, "T%02d:00", k.get(Calendar.HOUR_OF_DAY)), hk = null; JSONArray hs = w.optJSONArray("hours");
      if (hs != null) for (int i = 0; i < hs.length(); i++) { JSONArray x = hs.optJSONArray(i); if (x != null && hr.equals(x.optString(0))) { hk = x.optString(1); break; } }
      for (int i = 0; i < a.length(); i++) { JSONObject o = a.getJSONObject(i); if (td.equals(o.optString("d"))) return new String[]{hk != null && !hk.isEmpty() ? hk : o.optString("k"), o.optString("sr"), o.optString("ss")}; }
    } catch (Exception e) { /* sem previsão */ }
    return null;
  }

  private static String day(Calendar k) { return String.format(java.util.Locale.US, "%04d-%02d-%02d", k.get(Calendar.YEAR), k.get(Calendar.MONTH) + 1, k.get(Calendar.DAY_OF_MONTH)); }
  private static int hm(String v) { try { String[] p = v.split(":"); return Integer.parseInt(p[0]) * 60 + Integer.parseInt(p[1]); } catch (Exception e) { return -1; } }
  /** Mesma conta do foco.js: devolve {deita, acorda} da noite em curso, ou null. Fim de semana: noites de sexta e sábado, manhãs de sábado e domingo. */
  static long[] night(JSONObject h, long now) {
    if (h == null) return null; boolean fs = h.optBoolean("fs");
    for (int o = -1; o <= 0; o++) {
      Calendar d = Calendar.getInstance(); d.setTimeInMillis(now); d.set(Calendar.HOUR_OF_DAY, 0); d.set(Calendar.MINUTE, 0); d.set(Calendar.SECOND, 0); d.set(Calendar.MILLISECOND, 0); d.add(Calendar.DAY_OF_MONTH, o);
      Calendar w = (Calendar) d.clone(); w.add(Calendar.DAY_OF_MONTH, 1);
      int wd = w.get(Calendar.DAY_OF_WEEK); boolean wkw = fs && (wd == Calendar.SATURDAY || wd == Calendar.SUNDAY);
      int b = hm(wkw ? h.optString("fd") : h.optString("d")), a = hm(wkw ? h.optString("fa") : h.optString("a"));
      if (b < 0 || a < 0) continue;
      Calendar bed = (Calendar) d.clone(); bed.add(Calendar.MINUTE, b + (b < 720 ? 1440 : 0)); Calendar wake = (Calendar) w.clone(); wake.add(Calendar.MINUTE, a);
      if (wake.after(bed) && now >= bed.getTimeInMillis() && now < wake.getTimeInMillis()) return new long[]{bed.getTimeInMillis(), wake.getTimeInMillis()};
    }
    return null;
  }
  /** Próxima vez que o desenho muda: ao dormir, ao acordar ou à meia-noite. */
  private static long next(JSONObject h, long now) {
    Calendar mid = Calendar.getInstance(); mid.setTimeInMillis(now); mid.set(Calendar.HOUR_OF_DAY, 0); mid.set(Calendar.MINUTE, 0); mid.set(Calendar.SECOND, 5); mid.add(Calendar.DAY_OF_MONTH, 1);
    long best = mid.getTimeInMillis(); long[] n = night(h, now); if (n != null) return Math.min(best, n[1] + 5000);
    if (h != null) for (long t = now + 60000; t < best; t += 60000) if (night(h, t) != null) return t;
    return best;
  }
  private static final String[] DORME = {"Boa noite!", "Zzz… até amanhã", "Hora de sonhar"}, FELIZ = {"Meta batida!", "Que orgulho!", "Leitura feita!"}, LER = {"Bora ler hoje?", "Hora da leitura!", "Um capítulo hoje?"};

  private static void draw(Context c, AppWidgetManager m, int[] ids) {
    for (int id : ids) { android.os.Bundle o = m.getAppWidgetOptions(id); m.updateAppWidget(id, views(c, o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH), o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT))); }
  }
  @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, android.os.Bundle o) { draw(c, m, new int[]{id}); }
  /** Encaixa o desenho, sem esticar, na área que sobra embaixo do texto: centralizado e logo abaixo do texto. */
  private static Bitmap fit(Context c, Bitmap art, int wdp, int hdp) {
    float d = Math.min(c.getResources().getDisplayMetrics().density, 2.5f); int W = Math.round(wdp * d), H = Math.round(hdp * d);
    float cap = 1100f / Math.max(W, H); if (cap < 1) { W = Math.round(W * cap); H = Math.round(H * cap); }
    if (W < 40 || H < 40) return art;
    Bitmap out = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888); float k = Math.min((float) W / art.getWidth(), (float) H / art.getHeight());
    int w = Math.round(art.getWidth() * k), h = Math.round(art.getHeight() * k);
    new Canvas(out).drawBitmap(art, null, new Rect((W - w) / 2, 0, (W - w) / 2 + w, h), new Paint(Paint.FILTER_BITMAP_FLAG | Paint.ANTI_ALIAS_FLAG));
    return out;
  }
  static RemoteViews views(Context c, int wdp, int hdp) {
    SharedPreferences p = sp(c); long now = System.currentTimeMillis(); JSONObject h = null;
    try { String v = p.getString("h", ""); if (!v.isEmpty()) h = new JSONObject(v); } catch (JSONException e) { /* sem horário */ }
    Calendar t = Calendar.getInstance(); String today = day(t); t.add(Calendar.DAY_OF_MONTH, -1); String yest = day(t);
    String lh = p.getString("lh", ""); int s = p.getInt("s", 0); boolean hit = today.equals(lh); if (!hit && !yest.equals(lh)) s = 0;
    boolean zz = night(h, now) != null, ok = p.getBoolean("ok", false); int k = (int) ((now / 86400000L) % 3);
    RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_bichos);
    v.setInt(R.id.wb_root, "setBackgroundResource", zz ? R.drawable.widget_noite : hit ? R.drawable.widget_feliz : R.drawable.widget_dia);
    String[] w = today(c); boolean dark = zz;
    if (w != null) {
      long sr = at(w[1]), ss = at(w[2]); boolean night = zz || (sr > 0 && now < sr) || (ss > 0 && now > ss); boolean wet = w[0].equals("chuva") || w[0].equals("tempo");
      String bg = night ? (wet ? "noitechuva" : "noite") : w[0]; dark = night || bg.equals("tempo");
      int id = c.getResources().getIdentifier("wbg_" + bg, "drawable", c.getPackageName());
      if (id != 0) { v.setImageViewResource(R.id.wb_bg, id); v.setViewVisibility(R.id.wb_bg, android.view.View.VISIBLE); }
    } else v.setViewVisibility(R.id.wb_bg, android.view.View.GONE);
    v.setTextViewText(R.id.wb_num, String.valueOf(s)); v.setTextColor(R.id.wb_num, dark ? 0xFFFFB36B : 0xFFE0603A);
    v.setTextViewText(R.id.wb_txt, !ok ? "Abra o LiDesigner" : zz ? DORME[k] : hit ? FELIZ[k] : LER[k]); v.setTextColor(R.id.wb_txt, dark ? 0xFFF2EEF8 : 0xFF3E3129);
    if (wdp <= 0) wdp = 300; if (hdp <= 0) hdp = 260; int ah = Math.max(60, hdp - 86); /* o texto de cima ocupa uns 86dp */
    String key = zz ? "z" : hit ? "a" : "b"; File f = img(c, key + "w"); if ((float) wdp / ah < 1.44f || !f.isFile()) f = img(c, key);
    Bitmap bm = f.isFile() ? BitmapFactory.decodeFile(f.getPath()) : null;
    if (bm != null) v.setImageViewBitmap(R.id.wb_img, fit(c, bm, wdp, ah)); else v.setImageViewResource(R.id.wb_img, R.drawable.ic_fg);
    Intent open = new Intent(c, MainActivity.class).setData(Uri.parse("lidesigner://foco")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    v.setOnClickPendingIntent(R.id.wb_root, PendingIntent.getActivity(c, 31, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
    AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
    PendingIntent pi = PendingIntent.getBroadcast(c, 32, new Intent(c, Bichos.class).setAction("br.com.lidesigner.app.BICHOS"), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    Calendar nh = Calendar.getInstance(); nh.setTimeInMillis(now); nh.set(Calendar.MINUTE, 0); nh.set(Calendar.SECOND, 20); nh.set(Calendar.MILLISECOND, 0); nh.add(Calendar.HOUR_OF_DAY, 1);
    long nx = Math.min(next(h, now), nh.getTimeInMillis());
    if (w != null) for (String x : new String[]{w[1], w[2]}) { long q = at(x); if (q > now + 30000 && q < nx) nx = q + 30000; }
    if (am != null) am.set(AlarmManager.RTC, nx, pi);
    return v;
  }
}
