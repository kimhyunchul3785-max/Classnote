package kr.chaenglish.student;

import org.json.JSONArray;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

/** Host-only adapter for parity checks. This class is outside the Android app's source set. */
public final class NativeDataCheck {
    public static void main(String[] args) throws Exception {
        JSONObject input = new JSONObject(new String(Files.readAllBytes(Paths.get(args[0])),StandardCharsets.UTF_8));
        JSONObject state = input.getJSONObject("state");
        String id = input.getString("studentId"), now = input.getString("now");
        JSONObject result = new JSONObject();
        result.put("events", new JSONArray(NativeData.occurrences(state,input.getString("from"), input.getString("to"),id)));
        JSONObject next = NativeData.nextLesson(state,id,now);
        result.put("next",next == null ? JSONObject.NULL : next);
        JSONObject report = NativeData.report(state,id,input.getString("month"),now);
        result.put("report",report);
        result.put("monthly",NativeData.monthly(state,id,input.getString("month"),now));
        result.put("slots",new JSONArray(NativeData.availableSlots(state,id,now,null)));
        result.put("kst",NativeData.kstDateTime(now));
        result.put("reminders",new JSONArray(NativeReminders.plan(state,id,now)));
        System.out.println(result);
    }
}
