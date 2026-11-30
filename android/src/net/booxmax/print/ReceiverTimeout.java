package net.booxmax.print;

/** Monotonic milliseconds supplied by the caller. Health and discovery never enter this timer. */
final class ReceiverTimeout {
    static final int IDLE=0, FIXED=1, NEVER=2, DEFAULT_MINUTES=15;
    static final int[] MINUTES={1,5,15,30,60,120};
    private final long started;
    private long lastActivity, duration;
    private int mode, transfers;
    private boolean stopped;

    ReceiverTimeout(long now){started=lastActivity=now;}
    synchronized void configure(int mode,int minutes){
        this.mode=mode;
        duration=minutes*60000L;
    }
    private long remaining(long now){
        return mode==NEVER?Long.MAX_VALUE:(mode==FIXED?started:lastActivity)+duration-now;
    }
    synchronized boolean begin(long now){
        if(stopped || (remaining(now)<=0 && (mode==FIXED || transfers==0)))return false;
        transfers++;
        return true;
    }
    synchronized void finish(long now,boolean success){
        if(success)lastActivity=now;
        transfers--;
    }
    synchronized long nextCheck(long now){
        long delay=remaining(now);
        if(delay>0)return delay;
        if(transfers>0)return 1000;
        stopped=true;
        return 0;
    }
}
