package kr.chaenglish.student;

import android.content.Context;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

/** 웹의 ‘답안지 PDF’와 ‘인쇄용 PDF’. WebView has no window.print, so the page calls cnApp.print(name) instead. */
final class WebPrinter {
    private final MainActivity app;
    private final WebView web;
    private WebPrinter(MainActivity app, WebView web) { this.app = app; this.web = web; }

    static void attach(MainActivity app, WebView web) { web.addJavascriptInterface(new WebPrinter(app, web), "cnApp"); }

    @JavascriptInterface public void print(String name) {
        app.runOnUiThread(() -> {
            String url = web.getUrl();
            if (url == null || !NativeApi.HOST.equals(Uri.parse(url).getHost())) return;
            String title = name == null || name.trim().isEmpty() ? "Classnote" : name.trim();
            PrintDocumentAdapter page = web.createPrintDocumentAdapter(title);
            PrintDocumentAdapter job = new PrintDocumentAdapter() {
                @Override public void onStart() { page.onStart(); }
                @Override public void onLayout(PrintAttributes before, PrintAttributes after, CancellationSignal stop, LayoutResultCallback done, Bundle extras) {
                    page.onLayout(before, after, stop, done, extras);
                }
                @Override public void onWrite(PageRange[] pages, ParcelFileDescriptor target, CancellationSignal stop, WriteResultCallback done) {
                    page.onWrite(pages, target, stop, done);
                }
                /** The page keeps the printed copy until this event, exactly as after window.print. */
                @Override public void onFinish() {
                    page.onFinish();
                    web.evaluateJavascript("window.dispatchEvent(new Event('afterprint'))", null);
                }
            };
            try {
                ((PrintManager) app.getSystemService(Context.PRINT_SERVICE)).print(title, job, new PrintAttributes.Builder()
                        .setMediaSize(PrintAttributes.MediaSize.ISO_A4).setMinMargins(PrintAttributes.Margins.NO_MARGINS).build());
            } catch (RuntimeException unavailable) {
                app.toast("이 휴대폰에서는 인쇄를 열 수 없어요. PC에서 인쇄해 주세요.");
                web.evaluateJavascript("window.dispatchEvent(new Event('afterprint'))", null);
            }
        });
    }
}
