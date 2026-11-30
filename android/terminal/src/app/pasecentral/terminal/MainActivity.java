package app.pasecentral.terminal;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.os.Vibrator;
import android.graphics.Color;
import android.graphics.Typeface;
import android.text.Editable;
import android.text.TextWatcher;
import android.text.InputType;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.*;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;

/** Native scanner terminal. No WebView, privileged keys, offline acceptance, or persisted password. */
public final class MainActivity extends Activity {
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final CookieManager cookies = new CookieManager(null, CookiePolicy.ACCEPT_ORIGINAL_SERVER);
    private final ArrayList<Button> controls = new ArrayList<>();
    private LinearLayout body;
    private TextView status, context, result;
    private EditText scanner, reference;
    private CheckBox verified;
    private Spinner payment;
    private Button cashButton;
    private JSONObject state;
    private boolean busy = false, access = false, changing = false;
    private String pendingQr = "", pendingKey = "", pendingMode = "";
    private Runnable debounce;
    private static final int GREEN = Color.rgb(17,105,82), RED = Color.rgb(155,30,35);
    interface Reply { void done(JSONObject data, String error, long ms); }

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        CookieHandler.setDefault(cookies);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        login();
    }
    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
    private void screen(String title) {
        controls.clear(); scanner = null; reference = null; verified = null; payment = null; cashButton = null;
        ScrollView scroll = new ScrollView(this);
        body = new LinearLayout(this); body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(18),dp(18),dp(18),dp(20)); body.setBackgroundColor(Color.rgb(242,247,245));
        scroll.addView(body); setContentView(scroll);
        TextView brand = text("PASE CENTRAL", 15); brand.setTextColor(GREEN); brand.setTypeface(null,Typeface.BOLD);
        text(title,26).setTypeface(null,Typeface.BOLD);
        text(BuildConfig.ENVIRONMENT + " · " + BuildConfig.BASE_URL,11);
        status = text("",14);
    }
    private TextView text(String value, int size) {
        TextView v = new TextView(this); v.setText(value); v.setTextSize(size); v.setTextColor(Color.rgb(18,47,41));
        v.setPadding(0,dp(7),0,dp(7)); body.addView(v); return v;
    }
    private EditText field(String label, int type) {
        text(label,14); EditText e = new EditText(this); e.setSingleLine(true); e.setInputType(type);
        e.setTextSize(18); body.addView(e,new LinearLayout.LayoutParams(-1,dp(52))); return e;
    }
    private Button button(String title, Runnable action) {
        Button b = new Button(this); b.setText(title); b.setAllCaps(false); b.setTextSize(17);
        b.setTextColor(Color.WHITE); b.setBackgroundTintList(android.content.res.ColorStateList.valueOf(GREEN));
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1,dp(56)); p.setMargins(0,dp(10),0,0);
        body.addView(b,p); controls.add(b); b.setOnClickListener(v -> action.run()); return b;
    }
    private void setBusy(boolean value) {
        busy = value;
        for(Button b:controls)b.setEnabled(!value);
        if(scanner!=null)scanner.setEnabled(!value);
        if(payment!=null)payment.setEnabled(!value);
        if(reference!=null)reference.setEnabled(!value);
        if(verified!=null)verified.setEnabled(!value);
        status.setText(value ? "Procesando… espera el resultado" : "");
    }
    private void request(String path, JSONObject json, Reply reply) {
        long start = SystemClock.elapsedRealtime();
        setBusy(true);
        worker.execute(() -> {
            JSONObject response = null; String error = null;
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection)new URL(BuildConfig.BASE_URL + path).openConnection();
                connection.setConnectTimeout(6000); connection.setReadTimeout(12000);
                connection.setInstanceFollowRedirects(false);
                connection.setRequestProperty("Accept","application/json");
                connection.setRequestProperty("Origin",BuildConfig.BASE_URL);
                if(json!=null){
                    connection.setRequestMethod("POST"); connection.setDoOutput(true);
                    connection.setRequestProperty("Content-Type","application/json");
                    byte[] bytes=json.toString().getBytes(StandardCharsets.UTF_8);
                    connection.setFixedLengthStreamingMode(bytes.length);
                    try(OutputStream out=connection.getOutputStream()){out.write(bytes);}
                }
                int code=connection.getResponseCode();
                InputStream stream=code>=200&&code<300 ? connection.getInputStream() : connection.getErrorStream();
                ByteArrayOutputStream buffer=new ByteArrayOutputStream();
                if(stream!=null)try(InputStream in=stream){byte[] chunk=new byte[4096];int n;while((n=in.read(chunk))!=-1){buffer.write(chunk,0,n);if(buffer.size()>8*1024*1024)throw new IOException();}}
                response=new JSONObject(new String(buffer.toByteArray(),StandardCharsets.UTF_8));
                if(code<200||code>=300)error=response.optString("error","No se pudo completar la operación");
            } catch(Exception ex) { error="Sin respuesta del servidor. No confirmes venta ni ingreso; revisa la conexión y reintenta."; }
            finally { if(connection!=null)connection.disconnect(); }
            final JSONObject data=response; final String failure=error;
            ui.post(() -> {setBusy(false);reply.done(data,failure,SystemClock.elapsedRealtime()-start);});
        });
    }
    private JSONObject json(Object... values) {
        JSONObject j=new JSONObject();
        try{for(int i=0;i<values.length;i+=2)j.put((String)values[i],values[i+1]);}catch(JSONException e){throw new IllegalArgumentException(e);}
        return j;
    }
    private void login() {
        screen("Inicia sesión");
        text("Usa tu cuenta de Pase Central. Los permisos se verifican en el servidor.",15);
        EditText email=field("Correo",InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        EditText password=field("Contraseña",InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
        button("Entrar",()->{
            String mail=email.getText().toString().trim(), pass=password.getText().toString();
            if(mail.isEmpty()||pass.isEmpty()){status.setText("Escribe correo y contraseña");return;}
            request("/api/auth",json("action","login","email",mail,"password",pass),(r,e,ms)->{
                password.setText("");
                if(e!=null){status.setText(e);return;}
                loadState();
            });
        });
        text("La contraseña y la sesión no se guardan en disco. Al cerrar completamente la app tendrás que entrar de nuevo.",12);
    }
    private void loadState() {
        request("/api/state",null,(r,e,ms)->{
            if(e!=null){status.setText(e);return;}
            if(r==null||r.isNull("actor")){status.setText("No se recibió una sesión válida. Vuelve a entrar.");return;}
            state=r;menu();
        });
    }
    private boolean allowed(String kind) {
        JSONArray a=state.optJSONObject("permissions").optJSONArray(kind);return a!=null&&a.length()>0;
    }
    private void menu() {
        screen("Tu puesto de operación");
        text(state.optJSONObject("actor").optString("name","Operador"),19);
        if(allowed("sell"))button("Taquilla · vender preimpresas",()->terminal(false));
        if(allowed("access"))button("Entrada · validar QR",()->terminal(true));
        if(!allowed("sell")&&!allowed("access"))text("Tu cuenta no tiene permisos de taquilla ni acceso. Solicita una asignación al administrador.",17);
        button("Cerrar sesión",()->request("/api/auth",json("action","logout"),(r,e,ms)->{cookies.getCookieStore().removeAll();state=null;login();}));
    }
    private void terminal(boolean entrance) {
        access=entrance;pendingQr="";pendingKey="";pendingMode="";
        screen(entrance?"Entrada · leer QR":"Taquilla · preimpresas");
        button("Cambiar de puesto",this::menu);
        if(!entrance){
            text("Recibe el pago y escanea: la boleta se vende y activa a su precio impreso. No registra ingreso.",15);
            payment=new Spinner(this);
            payment.setAdapter(new ArrayAdapter<String>(this,android.R.layout.simple_spinner_dropdown_item,new String[]{"Efectivo recibido","Transferencia verificada"}));
            body.addView(payment);
            reference=field("Referencia de transferencia (si aplica)",InputType.TYPE_CLASS_TEXT);
            final View referenceLabel = body.getChildAt(body.getChildCount()-2);
            verified=new CheckBox(this);verified.setText("Verifiqué el importe en la cuenta del comercio");body.addView(verified);
            payment.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener(){
                public void onItemSelected(AdapterView<?> p,View v,int position,long id){reference.setVisibility(position==1?View.VISIBLE:View.GONE);referenceLabel.setVisibility(position==1?View.VISIBLE:View.GONE);verified.setVisibility(position==1?View.VISIBLE:View.GONE);if(cashButton!=null)cashButton.setVisibility(position==0&&!hasOpenCash(null)?View.VISIBLE:View.GONE);}
                public void onNothingSelected(AdapterView<?> p){}
            });
            cashButton=button("Abrir caja del evento",this::cashDialog);
            cashButton.setVisibility(hasOpenCash(null)?View.GONE:View.VISIBLE);
            if(hasOpenCash(null))text("Tienes caja abierta. Escanea directamente para vender.",14);
        }else text("Cada QR admite un solo ingreso. Sin conexión nunca se autoriza acceso.",15);
        scanner=field(entrance?"Escanea la entrada":"Escanea para vender y activar",InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        scanner.setShowSoftInputOnFocus(false);
        scanner.setOnKeyListener((v,key,event)->{
            if(key==KeyEvent.KEYCODE_ENTER&&event.getAction()==KeyEvent.ACTION_UP){scan();return true;}return false;
        });
        scanner.setOnEditorActionListener((v,action,event)->{scan();return true;});
        scanner.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int c,int f){}
            public void onTextChanged(CharSequence s,int a,int before,int count){
                if(changing||busy)return;
                if(debounce!=null)ui.removeCallbacks(debounce);
                // Complete server tokens have exactly 32 random bytes in base64url plus pc:.
                if(s.toString().trim().matches("pc:[A-Za-z0-9_-]{43}")){debounce=()->scan();ui.postDelayed(debounce,120);}
            }
            public void afterTextChanged(Editable e){}
        });
        button("Reintentar lectura",this::scan);
        result=text("Listo para escanear",23);result.setGravity(Gravity.CENTER);result.setPadding(dp(12),dp(20),dp(12),dp(20));
        context=text("",14);scanner.requestFocus();
    }
    private void scan() {
        if(busy||scanner==null)return;
        if(debounce!=null)ui.removeCallbacks(debounce);
        String qr=scanner.getText().toString().trim();if(qr.isEmpty())return;
        boolean bank=!access&&payment.getSelectedItemPosition()==1;
        if(bank&&(reference.getText().toString().trim().isEmpty()||!verified.isChecked())){
            outcome(false,"Prepara y verifica esta transferencia antes de escanear", "");return;
        }
        String mode=access?"access":"sale";
        if(!pendingQr.equals(qr)||!pendingMode.equals(mode)){pendingQr=qr;pendingMode=mode;pendingKey=UUID.randomUUID().toString();}
        JSONObject command=access?json("action","scan_auto","credential",qr,"request_id",pendingKey,"device_id","PaseCentral-Android","gate_label","Entrada"):
            json("action","preprint_activate","credential",qr,"idempotency_key",pendingKey,"method",bank?"transfer":"cash","verified",bank,"reference",bank?reference.getText().toString().trim():"");
        request("/api/commands",command,(r,e,ms)->{
            if(e!=null){outcome(false,e,"Reintentar conserva la solicitud · "+ms+" ms");if(!access&&cashButton!=null&&e.toLowerCase(Locale.ROOT).contains("caja"))cashButton.setVisibility(View.VISIBLE);scanner.requestFocus();return;}
            boolean good;
            String title,detail;
            if(access){
                String code=r.optString("result");good=code.equals("accepted");title=accessLabel(code);
                detail=r.optString("event_title","")+"\n"+r.optString("visible_number","");
            }else{
                good=r.has("order_id");title=good?"Venta confirmada · boleta activada":"No se confirmó la venta";
                detail=r.optString("visible_number","")+" · $ "+String.format(new Locale("es","CO"),"%,d",r.optLong("unit_price_cop",0));
                if(good&&bank){reference.setText("");verified.setChecked(false);}
            }
            outcome(good,title,detail+"\nRespuesta: "+ms+" ms");
            changing=true;scanner.setText("");changing=false;pendingQr="";pendingKey="";scanner.requestFocus();
        });
    }
    private String accessLabel(String code) {
        switch(code){
            case "accepted":return "INGRESO PERMITIDO";
            case "already_used":return "YA UTILIZADA · no permitir ingreso";
            case "cancelled":return "ANULADA O BLOQUEADA";
            case "not_activated":return "SIN ACTIVAR · vender primero en Taquilla";
            case "outside_admission_window":return "FUERA DEL HORARIO DE ACCESO";
            case "unauthorized":return "SIN PERMISO PARA ESTE EVENTO";
            case "pending_transfer":return "TRANSFERENCIA DE ENTRADA PENDIENTE";
            case "wrong_event":return "EVENTO INCORRECTO";
            default:return "QR NO VÁLIDO · no permitir ingreso";
        }
    }
    private void outcome(boolean ok,String message,String detail) {
        result.setBackgroundColor(ok?GREEN:RED);result.setTextColor(Color.WHITE);result.setText(message);
        context.setText(detail);
        Vibrator vibrator=(Vibrator)getSystemService(VIBRATOR_SERVICE);
        if(vibrator!=null&&vibrator.hasVibrator())vibrator.vibrate(ok?60:180);
    }
    private void cashDialog() {
        JSONArray events=state.optJSONArray("events"), allowed=state.optJSONObject("permissions").optJSONArray("sell");
        ArrayList<String> ids=new ArrayList<>(),names=new ArrayList<>();
        for(int i=0;i<events.length();i++){JSONObject e=events.optJSONObject(i);for(int j=0;j<allowed.length();j++)if(e.optString("id").equals(allowed.optString(j))&&!hasOpenCash(e.optString("id"))){ids.add(e.optString("id"));names.add(e.optString("title"));}}
        if(ids.isEmpty()){if(cashButton!=null)cashButton.setVisibility(View.GONE);outcome(true,"Tu caja ya está abierta","");return;}
        LinearLayout fields=new LinearLayout(this);fields.setOrientation(LinearLayout.VERTICAL);fields.setPadding(dp(20),0,dp(20),0);
        Spinner event=new Spinner(this);event.setAdapter(new ArrayAdapter<String>(this,android.R.layout.simple_spinner_dropdown_item,names));fields.addView(event);
        EditText cash=new EditText(this);cash.setHint("Fondo inicial en COP (0)");cash.setInputType(InputType.TYPE_CLASS_NUMBER);fields.addView(cash);
        new AlertDialog.Builder(this).setTitle("Abrir caja").setView(fields).setNegativeButton("Cancelar",null).setPositiveButton("Abrir",(d,w)->{
            long amount;try{amount=Long.parseLong(cash.getText().toString().isEmpty()?"0":cash.getText().toString());}catch(NumberFormatException ex){outcome(false,"Importe inválido","");return;}
            request("/api/commands",json("action","cash_open","event_id",ids.get(event.getSelectedItemPosition()),"opening_cash_cop",amount),(r,e,ms)->{
                if(e==null){
                    JSONArray sessions=state.optJSONArray("sessions");
                    sessions.put(json("event_id",ids.get(event.getSelectedItemPosition()),"operator_id",state.optJSONObject("actor").optString("id"),"closed_at",JSONObject.NULL));
                    if(cashButton!=null)cashButton.setVisibility(View.GONE);
                }
                outcome(e==null,e==null?"Caja abierta. Ya puedes escanear":e,"");scanner.requestFocus();
            });
        }).show();
    }
    private boolean hasOpenCash(String eventId) {
        JSONArray sessions=state.optJSONArray("sessions");String actor=state.optJSONObject("actor").optString("id");
        for(int i=0;i<sessions.length();i++){JSONObject s=sessions.optJSONObject(i);if(actor.equals(s.optString("operator_id"))&&s.isNull("closed_at")&&(eventId==null||eventId.equals(s.optString("event_id"))))return true;}
        return false;
    }
    @Override public void onBackPressed(){if(!busy){if(state!=null)menu();else super.onBackPressed();}}
    @Override public void onDestroy(){super.onDestroy();ui.removeCallbacksAndMessages(null);worker.shutdownNow();}
}
