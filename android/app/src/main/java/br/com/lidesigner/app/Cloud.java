package br.com.lidesigner.app;
import android.content.Context;
import org.json.*;
import java.io.*;
import java.net.*;
import java.text.SimpleDateFormat;
import java.util.*;

/** Consulta as tarefas na conta com o app fechado (é assim que as criadas no computador chegam). */
final class Cloud {
  /* endereço e chave públicos, os mesmos do site */
  static final String URL_BASE = "https://ttjhchhbhcaqkjkedzls.supabase.co", KEY = "sb_publishable_8MLF1kGn3iWQ7MqSwoSFcA_crrub5wj";
  private Cloud() {}
  static boolean poll(Context c) {
    if (!Agenda.sp(c).getBoolean("linked", false)) return false;
    HttpURLConnection h = null;
    try {
      h = (HttpURLConnection) new URL(URL_BASE + "/rest/v1/rpc/alarm_items").openConnection();
      h.setConnectTimeout(4000); h.setReadTimeout(4000); h.setRequestMethod("POST"); h.setDoOutput(true);
      h.setRequestProperty("apikey", KEY); h.setRequestProperty("Content-Type", "application/json");
      h.getOutputStream().write(new JSONObject().put("p_token", Agenda.token(c)).toString().getBytes("UTF-8"));
      if (h.getResponseCode() != 200) return false;
      ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[8192]; int n; InputStream in = h.getInputStream();
      while ((n = in.read(b)) > 0) o.write(b, 0, n);
      String s = o.toString("UTF-8").trim(); if (!s.startsWith("{")) return false; /* null = aparelho não reconhecido */
      JSONObject all = new JSONObject(s); JSONArray l = convert(all.getJSONArray("tasks")); events(all.getJSONArray("events"), l, System.currentTimeMillis());
      Agenda.setTasks(c, l.toString());
      Agenda.sp(c).edit().putLong("polled", System.currentTimeMillis()).apply();
      return true;
    } catch (Exception e) { return false; } finally { if (h != null) h.disconnect(); }
  }
  private static final long DAY = 86400000L;
  /** Eventos com aviso, já com as repetições dos próximos 30 dias. Mesma conta do site (core.js, occurrences). */
  static void events(JSONArray in, JSONArray out, long now) throws JSONException {
    SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.ROOT); Set<String> dup = new HashSet<>();
    for (int i = 0; i < in.length(); i++) {
      JSONObject e = in.getJSONObject(i); Calendar s = Calendar.getInstance();
      try { s.setTime(f.parse(e.optString("at"))); } catch (Exception x) { continue; }
      if (e.optBoolean("all")) { s.set(Calendar.HOUR_OF_DAY, 9); s.set(Calendar.MINUTE, 0); }
      JSONArray m = new JSONArray(); int strong = reminders(e.optJSONArray("r"), m); if (m.length() == 0) continue;
      String r = e.isNull("rec") ? "" : e.optString("rec"), done = String.valueOf(e.opt("x"));
      int step = r.equals("daily") || r.equals("diaria") ? 1 : r.equals("weekly") || r.equals("semanal") ? 7 : 0, mon = r.equals("monthly") || r.equals("mensal") ? 1 : r.equals("yearly") ? 12 : 0;
      long from = now - DAY, to = now + 30 * DAY; int k = 0;
      if (step > 0) k = (int) Math.max(0, (from - s.getTimeInMillis()) / DAY / step - 1);
      if (mon > 0) { Calendar n = Calendar.getInstance(); n.setTimeInMillis(from); k = Math.max(0, ((n.get(Calendar.YEAR) - s.get(Calendar.YEAR)) * 12 + n.get(Calendar.MONTH) - s.get(Calendar.MONTH)) / mon - 2); }
      for (int g = 0; g < 60; g++, k++) {
        Calendar o = (Calendar) s.clone();
        if (step > 0) o.add(Calendar.DAY_OF_MONTH, k * step);
        if (mon > 0) { o.set(Calendar.DAY_OF_MONTH, 1); o.add(Calendar.MONTH, k * mon); if (o.getTimeInMillis() >= to) break; if (o.getActualMaximum(Calendar.DAY_OF_MONTH) < s.get(Calendar.DAY_OF_MONTH)) continue; o.set(Calendar.DAY_OF_MONTH, s.get(Calendar.DAY_OF_MONTH)); }
        long at = o.getTimeInMillis(); if (at >= to) break;
        if (at > from && !done.contains(f.format(o.getTime()).substring(0, 10)) && dup.add(e.optString("t").trim().toLowerCase(Locale.ROOT) + "|" + at))
          out.put(new JSONObject().put("id", "ev:" + e.optString("id") + "|" + at).put("t", e.optString("t")).put("at", at).put("m", m).put("s", strong));
        if (step == 0 && mon == 0) break;
      }
    }
  }
  /** Minutos dos avisos; devolve 1 se for aviso forte. */
  private static int reminders(JSONArray r, JSONArray m) {
    Set<Integer> s = new HashSet<>();
    for (int k = 0; r != null && k < r.length(); k++) { JSONObject x = r.optJSONObject(k); if (x == null || !(x.isNull("method") || "popup".equals(x.optString("method")))) continue; int v = x.optInt("minutes"); m.put(v); s.add(v); }
    return s.containsAll(Arrays.asList(15, 10, 5, 0)) ? 1 : 0;
  }
  static JSONArray convert(JSONArray in) throws JSONException {
    JSONArray out = new JSONArray(); SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.ROOT);
    for (int i = 0; i < in.length(); i++) {
      JSONObject t = in.getJSONObject(i); String h = t.isNull("time") ? "" : t.optString("time"); if (h.length() < 4) h = "09:00";
      long at; try { at = f.parse(t.optString("due") + " " + h).getTime(); } catch (Exception e) { continue; }
      JSONArray m = new JSONArray(); int strong = reminders(t.optJSONArray("r"), m);
      if (m.length() == 0) continue;
      out.put(new JSONObject().put("id", t.optString("id")).put("t", t.optString("t")).put("at", at).put("m", m).put("s", strong));
    }
    return out;
  }
}
