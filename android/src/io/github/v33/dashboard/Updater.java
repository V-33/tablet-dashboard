package io.github.v33.dashboard;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Iterator;
import org.json.JSONObject;

/**
 * Keeps the dashboard's own files (not its data) up to date. The app ships with a copy. A newer one is fetched whole,
 * checked file by file against the list in update.json, and only then used. If it does not start, the old one comes back.
 */
final class Updater {
  interface Bundled { InputStream open(String path) throws IOException; }
  static final int SHELL = 1, MOST = 8 << 20;
  private final File root; private final Bundled bundled; private final String from;
  private JSONObject state; private JSONObject files; private int bundledBuild;

  Updater(File root, Bundled bundled, String from) throws Exception {
    this.root = root; this.bundled = bundled; this.from = from; root.mkdirs();
    try { state = new JSONObject(new String(read(new FileInputStream(new File(root, "state.json"))), "UTF-8")); } catch (Exception e) { state = new JSONObject(); }
    bundledBuild = new JSONObject(new String(read(bundled.open("update.json")), "UTF-8")).getInt("build");
    if (get("current") <= bundledBuild) set("current", 0, "trial", 0, "previous", 0); // a newer app file was installed
    if (get("pending") <= Math.max(bundledBuild, get("current"))) set("pending", 0);
    if (get("trial") != 0) { if (get("tries") >= 2) revert(); else set("tries", get("tries") + 1); }
    else if (get("pending") != 0) apply();
    load(); prune();
  }

  private int get(String k) { return state.optInt(k, 0); }
  private void set(Object... kv) throws Exception {
    for (int i = 0; i < kv.length; i += 2) state.put((String) kv[i], kv[i + 1]);
    File next = new File(root, "state.new"); write(next, state.toString().getBytes("UTF-8"));
    if (!next.renameTo(new File(root, "state.json"))) throw new IOException("state");
  }
  private File dir(int build) { return new File(root, "b" + build); }
  private void load() throws Exception {
    files = null;
    if (get("current") != 0) try { files = new JSONObject(new String(read(new FileInputStream(new File(dir(get("current")), "update.json"))), "UTF-8")).getJSONObject("files"); } catch (Exception e) { set("current", 0, "trial", 0); }
  }

  synchronized int build() { return get("current") != 0 ? get("current") : bundledBuild; }
  synchronized boolean pending() { return get("pending") != 0; }
  synchronized boolean onTrial() { return get("trial") != 0; }

  /** One of the dashboard's files, or null. */
  synchronized InputStream open(String path) {
    if (!safe(path)) return null;
    try { return files == null ? bundled.open(path) : files.has(path) ? new FileInputStream(new File(dir(get("current")), path)) : null; } catch (IOException e) { return null; }
  }
  synchronized void apply() throws Exception {
    if (get("pending") == 0) return;
    set("previous", get("current"), "current", get("pending"), "trial", get("pending"), "tries", 1, "pending", 0); load();
  }
  /** The page started properly. */
  synchronized void good() throws Exception { if (get("trial") != 0) { set("trial", 0, "tries", 0, "previous", 0); prune(); } }
  synchronized void revert() throws Exception {
    if (get("trial") == 0) return;
    set("bad", get("current"), "current", get("previous"), "previous", 0, "trial", 0, "tries", 0); load();
  }

  /** Looks for a newer copy. Answers "new", "same" or "app" (the app file itself is too old). Slow, so never on the main thread. */
  String check() throws Exception {
    byte[] raw = fetch(from + "update.json"); JSONObject list = new JSONObject(new String(raw, "UTF-8"));
    int build = list.getInt("build"), have;
    synchronized (this) { have = Math.max(build(), get("pending")); if (build <= have || build == get("bad")) return pending() ? "new" : "same"; }
    if (list.getInt("shell") > SHELL) return "app";
    JSONObject want = list.getJSONObject("files"); if (!want.has("index.html") || want.length() > 400) throw new IOException("list");
    File to = dir(build); wipe(to);
    try {
      for (Iterator<String> i = want.keys(); i.hasNext(); ) {
        String path = i.next(), sum = want.getString(path); if (!safe(path)) throw new IOException("path");
        byte[] data = null; InputStream mine = open(path);
        if (mine != null) { data = read(mine); if (!sum.equals(sha(data))) data = null; }
        if (data == null) { data = fetch(from + path); if (!sum.equals(sha(data))) throw new IOException("GitHub is still publishing it. Try again in a few minutes."); }
        write(new File(to, path), data);
      }
      write(new File(to, "update.json"), raw);
    } catch (Exception e) { wipe(to); throw e; }
    synchronized (this) { set("pending", build); }
    return "new";
  }

  private void prune() {
    File[] all = root.listFiles(); if (all == null) return;
    for (File f : all) if (f.isDirectory() && !f.equals(dir(get("current"))) && !f.equals(dir(get("previous"))) && !f.equals(dir(get("pending")))) wipe(f);
  }
  static boolean safe(String p) { return p.matches("[A-Za-z0-9_-][A-Za-z0-9_./-]*") && !p.contains("..") && !p.contains("//"); }
  static byte[] fetch(String url) throws IOException {
    HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
    c.setConnectTimeout(15000); c.setReadTimeout(30000); c.setUseCaches(false); c.setInstanceFollowRedirects(false); c.setRequestProperty("User-Agent", "dashboard");
    try { if (c.getResponseCode() != 200) throw new IOException("GitHub answered " + c.getResponseCode()); return read(c.getInputStream()); } finally { c.disconnect(); }
  }
  static byte[] read(InputStream in) throws IOException {
    try { ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) { out.write(b, 0, n); if (out.size() > MOST) throw new IOException("too big"); } return out.toByteArray(); } finally { in.close(); }
  }
  private static void write(File f, byte[] data) throws IOException {
    f.getParentFile().mkdirs(); FileOutputStream o = new FileOutputStream(f); try { o.write(data); o.getFD().sync(); } finally { o.close(); }
  }
  private static String sha(byte[] d) throws Exception { StringBuilder s = new StringBuilder(); for (byte x : MessageDigest.getInstance("SHA-256").digest(d)) s.append(String.format("%02x", x)); return s.toString(); }
  private static void wipe(File f) { File[] in = f.listFiles(); if (in != null) for (File x : in) wipe(x); f.delete(); }
}
