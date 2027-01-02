package kr.chaenglish.student;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

/**
 * 선생님 모드. The teacher works in the same Classnote teacher web (/?view=teacher) as on the PC,
 * so login (teacher access key), 운영 홈, 학생 명단, 시간표, 과제·점수, 클리닉 and 질문함 stay identical
 * between app and web. The teacher session cookie lives only in this WebView's persistent cookie
 * store for the Classnote host, so the teacher stays signed in between launches (7-day server session).
 * When the page switches to the student view (학생 tab on the login form, or 학생 화면 체험),
 * the app returns to its native student screens.
 */
final class TeacherScreen {
    interface Exit { void leave(boolean demo); }

    private final MainActivity app;
    private final Ui ui;
    private WebView web;
    private TeacherPush push;
    private boolean failed, left;

    TeacherScreen(MainActivity app) { this.app = app; this.ui = app.ui; }

    @SuppressLint("SetJavaScriptEnabled")
    View build(Exit exit) {
        FrameLayout frame = new FrameLayout(app);
        frame.setBackgroundColor(Color.WHITE);
        web = new WebView(app);
        web.setBackgroundColor(Color.WHITE);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setSupportZoom(false);
        WebPrinter.attach(app, web);
        push = TeacherPush.attach(app, web);

        ProgressBar spinner = new ProgressBar(app);
        LinearLayout error = ui.column();
        error.setGravity(Gravity.CENTER_HORIZONTAL);
        error.setVisibility(View.GONE);
        TextView errorText = ui.text("선생님 화면을 열지 못했어요.\n인터넷 연결을 확인한 뒤 다시 시도해 주세요.", 14, Ui.MUTED, false);
        errorText.setGravity(Gravity.CENTER);
        error.addView(errorText, -1, -2);
        ui.gap(error, 18);
        error.addView(ui.button("다시 시도", true, () -> {
            failed = false;
            error.setVisibility(View.GONE);
            spinner.setVisibility(View.VISIBLE);
            web.reload();
        }), new LinearLayout.LayoutParams(-1, -2));
        ui.gap(error, 8);
        error.addView(ui.button("학생 로그인으로", false, () -> leave(exit, false)), new LinearLayout.LayoutParams(-1, -2));

        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri target = request.getUrl();
                if (ours(target)) {
                    if (studentView(target)) { leave(exit, "1".equals(target.getQueryParameter("demo"))); return true; }
                    return false;
                }
                try { app.startActivity(new Intent(Intent.ACTION_VIEW, target)); } catch (Exception ignored) { }
                return true;
            }
            /** The web app changes views with history.replaceState, which only shows up here. */
            @Override public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                Uri target = Uri.parse(url);
                if (ours(target) && studentView(target)) leave(exit, "1".equals(target.getQueryParameter("demo")));
            }
            @Override public void onPageFinished(WebView view, String url) {
                spinner.setVisibility(View.GONE);
                if (!failed && web != null) web.setVisibility(View.VISIBLE);
                CookieManager.getInstance().flush();
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError err) {
                if (!request.isForMainFrame()) return;
                failed = true;
                spinner.setVisibility(View.GONE);
                web.setVisibility(View.INVISIBLE);
                error.setVisibility(View.VISIBLE);
            }
        });
        frame.addView(web, -1, -1);
        frame.addView(spinner, new FrameLayout.LayoutParams(ui.dp(32), ui.dp(32), Gravity.CENTER));
        FrameLayout.LayoutParams wide = new FrameLayout.LayoutParams(-1, -2, Gravity.CENTER);
        wide.setMargins(ui.dp(24), 0, ui.dp(24), 0);
        frame.addView(error, wide);

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, false);
        web.loadUrl("https://" + NativeApi.HOST + "/?view=teacher");
        return frame;
    }

    private static boolean ours(Uri target) {
        return "https".equals(target.getScheme()) && NativeApi.HOST.equals(target.getHost());
    }
    private static boolean studentView(Uri target) {
        return "student".equals(target.getQueryParameter("view"));
    }
    private void leave(Exit exit, boolean demo) {
        if (left) return;
        left = true;
        // Leave the callback of the WebView before tearing it down.
        app.runOnUiThread(() -> exit.leave(demo));
    }

    /** Back inside the teacher web (menu pages use history entries). False when there is nowhere to go. */
    boolean back() {
        if (web != null && web.canGoBack()) { web.goBack(); return true; }
        return false;
    }
    void onPushPermission() { if (web != null) push.onPermission(); }
    void pause() { if (web != null) web.onPause(); CookieManager.getInstance().flush(); }
    void resume() { if (web != null) web.onResume(); }

    /** Closes the page. The teacher cookie stays in the cookie store so the next launch is still signed in. */
    void dispose() {
        if (web == null) return;
        web.stopLoading();
        web.loadUrl("about:blank");
        if (web.getParent() instanceof ViewGroup) ((ViewGroup) web.getParent()).removeView(web);
        web.destroy();
        web = null;
        CookieManager.getInstance().flush();
    }
}
