package io.github.v33.dashboard;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The one folder you picked for notes. Android lets the app into this folder and nowhere else, until you stop it. */
final class Folder {
  private static final int BOTH = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
  private static final String[] COLS = { Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE, Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED };
  private final ContentResolver files; private final SharedPreferences saved; private volatile Uri tree;
  private OutputStream writing; private Uri to; private boolean fresh;
  Folder(Context c) { files = c.getContentResolver(); saved = c.getSharedPreferences("folder", 0); String t = saved.getString("tree", null); tree = t == null ? null : Uri.parse(t); }

  static Intent ask() { return new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(BOTH | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION).putExtra(DocumentsContract.EXTRA_INITIAL_URI, DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:Documents")); }
  synchronized boolean use(Uri u) {
    try { files.takePersistableUriPermission(u, BOTH); } catch (SecurityException e) { return false; }
    if (tree != null && !tree.equals(u)) drop(); tree = u; saved.edit().putString("tree", u.toString()).commit();
    try { if (find(root(), ".nomedia", false) == null) DocumentsContract.createDocument(files, doc(root()), "application/octet-stream", ".nomedia"); } catch (Exception e) { /* pictures may then show in the gallery */ } return true;
  }
  synchronized void drop() { Uri t = tree; tree = null; saved.edit().remove("tree").commit(); if (t != null) try { files.releasePersistableUriPermission(t, BOTH); } catch (SecurityException e) { /* already gone */ } }
  String name() { Uri t = tree; if (t == null) return ""; String id = DocumentsContract.getTreeDocumentId(t), n = id.substring(id.lastIndexOf(':') + 1); n = n.substring(n.lastIndexOf('/') + 1); return n.isEmpty() ? "this tablet" : n; }

  private String root() { return DocumentsContract.getTreeDocumentId(tree); }
  private Uri doc(String id) { return DocumentsContract.buildDocumentUriUsingTree(tree, id); } // Android refuses ids outside the folder
  private Cursor inside(String id) throws IOException { Cursor c = files.query(DocumentsContract.buildChildDocumentsUriUsingTree(tree, id), COLS, null, null, null); if (c == null) throw new IOException(); return c; }
  private String find(String in, String name, boolean dir) throws IOException { try (Cursor c = inside(in)) { while (c.moveToNext()) if (name.equalsIgnoreCase(c.getString(1)) && dir == Document.MIME_TYPE_DIR.equals(c.getString(2))) return c.getString(0); } return null; }

  /** Files in the folder and in the folders directly inside it, or "null" when it cannot be reached. */
  synchronized String list() {
    if (tree == null) return "null"; JSONArray out = new JSONArray();
    try { add(out, root(), ""); return out.toString(); } catch (Exception e) { return "null"; }
  }
  private void add(JSONArray out, String id, String dir) throws IOException, JSONException {
    try (Cursor c = inside(id)) { while (c.moveToNext()) {
      String name = c.getString(1); if (name == null || name.startsWith(".")) continue;
      if (Document.MIME_TYPE_DIR.equals(c.getString(2))) { if (dir.isEmpty()) add(out, c.getString(0), name); }
      else out.put(new JSONObject().put("id", c.getString(0)).put("dir", dir).put("name", name).put("size", c.getLong(3)).put("time", c.getLong(4)));
    } }
  }
  InputStream open(String id) throws IOException { if (tree == null) throw new IOException(); return files.openInputStream(doc(id)); }
  synchronized boolean start(String dir, String name, String type, String over) {
    try {
      if (tree == null) return false; fresh = over.isEmpty();
      if (fresh) { String in = find(root(), dir, true); Uri d = in == null ? DocumentsContract.createDocument(files, doc(root()), Document.MIME_TYPE_DIR, dir) : doc(in); to = DocumentsContract.createDocument(files, d, type, name); } else to = doc(over);
      writing = to == null ? null : files.openOutputStream(to, "wt"); return writing != null;
    } catch (Exception e) { return false; }
  }
  synchronized boolean part(byte[] b) { try { writing.write(b); return true; } catch (Exception e) { return false; } }
  synchronized String end(boolean keep) {
    Uri u = to; to = null; try { if (writing != null) writing.close(); } catch (IOException e) { keep = false; } writing = null; if (u == null) return "null";
    try {
      if (!keep) { if (fresh) DocumentsContract.deleteDocument(files, u); return "null"; }
      try (Cursor c = files.query(u, COLS, null, null, null)) { if (c == null || !c.moveToFirst()) return "null"; return new JSONObject().put("id", c.getString(0)).put("size", c.getLong(3)).put("time", c.getLong(4)).toString(); }
    } catch (Exception e) { return "null"; }
  }
  synchronized void delete(String id) { try { if (tree != null && !id.equals(root())) DocumentsContract.deleteDocument(files, doc(id)); } catch (Exception e) { /* already gone */ } }
}
