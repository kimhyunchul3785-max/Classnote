package kr.chaenglish.student;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 선생님 휴대폰의 제출 알림. 선생님 웹(web/push.mjs)이 cnPush로 부르고 결과는 window.onCnPush로 돌려준다.
 * 앱이 닫혀 있을 때의 표시는 FCM이 맡고, 앱이 열려 있을 때는 웹 화면이 새 제출을 직접 알린다.
 */
final class TeacherPush {
    static final int ASK = 44;
    private static final String CHANNEL = "submits";
    private final MainActivity app;
    private final WebView web;

    private TeacherPush(MainActivity app, WebView web) { this.app = app; this.web = web; }

    static TeacherPush attach(MainActivity app, WebView web) {
        TeacherPush push = new TeacherPush(app, web);
        web.addJavascriptInterface(push, "cnPush");
        return push;
    }

    @JavascriptInterface public String platform() { return "android"; }

    @JavascriptInterface public void request(boolean ask) {
        app.runOnUiThread(() -> {
            if (!ours()) return;
            if (FirebaseApp.getApps(app).isEmpty()) { answer("unavailable", null); return; }
            if (Build.VERSION.SDK_INT >= 26) {
                app.getSystemService(NotificationManager.class).createNotificationChannel(
                        new NotificationChannel(CHANNEL, "학생 제출 알림", NotificationManager.IMPORTANCE_HIGH));
            }
            if (ReminderReceiver.permitted(app)) { token(); return; }
            boolean promptable = Build.VERSION.SDK_INT >= 33
                    && app.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED;
            if (ask && promptable) app.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, ASK);
            else answer(ask ? "denied" : "unset", null);
        });
    }

    /** MainActivity가 권한 창의 결과를 전달한다. */
    void onPermission() {
        if (ReminderReceiver.permitted(app)) token(); else answer("denied", null);
    }

    @JavascriptInterface public void forget() {
        app.runOnUiThread(() -> {
            if (ours() && !FirebaseApp.getApps(app).isEmpty()) FirebaseMessaging.getInstance().deleteToken();
        });
    }

    private void token() {
        FirebaseMessaging.getInstance().getToken().addOnCompleteListener(app, task -> {
            boolean ok = task.isSuccessful() && task.getResult() != null;
            answer(ok ? "ok" : "unavailable", ok ? task.getResult() : null);
        });
    }

    private boolean ours() {
        String url = web.getUrl();
        return url != null && NativeApi.HOST.equals(Uri.parse(url).getHost());
    }

    private void answer(String state, String token) {
        if (!ours()) return;
        try {
            JSONObject result = new JSONObject().put("state", state);
            if (token != null) result.put("token", token);
            web.evaluateJavascript("window.onCnPush&&window.onCnPush(" + result + ")", null);
        } catch (JSONException impossible) { throw new IllegalStateException(impossible); }
    }
}
