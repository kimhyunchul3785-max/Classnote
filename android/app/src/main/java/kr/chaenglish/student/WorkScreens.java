package kr.chaenglish.student;

import android.app.AlertDialog;
import android.content.DialogInterface;
import android.text.InputFilter;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONException;
import org.json.JSONObject;

import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;

/** Assignment and clinic screens for the currently authenticated student. */
final class WorkScreens {
    private final MainActivity a;
    private String taskFilter = "all";
    private boolean showOpenSlots;
    private Panel visiblePanel;

    WorkScreens(MainActivity a) {
        this.a = a;
    }

    /** The host calls this before replacing the student session or destroying the activity. */
    void dismiss() {
        Panel current = visiblePanel;
        visiblePanel = null;
        if (current != null && current.dialog != null && current.dialog.isShowing()) {
            current.dialog.dismiss();
        }
    }

    private static String value(JSONObject object, String key) {
        return object == null || object.isNull(key) ? "" : object.optString(key);
    }

    private static JSONObject action(String type, String... fields) {
        JSONObject body = new JSONObject();
        try {
            body.put("type", type);
            for (int i = 0; i < fields.length; i += 2) {
                body.put(fields[i], fields[i + 1]);
            }
            return body;
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
    }

    private static boolean isExam(JSONObject task) {
        return "exam".equals(value(task, "kind"));
    }

    /** 웹에서 여는 과제의 종류. check = 과제 제출, words = 단어시험, 나머지는 예전 워크북. */
    static String workbookKind(JSONObject workbook) {
        switch (workbook.optString("stage")) {
            case "check": return "과제";
            case "words": return "단어시험";
            case "extra": return "추가문항";
            default: return "워크북";
        }
    }

    private static String kindName(JSONObject task) {
        if (isExam(task)) return "시험";
        JSONObject workbook = task.optJSONObject("workbook");
        if (workbook != null) return workbookKind(workbook);
        if ("paper".equals(value(task, "kind"))) return "종이 과제";
        return "앱 제출 과제";
    }

    private static boolean done(JSONObject record) {
        return record != null && record.optBoolean("completed");
    }

    private static boolean scored(JSONObject record) {
        return record != null && record.optBoolean("published") && !record.isNull("score");
    }

    private static String scoreLabel(JSONObject task, JSONObject record) {
        if (record == null) return "기록 없음";
        if (!scored(record)) return "미채점·점수 미공개";
        // A published zero must remain visible and included in the report.
        return NativeData.num(record.optDouble("score")) + " / "
                + NativeData.num(task.optDouble("maxScore")) + "점";
    }

    private static String taskStatus(JSONObject task, JSONObject record, String clock) {
        boolean pastDue = value(task, "due").compareTo(clock) <= 0;
        if (isExam(task)) {
            if (scored(record)) return "점수 공개";
            if (record != null) return done(record) ? "응시" : pastDue ? "미응시" : "응시 전";
            return pastDue ? "기록 없음" : "시험 예정";
        }
        if (done(record)) return "완료";
        return pastDue ? "미완료" : "마감 전";
    }

    private static String dateTime(String dateTime) {
        if (dateTime.length() < 16) return dateTime;
        return NativeData.dateLabel(dateTime.substring(0, 10)) + " " + dateTime.substring(11, 16);
    }

    private static String submittedAt(String iso) {
        if (iso.isEmpty()) return "";
        // All submission timestamps come from the Worker's Date#toISOString.
        SimpleDateFormat source = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        source.setTimeZone(TimeZone.getTimeZone("UTC"));
        SimpleDateFormat display = new SimpleDateFormat("yyyy. M. d. HH:mm", Locale.KOREA);
        display.setTimeZone(TimeZone.getTimeZone("Asia/Seoul"));
        try {
            return display.format(source.parse(iso));
        } catch (ParseException e) {
            return iso;
        }
    }

    private static String slotTime(JSONObject slot) {
        return NativeData.dateLabel(value(slot, "date")) + " " + value(slot, "start") + "–" + value(slot, "end");
    }

    private static boolean future(JSONObject slot, String clock) {
        return (value(slot, "date") + "T" + value(slot, "start")).compareTo(clock) > 0;
    }

    private static boolean changeable(JSONObject slot, String clock) {
        return future(slot, clock) && value(slot, "changeUntil").compareTo(clock) > 0;
    }

    private static String slotKey(JSONObject slot) {
        return value(slot, "date") + "T" + value(slot, "start") + value(slot, "id");
    }

    private static String bookingStatus(JSONObject booking) {
        String status = value(booking, "status");
        if ("confirmed".equals(status)) return "확정";
        if ("cancelled".equals(status)) return "취소";
        return "확정 대기";
    }

    private JSONObject lookup(String table, String id) {
        return NativeData.byId(a.state, table, id);
    }

    private JSONObject recordFor(JSONObject task) {
        return NativeData.record(a.state, value(task, "id"), a.studentId);
    }

    private Map<String, JSONObject> studentRecords() {
        Map<String, JSONObject> result = new HashMap<>();
        for (JSONObject record : NativeData.rows(a.state, "records")) {
            if (a.studentId.equals(value(record, "studentId"))) {
                result.put(value(record, "assignmentId"), record);
            }
        }
        return result;
    }

    private void filterBar(LinearLayout page, String[] names, String[] keys,
                           String selected, java.util.function.Consumer<String> onSelect) {
        android.widget.HorizontalScrollView scroller = new android.widget.HorizontalScrollView(a);
        scroller.setHorizontalScrollBarEnabled(false);
        LinearLayout choices = a.ui.row();
        for (int i = 0; i < names.length; i++) {
            final String key = keys[i];
            boolean current = selected.equals(key);
            TextView chip = a.ui.button(names[i], current, () -> onSelect.accept(key));
            chip.setSelected(current);
            chip.setMinHeight(a.ui.dp(44));
            LinearLayout.LayoutParams size = new LinearLayout.LayoutParams(-2, -2);
            if (i > 0) size.leftMargin = a.ui.dp(6);
            choices.addView(chip, size);
        }
        scroller.addView(choices);
        page.addView(scroller);
        a.ui.gap(page, 12);
    }

    private LinearLayout stack(LinearLayout page) {
        LinearLayout out = a.ui.column();
        page.addView(out, new LinearLayout.LayoutParams(-1, -2));
        return out;
    }

    private void empty(LinearLayout page, String message) {
        LinearLayout card = a.ui.card(page);
        card.addView(a.ui.text(message, 14, Ui.MUTED, false));
    }

    private void groupField(LinearLayout box, String label, String value) {
        box.addView(a.ui.text(label, 12, Ui.MUTED, false));
        a.ui.gap(box, 3);
        TextView line = a.ui.text(value, 15, Ui.BLACK, false);
        line.setTextIsSelectable(true);
        box.addView(line);
        a.ui.gap(box, 11);
    }

    private TextView tag(String label, boolean strong) {
        return a.ui.pill(label, strong);
    }

    private void touchFeedback(View view) {
        TypedValue selectable = new TypedValue();
        if (a.getTheme().resolveAttribute(android.R.attr.selectableItemBackground, selectable, true)
                && selectable.resourceId != 0) {
            view.setForeground(a.getDrawable(selectable.resourceId));
        }
    }

    private void listEntry(LinearLayout group, String title, String secondary, String tertiary,
                           String badge, boolean strong, Runnable open) {
        // Each entry is its own rounded white row; the group only stacks them.
        LinearLayout row = a.ui.row();
        row.setPadding(a.ui.dp(18), a.ui.dp(14), a.ui.dp(14), a.ui.dp(14));
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setBackground(a.ui.bg(Ui.WHITE, 22, 0));
        row.setClipToOutline(true);
        LinearLayout copy = a.ui.column();
        copy.addView(a.ui.text(title, 15, Ui.BLACK, true));
        if (!secondary.isEmpty()) {
            a.ui.gap(copy, 4);
            copy.addView(a.ui.text(secondary, 13, Ui.MUTED, false));
        }
        if (!tertiary.isEmpty()) {
            a.ui.gap(copy, 2);
            copy.addView(a.ui.text(tertiary, 12, Ui.MUTED, false));
        }
        LinearLayout.LayoutParams weight = new LinearLayout.LayoutParams(0, -2, 1);
        weight.rightMargin = a.ui.dp(8);
        row.addView(copy, weight);
        row.addView(tag(badge, strong));
        if (open != null) {
            LinearLayout.LayoutParams arrow = new LinearLayout.LayoutParams(a.ui.dp(16), a.ui.dp(21));
            arrow.leftMargin = a.ui.dp(3);
            row.addView(a.ui.icon("chevron", 14, Ui.MUTED), arrow);
            touchFeedback(row);
            row.setOnClickListener(view -> open.run());
            row.setFocusable(true);
            row.setContentDescription(title + ", " + secondary + ", " + tertiary + ", " + badge + ", 상세 보기");
        }
        if (group.getChildCount() > 0) a.ui.gap(group, 8);
        group.addView(row);
    }

    void tasks(LinearLayout page) {
        a.ui.header(page, "과제", "과제 제출과 단어시험");
        if (a.pending()) {
            empty(page, "본인 확인을 마치면 선생님이 배정한 과제를 볼 수 있어요.");
            return;
        }
        filterBar(page, new String[]{"전체", "할 과제", "완료"},
                new String[]{"all", "todo", "done"}, taskFilter,
                key -> { taskFilter = key; a.tab("tasks"); });
        if (a.demo && !"done".equals(taskFilter)) {
            // 체험 과제는 학생 웹의 체험 화면을 열며 결과는 저장하지 않는다.
            listEntry(stack(page), "과제 제출 체험", "틀린 문항을 누르고 클리닉 시간을 골라 한 번에 제출해요", "", "체험", false, () -> a.openWorkbook("demo"));
            a.ui.gap(page, 8);
        }
        Map<String, JSONObject> records = studentRecords();
        List<JSONObject> tasks = new ArrayList<>();
        for (JSONObject task : NativeData.assignments(a.state, a.studentId)) {
            JSONObject record = records.get(value(task, "id"));
            if ("todo".equals(taskFilter) && (isExam(task) || done(record))) continue;
            if ("done".equals(taskFilter) && (isExam(task) || !done(record))) continue;
            tasks.add(task);
        }
        if (tasks.isEmpty()) {
            empty(page, "이 목록에 표시할 과제나 시험이 없어요.");
            return;
        }
        Collections.sort(tasks, (left, right) -> {
            boolean firstDone = done(records.get(value(left, "id")));
            boolean otherDone = done(records.get(value(right, "id")));
            if (firstDone != otherDone) return firstDone ? 1 : -1;
            return value(left, "due").compareTo(value(right, "due"));
        });
        String clock = NativeData.now();
        LinearLayout card = stack(page);
        for (int i = 0; i < tasks.size(); i++) {
            JSONObject task = tasks.get(i);
            String id = value(task, "id");
            JSONObject record = records.get(id);
            listEntry(card, value(task, "title"), kindName(task) + " · " + dateTime(value(task, "due")) + " 마감",
                    task.optJSONObject("workbook") != null ? (record == null ? "" : record.optString("submission")) : "점수  " + scoreLabel(task, record), taskStatus(task, record, clock),
                    done(record) || scored(record), () -> openTask(id));
        }
    }

    /** Keep the answer and the selected booking visible when an action is rejected. */
    private final class Panel {
        final String title;
        final LinearLayout body = a.ui.column();
        AlertDialog dialog;
        TextView error;
        EditText answerField;
        boolean sending;

        Panel(String title) {
            this.title = title;
            body.setFocusableInTouchMode(true);
            body.setPadding(a.ui.dp(23), a.ui.dp(13), a.ui.dp(23), a.ui.dp(10));
        }

        void show(String close, String submit, Runnable commit) {
            if (a.isFinishing() || a.isDestroyed()) return;
            WorkScreens.this.dismiss();
            ScrollView scroll = new ScrollView(a);
            scroll.setFillViewport(false);
            scroll.addView(body);
            error = a.ui.text("", 14, Ui.BLACK, true);
            error.setVisibility(View.GONE);
            error.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
            body.addView(error);
            AlertDialog.Builder builder = new AlertDialog.Builder(a)
                    .setTitle(title)
                    .setView(scroll)
                    .setNegativeButton(close, null);
            if (commit != null) builder.setPositiveButton(submit, null);
            dialog = builder.create();
            visiblePanel = this;
            dialog.setOnDismissListener(ignored -> {
                if (visiblePanel == this) visiblePanel = null;
            });
            dialog.setOnShowListener(ignored -> {
                Button cancel = dialog.getButton(DialogInterface.BUTTON_NEGATIVE);
                cancel.setTextColor(Ui.GRAY);
                if (commit != null) {
                    Button save = dialog.getButton(DialogInterface.BUTTON_POSITIVE);
                    save.setTextColor(Ui.BLACK);
                    save.setOnClickListener(v -> { if (!sending) commit.run(); });
                }
            });
            dialog.show();
            if (dialog.getWindow() != null) {
                dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
            }
        }

        void fail(String message) {
            if (!dialog.isShowing()) return;
            error.setText(message);
            error.setVisibility(View.VISIBLE);
            error.post(() -> {
                android.graphics.Rect bounds = new android.graphics.Rect();
                error.getDrawingRect(bounds);
                error.requestRectangleOnScreen(bounds);
            });
        }

        private void locked(boolean lock) {
            sending = lock;
            if (!dialog.isShowing()) return;
            if (answerField != null) answerField.setEnabled(!lock);
            dialog.setCancelable(!lock);
            dialog.setCanceledOnTouchOutside(!lock);
            dialog.getButton(DialogInterface.BUTTON_POSITIVE).setEnabled(!lock);
            dialog.getButton(DialogInterface.BUTTON_NEGATIVE).setEnabled(!lock);
        }

        void send(JSONObject payload, String successMessage, Runnable after) {
            if (sending || !dialog.isShowing()) return;
            error.setVisibility(View.GONE);
            locked(true);
            a.action(payload, () -> {
                if (visiblePanel != this || !dialog.isShowing()) return;
                dialog.dismiss();
                if (a.isFinishing() || a.isDestroyed()) return;
                if (after != null) after.run();
                a.toast(successMessage);
            }, message -> {
                if (a.isFinishing() || a.isDestroyed() || !dialog.isShowing()) return;
                locked(false);
                if ("booking.move".equals(value(payload, "type")) && message != null
                        && message.contains("마감된 시간대")) {
                    fail("선택한 시간이 방금 마감됐어요. 기존 예약은 유지됩니다.");
                } else {
                    fail(message == null || message.isEmpty() ? "요청을 처리하지 못했어요. 다시 시도해 주세요." : message);
                }
            });
        }
    }

    void openTask(String id) {
        if (a.pending()) return;
        JSONObject task = lookup("assignments", id);
        if (task == null) { a.toast("과제를 찾을 수 없어요."); return; }
        if (task.optJSONObject("workbook") != null) { a.openWorkbook(id); return; }
        JSONObject record = recordFor(task);
        String clock = NativeData.now();
        Panel sheet = new Panel(value(task, "title"));
        String target = "class".equals(value(task, "targetType")) ? value(task, "targetId") : "개인 과제";
        groupField(sheet.body, "종류·대상", kindName(task) + " · " + target);
        groupField(sheet.body, "마감 (한국 시간)", dateTime(value(task, "due")) + " · " + taskStatus(task, record, clock));
        String description = value(task, "description");
        if (!description.isEmpty()) groupField(sheet.body, "안내", description);
        groupField(sheet.body, "점수", scoreLabel(task, record));
        String stamp = submittedAt(value(record, "submittedAt"));
        if (!stamp.isEmpty()) groupField(sheet.body, "마지막 제출", stamp);
        String saved = value(record, "submission");
        if (!"online".equals(value(task, "kind"))) {
            if (!saved.isEmpty()) groupField(sheet.body, "제출한 답안", saved);
            sheet.body.addView(a.ui.text(isExam(task) ? "시험 기록은 선생님이 입력해요." : "종이 과제는 선생님이 수행 여부를 기록해요.", 14, Ui.MUTED, false));
            sheet.show("닫기", "", null);
            return;
        }
        sheet.body.addView(a.ui.text("제출할 답안", 14, Ui.BLACK, true));
        a.ui.gap(sheet.body, 6);
        EditText text = new EditText(a);
        sheet.answerField = text;
        text.setTextSize(15);
        text.setTextColor(Ui.BLACK);
        text.setHintTextColor(Ui.MUTED);
        text.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        text.setGravity(Gravity.TOP | Gravity.START);
        text.setMinLines(4);
        text.setMaxLines(7);
        text.setPadding(a.ui.dp(11), a.ui.dp(9), a.ui.dp(11), a.ui.dp(9));
        text.setBackground(a.ui.bg(Ui.LIGHT, 18, Ui.LINE));
        text.setFilters(new InputFilter[]{new InputFilter.LengthFilter(16000)});
        text.setHint("답안이나 과제 링크를 입력하세요.");
        text.setContentDescription("제출할 답안");
        text.setText(saved);
        sheet.body.addView(text, new LinearLayout.LayoutParams(-1, -2));
        boolean late = value(task, "due").compareTo(clock) <= 0;
        if (late) {
            a.ui.gap(sheet.body, 6);
            sheet.body.addView(a.ui.text("마감 후 제출하면 실제 제출 시각이 기록돼요.", 13, Ui.MUTED, false));
        }
        String submit = saved.isEmpty() ? (late ? "마감 후 제출" : "과제 제출") : "수정해서 제출";
        sheet.show("닫기", submit, () -> {
            String answer = text.getText().toString().trim();
            if (answer.isEmpty()) { text.setError("답안을 입력해 주세요."); text.requestFocus(); return; }
            sheet.send(action("record.submit", "assignmentId", id, "text", answer), "과제를 제출했어요.", null);
        });
    }

    void clinic(LinearLayout page) {
        a.ui.header(page, "클리닉", "상담 예약과 선생님 코멘트");
        if (a.pending()) {
            empty(page, "본인 확인을 마치면 클리닉을 신청할 수 있어요.");
            return;
        }
        filterBar(page, new String[]{"내 예약", "신청 시간대"},
                new String[]{"mine", "slots"}, showOpenSlots ? "slots" : "mine",
                key -> { showOpenSlots = "slots".equals(key); a.tab("clinic"); });
        String clock = NativeData.now();
        List<JSONObject> bookings = NativeData.bookings(a.state, a.studentId);
        if (showOpenSlots) {
            clinicSlots(page, clock, bookings);
            return;
        }

        List<JSONObject> upcoming = new ArrayList<>();
        List<JSONObject> history = new ArrayList<>();
        Map<String, JSONObject> slots = new HashMap<>();
        for (JSONObject slot : NativeData.rows(a.state, "slots")) {
            slots.put(value(slot, "id"), slot);
        }
        for (JSONObject booking : bookings) {
            JSONObject slot = slots.get(value(booking, "slotId"));
            if (slot == null) continue;
            if (future(slot, clock) && !"cancelled".equals(value(booking, "status"))) {
                upcoming.add(booking);
            } else {
                history.add(booking);
            }
        }
        Comparator<JSONObject> order = (left, right) ->
                slotKey(slots.get(value(left, "slotId"))).compareTo(slotKey(slots.get(value(right, "slotId"))));
        Collections.sort(upcoming, order);
        Collections.sort(history, Collections.reverseOrder(order));
        a.ui.section(page, "다가오는 예약");
        if (upcoming.isEmpty()) {
            LinearLayout emptyCard = a.ui.card(page);
            emptyCard.addView(a.ui.text("신청한 클리닉이 없어요.", 14, Ui.MUTED, false));
            a.ui.gap(emptyCard, 10);
            emptyCard.addView(a.ui.button("빈 시간 찾기", true, () -> {
                showOpenSlots = true;
                a.tab("clinic");
            }));
        } else {
            bookingList(page, upcoming, slots);
        }
        if (!history.isEmpty()) {
            a.ui.gap(page, 15);
            a.ui.section(page, "지난 예약과 코멘트");
            bookingList(page, history, slots);
        }
    }

    private void bookingList(LinearLayout page, List<JSONObject> bookings, Map<String, JSONObject> slots) {
        LinearLayout card = stack(page);
        for (int i = 0; i < bookings.size(); i++) {
            JSONObject b = bookings.get(i);
            String id = value(b, "id");
            JSONObject slot = slots.get(value(b, "slotId"));
            String sub = "";
            if (!value(b, "comment").isEmpty()) sub = "선생님 코멘트";
            if (!value(b, "followupAssignmentId").isEmpty()) sub += sub.isEmpty() ? "후속 과제" : " · 후속 과제";
            listEntry(card, slotTime(slot), value(slot, "place"), sub, bookingStatus(b),
                    "confirmed".equals(value(b, "status")), () -> openBooking(id));
        }
    }

    private void clinicSlots(LinearLayout page, String clock, List<JSONObject> bookings) {
        Map<String, JSONObject> mine = new HashMap<>();
        for (JSONObject b : bookings) {
            if (!"cancelled".equals(value(b, "status"))) mine.put(value(b, "slotId"), b);
        }
        List<JSONObject> futureSlots = new ArrayList<>();
        for (JSONObject s : NativeData.rows(a.state, "slots")) {
            if (future(s, clock)) futureSlots.add(s);
        }
        Collections.sort(futureSlots, (left, right) -> slotKey(left).compareTo(slotKey(right)));
        if (futureSlots.isEmpty()) {
            empty(page, "개설된 클리닉 시간대가 없어요.");
            return;
        }
        LinearLayout card = stack(page);
        for (int i = 0; i < futureSlots.size(); i++) {
            JSONObject s = futureSlots.get(i);
            String id = value(s, "id");
            JSONObject booking = mine.get(id);
            int remaining = s.optInt("remaining");
            String badge = booking != null ? "내 예약" : remaining > 0 ? "잔여 " + remaining + "석" : "마감";
            Runnable open = null;
            if (booking != null) open = () -> openBooking(value(booking, "id"));
            else if (remaining > 0) open = () -> applyDialog(id);
            listEntry(card, slotTime(s), value(s, "place") + " · 정원 " + s.optInt("capacity") + "명",
                    "", badge, booking != null, open);
        }
    }

    private void applyDialog(String id) {
        JSONObject s = lookup("slots", id);
        if (s == null || !future(s, NativeData.now()) || s.optInt("remaining") < 1) {
            a.toast("신청할 수 있는 빈 시간이 없어요.");
            return;
        }
        Panel sheet = new Panel("클리닉을 신청할까요?");
        groupField(sheet.body, "날짜·시간", slotTime(s));
        groupField(sheet.body, "장소", value(s, "place") + " · 잔여 " + s.optInt("remaining") + "석");
        groupField(sheet.body, "변경·취소 기한", dateTime(value(s, "changeUntil")));
        sheet.body.addView(a.ui.text("신청하면 선생님이 예약을 확인해요.", 14, Ui.MUTED, false));
        sheet.show("돌아가기", "신청하기", () -> sheet.send(
                action("booking.create", "slotId", id),
                "클리닉을 신청했어요.",
                () -> { showOpenSlots = false; a.tab("clinic"); }
        ));
    }

    void openBooking(String id) {
        if (a.pending()) return;
        JSONObject b = lookup("bookings", id);
        if (b == null || !a.studentId.equals(value(b, "studentId"))) {
            a.toast("내 예약을 찾을 수 없어요.");
            return;
        }
        JSONObject s = lookup("slots", value(b, "slotId"));
        if (s == null) { a.toast("예약 시간대를 찾을 수 없어요."); return; }
        Panel sheet = new Panel("내 클리닉 예약");
        String clock = NativeData.now();
        groupField(sheet.body, "예약 상태", bookingStatus(b));
        groupField(sheet.body, "날짜·시간", slotTime(s));
        groupField(sheet.body, "장소", value(s, "place"));
        boolean active = !"cancelled".equals(value(b, "status"));
        if (active && future(s, clock)) {
            groupField(sheet.body, "변경·취소 기한", dateTime(value(s, "changeUntil")));
            if (changeable(s, clock)) {
                sheet.body.addView(a.ui.button("예약 시간 변경", true, () -> {
                    sheet.dialog.dismiss();
                    chooseDestination(id);
                }));
                a.ui.gap(sheet.body, 6);
                sheet.body.addView(a.ui.button("예약 취소", false, () -> {
                    sheet.dialog.dismiss();
                    cancelDialog(id);
                }));
            } else {
                sheet.body.addView(a.ui.text("변경 기한이 지났어요. 일정 조정은 선생님에게 문의해 주세요.", 14, Ui.MUTED, false));
            }
        }
        String comment = value(b, "comment");
        if (!comment.isEmpty()) groupField(sheet.body, "선생님 코멘트", comment);
        String followup = value(b, "followupAssignmentId");
        JSONObject linked = lookup("assignments", followup);
        if (linked != null) {
            a.ui.gap(sheet.body, 8);
            sheet.body.addView(a.ui.button("후속 과제  ·  " + value(linked, "title"), false, () -> {
                sheet.dialog.dismiss();
                openTask(followup);
            }));
        }
        sheet.show("닫기", "", null);
    }

    private JSONObject modifiableSlot(String bookingId) {
        JSONObject b = lookup("bookings", bookingId);
        if (b == null || !a.studentId.equals(value(b, "studentId"))
                || "cancelled".equals(value(b, "status"))) {
            a.toast("변경할 수 있는 내 예약이 없어요.");
            return null;
        }
        JSONObject s = lookup("slots", value(b, "slotId"));
        if (s == null || !changeable(s, NativeData.now())) {
            a.toast("변경 기한이 지났어요. 선생님에게 문의해 주세요.");
            return null;
        }
        return s;
    }

    private void chooseDestination(String bookingId) {
        JSONObject current = modifiableSlot(bookingId);
        if (current == null) return;
        List<JSONObject> choices = NativeData.availableSlots(a.state, a.studentId, NativeData.now(), value(current, "id"));
        Panel sheet = new Panel("옮길 시간 선택");
        groupField(sheet.body, "현재 예약", slotTime(current) + " · " + value(current, "place"));
        if (choices.isEmpty()) {
            sheet.body.addView(a.ui.text("옮길 수 있는 빈 시간이 없어요. 현재 예약은 유지됩니다.", 15, Ui.MUTED, false));
        } else {
            sheet.body.addView(a.ui.text("빈 시간대", 14, Ui.BLACK, true));
            a.ui.gap(sheet.body, 8);
            for (JSONObject choice : choices) {
                listEntry(sheet.body, slotTime(choice), value(choice, "place"), "",
                        "잔여 " + choice.optInt("remaining") + "석", false, () -> {
                            sheet.dialog.dismiss();
                            moveDialog(bookingId, value(choice, "id"));
                        });
                // Rows sit on the white dialog, so they take the soft fill instead.
                sheet.body.getChildAt(sheet.body.getChildCount() - 1).setBackground(a.ui.bg(Ui.LIGHT, 22, 0));
            }
        }
        sheet.show("닫기", "", null);
    }

    private void moveDialog(String bookingId, String targetId) {
        JSONObject current = modifiableSlot(bookingId);
        JSONObject target = lookup("slots", targetId);
        if (current == null) return;
        if (target == null || target.optInt("remaining") == 0 || !future(target, NativeData.now())) {
            a.toast("선택한 시간이 마감됐어요. 기존 예약은 유지됩니다.");
            chooseDestination(bookingId);
            return;
        }
        Panel sheet = new Panel("예약 시간을 변경할까요?");
        groupField(sheet.body, "현재 예약", slotTime(current) + " · " + value(current, "place"));
        groupField(sheet.body, "변경할 예약", slotTime(target) + " · " + value(target, "place"));
        groupField(sheet.body, "새 변경·취소 기한", dateTime(value(target, "changeUntil")));
        sheet.body.addView(a.ui.text("변경한 예약은 선생님의 확정을 기다려요.", 14, Ui.MUTED, false));
        sheet.show("예약 유지", "시간 변경", () -> sheet.send(
                action("booking.move", "bookingId", bookingId, "slotId", targetId),
                "예약 시간을 변경했어요.", null
        ));
    }

    private void cancelDialog(String id) {
        JSONObject s = modifiableSlot(id);
        if (s == null) return;
        Panel sheet = new Panel("예약을 취소할까요?");
        groupField(sheet.body, "취소할 예약", slotTime(s) + " · " + value(s, "place"));
        sheet.show("예약 유지", "예약 취소", () -> sheet.send(
                action("booking.cancel", "bookingId", id), "예약을 취소했어요.", null
        ));
    }
}
