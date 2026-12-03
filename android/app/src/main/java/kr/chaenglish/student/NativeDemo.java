package kr.chaenglish.student;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.UUID;

/** A single local example student. Demo data is never sent to the school API. */
public final class NativeDemo {
    private static final String KEY = "student_projection_v1";
    private static final Object LOCK = new Object();
    private final Context context;
    private final SharedPreferences prefs;

    public NativeDemo(Context context) {
        this.context = context.getApplicationContext();
        this.prefs = this.context.getSharedPreferences("native_student_demo", Context.MODE_PRIVATE);
    }

    private static String relative(String value, String base, String today) {
        if (value.length() < 10) return value;
        return NativeData.addDays(today, NativeData.daysBetween(base,value.substring(0,10))) + value.substring(10);
    }

    private static String utc(Date value) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(value);
    }

    /** The fixture has the same moving calendar dates as the web demo, including a report on the first of a month. */
    static JSONObject seed(JSONObject fixture, String today) throws Exception {
        String base = fixture.getString("reference"), monthStart = today.substring(0,7) + "-01";
        JSONObject state = fixture.getJSONObject("state");
        for (JSONObject lesson : NativeData.rows(state,"lessons")) {
            lesson.put("date",relative(lesson.getString("date"),base,today));
            lesson.put("until",relative(lesson.optString("until",""),base,today));
        }
        for (JSONObject slot : NativeData.rows(state,"slots")) {
            slot.put("date",relative(slot.getString("date"),base,today));
            slot.put("changeUntil",relative(slot.getString("changeUntil"),base,today));
        }
        for (JSONObject task : NativeData.rows(state,"assignments")) {
            String due = task.getString("due"), rebased = relative(due,base,today);
            String sourceDay = due.substring(0,10);
            if (sourceDay.compareTo(base.substring(0,7) + "-01") < 0) {
                rebased = NativeData.addDays(monthStart,-1) + due.substring(10);
            } else if (rebased.substring(0,10).compareTo(monthStart) < 0) {
                rebased = monthStart + due.substring(10);
            }
            task.put("due",rebased);
        }
        SimpleDateFormat local = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm",Locale.US);
        local.setTimeZone(TimeZone.getTimeZone("GMT+09:00"));
        local.setLenient(false);
        for (JSONObject row : NativeData.rows(state,"records")) {
            if (!row.isNull("submittedAt")) {
                JSONObject task = NativeData.byId(state,"assignments",row.getString("assignmentId"));
                row.put("submittedAt",utc(local.parse(task.getString("due"))));
            }
        }
        return state;
    }

    public JSONObject state() throws Exception {
        synchronized (LOCK) {
            String saved = prefs.getString(KEY,null);
            if (saved != null) return new JSONObject(saved);
            try (InputStream in=context.getAssets().open("native_demo.json");
                 ByteArrayOutputStream bytes=new ByteArrayOutputStream()) {
                byte[] buffer = new byte[4096];
                int count;
                while ((count=in.read(buffer)) != -1) bytes.write(buffer,0,count);
                JSONObject initial = seed(new JSONObject(bytes.toString("UTF-8")),NativeData.today());
                persist(initial);
                return initial;
            }
        }
    }

    private void persist(JSONObject state) throws IOException {
        if (!prefs.edit().putString(KEY,state.toString()).commit()) throw new IOException("체험 기록을 저장할 수 없습니다.");
    }

    public JSONObject apply(JSONObject command) throws Exception {
        synchronized (LOCK) {
            JSONObject current = state();
            mutate(current,command,NativeData.now(),utc(new Date()));
            persist(current);
            return current;
        }
    }

    private static JSONObject find(JSONObject state, String collection, String id, String error) {
        JSONObject row = NativeData.byId(state,collection,id);
        if (row == null) throw new IllegalArgumentException(error);
        return row;
    }

    static void mutate(JSONObject state, JSONObject command, String clock, String timestamp) throws Exception {
        JSONObject learner = NativeData.student(state);
        String studentId = learner.getString("id"), type = command.getString("type");
        if ("record.submit".equals(type)) {
            String id = command.getString("assignmentId"), text = command.optString("text","").trim();
            JSONObject task = find(state,"assignments",id,"배정된 과제를 찾을 수 없습니다.");
            if (!"online".equals(task.optString("kind"))) throw new IllegalArgumentException("앱 제출 과제만 제출할 수 있습니다.");
            if (text.isEmpty() || text.length()>16000) throw new IllegalArgumentException("제출 내용을 1~16,000자로 입력해 주세요.");
            JSONObject row = NativeData.record(state,id,studentId);
            if (row == null) {
                row = new JSONObject().put("id",UUID.randomUUID().toString()).put("studentId",studentId)
                        .put("assignmentId",id).put("score",JSONObject.NULL).put("published",false);
                state.getJSONArray("records").put(row);
            }
            row.put("completed",true).put("submission",text).put("submittedAt",timestamp);
            return;
        }
        boolean create = "booking.create".equals(type), move = "booking.move".equals(type);
        if (!create && !move && !"booking.cancel".equals(type)) throw new IllegalArgumentException("이 작업은 학생 체험에서 지원하지 않습니다.");
        JSONObject booking = null, oldSlot = null, destination = null;
        if (!create) {
            booking = find(state,"bookings",command.getString("bookingId"),"예약을 찾을 수 없습니다.");
            if (!studentId.equals(booking.getString("studentId"))) throw new IllegalArgumentException("예약을 찾을 수 없습니다.");
            if ("cancelled".equals(booking.optString("status"))) throw new IllegalArgumentException("이미 취소된 예약입니다.");
            oldSlot = find(state,"slots",booking.getString("slotId"),"기존 시간대를 찾을 수 없습니다.");
            if (clock.compareTo(oldSlot.getString("changeUntil")) >= 0) throw new IllegalArgumentException("변경 기한이 지났습니다. 선생님에게 문의해 주세요.");
        }
        if (create || move) {
            destination = find(state,"slots",command.getString("slotId"),"클리닉을 찾을 수 없습니다.");
            if ((destination.getString("date")+"T"+destination.getString("start")).compareTo(clock) <= 0) throw new IllegalArgumentException("이미 시작한 클리닉입니다.");
            for (JSONObject other : NativeData.bookings(state,studentId)) {
                if (other.getString("slotId").equals(destination.getString("id")) && !"cancelled".equals(other.optString("status"))) {
                    throw new IllegalArgumentException("이미 신청한 시간대입니다.");
                }
            }
            if (destination.optInt("remaining") <= 0) throw new IllegalArgumentException("신청이 마감된 시간대입니다.");
        }
        // All checks precede the first edit, so a failed move never releases the original seat.
        if (oldSlot != null) adjust(oldSlot,-1);
        if (destination != null) adjust(destination,1);
        if (create) {
            booking = new JSONObject().put("id",UUID.randomUUID().toString()).put("studentId",studentId)
                    .put("createdAt",timestamp).put("comment","");
            state.getJSONArray("bookings").put(booking);
        }
        if (destination != null) booking.put("slotId",destination.getString("id")).put("status","pending");
        else booking.put("status","cancelled");
        if (!create) booking.put("updatedAt",timestamp);
    }

    private static void adjust(JSONObject slot, int change) throws Exception {
        slot.put("reserved",slot.getInt("reserved")+change);
        slot.put("remaining",slot.getInt("capacity")-slot.getInt("reserved"));
    }
}
