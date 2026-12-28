package br.com.lidesigner.app;
import android.content.*;
/** Só na versão de teste: cria uma tarefa para daqui a alguns segundos. */
public class TestReceiver extends BroadcastReceiver {
  public void onReceive(Context c, Intent i) {
    if (i.getBooleanExtra("widget", false)) { /* desenha o widget como ficaria na tela (4x3) e salva em Downloads */
      try {
        android.widget.FrameLayout box = new android.widget.FrameLayout(c); float dn = c.getResources().getDisplayMetrics().density; int w = i.getIntExtra("w", 960), h = i.getIntExtra("h", 860); android.view.View v = Bichos.views(c, Math.round(w / dn), Math.round(h / dn)).apply(c, box); v.measure(android.view.View.MeasureSpec.makeMeasureSpec(w, android.view.View.MeasureSpec.EXACTLY), android.view.View.MeasureSpec.makeMeasureSpec(h, android.view.View.MeasureSpec.EXACTLY)); v.layout(0, 0, w, h);
        android.graphics.Bitmap b = android.graphics.Bitmap.createBitmap(w, h, android.graphics.Bitmap.Config.ARGB_8888); android.graphics.Canvas k = new android.graphics.Canvas(b); k.drawColor(0xFF000000); v.draw(k);
        try (java.io.OutputStream o = new java.io.FileOutputStream(new java.io.File(c.getCacheDir(), "widget-" + i.getStringExtra("n") + ".png"))) { b.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, o); }
        android.util.Log.i("LiTeste", "widget ok " + i.getStringExtra("n"));
      } catch (Exception e) { android.util.Log.e("LiTeste", "widget", e); }
      return;
    }
    long at = System.currentTimeMillis() + i.getIntExtra("s", 10) * 1000L;
    if (i.getBooleanExtra("evento", false)) { /* passa pela mesma conversão da nuvem, com repetição diária desde o ano passado */
      try {
        java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("'2025-12-20T'HH:mm", java.util.Locale.ROOT); org.json.JSONArray out = new org.json.JSONArray(); long at0 = (at / 60000 + 1) * 60000;
        Cloud.events(new org.json.JSONArray("[{\"id\":\"g-1\",\"t\":\"Reunião com o cliente\",\"at\":\"" + f.format(at0) + "\",\"all\":false,\"rec\":\"daily\",\"x\":null,\"r\":[{\"minutes\":15,\"method\":\"popup\"},{\"minutes\":10},{\"minutes\":5},{\"minutes\":0}]},{\"id\":\"g-2\",\"t\":\"Todo dia 31\",\"at\":\"2025-01-31T10:00\",\"rec\":\"monthly\",\"r\":[{\"minutes\":30}]}]"), out, System.currentTimeMillis());
        android.util.Log.i("LiTeste", out.length() + " " + out); Agenda.setTasks(c, out.toString());
      } catch (org.json.JSONException e) { android.util.Log.e("LiTeste", "erro", e); }
      return;
    }
    Agenda.setTasks(c, "[{\"id\":\"T9\",\"t\":\"Pagar o boleto do aluguel\",\"at\":" + at + ",\"s\":1,\"m\":[15,10,5,0]}]");
  }
}
