package kr.chaenglish.student;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Common Android components for the Classnote student app. Dimensions are in dp. */
final class Ui {
    /** Mono soft palette: fog ground, white cards, one ink and a single lime point. */
    static final int BLACK = 0xff141414, WHITE = 0xffffffff, GRAY = 0xff414141,
            MUTED = 0xff5e5e5b, LIGHT = 0xfff4f4f2, LINE = 0xffdcdcd8,
            BG = 0xffececea, OUTLINE = 0xffc4c4c0, ON_DARK = 0xffc9c9c5, LIME = 0xffd6f25c;
    static final int PILL = 999;
    final Context ctx;
    Ui(Context context) { ctx = context; }
    int dp(float v) { return Math.round(ctx.getResources().getDisplayMetrics().density * v); }
    LinearLayout column() {
        LinearLayout out = new LinearLayout(ctx);
        out.setOrientation(LinearLayout.VERTICAL);
        return out;
    }
    LinearLayout row() {
        LinearLayout out = new LinearLayout(ctx);
        out.setBaselineAligned(false);
        out.setGravity(Gravity.CENTER_VERTICAL);
        return out;
    }
    GradientDrawable bg(int fill, int radiusDp, int strokeColor) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(fill);
        d.setCornerRadius(radiusDp >= PILL ? 10000f : dp(radiusDp));
        if (strokeColor != 0) d.setStroke(dp(1), strokeColor);
        return d;
    }
    RippleDrawable ripple(int fill, int radius, int strokeColor, boolean dark) {
        return new RippleDrawable(ColorStateList.valueOf(dark ? 0x38ffffff : 0x16000000),
                bg(fill, radius, strokeColor), null);
    }
    TextView text(String value, int sp, int color, boolean bold) {
        TextView out = new TextView(ctx);
        out.setText(value);
        out.setTextSize(sp);
        out.setTextColor(color);
        out.setTypeface(Typeface.create(bold ? "sans-serif-medium" : "sans-serif", Typeface.NORMAL));
        out.setLetterSpacing(bold ? -0.02f : -0.012f);
        out.setIncludeFontPadding(false);
        out.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
        out.setLineSpacing(dp(2), 1f);
        return out;
    }
    /** Large thin figures: times, scores and rates. */
    TextView figure(String value, int sp, int color) {
        TextView out = text(value, sp, color, false);
        out.setTypeface(Typeface.create(sp >= 40 ? "sans-serif-thin" : "sans-serif-light", Typeface.NORMAL));
        out.setLetterSpacing(-0.05f);
        out.setLineSpacing(0, 1f);
        return out;
    }
    /** Small rounded status label. Strong = filled ink, otherwise soft gray. */
    TextView pill(String label, boolean strong) {
        TextView t = text(label, 12, strong ? WHITE : BLACK, false);
        t.setPadding(dp(11), dp(6), dp(11), dp(6));
        t.setBackground(bg(strong ? BLACK : LIGHT, PILL, 0));
        t.setGravity(Gravity.CENTER);
        t.setSingleLine(true);
        return t;
    }
    /** A pill on a dark surface, outlined in translucent white. */
    TextView darkPill(String label) {
        TextView t = text(label, 12, WHITE, false);
        t.setPadding(dp(11), dp(6), dp(11), dp(6));
        t.setBackground(bg(0x00000000, PILL, 0x47ffffff));
        t.setGravity(Gravity.CENTER);
        t.setSingleLine(true);
        return t;
    }
    TextView button(String label, boolean primary, Runnable action) {
        Button b = new Button(ctx);
        b.setAllCaps(false);
        b.setText(label);
        b.setTextSize(15);
        b.setLetterSpacing(-0.015f);
        b.setTextColor(primary ? WHITE : BLACK);
        b.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        b.setIncludeFontPadding(false);
        b.setStateListAnimator(null);
        b.setMinWidth(0);
        b.setMinHeight(dp(50));
        b.setPadding(dp(20), dp(8), dp(20), dp(8));
        b.setBackground(ripple(primary ? BLACK : 0x00000000, PILL, primary ? 0 : OUTLINE, primary));
        b.setOnClickListener(v -> action.run());
        return b;
    }
    LinearLayout card(LinearLayout parent) {
        LinearLayout out = column();
        out.setPadding(dp(18), dp(16), dp(18), dp(16));
        out.setBackground(bg(WHITE, 24, 0));
        parent.addView(out, -1, -2);
        return out;
    }
    void header(LinearLayout p, String title, String sub) {
        TextView h = text(title, 32, BLACK, false);
        h.setLetterSpacing(-0.035f);
        h.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
        h.setPadding(dp(4), 0, dp(4), 0);
        p.addView(h);
        if (sub != null && !sub.isEmpty()) {
            gap(p,8);
            TextView s = text(sub,14,MUTED,false);
            s.setPadding(dp(4), 0, dp(4), 0);
            p.addView(s);
        }
        gap(p,20);
    }
    void section(LinearLayout p,String title) {
        gap(p,22);
        TextView h = text(title,16,BLACK,true);
        h.setPadding(dp(4), 0, dp(4), 0);
        p.addView(h);
        gap(p,10);
    }
    void gap(LinearLayout p,int size) {
        View spacer = new View(ctx);
        spacer.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        p.addView(spacer, p.getOrientation() == LinearLayout.HORIZONTAL ? dp(size) : 1,
                p.getOrientation() == LinearLayout.VERTICAL ? dp(size) : 1);
    }
    void line(LinearLayout p) {
        View rule = new View(ctx);
        rule.setBackgroundColor(LINE);
        p.addView(rule, -1, dp(1));
    }
    TextView icon(String key,int sizeDp,int color) { return new LineIcon(key,sizeDp,color); }

    private final class LineIcon extends TextView {
        final String key;
        final int size;
        final Paint ink = new Paint(Paint.ANTI_ALIAS_FLAG);
        LineIcon(String key,int sizeDp,int color) {
            super(ctx);
            this.key = key;
            size = dp(sizeDp);
            ink.setColor(color);
            ink.setStyle(Paint.Style.STROKE);
            ink.setStrokeWidth(1.7f);
            ink.setStrokeJoin(Paint.Join.ROUND);
            ink.setStrokeCap(Paint.Cap.ROUND);
            setMinimumWidth(size);
            setMinimumHeight(size);
            setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        }
        private void stroke(Canvas c, float... xy) {
            Path path = new Path(); path.moveTo(xy[0],xy[1]);
            for(int i=2;i<xy.length;i+=2) path.lineTo(xy[i],xy[i+1]);
            c.drawPath(path,ink);
        }
        @Override protected void onDraw(Canvas c) {
            int drawn = Math.min(size, Math.min(getWidth(),getHeight()));
            c.save(); c.translate((getWidth()-drawn)/2f,(getHeight()-drawn)/2f);
            c.scale(drawn/24f,drawn/24f);
            switch(key) {
                case "today": stroke(c,3,11,12,3.5f,21,11); stroke(c,5,10,5,20,10,20,10,14,14,14,14,20,19,20,19,10); break;
                case "schedule": c.drawRoundRect(3.5f,5.5f,20.5f,20.5f,2,2,ink); stroke(c,4,10,20,10); stroke(c,8,3,8,7); stroke(c,16,3,16,7); break;
                case "tasks": case "online": case "sheet": c.drawRoundRect(5,4,19,21,2,2,ink); stroke(c,9,9,15,9); stroke(c,9,13,15,13); stroke(c,9,17,13,17); break;
                case "report": stroke(c,4,4,4,20,21,20); stroke(c,8,16,8,12); stroke(c,13,16,13,6); stroke(c,18,16,18,9); break;
                case "clinic": c.drawRoundRect(3,4,21,17,3,3,ink); stroke(c,7,17,7,21,12,17); stroke(c,8,10,16,10); stroke(c,12,7,12,13); break;
                case "user": c.drawCircle(12,8,3.5f,ink); c.drawArc(4,13,20,25,190,160,false,ink); break;
                case "clock": c.drawCircle(12,12,8.5f,ink); stroke(c,12,7,12,12,15.5f,14); break;
                case "pin": c.drawArc(5,3,19,17,155,230,false,ink); stroke(c,5.6f,13,12,21,18.4f,13); c.drawCircle(12,9,2,ink); break;
                case "book": stroke(c,3,5,8,5,12,7,16,5,21,5,21,18,16,18,12,20,8,18,3,18,3,5); stroke(c,12,7,12,20); break;
                case "pencil": case "edit": stroke(c,4,20,6,14,16,4,20,8,10,18,4,20); stroke(c,14,6,18,10); break;
                case "back": stroke(c,15,5,8,12,15,19); break;
                case "plus": stroke(c,5,12,19,12); stroke(c,12,5,12,19); break;
                case "close": stroke(c,6,6,18,18); stroke(c,6,18,18,6); break;
                case "check": stroke(c,4,12,9,17,20,6); break;
                case "ask": c.drawArc(3.5f,3.5f,20.5f,20.5f,120,330,false,ink); stroke(c,6.6f,18.4f,4,20.5f,8.6f,19.8f);
                    c.drawArc(9.6f,6.8f,14.4f,11.6f,180,250,false,ink); stroke(c,12.8f,11.4f,12,12.4f,12,13.6f); c.drawPoint(12,16.4f,ink); break;
                case "next": case "chevron": default: stroke(c,9,5,16,12,9,19);
            }
            c.restore();
        }
    }
}
