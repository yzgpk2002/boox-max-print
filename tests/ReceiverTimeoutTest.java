package net.booxmax.print;

public class ReceiverTimeoutTest {
    private static void check(boolean condition){if(!condition)throw new AssertionError();}
    public static void main(String[] args){
        ReceiverTimeout idle=new ReceiverTimeout(0);
        idle.configure(ReceiverTimeout.IDLE,1);
        check(idle.begin(55000));
        check(idle.nextCheck(61000)>0);
        idle.finish(65000,true);
        check(idle.nextCheck(70000)==55000);
        check(idle.begin(120000));
        idle.finish(121000,false);
        check(idle.nextCheck(125000)==0);
        check(!idle.begin(125001));

        ReceiverTimeout fixed=new ReceiverTimeout(0);
        fixed.configure(ReceiverTimeout.FIXED,1);
        check(fixed.begin(59000));
        check(!fixed.begin(60000));
        check(fixed.nextCheck(60001)>0);
        fixed.finish(62000,true);
        check(fixed.nextCheck(62001)==0);

        ReceiverTimeout never=new ReceiverTimeout(0);
        never.configure(ReceiverTimeout.NEVER,1);
        check(never.nextCheck(86400000)==Long.MAX_VALUE);
        System.out.println("PASS receiver idle / fixed / never / active transfer");
    }
}
