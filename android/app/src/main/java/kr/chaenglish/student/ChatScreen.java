package kr.chaenglish.student;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Typeface;
import android.net.Uri;
import android.provider.MediaStore;
import android.view.Gravity;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions;
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning;
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult;
import java.util.ArrayList;
import java.util.List;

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
    private ValueCallback<Uri[]> photos;   // the page's pending file request
    private Uri shot;                      // where the camera app writes, or null when picking from the album
    static final int PICK_PHOTOS = 41, SCAN_SHEET = 42;

    private final String workbook;
    private boolean sample;

    ChatScreen(MainActivity app) { this(app, ""); }
    /** workbook: the assignment to open, or "" for the messenger. */
    ChatScreen(MainActivity app, String workbook) { this.app = app; this.ui = app.ui; this.workbook = workbook; }

    @SuppressLint("SetJavaScriptEnabled")
    View build(boolean demo, String sessionCookie, Runnable close) {
        sample = demo;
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
        if (book) WebPrinter.attach(app, web);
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
        if (book) web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                finishPhotos(null);
                photos = callback;
                boolean many = params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE;
                if (params.isCaptureEnabled()) openScanner(callback, many);
                else if (!openPicker(false, many)) finishPhotos(null);
                return true;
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

    // '사진 찍기'는 Google Play 서비스의 문서 스캔 화면을 연다. 종이 테두리를 잡아 펴 주고, 앱에 카메라 권한이 필요 없다.
    // Play 서비스가 없거나 메모리가 적은 휴대폰에서는 카메라 앱으로 대신한다.
    private void openScanner(ValueCallback<Uri[]> request, boolean many) {
        GmsDocumentScannerOptions options = new GmsDocumentScannerOptions.Builder()
                .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_BASE)
                .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
                .setGalleryImportAllowed(false).setPageLimit(many ? 4 : 1).build();
        try {
            GmsDocumentScanning.getClient(options).getStartScanIntent(app)
                    .addOnSuccessListener(sender -> {
                        if (photos != request) return;   // 기다리는 동안 화면을 닫았다.
                        try { app.startIntentSenderForResult(sender, SCAN_SHEET, null, 0, 0, 0); } catch (Exception e) { openCamera(request, many); }
                    })
                    .addOnFailureListener(e -> openCamera(request, many));
        } catch (Exception e) { openCamera(request, many); }
    }
    private void openCamera(ValueCallback<Uri[]> request, boolean many) {
        if (photos == request && !openPicker(true, many)) finishPhotos(null);
    }
    /** The scanner's files are private to this app, so the page gets copies through PhotoProvider. */
    void onScan(int result, Intent data) {
        GmsDocumentScanningResult scan = result == android.app.Activity.RESULT_OK && data != null ? GmsDocumentScanningResult.fromActivityResultIntent(data) : null;
        if (scan == null || scan.getPages() == null || scan.getPages().isEmpty()) { finishPhotos(null); return; }
        ValueCallback<Uri[]> request = photos;
        List<Uri> sources = new ArrayList<>();
        for (GmsDocumentScanningResult.Page page : scan.getPages()) sources.add(page.getImageUri());
        new Thread(() -> {
            List<Uri> copies = new ArrayList<>();
            for (Uri source : sources) try { copies.add(PhotoProvider.copy(app, source)); } catch (Exception ignored) { }
            app.runOnUiThread(() -> { if (photos == request) finishPhotos(copies.isEmpty() ? null : copies.toArray(new Uri[0])); });
        }).start();
    }

    // 문서 스캔을 쓸 수 없을 때의 카메라 앱과, '앨범에서 고르기'의 시스템 사진 선택 화면.
    private boolean openPicker(boolean camera, boolean many) {
        shot = null;
        if (camera) {
            Uri target = PhotoProvider.next(app);
            Intent capture = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, target)
                    .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            capture.setClipData(android.content.ClipData.newRawUri("", target));
            try { app.startActivityForResult(capture, PICK_PHOTOS); shot = target; return true; } catch (Exception ignored) { }
        }
        Intent album = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, many);
        try { app.startActivityForResult(album, PICK_PHOTOS); return true; } catch (Exception ignored) { return false; }
    }
    void onPhotos(int result, Intent data) {
        Uri[] picked = null;
        if (result == android.app.Activity.RESULT_OK) {
            if (shot != null) {
                java.io.File file = PhotoProvider.file(app, shot);
                if (file != null && file.length() > 0) picked = new Uri[]{shot};
            } else if (data != null && data.getClipData() != null) {
                picked = new Uri[data.getClipData().getItemCount()];
                for (int i = 0; i < picked.length; i++) picked[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data != null && data.getData() != null) picked = new Uri[]{data.getData()};
        }
        finishPhotos(picked);
    }
    /** The page must always get an answer, or its file button stops working. */
    private void finishPhotos(Uri[] picked) {
        ValueCallback<Uri[]> waiting = photos;
        photos = null;
        shot = null;
        if (waiting != null) waiting.onReceiveValue(picked);
    }

    /** Stops the page and its Stream connection, and forgets the cookie handed to the WebView. */
    void dispose() {
        finishPhotos(null);
        if (web != null) {
            web.stopLoading();
            web.loadUrl("about:blank");
            if (web.getParent() instanceof android.view.ViewGroup) ((android.view.ViewGroup) web.getParent()).removeView(web);
            web.destroy();
            web = null;
        }
        if (sample) return;   // 체험은 쿠키를 쓰지 않는다. 저장된 선생님 로그인을 지우지 않는다.
        CookieManager cookies = CookieManager.getInstance();
        cookies.removeAllCookies(null);
        cookies.flush();
    }
}
