package kr.chaenglish.student;

import android.content.Context;
import android.content.SharedPreferences;
import android.text.InputFilter;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.Locale;
import java.util.TimeZone;

/** Student login, initial device proof and unlinked accounts. MainActivity drives foreground refresh. */
final class NativeAuth {
    interface Listener {
        void ready();
        void restricted(JSONObject enrollment);
        void demo();
        void teacher();
    }

    private final MainActivity activity;
    private final Ui ui;
    private final NativeApi api;
    private final Listener listener;
    private final SharedPreferences preferences;
    private final ScrollView scroll;
    private final LinearLayout page;
    private TextView message, primary;
    private EditText input;
    private JSONObject enrollment = new JSONObject();
    private String phase = "login", phone = "", invite = "", personName = "", picked = "";
    private JSONArray classes = new JSONArray();
    private boolean busy, disposed, statusInFlight;
    private int generation;

    NativeAuth(MainActivity activity, NativeApi api, Listener listener) {
        this.activity = activity;
        this.ui = activity.ui;
        this.api = api;
        this.listener = listener;
        this.preferences = activity.getSharedPreferences("classnote_login", Context.MODE_PRIVATE);
        scroll = new ScrollView(activity);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(Ui.BG);
        page = ui.column();
        page.setPadding(ui.dp(20), ui.dp(26), ui.dp(20), ui.dp(28));
        page.setFocusableInTouchMode(true);
        scroll.addView(page);
        render();
    }

    View view() { return scroll; }

    /** Caller first checks /state. This attempts only a saved enrollment, never a new signup. */
    void restore() {
        if (disposed || busy || statusInFlight || preferences.getBoolean("pause_restore", false)) return;
        readStatus(false, true);
    }

    void refresh() {
        if (!disposed && !busy && !statusInFlight && (phase.equals("pending") || phase.equals("sms"))) {
            readStatus(false, false);
        }
    }

    /** Resume the exact sign-up step already fetched from a restricted home. */
    void showEnrollment(JSONObject result) {
        if (disposed) return;
        generation++;
        statusInFlight = false;
        waiting(false);
        preferences.edit().remove("pause_restore").apply();
        accept(result, false);
    }

    /** 초대 링크로 열린 경우: 누구의 초대인지 보여 주고, 학생이 누르면 바로 연결한다. */
    void join(String token) {
        if (disposed) return;
        int request = ++generation;
        busy = false;
        statusInFlight = false;
        invite = token;
        enrollment = new JSONObject();
        phase = "join";
        render();
        JSONObject data = body("token", token);
        try { data.put("check", true); } catch (JSONException e) { throw new IllegalArgumentException(e); }
        api.post("auth/join", data, (response, error) -> {
            if (disposed || request != generation) return;
            if (error != null) { reset(); showMessage(error.getMessage()); return; }
            enrollment = response;
            render();
        });
    }

    void reset() {
        generation++;
        busy = false;
        statusInFlight = false;
        phone = "";
        enrollment = new JSONObject();
        phase = "login";
        if (!disposed) render();
    }

    /** Use after the server has logged the session out, or after it has revoked all this device's proofs. */
    void loggedOut(boolean forget) {
        preferences.edit().putBoolean("pause_restore", true).apply();
        reset();
    }

    void dispose() {
        disposed = true;
        generation++;
        hideKeyboard();
    }

    private static JSONObject body(String key, String value) {
        JSONObject out = new JSONObject();
        try { out.put(key, value); } catch (JSONException e) { throw new IllegalArgumentException(e); }
        return out;
    }

    private static String normalize(String value) {
        String stripped = value.trim().replaceAll("[\\s().-]", "").replaceFirst("^\\+820?", "0");
        return stripped.matches("01[016789][0-9]{7,8}") ? stripped : "";
    }

    private String displayPhone() {
        return phone.matches("[0-9]{10,11}") ? phone.replaceFirst("^(01[0-9])([0-9]{3,4})([0-9]{4})$", "$1-$2-$3") : phone;
    }

    private static String expiry(String iso) {
        if (iso.isEmpty()) return "";
        SimpleDateFormat utc = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        utc.setTimeZone(TimeZone.getTimeZone("UTC"));
        SimpleDateFormat kst = new SimpleDateFormat("M월 d일 HH:mm", Locale.KOREA);
        kst.setTimeZone(TimeZone.getTimeZone("Asia/Seoul"));
        try { return kst.format(utc.parse(iso)) + "까지"; } catch (ParseException e) { return ""; }
    }

    private void render() {
        if (disposed) return;
        page.removeAllViews();
        input = null;
        primary = null;
        LinearLayout brand = ui.row();
        brand.setGravity(Gravity.CENTER_VERTICAL);
        TextView mark = ui.icon("book", 21, Ui.WHITE);
        mark.setBackground(ui.bg(Ui.BLACK, Ui.PILL, 0));
        brand.addView(mark, new LinearLayout.LayoutParams(ui.dp(32), ui.dp(32)));
        ui.gap(brand, 8);
        TextView wordmark = ui.text("Classnote", 20, Ui.BLACK, true);
        wordmark.setLetterSpacing(-0.03f);
        brand.addView(wordmark);
        ui.gap(brand, 9);
        brand.addView(ui.text("차현종 영어", 14, Ui.MUTED, false));
        page.addView(brand);
        ui.gap(page, 22);
        ui.gap(page, 34);
        switch (phase) {
            case "join":
                String name = enrollment.optString("name");
                if (!enrollment.has("name")) { ui.header(page, "초대를 확인하고 있어요", "잠시만 기다려 주세요."); break; }
                ui.header(page, (name.isEmpty() ? "" : name + " 학생, ") + "반가워요", "아래 버튼을 누르면 가입이 끝나요. 번호나 비밀번호를 입력하지 않아도 돼요.");
                addMessage();
                primary("바로 시작하기", () -> submit("auth/join", body("token", invite), false));
                break;
            case "signup":
                ui.header(page, "처음 오셨네요", "이름과 소속 반만 고르면 가입이 끝나고, 반 수업이 바로 보여요.");
                addInput("이름", "본인 이름", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PERSON_NAME, 40, this::hideKeyboard);
                input.setText(personName);
                ui.gap(page, 18);
                page.addView(ui.text("휴대폰 번호", 14, Ui.BLACK, true));
                ui.gap(page, 8);
                numberCard();
                ui.gap(page, 18);
                page.addView(ui.text("소속 반", 14, Ui.BLACK, true));
                classChoices();
                addMessage();
                primary("가입하고 시작하기", this::signup);
                secondary("가입 코드가 있어요", this::showCode);
                switchNumber();
                break;
            case "code":
                ui.header(page, "가입 코드를 입력하세요", "이미 명단에 있는 번호는 선생님께 받은 숫자 6자리로 확인해요. 이 기기에서 한 번만 입력하면 돼요.");
                numberCard();
                ui.gap(page, 18);
                addInput("가입 코드", "숫자 6자리", InputType.TYPE_CLASS_NUMBER, 6, this::useCode);
                input.addTextChangedListener(new android.text.TextWatcher() {
                    public void beforeTextChanged(CharSequence s, int start, int count, int after) { }
                    public void onTextChanged(CharSequence s, int start, int before, int count) { }
                    // 여섯 자리를 다 넣으면 버튼을 누르지 않아도 바로 확인한다.
                    public void afterTextChanged(android.text.Editable s) { if (s.length() == 6 && !busy && !disposed) useCode(); }
                });
                addMessage();
                primary("시작하기", this::useCode);
                secondary("코드가 없어요", this::enroll);
                secondary("이름과 소속 반으로 가입", this::openSignup);
                switchNumber();
                break;
            case "sms":
                ui.header(page, "휴대폰 인증", "문자로 받은 인증번호를 입력해 주세요.");
                addInput("인증번호", "인증번호", InputType.TYPE_CLASS_NUMBER, 10, this::verify);
                addMessage();
                primary("인증하기", this::verify);
                switchNumber();
                break;
            case "pending":
                boolean manual = !"sms".equals(enrollment.optString("method"));
                ui.header(page, "가입이 완료됐어요", manual
                        ? "선생님께 아래 기기 확인 문구를 보여주세요. 확인 후 수업과 과제가 연결돼요."
                        : "휴대폰 인증을 마쳤어요. 선생님이 명단을 확인하면 수업과 과제가 연결돼요.");
                if (manual && !enrollment.optString("phrase").isEmpty()) {
                    LinearLayout phrase = ui.card(page);
                    phrase.addView(ui.text("기기 확인 문구", 14, Ui.MUTED, false));
                    ui.gap(phrase, 5);
                    TextView words = ui.text(enrollment.optString("phrase"), 20, Ui.BLACK, true);
                    words.setTextIsSelectable(true);
                    phrase.addView(words);
                }
                String until = expiry(enrollment.optString("expires"));
                if (!until.isEmpty()) {
                    ui.gap(page, 10);
                    page.addView(ui.text("신청 기한 · " + until, 14, Ui.MUTED, false));
                }
                addMessage();
                primary("내 홈 열기", () -> leaveRestricted());
                secondary("연결 상태 새로고침", () -> readStatus(true, false));
                secondary("이름과 소속 반으로 가입", this::openSignup);
                secondary("가입 코드 입력", this::showCode);
                switchNumber();
                break;
            case "unlinked":
                ui.header(page, "내 계정으로 접속했어요", "내 홈을 바로 열 수 있어요. 배정된 수업이 있으면 기록 연결을 신청하세요.");
                numberCard();
                addMessage();
                primary("내 홈 열기", () -> leaveRestricted());
                secondary("수업 기록 연결 신청", this::enroll);
                secondary("이름과 소속 반으로 가입", this::openSignup);
                secondary("가입 코드 입력", this::showCode);
                switchNumber();
                break;
            default:
                ui.header(page, "학생 로그인", "내 휴대폰 번호로 수업 일정과 과제를 확인하세요.");
                addInput("학생 휴대폰 번호", "010-0000-0000", InputType.TYPE_CLASS_PHONE, 22, this::login);
                if (!phone.isEmpty()) input.setText(displayPhone());
                ui.gap(page, 8);
                page.addView(ui.text("처음이면 다음 화면에서 이름과 소속 반을 골라 가입해요.", 14, Ui.MUTED, false));
                addMessage();
                primary("내 번호로 시작", this::login);
        }
        ui.gap(page, 22);
        ui.line(page);
        secondary("학생 화면 체험하기", () -> {
            if (!busy) { generation++; statusInFlight = false; hideKeyboard(); listener.demo(); }
        });
        secondary("선생님 로그인", () -> {
            if (!busy) { generation++; statusInFlight = false; hideKeyboard(); listener.teacher(); }
        });
        page.requestFocus();
    }

    private void numberCard() {
        LinearLayout card = ui.card(page);
        card.addView(ui.text(displayPhone(), 18, Ui.BLACK, true));
    }

    /** 반 목록. 고른 반은 검정으로 채운다. */
    private void classChoices() {
        LinearLayout[] cards = new LinearLayout[classes.length()];
        for (int i = 0; i < cards.length; i++) {
            JSONObject item = classes.optJSONObject(i);
            LinearLayout card = ui.column();
            card.setPadding(ui.dp(20), ui.dp(13), ui.dp(20), ui.dp(13));
            card.addView(ui.text(item.optString("name"), 16, Ui.BLACK, true));
            card.addView(ui.text(item.optString("schedule"), 14, Ui.MUTED, false));
            card.setTag(item.optString("name"));
            card.setContentDescription(item.optString("name") + ", " + item.optString("schedule"));
            card.setClickable(true);
            card.setFocusable(true);
            card.setOnClickListener(view -> {
                if (busy || disposed) return;
                picked = (String) view.getTag();
                hideKeyboard();
                for (LinearLayout other : cards) paintChoice(other);
            });
            cards[i] = card;
            paintChoice(card);
            ui.gap(page, 8);
            page.addView(card, new LinearLayout.LayoutParams(-1, -2));
        }
    }

    private void paintChoice(LinearLayout card) {
        boolean on = picked.equals(card.getTag());
        card.setSelected(on);
        card.setBackground(ui.bg(on ? Ui.BLACK : Ui.WHITE, 22, 0));
        ((TextView) card.getChildAt(0)).setTextColor(on ? Ui.WHITE : Ui.BLACK);
        ((TextView) card.getChildAt(1)).setTextColor(on ? 0xFFD6D6D6 : Ui.MUTED);
    }

    private void addInput(String label, String hint, int type, int limit, Runnable onSubmit) {
        TextView labelView = ui.text(label, 14, Ui.BLACK, true);
        page.addView(labelView);
        ui.gap(page, 8);
        input = new EditText(activity);
        input.setId(View.generateViewId());
        labelView.setLabelFor(input.getId());
        input.setSingleLine(true);
        input.setInputType(type);
        input.setHint(hint);
        input.setTextSize(16);
        input.setTextColor(Ui.BLACK);
        input.setHintTextColor(Ui.MUTED);
        input.setFilters(new InputFilter[] { new InputFilter.LengthFilter(limit) });
        input.setImeOptions(EditorInfo.IME_ACTION_DONE);
        input.setPadding(ui.dp(20),ui.dp(10),ui.dp(20),ui.dp(10));
        input.setMinHeight(ui.dp(52));
        input.setBackground(ui.bg(Ui.WHITE, Ui.PILL, 0));
        input.setOnEditorActionListener((view, action, key) -> {
            if (action != EditorInfo.IME_ACTION_DONE) return false;
            if (!busy) onSubmit.run();
            return true;
        });
        page.addView(input, new LinearLayout.LayoutParams(-1, -2));
    }

    private void addMessage() {
        message = ui.text("", 14, Ui.BLACK, true);
        message.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        message.setVisibility(View.GONE);
        page.addView(message);
    }

    private void showMessage(String value) {
        if (message == null) return;
        message.setText(value);
        message.setVisibility(value.isEmpty() ? View.GONE : View.VISIBLE);
    }

    private void primary(String label, Runnable action) {
        ui.gap(page, 18);
        primary = ui.button(label, true, () -> { if (!busy && !disposed) action.run(); });
        primary.setTag(label);
        page.addView(primary, new LinearLayout.LayoutParams(-1, -2));
    }

    private void secondary(String label, Runnable action) {
        ui.gap(page, 8);
        page.addView(ui.button(label, false, () -> { if (!busy && !disposed) action.run(); }),
                new LinearLayout.LayoutParams(-1, -2));
    }

    private void switchNumber() {
        secondary("다른 번호로 시작", () -> {
            preferences.edit().putBoolean("pause_restore", true).apply();
            reset();
        });
    }

    private void hideKeyboard() {
        InputMethodManager manager = (InputMethodManager) activity.getSystemService(Context.INPUT_METHOD_SERVICE);
        if (manager != null && scroll.getWindowToken() != null) manager.hideSoftInputFromWindow(scroll.getWindowToken(), 0);
    }

    private void waiting(boolean value) {
        busy = value;
        if (primary != null) {
            primary.setEnabled(!value);
            primary.setAlpha(value ? 0.6f : 1f);
            primary.setText(value ? "확인 중…" : (String)primary.getTag());
        }
        if (input != null) input.setEnabled(!value);
    }

    private void login() {
        String normalized = normalize(input.getText().toString());
        if (normalized.isEmpty()) {
            showMessage("휴대폰 번호를 다시 확인해 주세요.");
            input.requestFocus();
            return;
        }
        phone = normalized;
        submit("auth/student", body("phone", phone), true);
    }

    /** 가입 화면에 보일 반을 불러온다. 고를 반이 없으면 예전처럼 가입 코드를 받는다. */
    private void openSignup() {
        if (disposed || busy) return;
        if (phone.isEmpty()) { reset(); showMessage("휴대폰 번호를 입력해 주세요."); return; }
        int request = ++generation;
        statusInFlight = false;
        showMessage("");
        waiting(true);
        api.post("auth/classes", new JSONObject(), (response, error) -> {
            if (disposed || request != generation) return;
            waiting(false);
            if (error != null) { showMessage(error.getMessage()); return; }
            JSONArray list = response.optJSONArray("classes");
            classes = list == null ? new JSONArray() : list;
            phase = classes.length() > 0 ? "signup" : "code";
            render();
            if (classes.length() == 0) showMessage("지금 고를 수 있는 반이 없어요. 가입 코드를 입력하거나 선생님께 확인해 주세요.");
        });
    }

    private void signup() {
        personName = input.getText().toString().trim();
        if (personName.isEmpty()) { showMessage("이름을 입력해 주세요."); input.requestFocus(); return; }
        if (picked.isEmpty()) { showMessage("소속 반을 골라 주세요."); return; }
        JSONObject data = body("phone", phone);
        try { data.put("name", personName); data.put("className", picked); } catch (JSONException e) { throw new IllegalArgumentException(e); }
        submit("auth/signup", data, false);
    }

    private void showCode() {
        generation++;
        statusInFlight = false;
        phase = phone.isEmpty() ? "login" : "code";
        render();
    }

    private void useCode() {
        String code = input.getText().toString().trim();
        if (!code.matches("[0-9]{6}")) { showMessage("가입 코드 6자리를 입력해 주세요."); return; }
        JSONObject data = body("phone", phone);
        try { data.put("code", code); } catch (JSONException e) { throw new IllegalArgumentException(e); }
        submit("auth/join", data, false);
    }

    private void enroll() {
        if (phone.isEmpty()) {
            reset(); showMessage("휴대폰 번호를 입력해 주세요."); return;
        }
        submit("auth/enroll", body("phone", phone), false);
    }

    private void verify() {
        String code = input.getText().toString().trim();
        if (!code.matches("[0-9]{4,10}")) {
            showMessage("문자로 받은 인증번호를 확인해 주세요."); return;
        }
        submit("auth/enroll-verify", body("code", code), false);
    }

    private void submit(String path, JSONObject data, boolean freshDeviceCheck) {
        if (disposed || busy) return;
        int request = ++generation;
        statusInFlight = false;
        showMessage("");
        hideKeyboard();
        waiting(true);
        api.post(path, data, (response, error) -> {
            if (disposed || request != generation) return;
            waiting(false);
            if (error != null) {
                if (freshDeviceCheck && error.status == 401 && "ENROLL_REQUIRED".equals(error.reason)) {
                    openSignup();
                } else if ("ALREADY_REGISTERED".equals(error.reason)) {
                    phase = "code";
                    render();
                    showMessage(error.getMessage());
                } else {
                    showMessage(error.getMessage());
                }
                return;
            }
            preferences.edit().remove("pause_restore").apply();
            accept(response, false);
        });
    }

    private void readStatus(boolean manual, boolean initial) {
        if (busy || statusInFlight || disposed) return;
        int request = generation;
        statusInFlight = true;
        if (manual) waiting(true);
        api.post("auth/enroll-status", new JSONObject(), (response, error) -> {
            if (disposed || request != generation) return;
            statusInFlight = false;
            if (manual) waiting(false);
            if (error != null) {
                if (manual || !initial) showMessage(error.getMessage());
                return;
            }
            accept(response, initial);
        });
    }

    private void accept(JSONObject response, boolean initial) {
        if (response == null) { showMessage("수업 서버의 응답이 비어 있어요."); return; }
        String status = response.optString("status");
        if (status.equals("ready") || (status.isEmpty() && response.optBoolean("ok"))) {
            preferences.edit().remove("pause_restore").apply();
            generation++;
            hideKeyboard();
            listener.ready();
            return;
        }
        if (status.equals("unlinked") || status.equals("pending") || status.equals("sms")) {
            if (!response.optString("phone").isEmpty()) phone = response.optString("phone");
            boolean changed = !phase.equals(status) || !response.toString().equals(enrollment.toString());
            enrollment = response;
            phase = status;
            if (changed) render(); else showMessage("");
            return;
        }
        if (initial && status.equals("none")) return;
        reset();
        if (status.equals("denied")) showMessage("기기 확인 요청이 거절됐어요. 번호를 확인하고 다시 신청해 주세요.");
        else if (status.equals("expired")) showMessage("확인 기한이 지났어요. 번호를 입력해 다시 신청해 주세요.");
        else if (!status.equals("none")) showMessage("신청 상태를 확인하지 못했어요. 다시 시도해 주세요.");
    }

    private void leaveRestricted() {
        generation++;
        statusInFlight = false;
        hideKeyboard();
        listener.restricted(enrollment);
    }
}
