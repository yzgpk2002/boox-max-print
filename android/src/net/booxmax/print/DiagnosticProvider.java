package net.booxmax.print;

import android.content.*;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.util.Base64;
import java.io.*;
import java.util.Arrays;

/** The KitKat "content query" shell command can read this DUMP-protected provider. */
public final class DiagnosticProvider extends ContentProvider {
    private static final String[] NAMES={"network.jsonl.1","network.jsonl","frames.jsonl.1","frames.previous-service.jsonl","frames.jsonl"};
    @Override public boolean onCreate(){return true;}
    @Override public Cursor query(Uri uri,String[] projection,String selection,String[] arguments,String order){
        String name=uri.getLastPathSegment();
        if(uri.getPathSegments().size()!=1 || !Arrays.asList(NAMES).contains(name))throw new IllegalArgumentException("Unknown journal");
        File directory=new File(getContext().getFilesDir(),"image-diagnostics");
        MatrixCursor rows=new MatrixCursor(new String[]{"part","data"});
        File file=new File(directory,name);
        if(file.isFile()){
            try{
                RandomAccessFile input=new RandomAccessFile(file,"r");
                try{
                    long remaining=input.length();int part=0;
                    while(remaining>0){
                        byte[] block=new byte[(int)Math.min(12288,remaining)];
                        input.readFully(block);remaining-=block.length;
                        rows.addRow(new Object[]{part++,Base64.encodeToString(block,Base64.NO_WRAP)});
                    }
                }finally{input.close();}
            }catch(IOException e){throw new IllegalStateException("Cannot read journal",e);}
        }
        rows.addRow(new Object[]{-1,"END"});
        return rows;
    }
    @Override public String getType(Uri uri){return "vnd.android.cursor.dir/vnd.boox.diagnostic";}
    @Override public Uri insert(Uri uri,ContentValues v){throw new UnsupportedOperationException();}
    @Override public int update(Uri uri,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
    @Override public int delete(Uri uri,String s,String[] a){throw new UnsupportedOperationException();}
}
