package kr.chaenglish.student;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.function.Consumer;

public final class MainActivity extends Activity {
    Ui ui;
    JSONObject state = new JSONObject();
    String studentId = "";
    boolean demo;
    private enum Screen { AUTH, HOME, STARTING, ERROR, CHAT, WORKBOOK, TEACHER }
    private Screen screen;
    private NativeApi api;
    private NativeAuth auth;
    private NativeDemo sample;
    private LearningScreens learning;
    private WorkScreens work;
    private JSONObject enrollment;
    private FrameLayout root;
    private ScrollView scroll;
    private AlertDialog menu;
    private ChatScreen chat;
    private TeacherScreen teacher;
    private int unread;
    private long unreadCheckedAt;
    private boolean unreadBusy;
    private final Handler clock = new Handler(Looper.getMainLooper());
    private static final String MODE = "classnote_mode";
    private final String[] keys = {"today","schedule","tasks","report","clinic"};
    private final String[] labels = {"오늘","수업 일정","과제","리포트","클리닉"};
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (!active) return;
            if (screen == Screen.AUTH) auth.refresh();
            if (screen == Screen.HOME && !changing) {
                if (pending()) checkEnrollment(false, false);
                else if (!demo) sync(false);
                if (!renderedMinute.equals(NativeData.now())) renderHome(true);
                checkUnread(false);
            }
            clock.postDelayed(this, 9000);
        }
    };
    private boolean active, reading, changing, stale;
    private int generation;
    private long version = -1;
    private String currentTab = "today", renderedMinute = "";
    private final int fill = ViewGroup.LayoutParams.MATCH_PARENT, wrap = ViewGroup.LayoutParams.WRAP_CONTENT;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        ui = new Ui(this);
        api = new NativeApi(this);
        sample = new NativeDemo(this);
        root = new FrameLayout(this);
        root.setBackgroundColor(Ui.BG);
        Window window = getWindow();
        int systemFlags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (Build.VERSION.SDK_INT >= 26) systemFlags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        window.setStatusBarColor(Ui.BG);
        window.setNavigationBarColor(Build.VERSION.SDK_INT >= 26 ? Ui.BG : Ui.BLACK);
        if (Build.VERSION.SDK_INT >= 29) window.setNavigationBarContrastEnforced(false);
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets system = insets.getInsets(android.view.WindowInsets.Type.systemBars()
                        | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                v.setPadding(system.left, system.top, system.right, system.bottom);
                return android.view.WindowInsets.CONSUMED;
            });
        }
        window.getDecorView().setSystemUiVisibility(systemFlags);
        setContentView(root);
        auth = new NativeAuth(this, api, new NativeAuth.Listener() {
            public void ready() { startLive(); }
            public void restricted(JSONObject result) { enterPending(result); }
            public void demo() { startDemo(); }
            public void teacher() { openTeacher(); }
        });
        if (saved != null) currentTab = saved.getString("tab","today");
        else currentTab = askedTab(getIntent());
        if (getSharedPreferences(MODE, MODE_PRIVATE).getBoolean("teacher", false)) openTeacher();
        else if (saved != null && saved.getBoolean("demo")) startDemo();
        else if (api.hasSession()) startLive();
        else login(api.hasEnrollment());
        if (saved == null) openInvite(getIntent());
    }

    /** 알림을 누르면 해당 탭을 연다. */
    private String askedTab(android.content.Intent from) {
        String tab = from == null ? null : from.getStringExtra("tab");
        for (String key : keys) if (key.equals(tab)) return key;
        return "today";
    }
    @Override protected void onNewIntent(android.content.Intent next) {
        super.onNewIntent(next);
        if (next.hasExtra("join")) { openInvite(next); return; }
        if (next.getStringExtra("tab") == null || demo) return;
        if (screen == Screen.HOME) tab(askedTab(next));
        else if (screen == Screen.STARTING) currentTab = askedTab(next);
    }
    /** 선생님이 보낸 가입 초대 링크를 앱에서 열었을 때. 이미 로그인한 학생이나 선생님 화면은 그대로 둔다. */
    private void openInvite(android.content.Intent from) {
        String token = from == null ? null : from.getStringExtra("join");
        if (token == null || !token.matches("[0-9a-f]{32}")) return;
        if (screen == Screen.TEACHER) { toast("선생님 화면을 로그아웃한 뒤 초대 링크를 열어 주세요."); return; }
        if (!demo && !pending() && api.hasSession()) { toast("이미 로그인되어 있어요."); return; }
        currentTab = "today";
        login(false);
        auth.join(token);
    }
    private void askNotifications() {
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 43);
    }
    private void updateReminders() {
        if (!demo && !pending()) ReminderReceiver.save(this, NativeReminders.plan(state, studentId, NativeData.now()));
    }
    private void toggleReminders() {
        boolean on = !(ReminderReceiver.enabled(this) && ReminderReceiver.permitted(this));
        ReminderReceiver.enable(this, on);
        updateReminders();
        if (on && !ReminderReceiver.permitted(this)) {
            if (Build.VERSION.SDK_INT >= 33 && shouldShowRequestPermissionRationale(android.Manifest.permission.POST_NOTIFICATIONS)) { askNotifications(); return; }
            android.content.Intent settings = Build.VERSION.SDK_INT >= 26
                    ? new android.content.Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName())
                    : new android.content.Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:" + getPackageName()));
            try { startActivity(settings); } catch (Exception ignored) { }
            toast("휴대폰 설정에서 알림을 허용해 주세요.");
            return;
        }
        toast(on ? "수업 1시간 전과 과제 마감 전에 알려 드려요." : "수업·마감 알림을 껐어요.");
    }
    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putString("tab", currentTab);
        out.putBoolean("demo", demo);
    }
    @Override public void onResume() {
        super.onResume();
        active = true;
        if (teacher != null) teacher.resume();
        clock.removeCallbacks(tick);
        clock.post(tick);
    }
    @Override public void onPause() {
        active = false;
        clock.removeCallbacks(tick);
        if (teacher != null) teacher.pause();
        super.onPause();
    }
    @Override protected void onActivityResult(int request, int result, android.content.Intent data) {
        super.onActivityResult(request, result, data);
        if (request == ChatScreen.PICK_PHOTOS && chat != null) chat.onPhotos(result, data);
        if (request == ChatScreen.SCAN_SHEET && chat != null) chat.onScan(result, data);
    }
    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(request, permissions, results);
        if (request == TeacherPush.ASK && teacher != null) teacher.onPushPermission();
    }
    @Override public void onDestroy() {
        generation++;
        clock.removeCallbacks(tick);
        if (work != null) work.dismiss();
        if (menu != null) menu.dismiss();
        if (chat != null) { chat.dispose(); chat = null; }
        if (teacher != null) { teacher.dispose(); teacher = null; }
        auth.dispose();
        api.close();
        super.onDestroy();
    }
    boolean pending() { return enrollment != null; }
    void toast(String message) { Toast.makeText(this, message, Toast.LENGTH_SHORT).show(); }

    private void attach(View view) {
        root.removeAllViews();
        if (view.getParent() instanceof ViewGroup) ((ViewGroup)view.getParent()).removeView(view);
        root.addView(view,fill,fill);
    }
    private void clearIdentity() {
        generation++;
        reading = changing = stale = false;
        if (menu != null) { menu.dismiss(); menu = null; }
        if (work != null) work.dismiss();
        if (chat != null) { chat.dispose(); chat = null; }
        if (teacher != null) { teacher.dispose(); teacher = null; }
        paint(Ui.BG);
        unread = 0;
        unreadCheckedAt = 0;
        state = new JSONObject();
        studentId = "";
        enrollment = null;
        scroll = null;
        demo = false;
        work = null;
        learning = null;
        version = -1;
    }
    private void login(boolean restore) {
        clearIdentity();
        ReminderReceiver.clear(this);
        screen = Screen.AUTH;
        auth.reset();
        attach(auth.view());
        if (restore) auth.restore();
    }
    private void startLive() {
        clearIdentity();
        screen = Screen.STARTING;
        showMessageScreen("수업 기록을 불러오는 중", "", false);
        sync(true);
    }
    /** 선생님 모드: the same teacher web as on the PC, remembered for the next launch. */
    private void openTeacher() {
        clearIdentity();
        ReminderReceiver.clear(this);
        auth.reset();
        getSharedPreferences(MODE, MODE_PRIVATE).edit().putBoolean("teacher", true).apply();
        screen = Screen.TEACHER;
        paint(android.graphics.Color.WHITE);
        teacher = new TeacherScreen(this);
        attach(teacher.build(this::leaveTeacher));
    }
    /** Page colour behind the system bars: the student screens' fog grey, or white for the teacher web. */
    private void paint(int color) {
        root.setBackgroundColor(color);
        getWindow().setStatusBarColor(color);
        if (Build.VERSION.SDK_INT >= 26) getWindow().setNavigationBarColor(color);
    }
    private void leaveTeacher(boolean demoStudent) {
        if (screen != Screen.TEACHER) return;
        getSharedPreferences(MODE, MODE_PRIVATE).edit().putBoolean("teacher", false).apply();
        currentTab = "today";
        if (demoStudent) startDemo();
        else if (api.hasSession()) startLive();
        else login(api.hasEnrollment());
    }
    private void startDemo() {
        clearIdentity();
        auth.reset();
        try {
            JSONObject data = sample.state();
            studentId = NativeData.student(data).getString("id");
            state = data;
            demo = true;
            enterHome();
        } catch (Exception e) {
            login(false);
            toast("체험용 수업을 불러오지 못했어요.");
        }
    }
    private void enterPending(JSONObject info) {
        clearIdentity();
        enrollment = info;
        studentId = "pending";
        try {
            state.put("students", new JSONArray().put(new JSONObject().put("id",studentId).put("name","학생")));
            for (String key : new String[]{"assignments","lessons","records","slots","bookings"}) state.put(key, new JSONArray());
        } catch (JSONException badState) { throw new IllegalStateException(badState); }
        enterHome();
    }
    private void enterHome() {
        screen = Screen.HOME;
        learning = new LearningScreens(this);
        work = new WorkScreens(this);
        renderHome(false);
        checkUnread(true);
        if (!demo && !pending() && ReminderReceiver.enabled(this) && ReminderReceiver.firstAsk(this)) askNotifications();
    }
    /** Teacher replies wait in Stream; one small request per minute shows a dot without a live connection. */
    private void checkUnread(boolean force) {
        if (demo || pending() || screen != Screen.HOME || unreadBusy) return;
        long now = System.currentTimeMillis();
        if (!force && now - unreadCheckedAt < 60000) return;
        unreadCheckedAt = now;
        unreadBusy = true;
        int ticket = generation;
        api.post("chat/unread", new JSONObject(), (result, error) -> {
            if (ticket != generation) return;
            unreadBusy = false;
            if (error != null || result == null) return;
            int next = result.optBoolean("enabled") ? Math.max(0, result.optInt("unread")) : 0;
            if (next != unread) { unread = next; if (screen == Screen.HOME) renderHome(true); }
        });
    }
    void openChat() {
        if (screen != Screen.HOME || pending() || changing) return;
        if (menu != null) { menu.dismiss(); menu = null; }
        if (work != null) work.dismiss();
        screen = Screen.CHAT;
        unread = 0;
        chat = new ChatScreen(this);
        attach(chat.build(demo, api.sessionCookie(), this::closeChat));
    }
    void closeChat() {
        if (screen != Screen.CHAT) return;
        if (chat != null) { chat.dispose(); chat = null; }
        screen = Screen.HOME;
        renderHome(false);
        checkUnread(true);
    }
    /** 워크북과 추가문항: 풀이와 채점은 학생 웹 화면을 쓰고, 닫으면 과제 목록을 새로 받는다. */
    void openWorkbook(String assignmentId) {
        if (screen != Screen.HOME || pending() || changing) return;
        if (menu != null) { menu.dismiss(); menu = null; }
        if (work != null) work.dismiss();
        screen = Screen.WORKBOOK;
        chat = new ChatScreen(this, assignmentId);
        attach(chat.build(demo, api.sessionCookie(), this::closeWorkbook));
    }
    void closeWorkbook() {
        if (screen != Screen.WORKBOOK) return;
        if (chat != null) { chat.dispose(); chat = null; }
        screen = Screen.HOME;
        renderHome(false);
        if (!demo) sync(false);
    }
    private void sync(boolean initial) {
        if (reading || changing) return;
        reading = true;
        int ticket = generation;
        String path = !initial && version >= 0 ? "state?since=" + version : "state";
        api.get(path,(result,error) -> {
            if (ticket != generation) return;
            reading = false;
            if (error != null) {
                if (error.status == 401) {
                    currentTab = "today";
                    login(api.hasEnrollment());
                } else if (initial) {
                    screen = Screen.ERROR;
                    showMessageScreen("수업 기록을 불러오지 못했어요",error.getMessage(),true);
                } else if (!stale) {
                    stale = true;
                    renderHome(true);
                }
                return;
            }
            boolean wasStale = stale;
            stale = false;
            if (result.optBoolean("unchanged")) {
                if (wasStale) renderHome(true);
                return;
            }
            if (!acceptLive(result)) return;
            if (initial) enterHome();
            else renderHome(true);
        });
    }
    private boolean acceptLive(JSONObject result) {
        JSONObject actor = result.optJSONObject("actor"), data = result.optJSONObject("state");
        String id = actor == null ? "" : actor.optString("studentId");
        JSONObject pupil = data == null ? null : NativeData.student(data);
        if (pupil == null || !"student".equals(actor == null ? "" : actor.optString("role"))
                || id.isEmpty() || !id.equals(pupil.optString("id"))
                || NativeData.rows(data,"students").size() != 1 || (!studentId.isEmpty() && !id.equals(studentId))) {
            login(false);
            toast("학생 계정으로 다시 접속해 주세요.");
            return false;
        }
        state = data;
        version = result.optLong("version",-1);
        studentId = id;
        updateReminders();
        return true;
    }
    private void showMessageScreen(String title,String message,boolean retry) {
        LinearLayout page = ui.column();
        page.setGravity(Gravity.CENTER_VERTICAL);
        page.setPadding(ui.dp(26),ui.dp(30),ui.dp(26),ui.dp(30));
        ui.header(page,title,message);
        if (retry) {
            page.addView(ui.button("다시 시도",true,this::startLive));
            ui.gap(page,8);
            page.addView(ui.button("로그인 화면으로",false,() -> { currentTab="today"; login(false); }));
        } else page.addView(new ProgressBar(this),ui.dp(32),ui.dp(32));
        attach(page);
    }
    void tab(String key) {
        if (screen != Screen.HOME) return;
        for (String valid : keys) if (valid.equals(key)) {
            currentTab = key;
            renderHome(false);
            return;
        }
    }
    /** Re-renders the current tab without losing the scroll position; other tabs open from the top. */
    void refreshTab(String key) {
        if (screen == Screen.HOME && key.equals(currentTab)) renderHome(true);
        else tab(key);
    }
    void openTask(String id) { if (screen == Screen.HOME && work != null) work.openTask(id); }
    void openBooking(String id) { if (screen == Screen.HOME && work != null) work.openBooking(id); }
    private void renderHome(boolean keepScroll) {
        if (screen != Screen.HOME || learning == null) return;
        int position = keepScroll && scroll != null ? scroll.getScrollY() : 0;
        renderedMinute = NativeData.now();
        LinearLayout frame = ui.column();
        frame.setBackgroundColor(Ui.BG);
        LinearLayout top = ui.row();
        top.setPadding(ui.dp(20),ui.dp(8),ui.dp(16),0);
        TextView brand = ui.text("Classnote",17,Ui.BLACK,true);
        brand.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
        brand.setLetterSpacing(-0.03f);
        brand.setContentDescription("차현종 영어 Classnote");
        top.addView(brand);
        if (demo) {
            ui.gap(top,8);
            TextView badge = ui.text("체험",11,Ui.MUTED,false);
            badge.setPadding(ui.dp(8),ui.dp(3),ui.dp(8),ui.dp(3));
            badge.setBackground(ui.bg(Ui.WHITE,Ui.PILL,0));
            top.addView(badge);
        }
        top.addView(new View(this),new LinearLayout.LayoutParams(0,1,1));
        if (!pending()) {
            FrameLayout ask = new FrameLayout(this);
            TextView askIcon = ui.icon("ask",20,Ui.BLACK);
            ask.addView(askIcon,new FrameLayout.LayoutParams(-1,-1));
            if (unread > 0) {
                View dot = new View(this);
                dot.setBackground(ui.bg(Ui.LIME,Ui.PILL,Ui.BLACK));
                FrameLayout.LayoutParams at = new FrameLayout.LayoutParams(ui.dp(10),ui.dp(10),Gravity.TOP|Gravity.END);
                at.setMargins(0,ui.dp(9),ui.dp(9),0);
                ask.addView(dot,at);
            }
            ask.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
            ask.setContentDescription(unread > 0 ? "선생님께 질문 · 새 답장 " + unread + "개" : "선생님께 질문");
            ask.setFocusable(true);
            ask.setClickable(true);
            ask.setOnClickListener(v -> openChat());
            ask.setBackground(ui.ripple(Ui.WHITE,Ui.PILL,0,false));
            top.addView(ask,ui.dp(44),ui.dp(44));
            ui.gap(top,8);
        }
        TextView account = ui.icon("user",20,Ui.BLACK);
        account.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
        account.setContentDescription("내 계정"); account.setFocusable(true);
        account.setOnClickListener(v -> accountMenu());
        account.setBackground(ui.ripple(Ui.WHITE,Ui.PILL,0,false));
        top.addView(account,ui.dp(44),ui.dp(44));
        frame.addView(top,fill,ui.dp(60));
        ScrollView body = new ScrollView(this);
        body.setFillViewport(true);
        body.setVerticalScrollBarEnabled(false);
        scroll = body;
        LinearLayout page = ui.column();
        int pad = ui.dp(16);
        page.setPadding(pad,ui.dp(22),pad,ui.dp(24));
        if (stale) {
            page.addView(ui.button("최신 기록을 불러오지 못했어요 · 다시 시도",false,() -> sync(false)));
            ui.gap(page,12);
        }
        if (pending() && "today".equals(currentTab)) enrollmentCard(page);
        switch(currentTab) {
            case "schedule": learning.schedule(page); break;
            case "tasks": work.tasks(page); break;
            case "report": learning.report(page); break;
            case "clinic": work.clinic(page); break;
            default: currentTab="today"; learning.today(page); if (!pending()) askCard(page);
        }
        body.addView(page,fill,wrap);
        frame.addView(body,new LinearLayout.LayoutParams(fill,0,1));
        LinearLayout.LayoutParams dock = new LinearLayout.LayoutParams(fill,wrap);
        dock.setMargins(ui.dp(16),ui.dp(8),ui.dp(16),ui.dp(14));
        frame.addView(nav(),dock);
        attach(frame);
        if (position > 0) body.post(() -> body.scrollTo(0,position));
    }
    private LinearLayout nav() {
        // Floating ink pill: the current tab is a white pill with its label, the rest are icons.
        LinearLayout nav = ui.row();
        nav.setGravity(Gravity.CENTER);
        nav.setPadding(ui.dp(6),ui.dp(6),ui.dp(6),ui.dp(6));
        nav.setBackground(ui.bg(Ui.BLACK,Ui.PILL,0));
        for (int i=0;i<keys.length;i++) {
            final String key=keys[i];
            boolean selected=key.equals(currentTab);
            LinearLayout item=ui.row();
            item.setGravity(Gravity.CENTER);
            item.setMinimumHeight(ui.dp(52));
            item.setSelected(selected);
            item.setFocusable(true);
            item.setContentDescription(labels[i]);
            item.setBackground(ui.ripple(selected ? Ui.WHITE : Ui.BLACK,Ui.PILL,0,!selected));
            item.addView(ui.icon(key,20,selected ? Ui.BLACK : 0xffa3a39f),ui.dp(22),ui.dp(22));
            if (selected) {
                item.setPadding(ui.dp(14),0,ui.dp(16),0);
                ui.gap(item,6);
                TextView label=ui.text(labels[i],13,Ui.BLACK,true);
                label.setSingleLine(true);
                label.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
                item.addView(label);
            }
            item.setOnClickListener(v -> tab(key));
            nav.addView(item,selected ? new LinearLayout.LayoutParams(wrap,wrap) : new LinearLayout.LayoutParams(0,wrap,1));
        }
        return nav;
    }
    private void askCard(LinearLayout page) {
        ui.gap(page,22);
        LinearLayout row = ui.row();
        row.setPadding(ui.dp(16),ui.dp(14),ui.dp(16),ui.dp(14));
        row.setBackground(ui.ripple(Ui.WHITE,24,0,false));
        row.setClickable(true);
        row.setFocusable(true);
        row.setOnClickListener(v -> openChat());
        FrameLayout badge = new FrameLayout(this);
        badge.setBackground(ui.bg(Ui.BLACK,Ui.PILL,0));
        badge.addView(ui.icon("ask",20,Ui.WHITE),new FrameLayout.LayoutParams(ui.dp(22),ui.dp(22),Gravity.CENTER));
        row.addView(badge,ui.dp(42),ui.dp(42));
        ui.gap(row,12);
        LinearLayout words = ui.column();
        words.addView(ui.text("선생님께 질문하기",15,Ui.BLACK,true));
        ui.gap(words,4);
        words.addView(ui.text(unread > 0 ? "새 답장 " + unread + "개가 있어요" : "모르는 문제, 과제 범위 무엇이든 물어보세요",13,Ui.MUTED,false));
        row.addView(words,new LinearLayout.LayoutParams(0,-2,1));
        if (unread > 0) {
            TextView count = ui.text(String.valueOf(unread),12,Ui.BLACK,true);
            count.setGravity(Gravity.CENTER);
            count.setPadding(ui.dp(8),ui.dp(4),ui.dp(8),ui.dp(4));
            count.setBackground(ui.bg(Ui.LIME,Ui.PILL,0));
            row.addView(count);
        } else row.addView(ui.icon("chevron",16,Ui.MUTED),ui.dp(18),ui.dp(18));
        row.setContentDescription("선생님께 질문하기");
        page.addView(row,-1,-2);
    }
    private void enrollmentCard(LinearLayout page) {
        boolean unlinked = "unlinked".equals(enrollment.optString("status"));
        LinearLayout box = ui.card(page);
        box.addView(ui.text(unlinked ? "수업 기록을 연결해 주세요" : "선생님 확인을 기다리고 있어요",17,Ui.BLACK,true));
        ui.gap(box,6);
        box.addView(ui.text(unlinked ? "가입한 번호로 연결을 신청하면 미리 등록된 수업과 과제를 볼 수 있어요."
                : "선생님이 본인을 확인하면 이곳에 내 수업과 과제가 표시돼요.",14,Ui.MUTED,false));
        String phrase = enrollment.optString("phrase");
        if (!phrase.isEmpty()) {
            ui.gap(box,10);
            box.addView(ui.text("기기 확인 문구",12,Ui.MUTED,false));
            box.addView(ui.text(phrase,19,Ui.BLACK,true));
        }
        String expires = enrollment.optString("expires");
        if (!expires.isEmpty()) {
            String local = NativeData.kstDateTime(expires);
            if (local != null && local.length() >= 16) {
                ui.gap(box,6);
                box.addView(ui.text("확인 기한  " + local.substring(0,16).replace('T',' '),13,Ui.MUTED,false));
            }
        }
        ui.gap(box,12);
        box.addView(ui.button(unlinked ? "수업 기록 연결 신청" : "연결 상태 확인",false,
                () -> checkEnrollment(unlinked,true)));
        ui.gap(page,22);
    }
    private void checkEnrollment(boolean link,boolean manual) {
        if (!pending() || reading || changing) return;
        reading = true;
        JSONObject data = new JSONObject();
        if (link) try { data.put("phone",enrollment.getString("phone")); }
        catch (JSONException e) { reading=false; login(true); return; }
        final int ticket = generation;
        api.post(link ? "auth/enroll" : "auth/enroll-status",data,(updated,error) -> {
            if (ticket != generation) return;
            reading = false;
            if (error != null) { if (manual) toast(error.getMessage()); return; }
            String status = updated.optString("status");
            if (status.equals("ready")) { startLive(); return; }
            if (status.equals("pending") || status.equals("unlinked")) {
                boolean changed = !updated.toString().equals(enrollment.toString());
                enrollment = updated;
                if (changed) renderHome(true);
                if (manual) toast(status.equals("pending") ? "선생님의 확인을 기다리고 있어요." : "연결된 수업 기록이 아직 없어요.");
            } else {
                login(false);
                auth.showEnrollment(updated);
            }
        });
    }
    void action(JSONObject command,Runnable success,Consumer<String> failure) {
        if (screen != Screen.HOME || pending()) { failure.accept("먼저 수업 기록을 연결해 주세요."); return; }
        if (changing) { failure.accept("앞선 요청을 처리하고 있어요. 잠시 후 다시 시도해 주세요."); return; }
        if (demo) {
            try { state = sample.apply(command); }
            catch (Exception e) { failure.accept(e.getMessage() == null ? "저장하지 못했어요." : e.getMessage()); return; }
            renderHome(true);
            success.run();
            return;
        }
        changing = true;
        int ticket = generation;
        api.post("action",command,(result,error) -> {
            if (ticket != generation) return;
            changing = false;
            if (error != null) {
                if (error.status == 401) {
                    failure.accept(error.getMessage());
                    currentTab="today"; login(false); toast("다시 로그인해 주세요.");
                } else {
                    failure.accept(error.getMessage());
                    sync(false);
                }
                return;
            }
            if (!acceptLive(result)) return;
            stale = false;
            renderHome(true);
            success.run();
        });
    }
    private void accountMenu() {
        if (changing || screen != Screen.HOME) return;
        JSONObject pupil=NativeData.student(state);
        String name = demo ? "학생 체험" : pending() ? "연결 대기 중" : pupil.optString("name","학생");
        String[] entries=demo ? new String[]{"체험 종료"} : pending() ? new String[]{"로그아웃","이 기기 연결 해제","개인정보·계정 삭제 안내"}
                : new String[]{"로그아웃","이 기기 연결 해제","개인정보·계정 삭제 안내",ReminderReceiver.enabled(this) && ReminderReceiver.permitted(this) ? "수업·마감 알림 끄기" : "수업·마감 알림 켜기"};
        menu = new AlertDialog.Builder(this).setTitle(name).setItems(entries,(d,which) -> {
            if (demo) { currentTab="today"; login(false); return; }
            if (which == 0) { signOut(false); return; }
            if (which == 2) {
                try { startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse("https://" + NativeApi.HOST + "/privacy"))); }
                catch (Exception e) { toast("브라우저를 열지 못했어요."); }
                return;
            }
            if (which == 3) { toggleReminders(); return; }
            menu=new AlertDialog.Builder(this).setTitle("이 기기 연결을 해제할까요?")
                    .setMessage("다음에 로그인할 때 본인 확인이 필요해요.")
                    .setNegativeButton("취소",null).setPositiveButton("연결 해제",(a,b) -> signOut(true)).show();
        }).setNegativeButton("닫기",null).show();
    }
    private void signOut(boolean forget) {
        if (changing) return;
        changing = true;
        int ticket = generation;
        api.post(forget ? "auth/forget" : "auth/logout",new JSONObject(),(result,error) -> {
            if (ticket != generation) return;
            changing = false;
            if (error != null) { toast(error.getMessage()); return; }
            currentTab="today";
            auth.loggedOut(forget);
            login(false);
        });
    }
    @Override public void onBackPressed() {
        if (screen == Screen.CHAT) { closeChat(); return; }
        if (screen == Screen.WORKBOOK) { closeWorkbook(); return; }
        if (screen == Screen.TEACHER && teacher != null && teacher.back()) return;
        if (screen == Screen.HOME && !currentTab.equals("today")) { tab("today"); return; }
        super.onBackPressed();
    }
}
