package br.com.lidesigner.app;
import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

/** Entrega um anexo a outro app (WhatsApp, e-mail...) só pelo tempo do compartilhamento. Nada fica público. */
public final class Partilha extends ContentProvider {
  static final String AUTH = BuildConfig.APPLICATION_ID + ".partilha";
  static File dir(Context c) { File d = new File(c.getCacheDir(), "partilha"); d.mkdirs(); return d; }
  /** Limpa os arquivos de compartilhamentos anteriores e grava o novo. */
  static Uri put(Context c, String name, byte[] data) throws IOException {
    File d = dir(c); File[] old = d.listFiles(); if (old != null) for (File f : old) f.delete();
    File f = new File(d, name); try (OutputStream o = new FileOutputStream(f)) { o.write(data); }
    return new Uri.Builder().scheme("content").authority(AUTH).appendPath(name).build();
  }
  private File file(Uri u) throws FileNotFoundException {
    String n = u.getLastPathSegment(); if (n == null || n.contains("/") || n.startsWith(".")) throw new FileNotFoundException();
    File f = new File(dir(getContext()), n); if (!f.isFile()) throw new FileNotFoundException(); return f;
  }
  @Override public boolean onCreate() { return true; }
  @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
    if (!"r".equals(mode)) throw new SecurityException("só leitura");
    return ParcelFileDescriptor.open(file(u), ParcelFileDescriptor.MODE_READ_ONLY);
  }
  @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) {
    try { File f = file(u); MatrixCursor c = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE}); c.addRow(new Object[]{f.getName(), f.length()}); return c; }
    catch (FileNotFoundException e) { return null; }
  }
  @Override public String getType(Uri u) {
    String n = u.getLastPathSegment(); String t = n == null ? null : java.net.URLConnection.guessContentTypeFromName(n);
    if (t == null && n != null && n.toLowerCase().endsWith(".pdf")) t = "application/pdf";
    return t != null ? t : "application/octet-stream";
  }
  @Override public Uri insert(Uri u, ContentValues v) { return null; }
  @Override public int delete(Uri u, String s, String[] a) { return 0; }
  @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
