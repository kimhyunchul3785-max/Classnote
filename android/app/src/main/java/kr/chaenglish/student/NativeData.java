package kr.chaenglish.student;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.Collator;
import java.text.ParsePosition;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.GregorianCalendar;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Student projections of the shared API state. Calendar strings use Korean civil time. */
public final class NativeData {
    private static final long DAY = 86400000L;
    private static final TimeZone UTC = TimeZone.getTimeZone("UTC");
    private static final TimeZone KST = TimeZone.getTimeZone("GMT+09:00");
    private static final Pattern ISO_TIME = Pattern.compile(
            "^(\\d{4}-\\d{2}-\\d{2})(?:T(\\d{2}):(\\d{2})(?::(\\d{2})(?:\\.(\\d+))?)?(Z|[+-]\\d{2}:?\\d{2})?)?$");

    private NativeData() {}

    private static SimpleDateFormat format(String pattern, TimeZone zone, Locale locale) {
        GregorianCalendar calendar = new GregorianCalendar(zone, locale);
        calendar.setGregorianChange(new Date(Long.MIN_VALUE));
        SimpleDateFormat formatter = new SimpleDateFormat(pattern, locale);
        formatter.setCalendar(calendar);
        formatter.setLenient(false);
        return formatter;
    }

    private static long dayNumber(String date) {
        if (date == null || date.length() != 10) throw new IllegalArgumentException("날짜 형식을 확인해 주세요.");
        SimpleDateFormat formatter = format("yyyy-MM-dd", UTC, Locale.US);
        ParsePosition position = new ParsePosition(0);
        Date parsed = formatter.parse(date, position);
        if (parsed == null || position.getIndex() != date.length() || !formatter.format(parsed).equals(date)) {
            throw new IllegalArgumentException("날짜를 확인해 주세요.");
        }
        return parsed.getTime() / DAY;
    }

    private static String dateText(long day) {
        return format("yyyy-MM-dd", UTC, Locale.US).format(new Date(day * DAY));
    }

    public static String now() {
        return format("yyyy-MM-dd'T'HH:mm", KST, Locale.US).format(new Date());
    }

    public static String today() {
        return now().substring(0, 10);
    }

    /** Supports local/date-only, ISO UTC and offset timestamps. Just like the API, comparison precision is one minute. */
    public static String kstDateTime(String value) {
        if (value == null || value.isEmpty()) return now();
        Matcher match = ISO_TIME.matcher(value);
        if (!match.matches()) throw new IllegalArgumentException("날짜와 시간을 확인해 주세요.");
        long day = dayNumber(match.group(1));
        int hour = match.group(2) == null ? 0 : Integer.parseInt(match.group(2));
        int minute = match.group(3) == null ? 0 : Integer.parseInt(match.group(3));
        int second = match.group(4) == null ? 0 : Integer.parseInt(match.group(4));
        if (hour > 23 || minute > 59 || second > 59) throw new IllegalArgumentException("시간을 확인해 주세요.");
        String offset = match.group(6);
        int offsetMinutes = 9 * 60;
        if ("Z".equals(offset)) offsetMinutes = 0;
        else if (offset != null) {
            String numbers = offset.substring(1).replace(":", "");
            int offsetHours = Integer.parseInt(numbers.substring(0, 2));
            int offsetMins = Integer.parseInt(numbers.substring(2));
            if (offsetHours > 23 || offsetMins > 59) throw new IllegalArgumentException("시간대를 확인해 주세요.");
            offsetMinutes = (offset.charAt(0) == '-' ? -1 : 1) * (60 * offsetHours + offsetMins);
        }
        long instant = day * DAY + (hour * 60L + minute - offsetMinutes) * 60000L;
        return format("yyyy-MM-dd'T'HH:mm", KST, Locale.US).format(new Date(instant));
    }

    public static int daysBetween(String from, String to) {
        return (int)(dayNumber(to) - dayNumber(from));
    }

    public static String addDays(String date, int days) {
        return dateText(dayNumber(date) + days);
    }

    public static String addMonths(String month, int months) {
        Calendar calendar = format("yyyy-MM-dd", UTC, Locale.US).getCalendar();
        calendar.setTimeInMillis(dayNumber(month + "-01") * DAY);
        calendar.add(Calendar.MONTH, months);
        return format("yyyy-MM", UTC, Locale.US).format(calendar.getTime());
    }

    public static String weekStart(String date) {
        long day = dayNumber(date);
        int sinceMonday = (int)(((day + 3) % 7 + 7) % 7);
        return dateText(day - sinceMonday);
    }

    public static String dateLabel(String date) {
        return format("M월 d일 (E)", UTC, Locale.KOREAN).format(new Date(dayNumber(date) * DAY));
    }

    public static String monthLabel(String month) {
        return format("yyyy년 M월", UTC, Locale.KOREAN).format(new Date(dayNumber(month + "-01") * DAY));
    }

    public static String num(double value) {
        if (Double.isNaN(value) || Double.isInfinite(value)) return "—";
        if (value == Math.rint(value)) return String.valueOf((long)value);
        return java.math.BigDecimal.valueOf(value).stripTrailingZeros().toPlainString();
    }

    private static String string(JSONObject object, String key) {
        return object == null || object.isNull(key) ? "" : object.optString(key, "");
    }

    private static void put(JSONObject object, String key, Object value) {
        try {
            object.put(key, value == null ? JSONObject.NULL : value);
        } catch (JSONException invalid) {
            throw new IllegalArgumentException("서버 데이터를 확인해 주세요.", invalid);
        }
    }

    public static List<JSONObject> rows(JSONObject state, String collection) {
        List<JSONObject> result = new ArrayList<>();
        JSONArray array = state == null ? null : state.optJSONArray(collection);
        if (array != null) {
            for (int i = 0; i < array.length(); i++) {
                JSONObject row = array.optJSONObject(i);
                if (row != null) result.add(row);
            }
        }
        return result;
    }

    public static JSONObject student(JSONObject state) {
        JSONArray students = state == null ? null : state.optJSONArray("students");
        return students == null ? null : students.optJSONObject(0);
    }

    public static JSONObject byId(JSONObject state, String collection, String id) {
        if (id == null || id.isEmpty()) return null;
        for (JSONObject item : rows(state, collection)) {
            if (id.equals(string(item, "id"))) return item;
        }
        return null;
    }

    public static JSONObject record(JSONObject state, String assignmentId, String studentId) {
        if (assignmentId == null || studentId == null) return null;
        for (JSONObject row : rows(state, "records")) {
            if (assignmentId.equals(string(row, "assignmentId")) && studentId.equals(string(row, "studentId"))) return row;
        }
        return null;
    }

    public static boolean appliesTo(JSONObject entity, JSONObject student) {
        if (entity == null || student == null) return false;
        String studentId = string(student, "id");
        if ("student".equals(string(entity, "targetType"))) return studentId.equals(string(entity, "targetId"));
        if (!"class".equals(string(entity, "targetType"))) return false;
        JSONArray members = entity.optJSONArray("studentIds");
        if (members == null) return string(student, "className").equals(string(entity, "targetId"));
        for (int i = 0; i < members.length(); i++) if (studentId.equals(members.optString(i))) return true;
        return false;
    }

    public static List<JSONObject> assignments(JSONObject state, String studentId) {
        List<JSONObject> result = new ArrayList<>();
        JSONObject learner = byId(state, "students", studentId);
        if (learner == null) return result;
        Set<String> recorded = new HashSet<>();
        for (JSONObject row : rows(state,"records")) {
            if (studentId.equals(string(row,"studentId"))) recorded.add(string(row,"assignmentId"));
        }
        for (JSONObject task : rows(state,"assignments")) {
            if (appliesTo(task, learner) || recorded.contains(string(task,"id"))) result.add(task);
        }
        return result;
    }

    private static JSONObject occurrence(JSONObject lesson, String original) {
        JSONObject result = new JSONObject();
        JSONObject overrides = lesson.optJSONObject("overrides");
        JSONObject replacement = overrides == null ? null : overrides.optJSONObject(original);
        put(result, "lessonId", string(lesson, "id"));
        for (String key : new String[]{"title","targetType","targetId"}) put(result, key, string(lesson, key));
        put(result, "originalDate", original);
        for (String key : new String[]{"date","start","end","place"}) {
            String value = string(replacement, key);
            if (value.isEmpty()) value = "date".equals(key) ? original : string(lesson, key);
            put(result, key, value);
        }
        put(result, "cancelled", replacement != null && replacement.optBoolean("cancelled"));
        return result;
    }

    private static final Comparator<JSONObject> BY_TIME = (a,b) -> {
        int date = string(a,"date").compareTo(string(b,"date"));
        if (date != 0) return date;
        int start = string(a,"start").compareTo(string(b,"start"));
        if (start != 0) return start;
        return Collator.getInstance(Locale.KOREAN).compare(string(a,"title"), string(b,"title"));
    };

    private static long firstInRange(long first, long lower, boolean weekly) {
        if (!weekly || first >= lower) return first;
        return first + ((lower - first + 6) / 7) * 7;
    }

    private static long lastRegularDay(JSONObject lesson, long first) {
        if (!lesson.optBoolean("weekly")) return first;
        String until = string(lesson,"until");
        return until.isEmpty() ? Long.MAX_VALUE : dayNumber(until);
    }

    public static List<JSONObject> occurrences(JSONObject state, String from, String to, String studentId) {
        long lower = dayNumber(from), upper = dayNumber(to);
        List<JSONObject> result = new ArrayList<>();
        JSONObject learner = byId(state, "students", studentId);
        for (JSONObject lesson : rows(state, "lessons")) {
            if (studentId != null && !studentId.isEmpty() && !appliesTo(lesson, learner)) continue;
            long first = dayNumber(string(lesson,"date"));
            long last = Math.min(upper, lastRegularDay(lesson, first));
            JSONObject overrides = lesson.optJSONObject("overrides");
            for (long n = firstInRange(first,lower,lesson.optBoolean("weekly")); n >= lower && n <= last; n += 7) {
                String date = dateText(n);
                if (overrides == null || overrides.optJSONObject(date) == null) result.add(occurrence(lesson,date));
            }
            if (overrides != null) {
                Iterator<String> dates = overrides.keys();
                while (dates.hasNext()) {
                    JSONObject moved = occurrence(lesson, dates.next());
                    String effective = string(moved,"date");
                    if (effective.compareTo(from) >= 0 && effective.compareTo(to) <= 0) result.add(moved);
                }
            }
        }
        Collections.sort(result, BY_TIME);
        return result;
    }

    private static JSONObject earlierFuture(JSONObject best, JSONObject candidate, String clock) {
        String start = string(candidate,"date") + "T" + string(candidate,"start");
        if (candidate.optBoolean("cancelled") || start.compareTo(clock) < 0) return best;
        return best == null || BY_TIME.compare(candidate, best) < 0 ? candidate : best;
    }

    public static JSONObject nextLesson(JSONObject state, String studentId, String at) {
        String clock = kstDateTime(at);
        long lower = dayNumber(clock.substring(0,10));
        JSONObject learner = byId(state,"students",studentId);
        JSONObject best = null;
        for (JSONObject lesson : rows(state,"lessons")) {
            if (studentId != null && !studentId.isEmpty() && !appliesTo(lesson,learner)) continue;
            JSONObject overrides = lesson.optJSONObject("overrides");
            if (overrides != null) {
                Iterator<String> dates = overrides.keys();
                while (dates.hasNext()) best = earlierFuture(best, occurrence(lesson,dates.next()), clock);
            }
            long first = dayNumber(string(lesson,"date")), last = lastRegularDay(lesson,first);
            for (long n = firstInRange(first, lower, lesson.optBoolean("weekly")); n >= lower && n <= last; n += 7) {
                String date = dateText(n);
                if ((date + "T" + string(lesson,"start")).compareTo(clock) < 0 || (overrides != null && overrides.optJSONObject(date) != null)) continue;
                best = earlierFuture(best, occurrence(lesson,date),clock);
                break;
            }
        }
        return best;
    }

    private static double round1(double value) {
        return Math.round((value + Math.ulp(1.0)) * 10.0) / 10.0;
    }

    public static JSONObject report(JSONObject state, String studentId, String month, String at) {
        String clock = kstDateTime(at);
        List<JSONObject> included = new ArrayList<>();
        for (JSONObject task : assignments(state,studentId)) {
            if (string(task,"due").startsWith(month + "-")) included.add(task);
        }
        Collections.sort(included, (a,b) -> {
            int due = string(a,"due").compareTo(string(b,"due"));
            return due != 0 ? due : Collator.getInstance(Locale.KOREAN).compare(string(a,"title"),string(b,"title"));
        });
        JSONArray items = new JSONArray(), missing = new JSONArray();
        int scoreCount = 0, dueCount = 0, completedCount = 0;
        double scoreSum = 0;
        for (JSONObject task : included) {
            JSONObject row = record(state,string(task,"id"),studentId);
            boolean passed = string(task,"due").compareTo(clock) <= 0;
            boolean completed = row != null && row.optBoolean("completed");
            Double score = null;
            if (row != null && row.optBoolean("published") && !row.isNull("score")) {
                score = row.optDouble("score") / task.optDouble("maxScore") * 100.0;
                scoreSum += score;
                scoreCount++;
            }
            JSONObject item = new JSONObject();
            put(item,"assignment",task);
            put(item,"record",row);
            put(item,"score100",score);
            put(item,"duePassed",passed);
            put(item,"completed",completed);
            items.put(item);
            if (passed && !"exam".equals(string(task,"kind"))) {
                dueCount++;
                if (completed) completedCount++;
                else missing.put(item);
            }
        }
        JSONObject report = new JSONObject();
        put(report,"average",scoreCount == 0 ? null : round1(scoreSum / scoreCount));
        put(report,"completionRate",dueCount == 0 ? null : round1((double)completedCount / dueCount * 100));
        put(report,"completedCount",completedCount);
        put(report,"dueCount",dueCount);
        put(report,"items",items);
        put(report,"missing",missing);
        return report;
    }

    // Read-only monthly extras for the student report; mirrors monthly() in lib/domain.mjs.
    private static String shiftMonth(String month, int delta) {
        int y = Integer.parseInt(month.substring(0,4)), m = Integer.parseInt(month.substring(5,7));
        int t = y * 12 + (m - 1) + delta;
        return String.format(Locale.US, "%04d-%02d", Math.floorDiv(t,12), Math.floorMod(t,12) + 1);
    }

    public static String monthEnd(String month) {
        return dateText(dayNumber(shiftMonth(month,1) + "-01") - 1);
    }

    private static String summaryText(JSONObject r, Object previous) {
        int due = r.optInt("dueCount"), done = r.optInt("completedCount");
        String first = due == 0 ? "아직 마감된 과제는 없고"
                : done == due ? "마감된 과제 " + due + "개를 모두 끝냈고"
                : done == 0 ? "마감된 과제 " + due + "개를 아직 끝내지 못했고"
                : "마감된 과제 " + due + "개 중 " + done + "개를 끝냈고";
        String second;
        if (r.isNull("average")) second = "공개된 점수는 아직 없어요.";
        else if (previous == null) second = "평균은 " + num(r.optDouble("average")) + "점이에요.";
        else {
            double d = round1(r.optDouble("average") - ((Number)previous).doubleValue());
            second = d > 0 ? "평균은 지난달보다 " + num(d) + "점 올랐어요."
                    : d < 0 ? "평균은 지난달보다 " + num(round1(-d)) + "점 내려갔어요." : "평균은 지난달과 같아요.";
        }
        return first + ", " + second;
    }

    private static Object average(JSONObject report) {
        return report.isNull("average") ? null : report.opt("average");
    }

    public static JSONObject monthly(JSONObject state, String studentId, String month, String at) {
        String clock = kstDateTime(at);
        JSONObject current = report(state,studentId,month,at);
        JSONArray trend = new JSONArray();
        Object previous = null;
        for (int back = 3; back >= 0; back--) {
            String m = shiftMonth(month,-back);
            Object value = average(back == 0 ? current : report(state,studentId,m,at));
            if (back == 1) previous = value;
            JSONObject point = new JSONObject();
            put(point,"month",m);
            put(point,"average",value);
            trend.put(point);
        }
        JSONArray items = current.optJSONArray("items");
        JSONObject kinds = new JSONObject();
        JSONObject firstOpen = null;
        int openCount = 0;
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (!item.optBoolean("duePassed") && !item.optBoolean("completed")) {
                if (firstOpen == null) firstOpen = item;
                openCount++;
            }
        }
        for (String kind : new String[]{"online","paper","exam"}) {
            int total = 0, due = 0, completed = 0, scored = 0;
            double sum = 0;
            JSONObject next = null;
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i), task = item.optJSONObject("assignment");
                if (!kind.equals(string(task,"kind"))) continue;
                total++;
                if (item.optBoolean("duePassed")) {
                    due++;
                    if (item.optBoolean("completed")) completed++;
                } else if (next == null) {
                    next = new JSONObject();
                    put(next,"title",string(task,"title"));
                    put(next,"due",string(task,"due"));
                }
                if (!item.isNull("score100")) { scored++; sum += item.optDouble("score100"); }
            }
            JSONObject row = new JSONObject();
            put(row,"total",total);
            put(row,"due",due);
            put(row,"completed",completed);
            put(row,"scored",scored);
            put(row,"average",scored == 0 ? null : round1(sum / scored));
            put(row,"next",next);
            put(kinds,kind,row);
        }
        String to = monthEnd(month);
        int held = 0, past = 0, changed = 0, cancelled = 0;
        JSONArray dates = new JSONArray();
        Set<String> seen = new HashSet<>();
        for (JSONObject event : occurrences(state, month + "-01", to, studentId)) {
            if (event.optBoolean("cancelled")) { cancelled++; continue; }
            held++;
            if ((string(event,"date") + "T" + string(event,"start")).compareTo(clock) <= 0) past++;
            JSONObject lesson = byId(state,"lessons",string(event,"lessonId"));
            JSONObject overrides = lesson == null ? null : lesson.optJSONObject("overrides");
            if (overrides != null && overrides.optJSONObject(string(event,"originalDate")) != null) changed++;
            if (seen.add(string(event,"date"))) dates.put(string(event,"date"));
        }
        JSONObject lessons = new JSONObject();
        put(lessons,"total",held);
        put(lessons,"past",past);
        put(lessons,"changed",changed);
        put(lessons,"cancelled",cancelled);
        put(lessons,"dates",dates);
        int active = 0, confirmed = 0, pending = 0;
        JSONObject noted = null, notedSlot = null;
        for (JSONObject booking : bookings(state,studentId)) {
            JSONObject slot = byId(state,"slots",string(booking,"slotId"));
            if (slot == null) continue;
            String status = string(booking,"status");
            if (string(slot,"date").startsWith(month + "-") && !"cancelled".equals(status)) {
                active++;
                if ("confirmed".equals(status)) confirmed++;
                if ("pending".equals(status)) pending++;
            }
            if (!string(booking,"comment").isEmpty() && string(slot,"date").compareTo(to) <= 0) {
                String key = string(slot,"date") + string(slot,"start");
                if (noted == null || key.compareTo(string(notedSlot,"date") + string(notedSlot,"start")) > 0) { noted = booking; notedSlot = slot; }
            }
        }
        JSONObject clinic = new JSONObject();
        put(clinic,"total",active);
        put(clinic,"confirmed",confirmed);
        put(clinic,"pending",pending);
        JSONObject comment = null;
        if (noted != null) {
            comment = new JSONObject();
            put(comment,"text",string(noted,"comment"));
            put(comment,"date",string(notedSlot,"date"));
        }
        put(clinic,"comment",comment);
        JSONObject remaining = new JSONObject();
        put(remaining,"count",openCount);
        put(remaining,"next",firstOpen == null ? null : string(firstOpen.optJSONObject("assignment"),"due"));
        JSONObject result = new JSONObject();
        put(result,"summary",summaryText(current,previous));
        put(result,"previousAverage",previous);
        put(result,"trend",trend);
        put(result,"kinds",kinds);
        put(result,"remaining",remaining);
        put(result,"lessons",lessons);
        put(result,"clinic",clinic);
        return result;
    }

    public static List<JSONObject> bookings(JSONObject state, String studentId) {
        List<JSONObject> result = new ArrayList<>();
        if (studentId != null) {
            for (JSONObject row : rows(state,"bookings")) if (studentId.equals(string(row,"studentId"))) result.add(row);
        }
        return result;
    }

    public static List<JSONObject> availableSlots(JSONObject state, String studentId, String at, String excludeSlotId) {
        String clock = kstDateTime(at);
        Set<String> reserved = new HashSet<>();
        for (JSONObject row : bookings(state,studentId)) {
            if (!"cancelled".equals(string(row,"status"))) reserved.add(string(row,"slotId"));
        }
        List<JSONObject> available = new ArrayList<>();
        for (JSONObject slot : rows(state,"slots")) {
            String id = string(slot,"id");
            String start = string(slot,"date") + "T" + string(slot,"start");
            if (!id.equals(excludeSlotId) && !reserved.contains(id) && slot.optInt("remaining") > 0 && start.compareTo(clock) > 0) available.add(slot);
        }
        Collections.sort(available, BY_TIME);
        return available;
    }
}
