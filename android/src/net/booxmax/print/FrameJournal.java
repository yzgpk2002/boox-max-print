package net.booxmax.print;

import android.content.*;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.*;
import android.util.Log;
import org.json.JSONObject;
import java.io.*;

/** Metadata only. Files live on internal storage, independent of the PDF volume. */
final class FrameJournal {
    private final Context context;
    private final File directory;
    private final HandlerThread monitor=new HandlerThread("BOOX Wi-Fi diagnostics");
    private Handler handler;
    private boolean firstFrame=true;
    private long lastError=-60000;
    private volatile JSONObject lastWifi=new JSONObject();

    FrameJournal(Context context){
        this.context=context;
        directory=new File(context.getFilesDir(),"image-diagnostics");
    }
    private JSONObject sampleWifi() throws Exception {
        ConnectivityManager cm=(ConnectivityManager)context.getSystemService(Context.CONNECTIVITY_SERVICE);
        NetworkInfo network=cm.getNetworkInfo(ConnectivityManager.TYPE_WIFI);
        WifiManager wm=(WifiManager)context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        WifiInfo info=wm.getConnectionInfo();
        boolean connected=network!=null && network.isConnected();
        JSONObject wifi=new JSONObject().put("sampledAtMs",System.currentTimeMillis())
            .put("enabled",wm.isWifiEnabled()).put("state",network==null?"UNKNOWN":network.getState().name());
        if(connected && info!=null)wifi.put("ssid",PrintReceiverService.wifiName(context)).put("rssiDbm",info.getRssi());
        return wifi;
    }
    private void network(String event){
        try{
            lastWifi=sampleWifi();
            write("network",event,new JSONObject().put("wifi",lastWifi));
        }catch(Exception e){warn(e);}
    }
    private final BroadcastReceiver changes=new BroadcastReceiver(){
        public void onReceive(Context c,Intent intent){network("wifi-change");}
    };
    private final Runnable heartbeat=new Runnable(){
        public void run(){network("heartbeat");handler.postDelayed(this,30000);}
    };
    void start(){
        monitor.start();handler=new Handler(monitor.getLooper());
        handler.post(new Runnable(){public void run(){network("service-start");}});
        IntentFilter filter=new IntentFilter(WifiManager.NETWORK_STATE_CHANGED_ACTION);
        filter.addAction(WifiManager.WIFI_STATE_CHANGED_ACTION);
        context.registerReceiver(changes,filter,null,handler);
        handler.postDelayed(heartbeat,30000);
    }
    void stop(){
        context.unregisterReceiver(changes);
        handler.removeCallbacksAndMessages(null);
        handler.post(new Runnable(){public void run(){network("service-stop");}});
        monitor.quitSafely();
    }
    void frame(String event,String session,long sequence,String sha,int bytes,String error){
        try{
            JSONObject row=new JSONObject().put("session",session).put("sequence",sequence)
                .put("sha256",sha).put("bytes",bytes).put("wifi",lastWifi);
            if(error!=null)row.put("reason",error);
            write("frames",event,row);
        }catch(Exception e){warn(e);}
    }
    private synchronized void warn(Exception e){
        long now=SystemClock.elapsedRealtime();
        if(now-lastError>=60000){lastError=now;Log.w("BooxMaxPrint","Cannot record image diagnostics",e);}
    }
    private synchronized void write(String stream,String event,JSONObject row)throws Exception{
        if(!directory.isDirectory()&&!directory.mkdirs())throw new IOException("Cannot create diagnostic directory");
        File current=new File(directory,stream+".jsonl");
        if("frames".equals(stream)&&firstFrame){
            if(current.length()>0 && !current.renameTo(new File(directory,"frames.previous-service.jsonl")))
                throw new IOException("Cannot retain previous service frames");
            firstFrame=false;
        }
        if(current.length()>=512*1024 && !current.renameTo(new File(directory,current.getName()+".1")))
            throw new IOException("Cannot rotate diagnostic file");
        row.put("atMs",System.currentTimeMillis()).put("uptimeMs",SystemClock.elapsedRealtime()).put("event",event);
        FileOutputStream out=new FileOutputStream(current,true);
        try{out.write((row.toString()+"\n").getBytes("UTF-8"));out.getFD().sync();}finally{out.close();}
    }
}
