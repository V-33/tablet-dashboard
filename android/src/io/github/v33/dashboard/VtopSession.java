package io.github.v33.dashboard;

import android.content.MutableContextWrapper;
import android.net.http.SslError;
import android.os.Handler;
import android.os.Looper;
import android.view.ViewGroup;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import org.json.JSONArray;

/** The VTOP page you signed in to, kept out of sight so attendance can be read again until VTOP signs you out. It lives in memory only. Main thread only. */
final class VtopSession {
  interface Got { void got(String text); }
  static volatile long since; // when you signed in, or 0
  private static WebView web; private static Got to; private static int waited;
  private static final Handler ui = new Handler(Looper.getMainLooper());

  static void keep(WebView w) {
    end(); web = w; since = System.currentTimeMillis();
    if (w.getParent() != null) ((ViewGroup) w.getParent()).removeView(w);
    ((MutableContextWrapper) w.getContext()).setBaseContext(w.getContext().getApplicationContext()); w.setWebChromeClient(null);
    w.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !VtopActivity.allowed(r.getUrl()); }
      @Override public void onReceivedSslError(WebView v, SslErrorHandler h, SslError e) { h.cancel(); }
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { if (v == web) { Got g = to; end(); if (g != null) g.got("!out"); } return true; }
    });
  }
  /** Answers with tables, "!out" when you are no longer signed in, or another "!" message to try again later. */
  static void read(String script, Got g) {
    if (web == null || !VtopActivity.vtop(web.getUrl())) { end(); g.got("!out"); return; }
    ui.removeCallbacks(poll); to = g; waited = 0; web.evaluateJavascript("window.__td='';" + script, null); ui.postDelayed(poll, 500);
  }
  private static final Runnable poll = new Runnable() { @Override public void run() {
    if (web == null) return;
    web.evaluateJavascript("window.__td||''", new ValueCallback<String>() { @Override public void onReceiveValue(String json) {
      if (web == null || to == null) return; String got; try { got = new JSONArray("[" + json + "]").getString(0); } catch (Exception e) { got = ""; }
      if (got.isEmpty() && ++waited <= 120) { ui.postDelayed(poll, 500); return; }
      Got g = to; to = null; g.got(got.isEmpty() || got.length() >= 2000000 ? "!slow" : got);
    } });
  } };
  static void end() { ui.removeCallbacks(poll); to = null; since = 0; if (web != null) { web.destroy(); web = null; } }
}
