package kr.chaenglish.student;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** 카메라 앱이 답안지 사진을 써 넣을 임시 파일 하나만 내어 준다. 외부에 공개하지 않고 요청할 때만 권한을 준다. */
public final class PhotoProvider extends ContentProvider {
    static final String AUTHORITY = "kr.chaenglish.student.photo";

    static File directory(Context context) {
        File dir = new File(context.getCacheDir(), "answer-sheets");
        dir.mkdirs();
        return dir;
    }
    /** Drops shots older than an hour, then names a new file for the next shot. */
    static synchronized Uri next(Context context) {
        File[] old = directory(context).listFiles();
        if (old != null) for (File file : old) if (System.currentTimeMillis() - file.lastModified() > 3600000L) file.delete();
        long name = Math.max(System.currentTimeMillis(), last + 1);
        last = name;
        return new Uri.Builder().scheme("content").authority(AUTHORITY).appendPath("sheet-" + name + ".jpg").build();
    }
    private static long last;
    /** Copies one scanned page into this provider's folder. */
    static Uri copy(Context context, Uri source) throws IOException {
        Uri target = next(context);
        try (InputStream in = context.getContentResolver().openInputStream(source); OutputStream out = new FileOutputStream(file(context, target))) {
            if (in == null) throw new FileNotFoundException();
            byte[] buffer = new byte[65536];
            for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
        }
        return target;
    }
    static File file(Context context, Uri uri) {
        String name = uri.getLastPathSegment();
        return name != null && name.matches("sheet-\\d+\\.jpg") ? new File(directory(context), name) : null;
    }
    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { return "image/jpeg"; }
    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        File file = file(getContext(), uri);
        if (file == null) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.parseMode(mode));
    }
    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String order) {
        File file = file(getContext(), uri);
        String[] columns = projection != null ? projection : new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor cursor = new MatrixCursor(columns);
        if (file == null) return cursor;
        MatrixCursor.RowBuilder row = cursor.newRow();
        for (String column : columns) row.add(OpenableColumns.DISPLAY_NAME.equals(column) ? file.getName() : OpenableColumns.SIZE.equals(column) ? (Object) file.length() : null);
        return cursor;
    }
    @Override public Uri insert(Uri uri, ContentValues values) { return null; }
    @Override public int delete(Uri uri, String selection, String[] args) { return 0; }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] args) { return 0; }
}
