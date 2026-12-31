package io.github.v33.dashboard;

import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import org.json.JSONArray;

/** VTOP's own site. You sign in there yourself; the app does not read or keep the password. The import then starts by itself. */
public final class VtopActivity extends Activity {
  static String last; // where you were signed in, until the app closes
  private final Handler ui = new Handler(Looper.getMainLooper());
  private WebView web; private TextView say; private int waited; private boolean tried;

  static boolean allowed(Uri u) { String h = u.getHost(); return "https".equals(u.getScheme()) && h != null && (h.equals("vit.ac.in") || h.endsWith(".vit.ac.in")); }
  static boolean vtop(String url) { Uri u = Uri.parse(url == null ? "" : url); return allowed(u) && u.getHost().matches("vtop\\w*\\.vit\\.ac\\.in"); }

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b); String url = getIntent().getStringExtra("url"); if (!vtop(url)) { finish(); return; }
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE); // no pictures of the sign-in page
    int pad = Math.round(12 * getResources().getDisplayMetrics().density);
    LinearLayout all = new LinearLayout(this), bar = new LinearLayout(this); all.setOrientation(LinearLayout.VERTICAL); all.setBackgroundColor(Color.rgb(0x13, 0x14, 0x16)); bar.setGravity(Gravity.CENTER_VERTICAL); bar.setPadding(pad, 0, pad, 0);
    Button back = new Button(this), go = new Button(this); back.setText("Dashboard"); go.setText("Import"); back.setAllCaps(false); go.setAllCaps(false);
    say = new TextView(this); say.setTextSize(16); say.setTextColor(Color.WHITE); say.setPadding(pad, 0, pad, 0); say.setText(getIntent().hasExtra("ready") ? "Sign in. The import starts by itself." : "Sign in, then tap Import.");
    bar.addView(back); bar.addView(say, new LinearLayout.LayoutParams(0, -2, 1)); bar.addView(go); all.addView(bar);
    // The page can outlive this screen, see VtopSession.
    web = new WebView(new android.content.MutableContextWrapper(this)); all.addView(web, new LinearLayout.LayoutParams(-1, 0, 1)); setContentView(all);
    getWindow().setDecorFitsSystemWindows(false);
    all.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() { @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets in) { android.graphics.Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime()); v.setPadding(i.left, i.top, i.right, i.bottom); return WindowInsets.CONSUMED; } });
    WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setBuiltInZoomControls(true); s.setDisplayZoomControls(false); s.setUseWideViewPort(true); s.setLoadWithOverviewMode(true);
    web.setWebChromeClient(new WebChromeClient());
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !allowed(r.getUrl()); }
      @Override public void onReceivedSslError(WebView v, SslErrorHandler h, SslError e) { h.cancel(); if (!vtop(e.getUrl())) return; String by = e.getCertificate() == null || e.getCertificate().getIssuedBy() == null ? "" : e.getCertificate().getIssuedBy().getCName(); say.setText("VTOP's security certificate was refused, so nothing was opened. Reason " + e.getPrimaryError() + ", issued by " + by + "."); }
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { finish(); return true; } // Android ran short of memory
      @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) say.setText("VTOP did not answer. Check the Wi-Fi and try again."); }
    });
    back.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { finish(); } });
    go.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) {
      if (!vtop(web.getUrl())) { say.setText("Open VTOP and sign in first."); return; } read();
    } });
    web.loadUrl(last != null ? last : url); if (getIntent().hasExtra("ready")) ui.postDelayed(watch, 1000);
  }
  private void read() { tried = true; say.setText("Reading VTOP"); waited = 0; ui.removeCallbacks(poll); web.evaluateJavascript("window.__td='';" + getIntent().getStringExtra("script"), null); ui.postDelayed(poll, 500); }
  // Looks once a second whether you are signed in, and then imports once. After a failure the button is there.
  private final Runnable watch = new Runnable() { @Override public void run() {
    if (tried) return; ui.postDelayed(this, 1000); if (!vtop(web.getUrl())) return;
    web.evaluateJavascript(getIntent().getStringExtra("ready"), new ValueCallback<String>() { @Override public void onReceiveValue(String yes) { if ("true".equals(yes) && !tried && !isFinishing()) read(); } });
  } };
  private final Runnable poll = new Runnable() { @Override public void run() {
    if (web == null || !vtop(web.getUrl())) return;
    web.evaluateJavascript("window.__td||''", new ValueCallback<String>() { @Override public void onReceiveValue(String json) {
      if (web == null || isFinishing()) return; String got; try { got = new JSONArray("[" + json + "]").getString(0); } catch (Exception e) { got = ""; }
      if (got.startsWith("TDV1") && got.length() < 2000000) { MainActivity.fromVtop = got; last = web.getUrl(); if (getIntent().hasExtra("ready")) { VtopSession.keep(web); web = null; } finish(); }
      else if (got.startsWith("!")) say.setText(got.substring(1, Math.min(got.length(), 200)));
      else if (++waited > 240) say.setText("VTOP is taking too long. Try again.");
      else ui.postDelayed(poll, 500);
    } });
  } };
  @Override public void onBackPressed() { if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed(); }
  @Override protected void onDestroy() { ui.removeCallbacksAndMessages(null); if (web != null) web.destroy(); super.onDestroy(); }
}
