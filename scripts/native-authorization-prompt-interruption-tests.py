"""Exercise both installed Android prompt gates with a deterministic host UI queue."""
import subprocess
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
pkg = 'org.memphiszoo.custodial.vault'
source = root/'mobile/plugins/custodial-native-vault/android/src/main/java'/Path(*pkg.split('.'))
fixtures = {
    'android/content/DialogInterface.java': """
package android.content;
public interface DialogInterface {
    interface OnClickListener {void onClick(DialogInterface d,int which);}
    interface OnDismissListener {void onDismiss(DialogInterface d);}
}
""",
    'android/app/Activity.java': """
package android.app;
import java.util.concurrent.*;
public class Activity {
    public final BlockingQueue<Runnable> queue=new LinkedBlockingQueue<>();
    public boolean isFinishing(){return false;}
    public boolean isDestroyed(){return false;}
    public void runOnUiThread(Runnable task){queue.add(task);}
    public Runnable next()throws Exception{
        Runnable task=queue.poll(5,TimeUnit.SECONDS);
        if(task==null)throw new AssertionError("UI action missing");
        return task;
    }
}
""",
    'android/app/AlertDialog.java': """
package android.app;
import android.content.DialogInterface;
public class AlertDialog implements DialogInterface {
    public static AlertDialog shown; public static int visible;
    OnClickListener positive; OnDismissListener dismissed; boolean active;
    public void setOnDismissListener(OnDismissListener cb){dismissed=cb;}
    public void show(){if(++visible!=1)throw new AssertionError("overlap");active=true;shown=this;}
    public void dismiss(){if(active){active=false;visible--;dismissed.onDismiss(this);}}
    public void click(){positive.onClick(this,1);dismiss();}
    public static class Builder {
        AlertDialog d=new AlertDialog();
        public Builder(Activity a){}
        public Builder setTitle(String s){return this;}
        public Builder setMessage(String s){return this;}
        public Builder setNegativeButton(String s,OnClickListener c){return this;}
        public Builder setPositiveButton(String s,OnClickListener c){d.positive=c;return this;}
        public Builder setCancelable(boolean b){return this;}
        public AlertDialog create(){return d;}
    }
}
""",
    'Harness.java': """
package org.memphiszoo.custodial.vault;
import android.app.*;
import java.util.concurrent.*;
public class Harness {
    interface Confirm {boolean run()throws Exception;}
    static void check(boolean ok){if(!ok)throw new AssertionError();}
    static void test(boolean remove,boolean visible)throws Exception{
        Activity a=new Activity(); AlertDialog.shown=null;
        var cg=new AndroidCancellationAuthorizationGate(()->a);
        var rg=new AndroidRemovalAuthorizationGate(()->a);
        Confirm confirm=remove?()->rg.confirm("operation","device"):()->cg.confirm("operation","device");
        var stranded=new FutureTask<Boolean>(confirm::run);
        Thread worker=new Thread(stranded);worker.start();Runnable show=a.next();
        if(visible)show.run();
        worker.interrupt();worker.join(5000);
        try{stranded.get(5,TimeUnit.SECONDS);throw new AssertionError("original authorized");}
        catch(ExecutionException e){check(e.getCause() instanceof VaultFailure);check(((VaultFailure)e.getCause()).code.endsWith("_interrupted"));}
        Runnable retire=a.next();
        if(!visible){show.run();check(AlertDialog.shown==null);}
        else{check(AlertDialog.visible==1);AlertDialog.shown.click();}
        retire.run();check(AlertDialog.visible==0);
        var next=new FutureTask<Boolean>(confirm::run);new Thread(next).start();a.next().run();
        check(AlertDialog.visible==1);AlertDialog.shown.click();check(next.get(5,TimeUnit.SECONDS));a.next().run();
        check(AlertDialog.visible==0);System.out.println("PASS "+(remove?"removal":"cancellation")+" interrupted "+(visible?"after":"before")+" display");
    }
    public static void main(String[] x)throws Exception{
        for(boolean remove:new boolean[]{false,true})for(boolean visible:new boolean[]{false,true})test(remove,visible);
    }
}
"""
}
with tempfile.TemporaryDirectory() as tmp:
    folder=Path(tmp)
    for name,body in fixtures.items():
        path=folder/name
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_text(body)
    sources=[source/(n+'.java') for n in ('AndroidCancellationAuthorizationGate','AndroidRemovalAuthorizationGate',
        'CancellationAuthorizationGate','RemovalAuthorizationGate','VaultFailure')]
    subprocess.run(['javac','-d',tmp,*map(str,sources),*map(str,folder.rglob('*.java'))],check=True)
    subprocess.run(['java','-cp',tmp,pkg+'.Harness'],check=True)
