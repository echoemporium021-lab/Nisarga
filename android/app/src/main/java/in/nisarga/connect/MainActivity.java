package in.nisarga.connect;

import android.app.*;
import android.content.*;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.nfc.*;
import android.nfc.tech.Ndef;
import android.os.Bundle;
import android.view.*;
import android.widget.*;
import com.google.zxing.*;
import com.google.zxing.common.BitMatrix;
import java.util.concurrent.atomic.AtomicBoolean;

public class MainActivity extends Activity {
    static final String SITE="https://nisarga-rho.vercel.app";
    final AtomicBoolean armed=new AtomicBoolean();
    LinearLayout body;
    ImageView qr;
    TextView status;
    EditText link;
    String saved="";
    NfcAdapter nfc;
    int dp(int x){ return Math.round(getResources().getDisplayMetrics().density*x); }
    TextView label(String text,int size,int color){
        TextView v=new TextView(this); v.setText(text); v.setTextSize(size);
        v.setTextColor(color); v.setPadding(0,dp(10),0,dp(6));body.addView(v);return v;
    }
    void action(String title,boolean primary,View.OnClickListener handler){
        Button button=new Button(this);button.setText(title);button.setAllCaps(false);
        button.setTextColor(primary?0xff10291d:0xffeff7ea);button.setTextSize(16);
        GradientDrawable bg=new GradientDrawable();bg.setCornerRadius(dp(15));
        bg.setColor(primary?0xffbcefa0:0xff20382c);button.setBackground(bg);
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,dp(54));p.topMargin=dp(9);
        body.addView(button,p);button.setOnClickListener(handler);
    }
    void open(String path){
        try{ Intent i=new Intent(Intent.ACTION_VIEW,Uri.parse(SITE+path));
            Bundle opts=new Bundle();opts.putBinder("android.support.customtabs.extra.SESSION",null);
            i.putExtras(opts);i.putExtra("android.support.customtabs.extra.TOOLBAR_COLOR",0xff10291d);startActivity(i);
        }catch(ActivityNotFoundException e){ status.setText("Install a browser to open Nisarga."); }
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        nfc=NfcAdapter.getDefaultAdapter(this);
        ScrollView scroll=new ScrollView(this);scroll.setBackgroundColor(0xff0b1711);
        body=new LinearLayout(this);body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(22),dp(24),dp(22),dp(36));scroll.addView(body);
        scroll.setOnApplyWindowInsetsListener((v,w)->{v.setPadding(0,w.getSystemWindowInsetTop(),0,w.getSystemWindowInsetBottom());return w;});
        setContentView(scroll);
        label("N I S A R G A    /    CONNECT",13,0xffbcefa0);
        label("My digital card",31,Color.WHITE).setTypeface(Typeface.DEFAULT_BOLD);
        qr=new ImageView(this);qr.setContentDescription("QR code for your saved profile");
        body.addView(qr,new LinearLayout.LayoutParams(-1,dp(235)));qr.setVisibility(View.GONE);
        status=label("",15,0xffc8dace);status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        action("Share my card",true,v->{if(hasCard())startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,saved),"Share Nisarga"));});
        action("Write an NFC tag",false,v->startWrite());
        action("Sign in or create account",false,v->open("/login"));
        action("Edit identity and copy link",false,v->open("/identity"));
        action("My connections",false,v->open("/contacts"));
        action("Read a tag in Chrome",false,v->open("/nfc"));
        label("Set up your card",20,Color.WHITE);
        label("Publish your identity, tap Copy link, then paste the public link here. Update it when switching accounts. Only this link is stored on the phone.",14,0xffc8dace);
        link=new EditText(this);link.setHint("https://nisarga-rho.vercel.app/p/…");link.setSingleLine(true);
        link.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_URI);
        body.addView(link);
        action("Save link and show QR",true,v->{showCard(link.getText().toString().trim());scroll.smoothScrollTo(0,0);});
        action("Remove card from this phone",false,v->{stopWrite();saved="";getPreferences(0).edit().clear().apply();link.setText("");qr.setImageDrawable(null);qr.setVisibility(View.GONE);status.setText("Card removed from this phone.");});
        String prior=getPreferences(0).getString("card","");if(!prior.isEmpty())showCard(prior);else hasCard();
    }
    boolean hasCard(){if(saved.isEmpty()){status.setText("Save a published profile link below to enable sharing.");return false;}return true;}
    void showCard(String url){
        if(!url.startsWith(SITE+"/p/")||!url.substring(SITE.length()+3).matches("[a-zA-Z0-9_-]{1,200}")){
            link.setError("Paste the public Nisarga profile link.");return;}
        try{
            BitMatrix matrix=new MultiFormatWriter().encode(url,BarcodeFormat.QR_CODE,640,640);
            Bitmap bmp=Bitmap.createBitmap(640,640,Bitmap.Config.RGB_565);
            int[] pixels=new int[640*640];for(int i=0;i<pixels.length;i++)pixels[i]=matrix.get(i%640,i/640)?Color.BLACK:Color.WHITE;
            bmp.setPixels(pixels,0,640,0,0,640,640);
            stopWrite();saved=url;getPreferences(0).edit().putString("card",url).apply();link.setText(url);
            qr.setImageBitmap(bmp);qr.setVisibility(View.VISIBLE);status.setText(url);
        }catch(Exception e){status.setText("Could not create this QR card.");}
    }
    void startWrite(){
        if(!hasCard())return;
        if(nfc==null||!nfc.isEnabled()){status.setText("NFC is unavailable or switched off.");return;}
        final String current=saved;
        new AlertDialog.Builder(this).setTitle("Replace NFC tag content?").setMessage(current+"\nOnly use a writable NDEF tag you own.")
        .setNegativeButton("Cancel",null).setPositiveButton("Continue",(d,w)->{
            AlertDialog waiting=new AlertDialog.Builder(this).setMessage("Hold the tag against the back of your phone.").setNegativeButton("Cancel",null).show();
            waiting.setOnDismissListener(x->stopWrite());armed.set(true);
            nfc.enableReaderMode(this,tag->{
                if(!armed.compareAndSet(true,false))return;
                String result="Use a writable, formatted NDEF tag.";
                try(Ndef device=Ndef.get(tag)){
                    NdefMessage msg=new NdefMessage(NdefRecord.createUri(current));
                    if(device!=null){device.connect();
                        if(device.isWritable()&&device.getMaxSize()>=msg.getByteArrayLength()){
                            device.writeNdefMessage(msg);
                            result=msg.equals(device.getNdefMessage())?"Tag written and verified.":"Read-back failed. Check the tag.";
                        }}
                }catch(Exception e){result="Tag lost or write failed. Check it before retrying.";}
                final String feedback=result;runOnUiThread(()->{if(!isDestroyed()){waiting.dismiss();status.setText(feedback);}});
            },NfcAdapter.FLAG_READER_NFC_A|NfcAdapter.FLAG_READER_NFC_B|NfcAdapter.FLAG_READER_NFC_F|NfcAdapter.FLAG_READER_NFC_V,null);
        }).show();
    }
    void stopWrite(){armed.set(false);if(nfc!=null&&nfc.isEnabled())nfc.disableReaderMode(this);}
    @Override protected void onPause(){stopWrite();super.onPause();}
}
