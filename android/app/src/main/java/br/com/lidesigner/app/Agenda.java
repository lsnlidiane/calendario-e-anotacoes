package br.com.lidesigner.app;
import android.app.*;
import android.content.*;
import android.os.Build;
import org.json.*;
import java.security.*;
import java.util.*;

/** Lista de tarefas com aviso guardada no aparelho e o cálculo do próximo toque. */
final class Agenda {
  static final long MIN = 60000L, HALF = 30 * MIN;
  static final String FIRE = "br.com.lidesigner.app.TOCAR", POLL = "br.com.lidesigner.app.CONSULTAR";
  static final String CH_CALL = "ligacao", CH_REM = "lembretes", CH_BG = "salvando", CH_ON = "emuso";
  private Agenda() {}

  static SharedPreferences sp(Context c) { return c.getSharedPreferences("agenda", 0); }
  static JSONArray arr(String s) { try { return new JSONArray(s); } catch (Exception e) { return new JSONArray(); } }
  static synchronized JSONArray tasks(Context c) { return arr(sp(c).getString("tasks", "[]")); }
  static synchronized JSONArray pending(Context c) { return arr(sp(c).getString("pend", "[]")); }

  /* ---- código do aparelho: o segredo fica aqui, a conta só guarda o resumo ---- */
  static synchronized String token(Context c) {
    String t = sp(c).getString("token", null);
    if (t == null) { byte[] b = new byte[32]; new SecureRandom().nextBytes(b); t = hex(b); sp(c).edit().putString("token", t).commit(); }
    return t;
  }
  static String tokenHash(Context c) {
    try { return hex(MessageDigest.getInstance("SHA-256").digest(token(c).getBytes("UTF-8"))); } catch (Exception e) { return ""; }
  }
  private static String hex(byte[] b) { StringBuilder s = new StringBuilder(); for (byte x : b) s.append(String.format("%02x", x)); return s.toString(); }

  /* ---- eventos: a resposta vale só para a ligação daquele dia e nunca muda a agenda ---- */
  static boolean isEvent(String id) { return id != null && id.startsWith("ev:"); }
  /** 0 = já respondido; horário = ligar de novo nessa hora; -1 = sem resposta. */
  private static JSONObject seen(Context c) {
    JSONObject o = map(c, "seen"), out = new JSONObject(); long old = System.currentTimeMillis() - 2 * 1440 * MIN;
    for (Iterator<String> i = o.keys(); i.hasNext(); ) { String k = i.next(); try { if (Long.parseLong(k.substring(k.lastIndexOf('|') + 1)) > old) out.put(k, o.optLong(k)); } catch (NumberFormatException | JSONException e) { /* chave antiga */ } }
    return out;
  }

  /** Lista nova (do app ou da nuvem). O que foi respondido aqui e ainda não subiu continua valendo. */
  static synchronized void setTasks(Context c, String json) {
    JSONArray in = arr(json), out = new JSONArray(), pend = pending(c); JSONObject seen = seen(c);
    for (int i = 0; i < in.length(); i++) {
      JSONObject t = in.optJSONObject(i); if (t == null) continue;
      boolean drop = false;
      if (isEvent(t.optString("id"))) {
        long z = seen.optLong(t.optString("id"), -1); if (z == 0) continue;
        try { if (z > 0) t.put("z", z); } catch (JSONException e) { /* chave válida */ }
        out.put(t); continue;
      }
      for (int k = 0; k < pend.length(); k++) {
        JSONObject p = pend.optJSONObject(k);
        if (p == null || !p.optString("id").equals(t.optString("id"))) continue;
        if ("feito".equals(p.optString("a"))) drop = true;
        else { drop = false; try { t.put("at", p.optLong("at")); } catch (JSONException e) { /* chave válida */ } }
      }
      if (!drop) out.put(t);
    }
    sp(c).edit().putString("tasks", out.toString()).commit();
    schedule(c);
  }

  static synchronized void clear(Context c) {
    sp(c).edit().remove("tasks").remove("pend").remove("token").remove("linked").remove("call").remove("rem").remove("seen").commit();
    c.stopService(new Intent(c, RingService.class));
    schedule(c);
  }

  static synchronized void act(Context c, String id, String a) {
    long at = (System.currentTimeMillis() + 60 * MIN) / MIN * MIN;
    if (isEvent(id)) {
      try { sp(c).edit().putString("seen", seen(c).put(id, "adiar".equals(a) ? System.currentTimeMillis() + 10 * MIN : 0).toString()).commit(); } catch (JSONException e) { /* chave válida */ }
      c.getSystemService(NotificationManager.class).cancel(id, 2); setTasks(c, tasks(c).toString()); return;
    }
    try {
      if (!"teste".equals(id)) {
        JSONArray p = pending(c);
        p.put(new JSONObject().put("k", UUID.randomUUID().toString()).put("id", id).put("a", a).put("at", at));
        sp(c).edit().putString("pend", p.toString()).commit();
      }
    } catch (JSONException e) { /* sem valores inválidos */ }
    c.getSystemService(NotificationManager.class).cancel(id, 2);
    setTasks(c, tasks(c).toString());
    if (!"teste".equals(id)) SendService.start(c);
  }
  static synchronized void confirmed(Context c, JSONArray keys) {
    Set<String> ks = new HashSet<>(); for (int i = 0; i < keys.length(); i++) ks.add(keys.optString(i));
    JSONArray p = pending(c), left = new JSONArray();
    for (int i = 0; i < p.length(); i++) if (!ks.contains(p.optJSONObject(i).optString("k"))) left.put(p.optJSONObject(i));
    sp(c).edit().putString("pend", left.toString()).commit();
  }

  /* ---- cálculo ---- */
  private static JSONObject map(Context c, String k) { try { return new JSONObject(sp(c).getString(k, "{}")); } catch (JSONException e) { return new JSONObject(); } }
  private static boolean dayHour(long ms) { Calendar x = Calendar.getInstance(); x.setTimeInMillis(ms); int h = x.get(Calendar.HOUR_OF_DAY); return h >= 8 && h < 22; }
  /** Próxima ligação. Evento: na hora, 10 e 20 min depois. Tarefa: na hora e a cada 30 min (8h às 22h, 7 dias) enquanto não for feita. */
  static long nextCall(JSONObject t, long last, long now) {
    if (t.optInt("s") != 1) return 0;
    long at = t.optLong("at"), min = Math.max(last, now - 10 * MIN);
    if (isEvent(t.optString("id"))) { at = Math.max(at, t.optLong("z")); for (int k = 0; k < 3; k++) { long x = at + k * 10 * MIN; if (x > min) return x; } return 0; }
    for (long k = Math.max(0, (min - at) / HALF); k <= 336; k++) { long x = at + k * HALF; if (x > min && (k == 0 || dayHour(x))) return x; }
    return 0;
  }
  /** Próximo lembrete comum (os que vêm antes da hora, ou na hora sem aviso forte). */
  static long nextRem(JSONObject t, long last, long now) {
    if (t.optLong("z") > 0) return 0;
    JSONArray m = t.optJSONArray("m"); long best = 0, min = Math.max(last, now - 5 * MIN); boolean s = t.optInt("s") == 1;
    for (int i = 0; m != null && i < m.length(); i++) { int v = m.optInt(i); if (s && v <= 0) continue; long x = t.optLong("at") - v * MIN; if (x > min && (best == 0 || x < best)) best = x; }
    return best;
  }

  static synchronized void schedule(Context c) {
    AlarmManager am = c.getSystemService(AlarmManager.class); long now = System.currentTimeMillis(), call = 0, rem = 0;
    JSONArray l = tasks(c); JSONObject lc = map(c, "call"), lr = map(c, "rem");
    for (int i = 0; i < l.length(); i++) {
      JSONObject t = l.optJSONObject(i); if (t == null) continue; String id = t.optString("id");
      long a = nextCall(t, lc.optLong(id), now), b = nextRem(t, lr.optLong(id), now);
      if (a > 0 && (call == 0 || a < call)) call = a; if (b > 0 && (rem == 0 || b < rem)) rem = b;
    }
    long test = sp(c).getLong("test", 0); if (test > now - MIN && (call == 0 || test < call)) call = test;
    if (RingService.on && call > 0) call = Math.max(call, now + 65000); /* uma ligação de cada vez */
    set(c, am, 1, FIRE, call, true); set(c, am, 2, FIRE, rem, false);
    set(c, am, 3, POLL, now + 10 * MIN, false);
  }
  private static void set(Context c, AlarmManager am, int code, String action, long at, boolean clock) {
    PendingIntent p = PendingIntent.getBroadcast(c, code, new Intent(c, AlarmReceiver.class).setAction(action), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    am.cancel(p); if (at <= 0) return;
    at = Math.max(at, System.currentTimeMillis() + 300);
    if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p); return; }
    if (clock) am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, PendingIntent.getActivity(c, 9, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE)), p);
    else am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p);
  }

  /** Chegou a hora: avisa o que venceu e marca o próximo. */
  static synchronized void fire(Context c) {
    long now = System.currentTimeMillis() + 1500; JSONArray l = tasks(c); JSONObject lc = map(c, "call"), lr = map(c, "rem"), ring = null; long ringAt = 0;
    try {
      long test = sp(c).getLong("test", 0);
      if (test > 0 && test <= now) { sp(c).edit().remove("test").commit(); if (now - test < MIN) { ring = new JSONObject().put("id", "teste").put("t", "Teste de ligação").put("at", test); } }
      for (int i = 0; i < l.length(); i++) {
        JSONObject t = l.optJSONObject(i); if (t == null) continue; String id = t.optString("id");
        long b = nextRem(t, lr.optLong(id), now); if (b > 0 && b <= now) { lr.put(id, now); Notify.reminder(c, t); }
        long a = nextCall(t, lc.optLong(id), now);
        if (a > 0 && a <= now && !RingService.on && (ring == null || (ringAt > 0 && a < ringAt))) { ring = t; ringAt = a; }
      }
      if (ring != null && ringAt > 0) lc.put(ring.optString("id"), now);
      sp(c).edit().putString("call", lc.toString()).putString("rem", lr.toString()).commit();
    } catch (JSONException e) { /* sem valores inválidos */ }
    if (ring != null) RingService.start(c, ring);
    schedule(c);
  }
}
