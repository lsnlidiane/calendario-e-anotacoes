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
      h = (HttpURLConnection) new URL(URL_BASE + "/rest/v1/rpc/alarm_tasks").openConnection();
      h.setConnectTimeout(4000); h.setReadTimeout(4000); h.setRequestMethod("POST"); h.setDoOutput(true);
      h.setRequestProperty("apikey", KEY); h.setRequestProperty("Content-Type", "application/json");
      h.getOutputStream().write(new JSONObject().put("p_token", Agenda.token(c)).toString().getBytes("UTF-8"));
      if (h.getResponseCode() != 200) return false;
      ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[8192]; int n; InputStream in = h.getInputStream();
      while ((n = in.read(b)) > 0) o.write(b, 0, n);
      String s = o.toString("UTF-8").trim(); if (!s.startsWith("[")) return false; /* null = aparelho não reconhecido */
      Agenda.setTasks(c, convert(new JSONArray(s)).toString());
      Agenda.sp(c).edit().putLong("polled", System.currentTimeMillis()).apply();
      return true;
    } catch (Exception e) { return false; } finally { if (h != null) h.disconnect(); }
  }
  static JSONArray convert(JSONArray in) throws JSONException {
    JSONArray out = new JSONArray(); SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.ROOT);
    for (int i = 0; i < in.length(); i++) {
      JSONObject t = in.getJSONObject(i); String h = t.isNull("time") ? "" : t.optString("time"); if (h.length() < 4) h = "09:00";
      long at; try { at = f.parse(t.optString("due") + " " + h).getTime(); } catch (Exception e) { continue; }
      JSONArray m = new JSONArray(), r = t.optJSONArray("r"); Set<Integer> s = new HashSet<>();
      for (int k = 0; r != null && k < r.length(); k++) { JSONObject x = r.optJSONObject(k); if (x == null || !(x.isNull("method") || "popup".equals(x.optString("method")))) continue; int v = x.optInt("minutes"); m.put(v); s.add(v); }
      if (m.length() == 0) continue;
      out.put(new JSONObject().put("id", t.optString("id")).put("t", t.optString("t")).put("at", at).put("m", m).put("s", s.containsAll(Arrays.asList(15, 10, 5, 0)) ? 1 : 0));
    }
    return out;
  }
}
