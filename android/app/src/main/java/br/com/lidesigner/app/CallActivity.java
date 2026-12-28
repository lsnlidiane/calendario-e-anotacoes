package br.com.lidesigner.app;
import android.animation.*;
import android.app.Activity;
import android.app.KeyguardManager;
import android.content.*;
import android.graphics.*;
import android.graphics.drawable.*;
import android.os.*;
import android.text.TextUtils;
import android.view.*;
import android.widget.*;
import java.lang.ref.WeakReference;

/** Tela de ligação recebida. */
public class CallActivity extends Activity {
  private static WeakReference<CallActivity> cur = new WeakReference<>(null);
  static void close() { CallActivity a = cur.get(); if (a != null) a.runOnUiThread(a::finishAndRemoveTask); }
  private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }

  protected void onCreate(Bundle b) {
    super.onCreate(b); cur = new WeakReference<>(this);
    if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true); }
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
    getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    if (!RingService.on) { finish(); return; }
    build(getIntent());
  }
  protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); build(i); }
  protected void onResume() { super.onResume(); RingService.calm(this); }
  protected void onDestroy() { if (cur.get() == this) cur.clear(); super.onDestroy(); }

  private TextView text(String s, float size, int color, Typeface tf) {
    TextView t = new TextView(this); t.setText(s); t.setTextSize(size); t.setTextColor(color); t.setTypeface(tf); t.setGravity(Gravity.CENTER); return t;
  }
  private GradientDrawable oval(int color) { GradientDrawable g = new GradientDrawable(); g.setShape(GradientDrawable.OVAL); g.setColor(color); return g; }

  private void build(Intent in) {
    final String id = String.valueOf(in.getStringExtra("id")); String title = in.getStringExtra("t"); long at = in.getLongExtra("at", 0);
    Typeface med = Typeface.create("sans-serif-medium", Typeface.NORMAL), reg = Typeface.create("sans-serif", Typeface.NORMAL);
    LinearLayout col = new LinearLayout(this); col.setOrientation(LinearLayout.VERTICAL); col.setGravity(Gravity.CENTER_HORIZONTAL); col.setPadding(dp(28), dp(84), dp(28), dp(56));
    col.addView(text("LiDesigner está ligando", 16, 0xB3FFFFFF, reg));

    FrameLayout av = new FrameLayout(this); LinearLayout.LayoutParams ap = new LinearLayout.LayoutParams(dp(190), dp(190)); ap.topMargin = dp(36); col.addView(av, ap);
    boolean anim = android.provider.Settings.Global.getFloat(getContentResolver(), android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) > 0;
    for (int k = 0; k < 2 && anim; k++) {
      View r = new View(this); r.setBackground(oval(0x334E8BE6)); av.addView(r, new FrameLayout.LayoutParams(dp(112), dp(112), Gravity.CENTER));
      ObjectAnimator o = ObjectAnimator.ofPropertyValuesHolder(r, PropertyValuesHolder.ofFloat("scaleX", 1f, 1.7f), PropertyValuesHolder.ofFloat("scaleY", 1f, 1.7f), PropertyValuesHolder.ofFloat("alpha", .9f, 0f));
      o.setDuration(2000); o.setStartDelay(k * 1000L); o.setRepeatCount(ValueAnimator.INFINITE); o.start();
    }
    ImageView ic = new ImageView(this); ic.setImageResource(R.drawable.ic_bell); ic.setPadding(dp(32), dp(32), dp(32), dp(32)); ic.setBackground(oval(0xFF2D6CC9)); av.addView(ic, new FrameLayout.LayoutParams(dp(112), dp(112), Gravity.CENTER));

    TextView t = text(title == null ? "Tarefa" : title, 30, Color.WHITE, med); t.setMaxLines(4); t.setEllipsize(TextUtils.TruncateAt.END);
    LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(-1, -2); tp.topMargin = dp(24); col.addView(t, tp);
    TextView w = text("teste".equals(id) ? "É assim que suas tarefas vão chamar" : Notify.when(at), 17, 0xB3FFFFFF, reg); LinearLayout.LayoutParams wp = new LinearLayout.LayoutParams(-1, -2); wp.topMargin = dp(10); col.addView(w, wp);
    col.addView(new Space(this), new LinearLayout.LayoutParams(1, 0, 1));

    LinearLayout row = new LinearLayout(this); row.setGravity(Gravity.CENTER);
    final boolean ev = Agenda.isEvent(id);
    row.addView(button(ev ? "Adiar 10 min" : "Adiar 1 hora", R.drawable.ic_clock, 0xFFB45A12, v -> answer(id, "adiar")), new LinearLayout.LayoutParams(0, -2, 1));
    row.addView(button(ev ? "Entendi" : "Feito", R.drawable.ic_check, 0xFF1E8E4E, v -> answer(id, "feito")), new LinearLayout.LayoutParams(0, -2, 1));
    col.addView(row, new LinearLayout.LayoutParams(-1, -2));
    TextView q = text("Agora não", 16, 0xCCFFFFFF, med); q.setPadding(dp(24), dp(16), dp(24), dp(16)); q.setMinHeight(dp(48)); q.setClickable(true); q.setFocusable(true);
    q.setOnClickListener(v -> { stopService(new Intent(this, RingService.class)); finishAndRemoveTask(); });
    LinearLayout.LayoutParams qp = new LinearLayout.LayoutParams(-2, -2); qp.topMargin = dp(20); col.addView(q, qp);
    ScrollView sc = new ScrollView(this); sc.setFillViewport(true); sc.addView(col, new ViewGroup.LayoutParams(-1, -1)); setContentView(sc);
  }
  private View button(String label, int icon, int color, View.OnClickListener l) {
    LinearLayout c = new LinearLayout(this); c.setOrientation(LinearLayout.VERTICAL); c.setGravity(Gravity.CENTER_HORIZONTAL);
    ImageButton b = new ImageButton(this); b.setImageResource(icon); b.setScaleType(ImageView.ScaleType.FIT_CENTER); b.setPadding(dp(22), dp(22), dp(22), dp(22)); b.setContentDescription(label);
    b.setBackground(new RippleDrawable(android.content.res.ColorStateList.valueOf(0x55FFFFFF), oval(color), null)); b.setOnClickListener(l);
    c.addView(b, new LinearLayout.LayoutParams(dp(78), dp(78)));
    TextView t = text(label, 16, Color.WHITE, Typeface.create("sans-serif", Typeface.NORMAL)); t.setPadding(0, dp(12), 0, 0); t.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO); c.addView(t); return c;
  }
  private void answer(String id, String a) {
    RingService.answered = true; stopService(new Intent(this, RingService.class)); Agenda.act(getApplicationContext(), id, a);
    if (!"teste".equals(id)) Toast.makeText(this, "feito".equals(a) ? (Agenda.isEvent(id) ? "Certo" : "Tarefa feita") : Agenda.isEvent(id) ? "Ligo de novo em 10 minutos" : "Adiada por 1 hora", Toast.LENGTH_SHORT).show();
    finishAndRemoveTask();
  }
  /* voltar não desliga sem querer: use um dos botões */
  @Override public void onBackPressed() {}
}
