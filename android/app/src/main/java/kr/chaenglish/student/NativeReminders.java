package kr.chaenglish.student;

import org.json.JSONException;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * 휴대폰이 스스로 띄우는 알림 목록. 앞으로 7일 안의 수업·클리닉 1시간 전과, 끝내지 않은 과제의 마감 전 저녁 6시.
 * iPhone의 NativeReminders.swift와 같은 규칙이며 android/qa/reminder-plan.mjs로 일치를 검사한다.
 */
final class NativeReminders {
    private static final int DAYS = 7, MAX = 50;

    static List<JSONObject> plan(JSONObject state, String studentId, String at) {
        String clock = NativeData.kstDateTime(at);
        List<JSONObject> list = new ArrayList<>();
        if (clock == null || NativeData.byId(state, "students", studentId) == null) return list;
        clock = clock.substring(0, 16);
        String today = clock.substring(0, 10), last = NativeData.addDays(today, DAYS);
        for (JSONObject o : NativeData.occurrences(state, today, last, studentId)) {
            if (o.optBoolean("cancelled")) continue;
            add(list, clock, last, "lesson:" + o.optString("lessonId") + ":" + o.optString("originalDate"),
                    hourBefore(o.optString("date"), o.optString("start")), "1시간 뒤 수업이 있어요",
                    o.optString("start") + " " + o.optString("title") + " · " + o.optString("place"), "schedule");
        }
        for (JSONObject booking : NativeData.bookings(state, studentId)) {
            JSONObject slot = NativeData.byId(state, "slots", booking.optString("slotId"));
            if (slot == null || "cancelled".equals(booking.optString("status"))) continue;
            add(list, clock, last, "clinic:" + booking.optString("id"),
                    hourBefore(slot.optString("date"), slot.optString("start")), "1시간 뒤 클리닉이 있어요",
                    slot.optString("start") + " " + slot.optString("place") + ("confirmed".equals(booking.optString("status")) ? "" : " · 확정 대기"), "clinic");
        }
        for (JSONObject task : NativeData.assignments(state, studentId)) {
            JSONObject record = NativeData.record(state, task.optString("id"), studentId);
            if ("exam".equals(task.optString("kind")) || (record != null && record.optBoolean("completed"))) continue;
            String due = task.optString("due"), day = due.substring(0, 10);
            // 밤 8시 이후 마감은 그날 저녁에, 그보다 이른 마감은 전날 저녁에 알린다.
            String when = (due.substring(11).compareTo("20:00") >= 0 ? day : NativeData.addDays(day, -1)) + "T18:00";
            add(list, clock, last, "task:" + task.optString("id"), when, "과제 마감이 가까워요",
                    task.optString("title") + " · " + Integer.parseInt(due.substring(5, 7)) + "월 " + Integer.parseInt(due.substring(8, 10)) + "일 " + due.substring(11, 16) + "까지", "tasks");
        }
        Collections.sort(list, (a, b) -> (a.optString("at") + a.optString("id")).compareTo(b.optString("at") + b.optString("id")));
        return list.size() > MAX ? new ArrayList<>(list.subList(0, MAX)) : list;
    }

    private static String hourBefore(String date, String start) {
        int hour = Integer.parseInt(start.substring(0, 2)) - 1;
        if (hour < 0) { hour += 24; date = NativeData.addDays(date, -1); }
        return date + "T" + (hour < 10 ? "0" : "") + hour + start.substring(2, 5);
    }

    private static void add(List<JSONObject> list, String clock, String last, String id, String at, String title, String text, String tab) {
        if (at.compareTo(clock) <= 0 || at.substring(0, 10).compareTo(last) > 0) return;
        try {
            list.add(new JSONObject().put("id", id).put("at", at).put("title", title).put("text", text).put("tab", tab));
        } catch (JSONException impossible) { throw new IllegalStateException(impossible); }
    }
}
