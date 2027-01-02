package kr.chaenglish.student;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

/** 가입 초대 링크(classnote://join/토큰)를 받아 화면 없이 MainActivity로 넘긴다. */
public final class JoinActivity extends Activity {
    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        Uri link = getIntent().getData();
        Intent next = new Intent(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (link != null && link.getLastPathSegment() != null) next.putExtra("join", link.getLastPathSegment());
        startActivity(next);
        finish();
    }
}
