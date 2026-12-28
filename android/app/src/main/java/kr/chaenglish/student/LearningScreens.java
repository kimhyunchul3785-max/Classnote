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

import org.json.JSONArray;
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
    private String selectedMonth = selectedDay.substring(0, 7);
    private String reportFilter = "all";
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

    void selectReport(String month, String filter) {
        if (month != null && month.matches("[0-9]{4}-[0-9]{2}")) selectedMonth = month;
        reportFilter = "scores".equals(filter) || "missing".equals(filter) ? filter : "all";
    }

    private void goDay(String isoDay) {
        selectDay(isoDay);
        a.tab("schedule");
    }

    private void goReport(String month, String filter) {
        boolean sameMonth = month.equals(selectedMonth);
        selectReport(month, filter);
        // Filters and metric cards sit mid-page, so changing them keeps the reader where they were.
        if (sameMonth) a.refreshTab("report"); else a.tab("report");
    }

    void today(LinearLayout page) {
        String now = NativeData.now();
        String today = now.substring(0, 10);
        String month = today.substring(0, 7);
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

        headingAction(page, NativeData.monthLabel(month) + " 리포트", "상세 보기", () -> goReport(month, "all"));
        JSONObject data = NativeData.report(a.state, a.studentId, month, now);
        metrics(page, data, month, false);
        ui.gap(page, 6);
        TextView summary = ui.text(completionSummary(data), 13, SECONDARY, false);
        summary.setPadding(ui.dp(4), 0, ui.dp(4), 0);
        page.addView(summary);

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

    void report(LinearLayout page) {
        String now = NativeData.now();
        JSONObject report = NativeData.report(a.state, a.studentId, selectedMonth, now);
        JSONArray items = report.optJSONArray("items");
        ui.header(page, "월간 리포트", "과제 수행률과 공개된 점수");
        LinearLayout top = ui.row();
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(ui.dp(2), ui.dp(4), ui.dp(4), ui.dp(4));
        top.setBackground(ui.bg(Color.WHITE, Ui.PILL, 0));
        page.addView(top, new LinearLayout.LayoutParams(MATCH, WRAP));
        monthButton(top, "back", "이전 달", () -> goReport(NativeData.addMonths(selectedMonth, -1), reportFilter));
        TextView title = ui.text(NativeData.monthLabel(selectedMonth), 15, INK, true);
        title.setGravity(Gravity.CENTER);
        top.addView(title, new LinearLayout.LayoutParams(0, WRAP, 1));
        monthButton(top, "next", "다음 달", () -> goReport(NativeData.addMonths(selectedMonth, 1), reportFilter));
        JSONObject extra = NativeData.monthly(a.state, a.studentId, selectedMonth, now);
        ui.gap(page, 12);
        monthHero(page, extra);
        ui.gap(page, 10);
        metrics(page, report, selectedMonth, true);
        int publicCount = 0;
        if (items != null) {
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                if (item != null && !item.isNull("score100")) publicCount++;
            }
        }
        ui.gap(page, 10);
        String explanation = "공개 점수 " + publicCount + "개를 100점 만점으로 환산";
        TextView note = ui.text(explanation + "\n" + completionSummary(report), 13, SECONDARY, false);
        note.setPadding(ui.dp(4), 0, ui.dp(4), 0);
        page.addView(note);
        trendCard(page, extra);
        if (items != null && items.length() > 0) kindCards(page, extra, now);
        ui.section(page, "과제·시험별 내역");
        LinearLayout filters = ui.row();
        boolean vertical = a.getResources().getConfiguration().fontScale > 1.3f;
        filters.setOrientation(vertical ? LinearLayout.VERTICAL : LinearLayout.HORIZONTAL);
        page.addView(filters);
        filter(filters, "all", "전체", vertical);
        filter(filters, "scores", "평균에 포함", vertical);
        filter(filters, "missing", "마감 후 미완료", vertical);
        ui.gap(page, 10);

        int shown = 0;
        if (items != null) {
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                JSONObject task = item == null ? null : item.optJSONObject("assignment");
                if (task == null) continue;
                boolean missing = !"exam".equals(task.optString("kind")) &&
                    item.optBoolean("duePassed") && !item.optBoolean("completed");
                if ("missing".equals(reportFilter) && !missing) continue;
                if ("scores".equals(reportFilter) && item.isNull("score100")) continue;
                if (shown++ > 0) ui.gap(page, 8);
                reportItem(page, item, task);
            }
        }
        if (shown == 0) {
            String message = "이달에 마감되는 과제나 시험이 없어요.";
            if ("missing".equals(reportFilter)) message = "마감이 지난 미완료 과제가 없어요.";
            if ("scores".equals(reportFilter)) message = "평균에 포함할 공개 점수가 없어요.";
            empty(page, message);
        }
        lessonMonth(page, extra, now);
        clinicMonth(page, extra);
    }

    private void monthHero(LinearLayout page, JSONObject extra) {
        LinearLayout card = ui.column();
        card.setPadding(ui.dp(22), ui.dp(20), ui.dp(22), ui.dp(22));
        card.setBackground(ui.bg(INK, 28, 0));
        page.addView(card, new LinearLayout.LayoutParams(MATCH, WRAP));
        card.addView(ui.text("이번 달 한눈에", 13, Ui.ON_DARK, false));
        ui.gap(card, 12);
        TextView sentence = ui.text(extra.optString("summary"), 18, Color.WHITE, false);
        sentence.setLineSpacing(0, 1.3f);
        card.addView(sentence);
        List<String> chips = new ArrayList<>();
        if (!extra.isNull("previousAverage")) chips.add("지난달 평균 " + NativeData.num(extra.optDouble("previousAverage")) + "점");
        JSONObject remaining = extra.optJSONObject("remaining");
        int left = remaining == null ? 0 : remaining.optInt("count");
        chips.add(left == 0 ? "남은 마감 없음" : "남은 마감 " + left + "개");
        if (left > 0 && !remaining.isNull("next")) chips.add("다음 마감 " + shortDate(remaining.optString("next").substring(0, 10)));
        ui.gap(card, 16);
        boolean vertical = a.getResources().getConfiguration().fontScale > 1.15f;
        LinearLayout row = ui.row();
        row.setOrientation(vertical ? LinearLayout.VERTICAL : LinearLayout.HORIZONTAL);
        card.addView(row);
        for (String chip : chips) {
            if (row.getChildCount() > 0) { if (vertical) ui.gap(row, 6); else hGap(row, 6); }
            row.addView(ui.darkPill(chip));
        }
        card.setContentDescription(join(extra.optString("summary"), join(chips.toArray(new String[0]))));
    }

    private void trendCard(LinearLayout page, JSONObject extra) {
        JSONArray trend = extra.optJSONArray("trend");
        if (trend == null || trend.length() == 0) return;
        ui.section(page, "점수 흐름");
        LinearLayout card = ui.column();
        card.setPadding(ui.dp(18), ui.dp(18), ui.dp(18), ui.dp(16));
        card.setBackground(ui.bg(Color.WHITE, 26, 0));
        page.addView(card, new LinearLayout.LayoutParams(MATCH, WRAP));
        LinearLayout head = ui.row();
        card.addView(head, new LinearLayout.LayoutParams(MATCH, WRAP));
        head.addView(ui.text("최근 4개월 평균", 13, SECONDARY, false), new LinearLayout.LayoutParams(0, WRAP, 1));
        head.addView(ui.text("100점 환산", 12, SECONDARY, false));
        ui.gap(card, 14);
        LinearLayout bars = ui.row();
        bars.setGravity(Gravity.BOTTOM);
        card.addView(bars, new LinearLayout.LayoutParams(MATCH, ui.dp(132)));
        LinearLayout labels = ui.row();
        List<String> spoken = new ArrayList<>();
        for (int i = 0; i < trend.length(); i++) {
            JSONObject point = trend.optJSONObject(i);
            boolean current = i == trend.length() - 1, previous = i == trend.length() - 2;
            boolean none = point.isNull("average");
            double value = none ? 0 : point.optDouble("average");
            String monthName = Integer.parseInt(point.optString("month").substring(5, 7)) + "월";
            spoken.add(monthName + " " + (none ? "기록 없음" : NativeData.num(value) + "점"));
            if (i > 0) { hGap(bars, 12); hGap(labels, 12); }
            LinearLayout column = ui.column();
            column.setGravity(Gravity.CENTER_HORIZONTAL | Gravity.BOTTOM);
            bars.addView(column, new LinearLayout.LayoutParams(0, MATCH, 1));
            TextView number = ui.text(none ? "—" : NativeData.num(value), 12, current ? INK : SECONDARY, current);
            column.addView(number);
            ui.gap(column, 6);
            LinearLayout bar = ui.column();
            bar.setGravity(Gravity.CENTER_HORIZONTAL);
            int fill = current ? INK : previous ? Ui.LINE : PALE;
            bar.setBackground(ui.bg(fill, 14, 0));
            int height = none ? 8 : Math.max(16, (int) Math.round(Math.min(100, Math.max(0, value)) * 1.04));
            column.addView(bar, new LinearLayout.LayoutParams(MATCH, ui.dp(height)));
            if (current && !none && height >= 28) {
                View dot = new View(a);
                dot.setBackground(ui.bg(Ui.LIME, Ui.PILL, 0));
                LinearLayout.LayoutParams at = new LinearLayout.LayoutParams(ui.dp(8), ui.dp(8));
                at.topMargin = ui.dp(10);
                bar.addView(dot, at);
            }
            TextView label = ui.text(monthName, 12, current ? INK : SECONDARY, current);
            label.setGravity(Gravity.CENTER);
            labels.addView(label, new LinearLayout.LayoutParams(0, WRAP, 1));
        }
        ui.gap(card, 8);
        card.addView(labels, new LinearLayout.LayoutParams(MATCH, WRAP));
        card.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
        card.setContentDescription("최근 4개월 평균 점수, " + join(spoken.toArray(new String[0])));
    }

    private void kindCards(LinearLayout page, JSONObject extra, String now) {
        JSONObject kinds = extra.optJSONObject("kinds");
        if (kinds == null) return;
        ui.section(page, "과제 종류별");
        boolean first = true;
        for (String key : new String[]{"online", "paper", "exam"}) {
            JSONObject k = kinds.optJSONObject(key);
            if (k == null || k.optInt("total") == 0) continue;
            if (!first) ui.gap(page, 8);
            first = false;
            boolean exam = "exam".equals(key);
            int total = k.optInt("total"), due = k.optInt("due"), done = exam ? k.optInt("scored") : k.optInt("completed");
            String name = exam ? "시험" : "paper".equals(key) ? "종이 과제" : "앱 제출 과제";
            String average = k.isNull("average") ? "" : "평균 " + NativeData.num(k.optDouble("average"));
            String summary;
            if (exam) summary = due == 0 ? "예정 " + total + "회" : done > 0 ? done + "회 · " + average + "점" : "점수 공개 전";
            else summary = due == 0 ? "마감 전 " + total + "개" : join(done + " / " + due + " 완료", average);
            List<String> notes = new ArrayList<>();
            JSONObject next = k.optJSONObject("next");
            if (exam) {
                if (due > done) notes.add("점수 공개 전 " + (due - done) + "회");
                if (next != null) notes.add("다음 시험 " + shortDue(next.optString("due"), now) + " " + next.optString("title"));
            } else {
                if (due > done) notes.add("마감 지난 미완료 " + (due - done) + "개");
                if (total > due) notes.add("남은 " + (total - due) + "개" + (next == null ? "" : " (" + shortDue(next.optString("due"), now) + " 마감)"));
            }
            LinearLayout card = ui.column();
            card.setPadding(ui.dp(18), ui.dp(14), ui.dp(18), ui.dp(14));
            card.setBackground(ui.bg(Color.WHITE, 22, 0));
            page.addView(card, new LinearLayout.LayoutParams(MATCH, WRAP));
            LinearLayout top = ui.row();
            top.setGravity(Gravity.CENTER_VERTICAL);
            card.addView(top, new LinearLayout.LayoutParams(MATCH, WRAP));
            top.addView(ui.text(name, 15, INK, true), new LinearLayout.LayoutParams(0, WRAP, 1));
            top.addView(ui.text(summary, 13, SECONDARY, false));
            ui.gap(card, 10);
            LinearLayout bar = ui.row();
            card.addView(bar, new LinearLayout.LayoutParams(MATCH, ui.dp(6)));
            for (int i = 0; i < total; i++) {
                if (i > 0) hGap(bar, 4);
                View piece = new View(a);
                if (i < done) piece.setBackground(ui.bg(INK, Ui.PILL, 0));
                else if (i < due) piece.setBackground(ui.bg(Color.WHITE, Ui.PILL, INK));
                else piece.setBackground(ui.bg(PALE, Ui.PILL, 0));
                bar.addView(piece, new LinearLayout.LayoutParams(0, MATCH, 1));
            }
            if (!notes.isEmpty()) {
                ui.gap(card, 8);
                card.addView(ui.text(join(notes.toArray(new String[0])), 12, SECONDARY, false));
            }
            card.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
            card.setContentDescription(join(name, summary, join(notes.toArray(new String[0]))));
        }
    }

    private void lessonMonth(LinearLayout page, JSONObject extra, String now) {
        JSONObject lessons = extra.optJSONObject("lessons");
        if (lessons == null) return;
        ui.section(page, "이번 달 수업");
        LinearLayout card = ui.column();
        card.setPadding(ui.dp(18), ui.dp(18), ui.dp(18), ui.dp(16));
        card.setBackground(ui.bg(Color.WHITE, 26, 0));
        page.addView(card, new LinearLayout.LayoutParams(MATCH, WRAP));
        int total = lessons.optInt("total");
        String detail = join("지난 수업 " + lessons.optInt("past"), "변경 " + lessons.optInt("changed"), "휴강 " + lessons.optInt("cancelled"));
        LinearLayout figure = ui.row();
        figure.setGravity(Gravity.BOTTOM);
        card.addView(figure);
        figure.addView(ui.figure(String.valueOf(total), 44, INK));
        hGap(figure, 6);
        TextView unit = ui.text("회 · " + detail, 13, SECONDARY, false);
        unit.setPadding(0, 0, 0, ui.dp(7));
        figure.addView(unit, new LinearLayout.LayoutParams(0, WRAP, 1));
        ui.gap(card, 14);
        java.util.Set<String> dates = new java.util.HashSet<>();
        JSONArray list = lessons.optJSONArray("dates");
        for (int i = 0; list != null && i < list.length(); i++) dates.add(list.optString(i));
        LinearLayout names = ui.row();
        card.addView(names, new LinearLayout.LayoutParams(MATCH, WRAP));
        for (String day : WEEKDAYS) {
            TextView w = ui.text(day, 11, SECONDARY, false);
            w.setGravity(Gravity.CENTER);
            names.addView(w, new LinearLayout.LayoutParams(0, WRAP, 1));
        }
        String today = now.substring(0, 10), first = selectedMonth + "-01", last = NativeData.monthEnd(selectedMonth);
        int lead = (calendar(first).get(Calendar.DAY_OF_WEEK) + 5) % 7;
        int days = Integer.parseInt(last.substring(8, 10));
        LinearLayout week = null;
        for (int cell = 0; cell < lead + days || cell % 7 != 0; cell++) {
            if (cell % 7 == 0) {
                ui.gap(card, 4);
                week = ui.row();
                card.addView(week, new LinearLayout.LayoutParams(MATCH, ui.dp(34)));
            }
            LinearLayout slot = ui.column();
            slot.setGravity(Gravity.CENTER);
            week.addView(slot, new LinearLayout.LayoutParams(0, MATCH, 1));
            int day = cell - lead + 1;
            if (day < 1 || day > days) continue;
            String date = selectedMonth + "-" + (day < 10 ? "0" : "") + day;
            boolean lesson = dates.contains(date), isToday = date.equals(today), past = date.compareTo(today) < 0;
            boolean filled = lesson && (past || isToday);
            TextView number = ui.text(String.valueOf(day), 12, filled ? Color.WHITE : lesson ? INK : 0xff8a8a86, false);
            number.setGravity(Gravity.CENTER);
            if (lesson) number.setBackground(ui.bg(filled ? INK : Color.WHITE, Ui.PILL, filled ? (isToday ? Ui.LIME : 0) : INK));
            else if (isToday) number.setBackground(ui.bg(0x00000000, Ui.PILL, Ui.LIME));
            slot.addView(number, new LinearLayout.LayoutParams(ui.dp(30), ui.dp(30)));
        }
        ui.gap(card, 10);
        TextView legend = ui.text(total == 0 && lessons.optInt("cancelled") == 0 ? "이달에 잡힌 수업이 없어요." : "검은 원 지난 수업 · 테두리 남은 수업", 12, SECONDARY, false);
        legend.setGravity(Gravity.CENTER);
        card.addView(legend, new LinearLayout.LayoutParams(MATCH, WRAP));
        touch(card, join("이번 달 수업 " + total + "회", detail, "수업 일정 보기"), () -> a.tab("schedule"));
    }

    private void clinicMonth(LinearLayout page, JSONObject extra) {
        JSONObject clinic = extra.optJSONObject("clinic");
        if (clinic == null) return;
        ui.section(page, "클리닉");
        LinearLayout card = ui.column();
        card.setPadding(ui.dp(18), ui.dp(18), ui.dp(18), ui.dp(18));
        card.setBackground(ui.bg(Color.WHITE, 26, 0));
        page.addView(card, new LinearLayout.LayoutParams(MATCH, WRAP));
        int total = clinic.optInt("total");
        List<String> chips = new ArrayList<>();
        if (total == 0) chips.add("이번 달 신청 없음");
        else {
            chips.add("신청 " + total + "회");
            if (clinic.optInt("confirmed") > 0) chips.add("확정 " + clinic.optInt("confirmed"));
            if (clinic.optInt("pending") > 0) chips.add("대기 " + clinic.optInt("pending"));
        }
        LinearLayout row = ui.row();
        card.addView(row);
        for (String chip : chips) {
            if (row.getChildCount() > 0) hGap(row, 6);
            row.addView(ui.pill(chip, false));
        }
        ui.gap(card, 14);
        JSONObject comment = clinic.optJSONObject("comment");
        String spoken;
        if (comment == null) {
            spoken = "아직 받은 코멘트가 없어요.";
            card.addView(ui.text(spoken, 13, SECONDARY, false));
        } else {
            LinearLayout box = ui.column();
            box.setPadding(ui.dp(16), ui.dp(14), ui.dp(16), ui.dp(14));
            box.setBackground(ui.bg(PALE, 20, 0));
            card.addView(box, new LinearLayout.LayoutParams(MATCH, WRAP));
            String date = comment.optString("date");
            String label = "선생님 코멘트 · " + Integer.parseInt(date.substring(5, 7)) + "월 " + Integer.parseInt(date.substring(8, 10)) + "일 클리닉";
            box.addView(ui.text(label, 12, SECONDARY, false));
            ui.gap(box, 6);
            TextView text = ui.text(comment.optString("text"), 14, INK, false);
            text.setLineSpacing(0, 1.35f);
            box.addView(text);
            spoken = label + ", " + comment.optString("text");
        }
        touch(card, join("클리닉", join(chips.toArray(new String[0])), spoken, "클리닉 보기"), () -> a.tab("clinic"));
    }

    private void reportItem(LinearLayout page, JSONObject item, JSONObject task) {
        JSONObject record = item.optJSONObject("record");
        boolean passed = item.optBoolean("duePassed");
        boolean exam = "exam".equals(task.optString("kind"));
        String performance = "";
        if (exam && !passed) performance = "예정";
        if (!exam) performance = item.optBoolean("completed") ? (passed ? "완료" : "완료 · 마감 전") : (passed ? "미완료" : "마감 전");
        String score, converted = "", raw = "";
        if (!item.isNull("score100") && record != null && !record.isNull("score")) {
            raw = NativeData.num(record.optDouble("score")) + " / " + NativeData.num(task.optDouble("maxScore"));
            converted = NativeData.num(Math.round(item.optDouble("score100") * 10d) / 10d);
            score = "점수 " + raw + "점 · 환산 " + converted + "점";
        } else {
            score = record == null ? "기록 없음" : "미채점";
        }
        String name = task.optString("title");
        String description = join(kind(task), dueLabel(task.optString("due")) + " 마감", performance);
        LinearLayout card = ui.row();
        card.setPadding(ui.dp(18), ui.dp(15), ui.dp(16), ui.dp(15));
        card.setBackground(ui.bg(Color.WHITE, 22, 0));
        page.addView(card, new LinearLayout.LayoutParams(MATCH, WRAP));
        LinearLayout copy = ui.column();
        card.addView(copy, new LinearLayout.LayoutParams(0, WRAP, 1));
        twoLines(copy, name, description);
        hGap(card, 10);
        if (!converted.isEmpty()) {
            LinearLayout value = ui.column();
            value.setGravity(Gravity.END);
            card.addView(value);
            TextView big = ui.figure(converted, 26, INK);
            big.setGravity(Gravity.END);
            value.addView(big);
            ui.gap(value, 3);
            TextView small = ui.text(raw, 12, SECONDARY, false);
            small.setGravity(Gravity.END);
            value.addView(small);
        } else {
            card.addView(ui.pill("미완료".equals(performance) ? "미완료" : score, "미완료".equals(performance)));
        }
        touch(card, join(name, description, score, "상세 보기"), () -> a.openTask(task.optString("id")));
    }

    private void metrics(LinearLayout page, JSONObject data, String month, boolean showSelection) {
        LinearLayout pair = ui.row();
        boolean vertical = a.getResources().getConfiguration().fontScale >= 1.6f;
        pair.setOrientation(vertical ? LinearLayout.VERTICAL : LinearLayout.HORIZONTAL);
        page.addView(pair, new LinearLayout.LayoutParams(MATCH, WRAP));
        metric(pair, "평균 점수", data, "average", "점", "scores", month, showSelection, vertical);
        if (vertical) ui.gap(pair, 8); else hGap(pair, 10);
        metric(pair, "과제 수행률", data, "completionRate", "%", "missing", month, showSelection, vertical);
    }

    private void metric(LinearLayout pair, String label, JSONObject data, String key, String unit, String filter,
                        String month, boolean showSelection, boolean vertical) {
        boolean selected = showSelection && filter.equals(reportFilter);
        // A selected metric turns to ink, the same rule as chips and the week strip.
        int ink = selected ? Color.WHITE : INK, quiet = selected ? Ui.ON_DARK : SECONDARY;
        LinearLayout card = ui.column();
        card.setPadding(ui.dp(18), ui.dp(16), ui.dp(16), ui.dp(16));
        card.setMinimumHeight(ui.dp(120));
        card.setBackground(ui.bg(selected ? INK : Color.WHITE, 26, 0));
        pair.addView(card, vertical ? new LinearLayout.LayoutParams(MATCH, WRAP) : new LinearLayout.LayoutParams(0, WRAP, 1));
        card.addView(ui.text(label, 13, quiet, false));
        String value = data.isNull(key) ? "기록 없음" : NativeData.num(data.optDouble(key)) + unit;
        ui.gap(card, 22);
        if (data.isNull(key)) {
            // Same height as a filled card, but quiet: no big figure to show this month.
            TextView none = ui.text("기록 없음", 15, quiet, false);
            none.setMinHeight(ui.dp(44));
            none.setGravity(Gravity.START | Gravity.BOTTOM);
            card.addView(none);
        } else {
            LinearLayout figure = ui.row();
            figure.setGravity(Gravity.BOTTOM);
            card.addView(figure);
            figure.addView(ui.figure(NativeData.num(data.optDouble(key)), 44, ink));
            hGap(figure, 3);
            TextView u = ui.text(unit, 14, quiet, false);
            u.setPadding(0, 0, 0, ui.dp(6));
            figure.addView(u);
        }
        card.setSelected(selected);
        String detail = "scores".equals(filter) ? "환산 점수 보기" : "마감 후 미완료 과제 보기";
        touch(card, join(label, value, detail), () -> goReport(month, filter));
    }

    private void filter(LinearLayout row, String id, String text, boolean vertical) {
        if (row.getChildCount() > 0) {
            if (vertical) ui.gap(row, 6); else hGap(row, 6);
        }
        boolean selected = id.equals(reportFilter);
        TextView chip = ui.text(text, 13, selected ? Color.WHITE : INK, false);
        chip.setSelected(selected);
        chip.setGravity(Gravity.CENTER);
        chip.setPadding(ui.dp(15), ui.dp(5), ui.dp(15), ui.dp(5));
        chip.setMinimumHeight(ui.dp(40));
        chip.setBackground(ui.bg(selected ? INK : 0x00000000, Ui.PILL, selected ? 0 : Ui.OUTLINE));
        row.addView(chip, vertical ? new LinearLayout.LayoutParams(MATCH, WRAP) : new LinearLayout.LayoutParams(WRAP, WRAP));
        touch(chip, text + " 내역", () -> goReport(selectedMonth, id));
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

    private static String completionSummary(JSONObject data) {
        return "마감된 과제 " + data.optInt("dueCount") + "개 중 " + data.optInt("completedCount") + "개 완료";
    }

    private static String bookingStatus(JSONObject booking) {
        String status = booking.optString("status");
        if ("confirmed".equals(status)) return "예약 확정";
        if ("cancelled".equals(status)) return "예약 취소";
        return "확정 대기";
    }

    private static String kind(JSONObject task) {
        JSONObject workbook = task.optJSONObject("workbook");
        if (workbook != null) return "extra".equals(workbook.optString("stage")) ? "추가문항" : "워크북";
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
