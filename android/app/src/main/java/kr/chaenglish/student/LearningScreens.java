package kr.chaenglish.student;

import android.app.DatePickerDialog;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.drawable.RippleDrawable;
import android.os.Build;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Comparator;
import java.util.GregorianCalendar;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;

final class LearningScreens {
    private static final int MATCH = LinearLayout.LayoutParams.MATCH_PARENT;
    private static final int WRAP = LinearLayout.LayoutParams.WRAP_CONTENT;
    private static final int PALE = Ui.LIGHT;
    private static final int INK = Ui.BLACK;
    private static final int SECONDARY = Ui.MUTED;
    private static final TimeZone SEOUL = TimeZone.getTimeZone("Asia/Seoul");
    private static final String[] WEEKDAYS = {"월", "화", "수", "목", "금", "토", "일"};

    private final MainActivity a;
    private final Ui ui;
    private String selectedDay = NativeData.today();
    private Bitmap cover;
    private boolean coverLoaded;

    LearningScreens(MainActivity activity) {
        a = activity;
        ui = a.ui;
    }

    void selectDay(String isoDay) {
        if (isoDay != null && isoDay.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) {
            selectedDay = isoDay;
        }
    }

    private void goDay(String isoDay) {
        selectDay(isoDay);
        a.tab("schedule");
    }

    void today(LinearLayout page) {
        String now = NativeData.now();
        String today = now.substring(0, 10);
        JSONObject student = NativeData.student(a.state);
        String name = student == null ? "" : student.optString("name");
        String date = NativeData.dateLabel(today);
        ui.header(page, "오늘", !name.isEmpty() && !"학생".equals(name) ? date + " · " + name + " 학생" : date);

        JSONObject next = NativeData.nextLesson(a.state, a.studentId, now);
        lessonCover(page, next, today);
        List<JSONObject> outstanding = new ArrayList<>();
        for (JSONObject task : NativeData.assignments(a.state, a.studentId)) {
            JSONObject record = NativeData.record(a.state, task.optString("id"), a.studentId);
            if (!"exam".equals(task.optString("kind")) && (record == null || !record.optBoolean("completed"))) {
                outstanding.add(task);
            }
        }
        outstanding.sort(Comparator.comparing(task -> task.optString("due")));
        headingAction(page, "해야 할 과제 " + outstanding.size(), "전체 보기", () -> a.tab("tasks"));
        if (outstanding.isEmpty()) {
            empty(page, "남은 과제가 없어요.");
        } else {
            homeworkTiles(page, outstanding, now);
        }

        headingAction(page, "내 클리닉", "예약 관리", () -> a.tab("clinic"));
        JSONObject upcoming = null;
        JSONObject upcomingSlot = null;
        for (JSONObject booking : NativeData.bookings(a.state, a.studentId)) {
            if ("cancelled".equals(booking.optString("status"))) continue;
            JSONObject slot = NativeData.byId(a.state, "slots", booking.optString("slotId"));
            if (slot == null || slotStart(slot).compareTo(now) < 0) continue;
            if (upcomingSlot == null || slotStart(slot).compareTo(slotStart(upcomingSlot)) < 0) {
                upcoming = booking;
                upcomingSlot = slot;
            }
        }
        if (upcoming == null) {
            empty(page, "예정된 클리닉이 없어요.");
        } else {
            String id = upcoming.optString("id");
            String title = slotLabel(upcomingSlot);
            String sub = join(upcomingSlot.optString("place"), bookingStatus(upcoming));
            LinearLayout card = ui.card(page);
            twoLines(card, title, sub);
            touch(card, title + ", " + sub + ", 예약 보기", () -> a.openBooking(id));
        }
    }

    private void lessonCover(LinearLayout page, JSONObject lesson, String today) {
        if (!coverLoaded) {
            coverLoaded = true;
            try (InputStream file = a.getAssets().open("classnote-cover.webp")) {
                cover = BitmapFactory.decodeStream(file);
            } catch (IOException unavailable) {
                cover = null;
            }
        }
        CoverPanel panel = new CoverPanel();
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setMinimumHeight(ui.dp(210));
        panel.setPadding(ui.dp(20), ui.dp(18), ui.dp(20), ui.dp(20));
        panel.setBackground(ui.bg(INK, 28, 0));
        panel.setClipToOutline(true);
        page.addView(panel, new LinearLayout.LayoutParams(MATCH, WRAP));

        LinearLayout label = ui.row();
        label.setGravity(Gravity.CENTER_VERTICAL);
        label.setPadding(ui.dp(12), ui.dp(7), ui.dp(14), ui.dp(7));
        label.setBackground(ui.bg(0x1fffffff, Ui.PILL, 0));
        panel.addView(label, new LinearLayout.LayoutParams(WRAP, WRAP));
        View dot = new View(a);
        dot.setBackground(ui.bg(Ui.LIME, Ui.PILL, 0));
        label.addView(dot, new LinearLayout.LayoutParams(ui.dp(7), ui.dp(7)));
        hGap(label, 7);
        String date = lesson == null ? today : lesson.optString("date", today);
        String when = lesson == null ? "" : date.equals(today) ? "오늘" : date.equals(NativeData.addDays(today, 1)) ? "내일" : shortDate(date);
        label.addView(ui.text(when.isEmpty() ? "다음 수업" : "다음 수업 · " + when, 13, Color.WHITE, false));

        String title = lesson == null ? "예정된 수업이 없어요" : lesson.optString("title");
        String info = "";
        if (lesson != null) {
            ui.gap(panel, 20);
            LinearLayout time = ui.row();
            time.setGravity(Gravity.BOTTOM);
            panel.addView(time);
            time.addView(ui.figure(lesson.optString("start"), 50, Color.WHITE));
            hGap(time, 8);
            TextView end = ui.text("– " + lesson.optString("end"), 15, 0xffb5b5b1, false);
            end.setPadding(0, 0, 0, ui.dp(7));
            time.addView(end);
        }
        ui.gap(panel, lesson == null ? 18 : 12);
        TextView titleView = ui.text(title, 18, Color.WHITE, true);
        titleView.setLetterSpacing(-0.02f);
        panel.addView(titleView);
        if (lesson != null) {
            String place = lesson.optString("place");
            ui.gap(panel, 12);
            LinearLayout chips = ui.row();
            panel.addView(chips);
            chips.addView(ui.darkPill(NativeData.dateLabel(date)));
            if (!place.isEmpty()) { hGap(chips, 6); chips.addView(ui.darkPill(place)); }
            info = join(slotLabel(lesson), place);
        }
        ui.gap(panel, 14);
        panel.addView(ui.text("수업 일정 보기  ›", 13, 0xffb5b5b1, false));
        touch(panel, join("다음 수업", title, info, "수업 일정 보기"), () -> goDay(date));
    }

    /** The bundled photo stays on the right, behind a light text-safe gradient. */
    private final class CoverPanel extends LinearLayout {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        private final Rect crop = new Rect();
        private final RectF dest = new RectF();
        private LinearGradient fade;
        private final android.graphics.ColorMatrixColorFilter GRAYSCALE;

        CoverPanel() {
            super(a);
            setWillNotDraw(false);
            android.graphics.ColorMatrix gray = new android.graphics.ColorMatrix();
            gray.setSaturation(0);
            GRAYSCALE = new android.graphics.ColorMatrixColorFilter(gray);
        }

        @Override protected void onSizeChanged(int w, int h, int oldW, int oldH) {
            super.onSizeChanged(w, h, oldW, oldH);
            if (cover == null || w <= 0 || h <= 0) return;
            float left = w * .45f;
            dest.set(left, 0, w, h);
            float ratio = dest.width() / h;
            int width = cover.getWidth();
            int height = cover.getHeight();
            int cropWidth = Math.min(width, Math.max(1, Math.round(height * ratio)));
            int cropHeight = Math.min(height, Math.max(1, Math.round(cropWidth / ratio)));
            int startX = Math.round((width - cropWidth) * .65f);
            int startY = (height - cropHeight) / 2;
            crop.set(startX, startY, startX + cropWidth, startY + cropHeight);
            fade = new LinearGradient(w * .42f, 0, w * .91f, 0,
                new int[]{INK, 0xc8141414, 0x80141414},
                new float[]{0, .51f, 1}, Shader.TileMode.CLAMP);
        }

        @Override protected void dispatchDraw(Canvas canvas) {
            if (cover != null && fade != null) drawCover(canvas);
            super.dispatchDraw(canvas);
        }

        private void drawCover(Canvas canvas) {
            paint.setShader(null);
            paint.setColorFilter(GRAYSCALE);
            canvas.drawBitmap(cover, crop, dest, paint);
            paint.setColorFilter(null);
            paint.setShader(fade);
            canvas.drawRect(dest, paint);
        }
    }

    private void homeworkTiles(LinearLayout page, List<JSONObject> tasks, String now) {
        int count = Math.min(3, tasks.size());
        for (int i = 0; i < count; i++) {
            if (i > 0) ui.gap(page, 8);
            JSONObject task = tasks.get(i);
            String id = task.optString("id"), title = task.optString("title");
            String due = task.optString("due");
            boolean overdue = !due.isEmpty() && due.compareTo(now) <= 0;
            LinearLayout row = ui.row();
            row.setPadding(ui.dp(12), ui.dp(12), ui.dp(14), ui.dp(12));
            row.setBackground(ui.bg(Color.WHITE, 22, 0));
            page.addView(row, new LinearLayout.LayoutParams(MATCH, WRAP));
            TextView mark = ui.icon("online".equals(task.optString("kind")) ? "tasks" : "edit", 18, INK);
            mark.setBackground(ui.bg(PALE, Ui.PILL, 0));
            row.addView(mark, new LinearLayout.LayoutParams(ui.dp(42), ui.dp(42)));
            hGap(row, 12);
            LinearLayout copy = ui.column();
            row.addView(copy, new LinearLayout.LayoutParams(0, WRAP, 1));
            TextView name = ui.text(title, 15, INK, true);
            name.setMaxLines(2);
            name.setEllipsize(TextUtils.TruncateAt.END);
            copy.addView(name);
            ui.gap(copy, 3);
            copy.addView(ui.text(kind(task), 12, SECONDARY, false));
            hGap(row, 8);
            row.addView(ui.pill(overdue ? "마감 지남" : shortDue(due, now), overdue));
            touch(row, join(title, overdue ? "마감 지남" : "과제", dueLabel(due), "상세 보기"), () -> a.openTask(id));
        }
    }

    void schedule(LinearLayout page) {
        JSONObject student = NativeData.student(a.state);
        String className = student == null ? "" : student.optString("className");
        ui.header(page, "수업 일정", join(className, "반 수업 · 개인 수업 · 클리닉", "한국 시간"));
        String monday = NativeData.weekStart(selectedDay);
        String sunday = NativeData.addDays(monday, 6);
        List<AgendaItem> events = agenda(monday, sunday);
        LinearLayout calendar = ui.card(page);
        LinearLayout head = ui.row();
        head.setGravity(Gravity.CENTER_VERTICAL);
        calendar.addView(head);
        String weekLabel = shortDate(monday) + " – " + shortDate(sunday);
        head.addView(ui.text(weekLabel, 16, INK, true), new LinearLayout.LayoutParams(0, WRAP, 1));
        monthButton(head, "back", "이전 주", () -> goDay(NativeData.addDays(selectedDay, -7)));
        monthButton(head, "next", "다음 주", () -> goDay(NativeData.addDays(selectedDay, 7)));
        ui.gap(calendar, 12);
        LinearLayout strip = ui.row();
        calendar.addView(strip, new LinearLayout.LayoutParams(MATCH, WRAP));
        for (int i = 0; i < 7; i++) {
            final String date = NativeData.addDays(monday, i);
            boolean selected = selectedDay.equals(date);
            boolean today = date.equals(NativeData.today());
            boolean hasEvents = false;
            for (AgendaItem event : events) if (date.equals(event.date)) { hasEvents = true; break; }
            if (i != 0) hGap(strip, 2);
            LinearLayout item = ui.column();
            item.setGravity(Gravity.CENTER);
            item.setPadding(0, ui.dp(9), 0, ui.dp(9));
            item.setBackground(ui.bg(selected ? INK : Color.WHITE, Ui.PILL, today && !selected ? Ui.OUTLINE : 0));
            strip.addView(item, new LinearLayout.LayoutParams(0, WRAP, 1));
            TextView weekday = ui.text(WEEKDAYS[i], 12, selected ? Ui.ON_DARK : SECONDARY, false);
            TextView number = ui.figure(String.valueOf(Integer.parseInt(date.substring(8, 10))), 19, selected ? Color.WHITE : INK);
            weekday.setGravity(Gravity.CENTER);
            number.setGravity(Gravity.CENTER);
            item.addView(weekday); item.addView(number);
            ui.gap(item, 4);
            View dot = new View(a);
            if (hasEvents) dot.setBackground(ui.bg(selected ? (today ? Ui.LIME : Color.WHITE) : INK, Ui.PILL, 0));
            item.addView(dot, new LinearLayout.LayoutParams(ui.dp(5), ui.dp(5)));
            item.setSelected(selected);
            touch(item, join(NativeData.dateLabel(date), today ? "오늘" : "", hasEvents ? "일정 있음" : "일정 없음"), () -> goDay(date));
        }

        headingAction(page, NativeData.dateLabel(selectedDay), "날짜 선택", this::pickDay);
        boolean any = false;
        for (AgendaItem item : events) {
            if (!item.date.equals(selectedDay)) continue;
            if (any) ui.gap(page, 8);
            // Hanging time on the left, the lesson card on the right.
            LinearLayout line = ui.row();
            line.setGravity(Gravity.TOP);
            page.addView(line, new LinearLayout.LayoutParams(MATCH, WRAP));
            LinearLayout clock = ui.column();
            clock.setGravity(Gravity.END);
            clock.setPadding(0, ui.dp(14), 0, 0);
            line.addView(clock, new LinearLayout.LayoutParams(ui.dp(58), WRAP));
            TextView from = ui.figure(item.start, 21, INK);
            from.setGravity(Gravity.END);
            clock.addView(from);
            ui.gap(clock, 4);
            TextView to = ui.text(item.end, 12, SECONDARY, false);
            to.setGravity(Gravity.END);
            clock.addView(to);
            hGap(line, 12);
            LinearLayout card = ui.column();
            card.setPadding(ui.dp(18), ui.dp(15), ui.dp(18), ui.dp(15));
            card.setBackground(ui.bg(Color.WHITE, 22, 0));
            line.addView(card, new LinearLayout.LayoutParams(0, WRAP, 1));
            twoLines(card, item.title, join(item.place, item.status));
            if (!item.bookingId.isEmpty()) {
                touch(card, join(item.title, item.start + "–" + item.end, item.place, item.status, "예약 보기"),
                    () -> a.openBooking(item.bookingId));
            }
            any = true;
        }
        if (!any) empty(page, "이날은 예정된 수업과 클리닉이 없어요.");
    }

    private List<AgendaItem> agenda(String from, String to) {
        List<AgendaItem> items = new ArrayList<>();
        for (JSONObject lesson : NativeData.occurrences(a.state, from, to, a.studentId)) {
            String label = "student".equals(lesson.optString("targetType")) ? "개인 수업" : "반 수업";
            String original = lesson.optString("originalDate");
            JSONObject series = NativeData.byId(a.state, "lessons", lesson.optString("lessonId"));
            JSONObject exceptions = series == null ? null : series.optJSONObject("overrides");
            if (lesson.optBoolean("cancelled")) {
                label = join(label, "휴강");
            } else if (!original.isEmpty() && !original.equals(lesson.optString("date"))) {
                label = join(label, shortDate(original) + "에서 변경");
            } else if (exceptions != null && exceptions.has(original)) {
                label = join(label, "일정 변경");
            }
            items.add(new AgendaItem(lesson, lesson.optString("title"), label, ""));
        }
        for (JSONObject booking : NativeData.bookings(a.state, a.studentId)) {
            JSONObject slot = NativeData.byId(a.state, "slots", booking.optString("slotId"));
            if (slot == null) continue;
            String date = slot.optString("date");
            if (date.compareTo(from) < 0 || date.compareTo(to) > 0) continue;
            items.add(new AgendaItem(slot, "클리닉", bookingStatus(booking), booking.optString("id")));
        }
        items.sort(Comparator.comparing((AgendaItem i) -> i.date).thenComparing(i -> i.start).thenComparing(i -> i.title));
        return items;
    }

    private static final class AgendaItem {
        final String date, start, end, place, title, status, bookingId;
        AgendaItem(JSONObject source, String title, String status, String bookingId) {
            this.date = source.optString("date");
            this.start = source.optString("start");
            this.end = source.optString("end");
            this.place = source.optString("place");
            this.title = title;
            this.status = status;
            this.bookingId = bookingId;
        }
    }

    private void pickDay() {
        Calendar d = calendar(selectedDay);
        new DatePickerDialog(a, (picker, year, month, date) ->
            goDay(String.format(Locale.US, "%04d-%02d-%02d", year, month + 1, date)),
            d.get(Calendar.YEAR), d.get(Calendar.MONTH), d.get(Calendar.DAY_OF_MONTH)).show();
    }

    private void headingAction(LinearLayout page, String title, String label, Runnable run) {
        ui.gap(page, 24);
        LinearLayout header = ui.row();
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(ui.dp(4), 0, 0, 0);
        page.addView(header, new LinearLayout.LayoutParams(MATCH, WRAP));
        TextView heading = ui.text(title, 16, INK, true);
        if (Build.VERSION.SDK_INT >= 28) heading.setAccessibilityHeading(true);
        header.addView(heading, new LinearLayout.LayoutParams(0, WRAP, 1));
        TextView action = ui.text(label, 13, INK, false);
        action.setGravity(Gravity.CENTER);
        action.setMinimumHeight(ui.dp(34));
        action.setPadding(ui.dp(14), 0, ui.dp(14), 0);
        action.setBackground(ui.bg(Color.WHITE, Ui.PILL, 0));
        header.addView(action);
        touch(action, title + " · " + label, run);
        ui.gap(page, 10);
    }

    private void monthButton(LinearLayout row, String icon, String label, Runnable run) {
        View control = ui.icon(icon, 16, INK);
        hGap(row, 4);
        control.setPadding(ui.dp(12), ui.dp(12), ui.dp(12), ui.dp(12));
        control.setBackground(ui.bg(PALE, Ui.PILL, 0));
        row.addView(control, new LinearLayout.LayoutParams(ui.dp(40), ui.dp(40)));
        touch(control, label, run);
    }

    private void twoLines(LinearLayout parent, String title, String detail) {
        parent.addView(ui.text(title, 15, INK, true));
        if (!detail.isEmpty()) {
            ui.gap(parent, 4);
            parent.addView(ui.text(detail, 13, SECONDARY, false));
        }
    }

    private void empty(LinearLayout page, String message) {
        LinearLayout box = ui.card(page);
        box.addView(ui.text(message, 14, SECONDARY, false));
    }

    private void touch(View target, String description, Runnable run) {
        target.setFocusable(true);
        target.setClickable(true);
        target.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
        target.setContentDescription(description);
        target.setOnClickListener(v -> run.run());
        target.setForeground(new RippleDrawable(ColorStateList.valueOf(0x22000000), null, ui.bg(Color.WHITE, 24, 0)));
    }

    private void hGap(LinearLayout row, int size) {
        row.addView(new View(a), new LinearLayout.LayoutParams(ui.dp(size), 1));
    }

    private static String bookingStatus(JSONObject booking) {
        String status = booking.optString("status");
        if ("confirmed".equals(status)) return "예약 확정";
        if ("cancelled".equals(status)) return "예약 취소";
        return "확정 대기";
    }

    private static String kind(JSONObject task) {
        JSONObject workbook = task.optJSONObject("workbook");
        if (workbook != null) return WorkScreens.workbookKind(workbook);
        switch (task.optString("kind")) {
            case "paper": return "종이 과제";
            case "exam": return "시험";
            default: return "앱 제출 과제";
        }
    }

    private static String slotStart(JSONObject slot) {
        return slot.optString("date") + "T" + slot.optString("start");
    }

    private static String slotLabel(JSONObject slot) {
        return NativeData.dateLabel(slot.optString("date")) + " " + slot.optString("start") + "–" + slot.optString("end");
    }

    private static String shortDue(String due, String now) {
        if (due.length() < 16) return dueLabel(due);
        String date = due.substring(0, 10);
        String today = now.substring(0, 10);
        String label = date.equals(today) ? "오늘" : date.equals(NativeData.addDays(today, 1)) ? "내일" : shortDate(date);
        return label + " " + due.substring(11, 16);
    }

    private static String dueLabel(String due) {
        if (due.length() < 16) return due;
        return NativeData.dateLabel(due.substring(0, 10)) + " " + due.substring(11, 16);
    }

    private static String shortDate(String day) {
        if (day.length() != 10) return day;
        return Integer.parseInt(day.substring(5, 7)) + "." + Integer.parseInt(day.substring(8, 10)) + ".";
    }

    private static Calendar calendar(String date) {
        Calendar value = new GregorianCalendar(SEOUL, Locale.KOREA);
        value.clear();
        value.set(Integer.parseInt(date.substring(0, 4)), Integer.parseInt(date.substring(5, 7)) - 1,
            Integer.parseInt(date.substring(8, 10)), 12, 0);
        return value;
    }

    private static String join(String... values) {
        List<String> nonempty = new ArrayList<>();
        for (String value : values) if (value != null && !value.isEmpty()) nonempty.add(value);
        return TextUtils.join(" · ", nonempty);
    }
}
