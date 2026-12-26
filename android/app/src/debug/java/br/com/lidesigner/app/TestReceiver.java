package br.com.lidesigner.app;
import android.content.*;
/** Só na versão de teste: cria uma tarefa para daqui a alguns segundos. */
public class TestReceiver extends BroadcastReceiver {
  public void onReceive(Context c, Intent i) {
    long at = System.currentTimeMillis() + i.getIntExtra("s", 10) * 1000L;
    Agenda.setTasks(c, "[{\"id\":\"T9\",\"t\":\"Pagar o boleto do aluguel\",\"at\":" + at + ",\"s\":1,\"m\":[15,10,5,0]}]");
  }
}
