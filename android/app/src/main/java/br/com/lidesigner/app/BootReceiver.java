package br.com.lidesigner.app;
import android.content.*;
/** Celular reiniciou, hora mudou ou o app foi atualizado: marca tudo de novo. */
public class BootReceiver extends BroadcastReceiver { public void onReceive(Context c, Intent i) { Agenda.schedule(c); } }
