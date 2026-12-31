package io.github.v33.dashboard;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONObject;

/** Shows the dashboard full screen. The page's files come from inside the app, and its data stays in the app's private storage. */
public final class MainActivity extends Activity {
  // An address that cannot exist on the internet, so the page can never be served by anyone else.
  static final String HOST = "dashboard.invalid", HOME = "https://" + HOST + "/index.html";
  static final String FROM = "https://raw.githubusercontent.com/V-33/tablet-dashboard/main/", CABLE = "http://127.0.0.1:8123/";
  private static final long EVERY = 6 * 3600 * 1000L;
  static String fromVtop; // tables on their way back from the VTOP screen
  private final Handler ui = new Handler(Looper.getMainLooper());
  private FrameLayout frame; private WebView web; private Updater updater; private ValueCallback<Uri[]> chosen;
  private volatile boolean cable; private volatile String cableStamp = "", status = ""; private volatile boolean checking; private boolean showing; static volatile boolean open; // open: the page itself can show a reminder
  private Folder folder; private OutputStream saving; private Uri savingTo;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    try { updater = new Updater(new java.io.File(getFilesDir(), "site"), new Updater.Bundled() { @Override public InputStream open(String p) throws IOException { return getAssets().open("site/" + p); } }, FROM); } catch (Exception e) { throw new RuntimeException(e); }
    folder = new Folder(this); frame = new FrameLayout(this); frame.setBackgroundColor(Color.rgb(0x13, 0x14, 0x16)); setContentView(frame);
    getWindow().setDecorFitsSystemWindows(false);
    frame.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() { @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets in) { v.setPadding(0, 0, 0, in.getInsets(WindowInsets.Type.ime()).bottom); return WindowInsets.CONSUMED; } });
    fill(); makePage(); if (b == null) incoming(getIntent());
  }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); incoming(i); }
  /** Files or text sent here from the share menu. */
  private void incoming(final Intent i) {
    String a = i == null ? null : i.getAction(); if (a == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
    if (!a.equals(Intent.ACTION_SEND) && !a.equals(Intent.ACTION_SEND_MULTIPLE) && !a.equals(Intent.ACTION_VIEW)) return;
    new Thread() { @Override public void run() { String bad; try { bad = Shared.take(getApplicationContext(), i); } catch (RuntimeException e) { bad = "That could not be opened."; } tell("td-files", bad); } }.start();
  }

  private void makePage() {
    web = new WebView(this); web.setBackgroundColor(Color.rgb(0x13, 0x14, 0x16)); web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setTextZoom(100); s.setGeolocationEnabled(false); s.setCacheMode(WebSettings.LOAD_NO_CACHE);
    web.addJavascriptInterface(new Tablet(), "Tablet");
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return HOST.equals(r.getUrl().getHost()) ? answer(r.getUrl()) : null; }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { if (v == web) { frame.removeAllViews(); v.destroy(); makePage(); } return true; } // Android ran short of memory
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (chosen != null) chosen.onReceiveValue(null); chosen = cb;
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
        java.util.ArrayList<String> kinds = new java.util.ArrayList<>(); for (String k : p.getAcceptTypes()) if (k.contains("/")) kinds.add(k); else kinds.clear();
        boolean named = false; for (String k : p.getAcceptTypes()) if (k.startsWith(".")) named = true; // Android has no type for our backups
        if (!named && !kinds.isEmpty()) i.putExtra(Intent.EXTRA_MIME_TYPES, kinds.toArray(new String[0]));
        try { startActivityForResult(i, 1); } catch (Exception e) { chosen = null; cb.onReceiveValue(null); }
        return true;
      }
    });
    frame.addView(web); open();
  }
  private void open() {
    web.loadUrl(HOME); ui.removeCallbacks(tooLong); if (updater.onTrial()) ui.postDelayed(tooLong, 40000);
  }
  private final Runnable tooLong = new Runnable() { @Override public void run() {
    if (!updater.onTrial() || cable) return; if (!showing) { ui.postDelayed(this, 40000); return; }
    try { updater.revert(); status = "The last update did not start, so the one before is back."; } catch (Exception e) { return; } open();
  } };

  private static final Map<String, String> TYPES = new HashMap<>();
  static { String[] t = { "html", "text/html", "js", "text/javascript", "mjs", "text/javascript", "css", "text/css", "svg", "image/svg+xml", "png", "image/png", "woff2", "font/woff2", "wasm", "application/wasm", "webmanifest", "application/manifest+json", "json", "application/json" }; for (int i = 0; i < t.length; i += 2) TYPES.put(t[i], t[i + 1]); }
  private WebResourceResponse answer(Uri u) {
    String path = u.getPath() == null || u.getPath().equals("/") ? "index.html" : u.getPath().substring(1); InputStream in = null;
    if (path.equals("__photo")) { try { in = picture() ? new java.io.FileInputStream(Picture.file(this)) : null; } catch (IOException e) { in = null; } }
    else if (path.startsWith("__dir/")) { try { in = folder.open(path.substring(6)); } catch (Exception e) { in = null; } }
    else if (path.startsWith("__in/")) { try { in = Shared.open(this, path.substring(5)); } catch (IOException e) { in = null; } }
    else if (Updater.safe(path)) {
      if (cable) try { in = new ByteArrayInputStream(Updater.fetch(CABLE + path)); } catch (IOException e) { /* no cable: use the copy in the app */ }
      if (in == null) in = updater.open(path);
    }
    String type = TYPES.get(path.substring(path.lastIndexOf('.') + 1)); if (type == null) type = "application/octet-stream";
    boolean ok = in != null; if (!ok) in = new ByteArrayInputStream(new byte[0]);
    return new WebResourceResponse(type, type.startsWith("text/") || type.endsWith("json") ? "utf-8" : null, ok ? 200 : 404, ok ? "OK" : "Not Found", Collections.singletonMap("Cache-Control", "no-store"), in);
  }

  private boolean picture() { return getPreferences(0).getBoolean("photo", false) && Picture.file(this).length() > 0; }
  private void tell(final String event, final String detail) { ui.post(new Runnable() { @Override public void run() { web.evaluateJavascript("dispatchEvent(new CustomEvent(" + JSONObject.quote(event) + ",{detail:" + JSONObject.quote(detail) + "}))", null); } }); }
  private void look() {
    if (checking) return; checking = true;
    new Thread() { @Override public void run() {
      String s; try { s = updater.check(); status = s.equals("app") ? "A new app file is needed for the next update." : s.equals("new") ? "An update is ready." : "Up to date."; getPreferences(0).edit().putLong("looked", System.currentTimeMillis()).apply(); }
      catch (Exception e) { s = "failed"; status = e instanceof IOException && e.getMessage() != null && e.getMessage().startsWith("GitHub") ? e.getMessage() : "Could not look for updates. Check the Wi-Fi."; }
      checking = false; tell("td-update", s);
    } }.start();
  }
  private final Runnable regular = new Runnable() { @Override public void run() {
    ui.removeCallbacks(this); if (!showing) return;
    if (getPreferences(0).getBoolean("auto", true) && System.currentTimeMillis() - getPreferences(0).getLong("looked", 0) > EVERY) look();
    ui.postDelayed(this, 1800000);
  } };
  private void watchCable() {
    new Thread() { @Override public void run() {
      while (cable && !isDestroyed()) {
        if (showing) try {
          String now = new String(Updater.fetch(CABLE + "__changed"), "UTF-8");
          if (!now.equals(cableStamp)) { cableStamp = now; ui.post(new Runnable() { @Override public void run() { open(); } }); }
        } catch (IOException e) { /* not plugged in */ }
        try { Thread.sleep(1000); } catch (InterruptedException e) { return; }
      }
    } }.start();
  }

  /** Everything the page may ask of the tablet. Only the page inside the app can reach it. */
  public final class Tablet {
    private Intent battery() { return registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED)); }
    @JavascriptInterface public int getBatteryLevel() { Intent i = battery(); return i == null ? 100 : Math.round(100f * i.getIntExtra(BatteryManager.EXTRA_LEVEL, 100) / Math.max(1, i.getIntExtra(BatteryManager.EXTRA_SCALE, 100))); }
    @JavascriptInterface public boolean isPlugged() { Intent i = battery(); return i != null && i.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0; }
    /** "use": normal and kept on. "dim": lowest light, kept on. "off": darkest, and Android's own timeout turns it off. */
    @JavascriptInterface public void screen(final String mode) { ui.post(new Runnable() { @Override public void run() {
      WindowManager.LayoutParams p = getWindow().getAttributes(); p.screenBrightness = mode.equals("use") ? WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE : mode.equals("dim") ? 0.03f : 0f; getWindow().setAttributes(p);
      if (mode.equals("off")) getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    } }); }

    // A file goes to Downloads in pieces, because the tablet has little memory.
    @JavascriptInterface public synchronized boolean saveStart(String name) {
      try {
        ContentValues v = new ContentValues(); v.put(MediaStore.Downloads.DISPLAY_NAME, name.replaceAll("[^A-Za-z0-9._-]", "_")); v.put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream"); v.put(MediaStore.Downloads.IS_PENDING, 1);
        savingTo = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v); saving = getContentResolver().openOutputStream(savingTo); return saving != null;
      } catch (Exception e) { return false; }
    }
    @JavascriptInterface public synchronized boolean savePart(String base64) { try { saving.write(Base64.decode(base64, Base64.DEFAULT)); return true; } catch (Exception e) { return false; } }
    @JavascriptInterface public synchronized boolean saveEnd(boolean keep) {
      try { if (saving != null) saving.close(); } catch (Exception e) { keep = false; } saving = null; if (savingTo == null) return false;
      try { if (keep) { ContentValues v = new ContentValues(); v.put(MediaStore.Downloads.IS_PENDING, 0); return getContentResolver().update(savingTo, v, null, null) > 0; } getContentResolver().delete(savingTo, null, null); return false; } catch (Exception e) { return false; } finally { savingTo = null; }
    }

    @JavascriptInterface public void openVtop(final String url, final String script) { ui.post(new Runnable() { @Override public void run() { startActivityForResult(new Intent(MainActivity.this, VtopActivity.class).putExtra("url", url).putExtra("script", script), 2); } }); }
    /** Opens VTOP and imports as soon as `ready` says you are signed in. The signed-in page is then kept for refreshes. */
    @JavascriptInterface public void syncVtop(final String url, final String ready, final String script) { ui.post(new Runnable() { @Override public void run() { VtopSession.end(); startActivityForResult(new Intent(MainActivity.this, VtopActivity.class).putExtra("url", url).putExtra("ready", ready).putExtra("script", script), 2); } }); }
    @JavascriptInterface public void refreshVtop(final String script) { ui.post(new Runnable() { @Override public void run() { VtopSession.read(script, new VtopSession.Got() { @Override public void got(String text) { if (!isDestroyed()) tell("td-vtop-quiet", text); } }); } }); }
    @JavascriptInterface public void closeVtop() { ui.post(new Runnable() { @Override public void run() { VtopSession.end(); } }); }
    @JavascriptInterface public void forget() { ui.post(new Runnable() { @Override public void run() { CookieManager.getInstance().removeAllCookies(null); CookieManager.getInstance().flush(); VtopActivity.last = null; VtopSession.end(); folder.drop(); web.clearCache(true); } }); }

    @JavascriptInterface public void ready() { ui.post(new Runnable() { @Override public void run() { ui.removeCallbacks(tooLong); if (!cable) try { updater.good(); } catch (Exception e) { /* tried again next time */ } } }); }
    @JavascriptInterface public String about() {
      try { return new JSONObject().put("app", getPackageManager().getPackageInfo(getPackageName(), 0).versionName).put("build", updater.build()).put("auto", getPreferences(0).getBoolean("auto", true)).put("cable", cable).put("photo", picture()).put("vtop", VtopSession.since).put("folder", folder.name()).put("pending", updater.pending()).put("status", status).toString(); } catch (Exception e) { return "{}"; }
    }
    @JavascriptInterface public void takePhoto() { ui.post(new Runnable() { @Override public void run() {
      getPreferences(0).edit().putBoolean("photo", false).commit(); Picture.file(MainActivity.this).delete();
      Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, Picture.URI).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION); i.setClipData(android.content.ClipData.newRawUri("", Picture.URI));
      try { startActivityForResult(i, 3); } catch (Exception e) { android.widget.Toast.makeText(MainActivity.this, "The camera could not be opened.", android.widget.Toast.LENGTH_LONG).show(); }
    } }); }
    @JavascriptInterface public void photoDone() { getPreferences(0).edit().putBoolean("photo", false).commit(); Picture.file(MainActivity.this).delete(); }
    @JavascriptInterface public String incoming() { return Shared.waiting(MainActivity.this).toString(); }
    @JavascriptInterface public void incomingDone(String id) { Shared.done(MainActivity.this, id); }
    @JavascriptInterface public boolean shareStart(String name, String type) { return Shared.start(MainActivity.this, name, type); }
    @JavascriptInterface public boolean sharePart(String base64) { return Shared.part(Base64.decode(base64, Base64.DEFAULT)); }
    @JavascriptInterface public void shareEnd() { ui.post(new Runnable() { @Override public void run() { Intent i = Shared.send(MainActivity.this); if (i != null) try { startActivity(i); } catch (Exception e) { /* nothing to share with */ } } }); }
    @JavascriptInterface public void folderPick() { ui.post(new Runnable() { @Override public void run() { try { startActivityForResult(Folder.ask(), 4); } catch (Exception e) { /* no files app */ } } }); }
    @JavascriptInterface public void folderDrop() { folder.drop(); }
    @JavascriptInterface public String folderList() { return folder.list(); }
    @JavascriptInterface public boolean folderStart(String dir, String name, String type, String over) { return folder.start(dir, name, type, over); }
    @JavascriptInterface public boolean folderPart(String base64) { return folder.part(Base64.decode(base64, Base64.DEFAULT)); }
    @JavascriptInterface public String folderEnd(boolean keep) { return folder.end(keep); }
    @JavascriptInterface public void folderDelete(String id) { folder.delete(id); }
    @JavascriptInterface public void setReminders(String list) { Reminders.set(MainActivity.this, list); }
    @JavascriptInterface public void setAuto(boolean on) { getPreferences(0).edit().putBoolean("auto", on).apply(); }
    @JavascriptInterface public void lookForUpdate() { look(); }
    @JavascriptInterface public void applyUpdate() { ui.post(new Runnable() { @Override public void run() { try { updater.apply(); status = ""; } catch (Exception e) { return; } open(); } }); }
    /** Off again whenever the app restarts, because it lets a plugged-in computer look inside. */
    @JavascriptInterface public void setCable(final boolean on) { ui.post(new Runnable() { @Override public void run() { if (cable == on) return; cable = on; cableStamp = ""; WebView.setWebContentsDebuggingEnabled(on); if (on) watchCable(); else open(); } }); }
  }

  @Override protected void onActivityResult(int ask, int result, Intent data) {
    if (ask == 1 && chosen != null) {
      Uri[] got = null;
      if (result == RESULT_OK && data != null) { if (data.getClipData() != null) { got = new Uri[data.getClipData().getItemCount()]; for (int i = 0; i < got.length; i++) got[i] = data.getClipData().getItemAt(i).getUri(); } else if (data.getData() != null) got = new Uri[] { data.getData() }; }
      chosen.onReceiveValue(got); chosen = null;
    } else if (ask == 3) {
      if (result == RESULT_OK) { getPreferences(0).edit().putBoolean("photo", true).commit(); tell("td-photo", ""); } else Picture.file(this).delete();
    } else if (ask == 4) { if (result == RESULT_OK && data != null && data.getData() != null && folder.use(data.getData())) tell("td-folder", "");
    } else if (ask == 2 && fromVtop != null) { tell("td-vtop", fromVtop); fromVtop = null; }
  }
  private void fill() {
    WindowInsetsController c = getWindow().getInsetsController(); if (c == null) return;
    c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); c.hide(WindowInsets.Type.systemBars());
  }
  @Override public void onWindowFocusChanged(boolean has) { super.onWindowFocusChanged(has); if (has) fill(); }
  @Override protected void onResume() { super.onResume(); showing = open = true; Reminders.clear(this); web.onResume(); ui.post(regular); }
  @Override protected void onPause() { showing = open = false; ui.removeCallbacks(regular); web.onPause(); super.onPause(); }
  @Override protected void onDestroy() { cable = false; ui.removeCallbacksAndMessages(null); VtopSession.end(); web.destroy(); super.onDestroy(); }
  @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else moveTaskToBack(true); }
}
