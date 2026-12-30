package io.github.v33.dashboard;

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

/** The one place the camera app may write to: a single private file, lent to it for each picture. */
public final class Picture extends ContentProvider {
  static final Uri URI = Uri.parse("content://io.github.v33.dashboard.picture/picture.jpg");
  static File file(Context c) { return new File(c.getFilesDir(), "picture.jpg"); }
  @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
    if (!URI.equals(u)) throw new FileNotFoundException(); return ParcelFileDescriptor.open(file(getContext()), ParcelFileDescriptor.parseMode(mode));
  }
  @Override public String getType(Uri u) { return "image/jpeg"; }
  @Override public Cursor query(Uri u, String[] want, String a, String[] b, String c) {
    MatrixCursor m = new MatrixCursor(new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE }); m.addRow(new Object[] { "picture.jpg", file(getContext()).length() }); return m;
  }
  @Override public boolean onCreate() { return true; }
  @Override public Uri insert(Uri u, ContentValues v) { return null; }
  @Override public int delete(Uri u, String a, String[] b) { return 0; }
  @Override public int update(Uri u, ContentValues v, String a, String[] b) { return 0; }
}
