package kr.chaenglish.student;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.net.ssl.HttpsURLConnection;

/** HTTPS client for the Classnote student API. Network and cookie operations are serialized. */
final class NativeApi {
    static final String HOST = "cha-english-classnote.ditton.chatgpt.site";
    private static final String[] COOKIES = {
        "__Host-cn_session", "__Host-cn_device", "__Host-cn_enroll", "__Host-cn_signup"
    };
    private static final int MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
    private final SharedPreferences jar;
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile boolean closed;
    private volatile HttpsURLConnection current;

    NativeApi(Context context) {
        jar = context.getApplicationContext().getSharedPreferences("classnote_private_api", Context.MODE_PRIVATE);
    }

    interface Callback { void done(JSONObject result, ApiError error); }

    static final class ApiError extends Exception {
        final int status;
        final String reason;
        ApiError(int status, String reason, String message) {
            super(message);
            this.status = status;
            this.reason = reason;
        }
    }

    void get(String path, Callback callback) { enqueue(path, null, callback); }
    void post(String path, JSONObject body, Callback callback) {
        enqueue(path, body == null ? "{}" : body.toString(), callback);
    }

    private void enqueue(String path, String body, Callback callback) {
        if (closed) return;
        network.execute(() -> {
            if (closed) return;
            JSONObject data = null;
            ApiError error = null;
            try {
                data = request(path, body);
            } catch (ApiError e) {
                error = e;
            } catch (SocketTimeoutException e) {
                error = new ApiError(0, "TIMEOUT", "서버 응답이 늦어지고 있어요. 다시 시도해 주세요.");
            } catch (IOException e) {
                error = new ApiError(0, "NETWORK", "수업 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.");
            } catch (Exception e) {
                error = new ApiError(0, "RESPONSE", "수업 서버의 응답을 읽지 못했어요. 다시 시도해 주세요.");
            }
            final JSONObject payload = data;
            final ApiError failure = error;
            main.post(() -> { if (!closed) callback.done(payload, failure); });
        });
    }

    private JSONObject request(String path, String body) throws IOException, JSONException, ApiError {
        if (path == null || !(path.matches("state(?:\\?since=[0-9]+)?")
                || path.equals("action") || path.equals("chat/unread") || path.matches("auth/(?:student|join|signup|classes|enroll|enroll-status|enroll-verify|logout|forget)"))) {
            throw new ApiError(0, "ROUTE", "지원하지 않는 수업 요청입니다.");
        }
        URL url = new URL("https", HOST, "/api/" + path);
        HttpsURLConnection conn = (HttpsURLConnection) url.openConnection();
        current = conn;
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(7000);
            conn.setReadTimeout(14000);
            conn.setUseCaches(false);
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("Cache-Control", "no-cache");
            String cookies = cookieHeader();
            if (!cookies.isEmpty()) conn.setRequestProperty("Cookie", cookies);
            if (body != null) {
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                conn.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream output = conn.getOutputStream()) { output.write(bytes); }
            }
            int status = conn.getResponseCode();
            if (status >= 300 && status < 400) {
                throw new ApiError(status, "SITE_ACCESS", "수업 서버 주소에서 로그인을 요청했어요. 선생님께 앱 접속 주소를 확인해 주세요.");
            }
            String contentType = conn.getContentType();
            if (contentType == null || !contentType.toLowerCase(Locale.ROOT).startsWith("application/json")) {
                throw new ApiError(status, "SITE_ACCESS", "수업 서버에서 앱 접속을 허용하지 않았어요. 선생님께 확인해 주세요.");
            }
            acceptCookies(conn.getHeaderFields());
            InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            if (stream == null) throw new ApiError(status, "RESPONSE", "수업 서버의 응답이 비어 있어요.");
            JSONObject result;
            try (InputStream input = stream; ByteArrayOutputStream sink = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192];
                int count;
                while ((count = input.read(buf)) != -1) {
                    if (sink.size() + count > MAX_RESPONSE_BYTES) {
                        throw new ApiError(status, "RESPONSE_SIZE", "수업 자료가 너무 커서 불러오지 못했어요.");
                    }
                    sink.write(buf, 0, count);
                }
                result = new JSONObject(new String(sink.toByteArray(), StandardCharsets.UTF_8));
            }
            if (status < 200 || status >= 300) {
                throw new ApiError(status, result.optString("reason", ""), result.optString("error", "요청을 처리하지 못했어요."));
            }
            return result;
        } finally {
            current = null;
            conn.disconnect();
        }
    }

    boolean hasSession() { return hasCookie("__Host-cn_session"); }

    /** The signed-in session as a cookie line, for the messenger WebView on the same host. Empty when signed out. */
    String sessionCookie() {
        return hasSession() ? "__Host-cn_session=" + jar.getString("__Host-cn_session", "") : "";
    }

    boolean hasEnrollment() {
        return hasCookie("__Host-cn_enroll") || hasCookie("__Host-cn_signup");
    }

    private boolean hasCookie(String name) {
        return jar.getLong(name + ".expires", 0L) > System.currentTimeMillis()
                && jar.getString(name, "").matches("[0-9a-f]{64}");
    }

    private String cookieHeader() {
        StringBuilder header = new StringBuilder();
        long now = System.currentTimeMillis();
        for (String name : COOKIES) {
            String credential = jar.getString(name, "");
            if (jar.getLong(name + ".expires", 0L) > now && credential.matches("[0-9a-f]{64}")) {
                if (header.length() > 0) header.append("; ");
                header.append(name).append('=').append(credential);
            }
        }
        return header.toString();
    }

    private void acceptCookies(Map<String, List<String>> headers) throws IOException {
        SharedPreferences.Editor update = jar.edit();
        boolean changed = false;
        for (Map.Entry<String, List<String>> header : headers.entrySet()) {
            if (!"Set-Cookie".equalsIgnoreCase(header.getKey()) || header.getValue() == null) continue;
            for (String value : header.getValue()) {
                // Some HTTP stacks combine repeat headers. Split only before this server's cookie names.
                for (String cookie : value.split(",\\s*(?=__Host-cn_[a-z]+=)")) {
                    changed |= acceptCookie(cookie, update);
                }
            }
        }
        if (changed && !update.commit()) throw new IOException("private cookie persistence");
    }

    private static boolean acceptCookie(String header, SharedPreferences.Editor editor) {
        String[] bits = header.split(";");
        int split = bits[0].indexOf('=');
        if (split <= 0) return false;
        String name = bits[0].substring(0, split).trim(), value = bits[0].substring(split + 1).trim();
        boolean allowed = false, root = false, secure = false, httpOnly = false;
        for (String key : COOKIES) if (key.equals(name)) allowed = true;
        if (!allowed) return false;
        long maxAge = -1;
        for (int n = 1; n < bits.length; n++) {
            String part = bits[n].trim().toLowerCase(Locale.ROOT);
            if (part.equals("secure")) secure = true;
            if (part.equals("httponly")) httpOnly = true;
            if (part.equals("path=/")) root = true;
            if (part.startsWith("domain=")) return false;
            if (part.startsWith("max-age=")) {
                try { maxAge = Long.parseLong(part.substring(8)); } catch (NumberFormatException e) { return false; }
            }
        }
        if (!root || !secure || !httpOnly || maxAge < 0) return false;
        if (maxAge == 0) {
            editor.remove(name).remove(name + ".expires");
        } else {
            if (!value.matches("[a-f0-9]{64}")) return false;
            long expiry = System.currentTimeMillis() + Math.min(maxAge, 366L * 86400) * 1000;
            editor.putString(name, value).putLong(name + ".expires", expiry);
        }
        return true;
    }

    void close() {
        closed = true;
        HttpsURLConnection inFlight = current;
        if (inFlight != null) inFlight.disconnect();
        network.shutdownNow();
        main.removeCallbacksAndMessages(null);
    }
}
