package io.github.v33.dashboard;

import android.content.ClipData;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** Notes in and out through Android's share menu. As a provider it lends one file, read only, to the app you pick. */
public final class Shared extends ContentProvider {
  static final String HOST = "io.github.v33.dashboard.shared"; static final Uri URI = Uri.parse("content://" + HOST + "/note");
  private static final long MOST = 100000000L; private static final int COUNT = 20;
  static File in(Context c) { return new File(c.getFilesDir(), "in"); }
  static File out(Context c) { return new File(c.getCacheDir(), "note"); }
  private static String name = "note", type = "application/octet-stream"; private static OutputStream writing;

  /** Copies what another app sent into private storage. Returns "" or what went wrong. */
  static synchronized String take(Context c, Intent i) {
    List<Uri> from = new ArrayList<>(); String text = i.getStringExtra(Intent.EXTRA_TEXT), failed = "";
    if (Intent.ACTION_VIEW.equals(i.getAction())) { if (i.getData() != null) from.add(i.getData()); }
    else if (Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())) { List<Uri> l = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM); if (l != null) from.addAll(l); }
    else { Uri u = i.getParcelableExtra(Intent.EXTRA_STREAM); if (u != null) from.add(u); }
    JSONArray list = waiting(c); File dir = in(c); dir.mkdirs();
    try {
      for (Uri u : from) {
        if (list.length() >= COUNT) { failed = "Only " + COUNT + " files at a time."; break; }
        // Only files another app lends us. Never a path, and never our own providers.
        if (u == null || !"content".equals(u.getScheme()) || u.getAuthority() == null || u.getAuthority().contains("io.github.v33.dashboard")) { failed = "That file could not be opened."; continue; }
        String kind = c.getContentResolver().getType(u); File f = new File(dir, String.valueOf(System.nanoTime()));
        try (InputStream a = c.getContentResolver().openInputStream(u); OutputStream b = new FileOutputStream(f)) {
          if (a == null) throw new IOException(); byte[] buf = new byte[65536]; long all = 0; int n;
          while ((n = a.read(buf)) > 0) { all += n; if (all > MOST) throw new IOException("big"); b.write(buf, 0, n); }
        } catch (IOException | RuntimeException e) { f.delete(); failed = "big".equals(e.getMessage()) ? "That file is larger than 100 MB." : "That file could not be opened."; continue; }
        list.put(new JSONObject().put("id", f.getName()).put("name", title(c, u)).put("type", kind == null ? "" : kind));
      }
      if (from.isEmpty() && text != null && !text.isEmpty()) {
        File f = new File(dir, String.valueOf(System.nanoTime())); byte[] b = text.substring(0, Math.min(text.length(), 1000000)).getBytes("UTF-8"); try (OutputStream o = new FileOutputStream(f)) { o.write(b); }
        String s = i.getStringExtra(Intent.EXTRA_SUBJECT); list.put(new JSONObject().put("id", f.getName()).put("name", s == null ? "" : s).put("type", "text/plain"));
      }
      try (OutputStream o = new FileOutputStream(new File(dir, "list"))) { o.write(list.toString().getBytes("UTF-8")); }
    } catch (Exception e) { return "That could not be saved. Storage may be full."; }
    return failed;
  }
  static synchronized JSONArray waiting(Context c) { try (InputStream a = new java.io.FileInputStream(new File(in(c), "list"))) { return new JSONArray(new String(Updater.read(a), "UTF-8")); } catch (Exception e) { return new JSONArray(); } }
  static InputStream open(Context c, String id) throws IOException { if (!id.matches("\\d+")) throw new FileNotFoundException(); return new java.io.FileInputStream(new File(in(c), id)); }
  static synchronized void done(Context c, String id) {
    if (!id.matches("\\d+")) return; new File(in(c), id).delete(); JSONArray was = waiting(c), left = new JSONArray(); for (int n = 0; n < was.length(); n++) if (!id.equals(was.optJSONObject(n).optString("id"))) left.put(was.optJSONObject(n));
    try (OutputStream o = new FileOutputStream(new File(in(c), "list"))) { o.write(left.toString().getBytes("UTF-8")); } catch (Exception e) { /* the file itself is gone, so it is skipped next time */ }
  }
  private static String title(Context c, Uri u) {
    try (Cursor q = c.getContentResolver().query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) { if (q != null && q.moveToFirst() && q.getString(0) != null) return q.getString(0); } catch (RuntimeException e) { /* no name */ } return "Shared file";
  }

  static synchronized boolean start(Context c, String called, String kind) { try { name = called.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", " ").trim(); if (name.isEmpty()) name = "note"; type = kind; writing = new FileOutputStream(out(c)); return true; } catch (IOException e) { return false; } }
  static synchronized boolean part(byte[] b) { try { writing.write(b); return true; } catch (Exception e) { return false; } }
  static synchronized Intent send(Context c) {
    try { writing.close(); } catch (Exception e) { return null; } writing = null;
    Intent i = new Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, URI).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION); i.setClipData(ClipData.newRawUri(name, URI)); return Intent.createChooser(i, name);
  }
  @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException { if (!URI.equals(u) || !"r".equals(mode)) throw new FileNotFoundException(); return ParcelFileDescriptor.open(out(getContext()), ParcelFileDescriptor.MODE_READ_ONLY); }
  @Override public String getType(Uri u) { return type; }
  @Override public Cursor query(Uri u, String[] want, String a, String[] b, String c) {
    String[] cols = want == null ? new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE } : want; Object[] row = new Object[cols.length];
    for (int n = 0; n < cols.length; n++) row[n] = cols[n].equals(OpenableColumns.DISPLAY_NAME) ? name : cols[n].equals(OpenableColumns.SIZE) ? (Object) out(getContext()).length() : null;
    MatrixCursor m = new MatrixCursor(cols); m.addRow(row); return m;
  }
  @Override public boolean onCreate() { return true; }
  @Override public Uri insert(Uri u, ContentValues v) { return null; }
  @Override public int delete(Uri u, String a, String[] b) { return 0; }
  @Override public int update(Uri u, ContentValues v, String a, String[] b) { return 0; }
}
