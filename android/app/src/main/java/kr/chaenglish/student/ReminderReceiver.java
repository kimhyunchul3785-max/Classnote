package kr.chaenglish.student;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;

/**
 * 수업·마감 알림. 마지막으로 받은 일정으로 만든 목록을 기기에 두고 다음 알림 하나만 예약한다.
 * 서버나 Firebase를 쓰지 않으므로 앱을 연 뒤 선생님이 바꾼 일정은 다음에 앱을 열 때 반영된다.
 */
public final class ReminderReceiver extends BroadcastReceiver {
    private static final String STORE = "classnote_reminders", CHANNEL = "reminders";
    private static final long LATE = 45 * 60000L;   // 꺼져 있던 동안 지난 알림은 이보다 늦으면 띄우지 않는다.

    private static SharedPreferences store(Context context) { return context.getSharedPreferences(STORE, Context.MODE_PRIVATE); }
    static boolean enabled(Context context) { return store(context).getBoolean("on", true); }
    static void enable(Context context, boolean on) { store(context).edit().putBoolean("on", on).apply(); }
    /** True the first time only, so the permission prompt appears once by itself. */
    static boolean firstAsk(Context context) {
        if (store(context).getBoolean("asked", false)) return false;
        store(context).edit().putBoolean("asked", true).apply();
        return true;
    }
    static boolean permitted(Context context) {
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false;
        return context.getSystemService(NotificationManager.class).areNotificationsEnabled();
    }

    static void save(Context context, List<JSONObject> plan) {
        store(context).edit().putString("plan", new JSONArray(enabled(context) ? plan : java.util.Collections.<JSONObject>emptyList()).toString()).apply();
        arm(context);
    }
    static void clear(Context context) {
        store(context).edit().remove("plan").apply();
        arm(context);
        context.getSystemService(NotificationManager.class).cancelAll();
    }

    private static JSONArray plan(Context context) {
        try { return new JSONArray(store(context).getString("plan", "[]")); } catch (JSONException broken) { return new JSONArray(); }
    }
    private static long time(JSONObject row) {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.US);
        format.setTimeZone(TimeZone.getTimeZone("GMT+09:00"));
        try { return format.parse(row.optString("at")).getTime(); } catch (ParseException broken) { return 0; }
    }
    private static void arm(Context context) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        PendingIntent wake = PendingIntent.getBroadcast(context, 1, new Intent(context, ReminderReceiver.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        JSONObject next = plan(context).optJSONObject(0);
        if (next == null) alarms.cancel(wake);
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time(next), wake);
    }

    @Override public void onReceive(Context context, Intent intent) {
        long now = System.currentTimeMillis();
        JSONArray all = plan(context), rest = new JSONArray();
        for (int i = 0; i < all.length(); i++) {
            JSONObject row = all.optJSONObject(i);
            long at = time(row);
            if (at > now) rest.put(row);
            else if (now - at <= LATE) show(context, row);
        }
        store(context).edit().putString("plan", rest.toString()).commit();
        arm(context);
    }

    private static void show(Context context, JSONObject row) {
        if (!permitted(context)) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        Notification.Builder note;
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(new NotificationChannel(CHANNEL, "수업·마감 알림", NotificationManager.IMPORTANCE_DEFAULT));
            note = new Notification.Builder(context, CHANNEL);
        } else note = new Notification.Builder(context);
        int id = row.optString("id").hashCode();
        Intent open = new Intent(context, MainActivity.class).putExtra("tab", row.optString("tab"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        manager.notify(id, note.setSmallIcon(R.drawable.notice).setColor(Ui.BLACK).setContentTitle(row.optString("title"))
                .setContentText(row.optString("text")).setStyle(new Notification.BigTextStyle().bigText(row.optString("text")))
                .setAutoCancel(true).setContentIntent(PendingIntent.getActivity(context, id, open,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build());
    }
}
