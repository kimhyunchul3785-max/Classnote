package kr.chaenglish.student;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Typeface;
import android.net.Uri;
import android.view.Gravity;
import android.view.View;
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
 * 질문 메신저. The conversation itself runs on Stream Chat inside the Classnote student web page
 * (?view=student&chat=1), so the app does not keep its own messaging system. The WebView only
 * receives this app's own session cookie for the Classnote host, and the cookie is wiped on close.
 * 워크북(?view=student&workbook=<과제 id>)도 같은 틀에서 열어 웹과 같은 풀이·채점 화면을 쓴다.
 */
final class ChatScreen {
    private final MainActivity app;
    private final Ui ui;
    private WebView web;
    private boolean failed;

    private final String workbook;

    ChatScreen(MainActivity app) { this(app, ""); }
    /** workbook: the assignment to open, or "" for the messenger. */
    ChatScreen(MainActivity app, String workbook) { this.app = app; this.ui = app.ui; this.workbook = workbook; }

    @SuppressLint("SetJavaScriptEnabled")
    View build(boolean demo, String sessionCookie, Runnable close) {
        LinearLayout frame = ui.column();
        frame.setBackgroundColor(Ui.BG);
        LinearLayout top = ui.row();
        top.setPadding(ui.dp(10), ui.dp(8), ui.dp(16), ui.dp(8));
        TextView back = ui.icon("back", 22, Ui.BLACK);
        back.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
        back.setContentDescription("뒤로");
        back.setFocusable(true);
        back.setBackground(ui.ripple(Ui.WHITE, Ui.PILL, 0, false));
        back.setOnClickListener(v -> close.run());
        top.addView(back, ui.dp(44), ui.dp(44));
        ui.gap(top, 10);
        boolean book = !workbook.isEmpty();
        TextView avatar = ui.text("차", 14, Ui.WHITE, true);
        avatar.setGravity(Gravity.CENTER);
        avatar.setBackground(ui.bg(Ui.BLACK, Ui.PILL, 0));
        if (!book) {
            top.addView(avatar, ui.dp(38), ui.dp(38));
            ui.gap(top, 10);
        }
        LinearLayout names = ui.column();
        TextView title = ui.text(book ? "워크북" : "차현종 선생님", 16, Ui.BLACK, true);
        title.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        names.addView(title);
        ui.gap(names, 3);
        names.addView(ui.text(book ? "제출하면 바로 채점하고 추가문항을 받아요" : demo ? "체험 대화 · 실제로 전송되지 않아요" : "수업·과제 질문을 남기면 확인 후 답장해요", 12, Ui.MUTED, false));
        top.addView(names, new LinearLayout.LayoutParams(0, -2, 1));
        frame.addView(top, -1, -2);

        FrameLayout body = new FrameLayout(app);
        body.setBackgroundColor(Ui.BG);
        web = new WebView(app);
        web.setBackgroundColor(Ui.BG);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        ProgressBar spinner = new ProgressBar(app);
        TextView error = ui.text((book ? "워크북을" : "메신저를") + " 열지 못했어요.\n인터넷 연결을 확인한 뒤 다시 열어 주세요.", 14, Ui.MUTED, false);
        error.setGravity(Gravity.CENTER);
        error.setVisibility(View.GONE);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri target = request.getUrl();
                if ("https".equals(target.getScheme()) && NativeApi.HOST.equals(target.getHost())) return false;
                try { app.startActivity(new Intent(Intent.ACTION_VIEW, target)); } catch (Exception ignored) { }
                return true;
            }
            @Override public void onPageFinished(WebView view, String url) {
                spinner.setVisibility(View.GONE);
                if (!failed) web.setVisibility(View.VISIBLE);
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError err) {
                if (!request.isForMainFrame()) return;
                failed = true;
                web.setVisibility(View.INVISIBLE);
                error.setVisibility(View.VISIBLE);
            }
        });
        body.addView(web, -1, -1);
        FrameLayout.LayoutParams center = new FrameLayout.LayoutParams(ui.dp(32), ui.dp(32), Gravity.CENTER);
        body.addView(spinner, center);
        FrameLayout.LayoutParams wide = new FrameLayout.LayoutParams(-1, -2, Gravity.CENTER);
        wide.setMargins(ui.dp(24), 0, ui.dp(24), 0);
        body.addView(error, wide);
        frame.addView(body, new LinearLayout.LayoutParams(-1, 0, 1));

        String origin = "https://" + NativeApi.HOST;
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, false);
        if (!demo && !sessionCookie.isEmpty()) cookies.setCookie(origin, sessionCookie + "; Path=/; Secure; HttpOnly");
        cookies.flush();
        web.loadUrl(origin + "/?view=student&" + (book ? "workbook=" + Uri.encode(workbook) : "chat=1") + (demo ? "&demo=1" : ""));
        return frame;
    }

    /** Stops the page and its Stream connection, and forgets the cookie handed to the WebView. */
    void dispose() {
        if (web != null) {
            web.stopLoading();
            web.loadUrl("about:blank");
            if (web.getParent() instanceof android.view.ViewGroup) ((android.view.ViewGroup) web.getParent()).removeView(web);
            web.destroy();
            web = null;
        }
        CookieManager cookies = CookieManager.getInstance();
        cookies.removeAllCookies(null);
        cookies.flush();
    }
}
