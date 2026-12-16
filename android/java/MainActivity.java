package com.sirbigsad.scriptwright;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.pm.PackageManager;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import java.util.Locale;
import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.util.Base64;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.database.Cursor;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;

/**
 * Scriptwright's thin Android shell: a WebView that serves the app from its own assets, and a small bridge ("Native")
 * for saving scripts as files in the app's own folder, the phone's file picker, sharing, buzzes and the system bars.
 * Nothing here touches the network.
 */
public class MainActivity extends Activity {
    static final String ORIGIN = "https://scriptwright.local";
    static final int SAVE_FILE = 41, OPEN_FILE = 42;
    static final String OUTGOING = "outgoing.txt";

    private WebView web;
    private boolean ready, resumed;
    private final ArrayList<String> later = new ArrayList<>();
    /** What a shortcut asked the app to open ("capture"), until the page takes it. */
    private volatile String opened;
    /** Text on its way to a file the writer picked, and text read from one, until the page takes it. */
    private volatile byte[] outgoing;
    private volatile String incoming, incomingName;
    private int bg = 0xFFFAF7F0;
    private final ArrayList<Long> rebuilds = new ArrayList<>();
    static final int ASK_MIC = 51;
    /** The table read: the phone's own text-to-speech, its on-device voices only. */
    private TextToSpeech tts;
    private volatile boolean ttsReady;
    /** Voice typing: the phone's speech recognition, asked to stay on the phone. */
    private SpeechRecognizer rec;
    private volatile boolean listening;
    private String listenLang = "en-US";

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (b == null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) take(getIntent());
        makeWeb();
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void makeWeb() {
        ready = false;
        web = new WebView(this);
        web.setBackgroundColor(bg);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "Native");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (u.toString().startsWith(ORIGIN)) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return serve(r.getUrl()); }

            @Override public void onPageFinished(WebView v, String url) {
                if (v != web) return;
                ready = true;
                for (String call : later) tell(call);
                later.clear();
            }

            /** The phone closed the page (for memory, or it crashed): build a new one, which opens the last saved script. */
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                if (v == web) { web = null; ready = false; }
                try { ViewGroup p = (ViewGroup) v.getParent(); if (p != null) p.removeView(v); } catch (Throwable ignored) { }
                try { v.destroy(); } catch (Throwable ignored) { }
                long now = System.currentTimeMillis();
                rebuilds.removeIf(t -> now - t > 60000);
                if (rebuilds.size() < 3) { rebuilds.add(now); makeWeb(); } else finish();
                return true;
            }
        });
        web.loadUrl(ORIGIN + "/index.html");
    }

    private WebResourceResponse serve(Uri u) {
        if (!u.toString().startsWith(ORIGIN)) return null;
        String path = u.getPath() == null ? "/" : u.getPath();
        try {
            String name = path.equals("/") ? "index.html" : path.substring(1);
            if (name.contains("..")) throw new IllegalArgumentException("bad path");
            InputStream in = getAssets().open(name);
            String mime = name.endsWith(".js") ? "text/javascript" : name.endsWith(".css") ? "text/css"
                    : name.endsWith(".html") ? "text/html" : name.endsWith(".ttf") ? "font/ttf" : "application/octet-stream";
            return new WebResourceResponse(mime, "utf-8", in);
        } catch (Exception e) {
            WebResourceResponse res = new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
            res.setStatusCodeAndReasonPhrase(404, "Not found");
            return res;
        }
    }

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        take(i);
        if (ready && web != null) web.evaluateJavascript("window.SW&&SW.APP&&SW.APP.opened&&SW.APP.opened()", null);
    }

    private void take(Intent i) {
        if (i == null) return;
        String o = i.getStringExtra("open");
        if (o != null) opened = o;
        // A Fountain file opened from another app ("Open with Scriptwright").
        if (Intent.ACTION_VIEW.equals(i.getAction()) && i.getData() != null) readIn(i.getData());
    }

    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        if (web == null) makeWeb();
        else if (ready) web.evaluateJavascript("window.SW&&SW.APP&&SW.APP.opened&&SW.APP.opened()", null);
    }

    @Override protected void onPause() {
        super.onPause();
        resumed = false;
        if (web != null) web.evaluateJavascript("window.SW&&SW.APP&&SW.APP.leaving&&SW.APP.leaving()", null);
    }

    @Override public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript("window.SW&&SW.back?SW.back():'false'", v -> {
            if (!"\"true\"".equals(v) && !"true".equals(v)) moveTaskToBack(true);
        });
    }

    @Override protected void onActivityResult(int code, int res, Intent data) {
        super.onActivityResult(code, res, data);
        if (code != SAVE_FILE && code != OPEN_FILE) return;
        final Uri u = res == RESULT_OK && data != null ? data.getData() : null;
        if (code == SAVE_FILE) {
            final byte[] kept = outgoing;
            outgoing = null;
            final File cache = new File(getCacheDir(), OUTGOING);
            if (u == null) { cache.delete(); tell("fileDone('cancel')"); return; }
            new Thread(() -> {
                byte[] s = kept != null ? kept : readBytes(cache);
                cache.delete();
                boolean ok = false;
                if (s != null) {
                    try (OutputStream out = getContentResolver().openOutputStream(u, "wt")) {
                        if (out != null) { out.write(s); out.flush(); ok = true; }
                    } catch (Throwable ignored) { }
                }
                if (!ok) try { DocumentsContract.deleteDocument(getContentResolver(), u); } catch (Throwable ignored) { }
                final boolean done = ok;
                runOnUiThread(() -> tell(done ? "fileDone('saved')" : "fileDone('fail')"));
            }).start();
        } else {
            if (u == null) { tell("fileDone('cancel')"); return; }
            readIn(u);
        }
    }

    private void readIn(final Uri u) {
        new Thread(() -> {
            String s = null, nm = "";
            try (InputStream in = getContentResolver().openInputStream(u); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                if (in != null) {
                    byte[] buf = new byte[65536];
                    int n, total = 0;
                    while ((n = in.read(buf)) > 0) { total += n; if (total > 32 * 1024 * 1024) throw new IllegalStateException("too big"); out.write(buf, 0, n); }
                    s = new String(out.toByteArray(), StandardCharsets.UTF_8);
                }
            } catch (Throwable ignored) { s = null; }
            try (Cursor c = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                if (c != null && c.moveToFirst()) nm = c.getString(0);
            } catch (Throwable ignored) { }
            final boolean got = s != null && !s.trim().isEmpty();
            incoming = got ? s : null;
            incomingName = nm == null ? "" : nm;
            runOnUiThread(() -> tell(got ? "fileIn()" : "fileDone('fail')"));
        }).start();
    }

    /** Run a line of the page's JavaScript (on the main thread). */
    private void js(String code) { runOnUiThread(() -> { if (web != null && ready) web.evaluateJavascript(code, null); }); }

    private void ttsInit() {
        if (tts != null) return;
        tts = new TextToSpeech(this, status -> {
            ttsReady = status == TextToSpeech.SUCCESS;
            if (!ttsReady) return;
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { }
                @Override public void onDone(String id) { js("window.SW&&SW.READ&&SW.READ.done(" + JSONObject.quote(id) + ")"); }
                @Override @Deprecated public void onError(String id) { onDone(id); }
                @Override public void onError(String id, int code) { onDone(id); }
            });
        });
    }
    /** On-device voices only: a network voice would send the script away. */
    private ArrayList<Voice> localVoices() {
        ArrayList<Voice> out = new ArrayList<>();
        if (!ttsReady || tts == null) return out;
        try {
            for (Voice v : tts.getVoices()) if (!v.isNetworkConnectionRequired() && (v.getFeatures() == null || !v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED))) out.add(v);
        } catch (Exception ignored) { }
        out.sort((a, b) -> a.getName().compareTo(b.getName()));
        return out;
    }

    private void startListening() {
        stopRec();
        if (!listening) return;
        rec = SpeechRecognizer.createSpeechRecognizer(this);
        rec.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle p) { }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onRmsChanged(float v) { }
            @Override public void onBufferReceived(byte[] b) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onEvent(int t, Bundle p) { }
            @Override public void onPartialResults(Bundle b) {
                ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (r != null && !r.isEmpty()) js("window.SW&&SW.VOICE&&SW.VOICE.partial(" + JSONObject.quote(r.get(0)) + ")");
            }
            @Override public void onResults(Bundle b) {
                ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (r != null && !r.isEmpty()) js("window.SW&&SW.VOICE&&SW.VOICE.final(" + JSONObject.quote(r.get(0)) + ")");
                // Keep listening until the writer stops it.
                if (listening) startListening(); else stopRec();
            }
            @Override public void onError(int e) {
                if (listening && (e == SpeechRecognizer.ERROR_NO_MATCH || e == SpeechRecognizer.ERROR_SPEECH_TIMEOUT)) { startListening(); return; }
                listening = false;
                stopRec();
                String m = e == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ? "The microphone is not allowed." : e == SpeechRecognizer.ERROR_NETWORK || e == SpeechRecognizer.ERROR_NETWORK_TIMEOUT
                        ? "The phone's speech recognition wanted the internet. Install its offline speech pack to use it here." : "Listening stopped.";
                js("window.SW&&SW.VOICE&&SW.VOICE.err(" + JSONObject.quote(m) + ")");
            }
        });
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, listenLang);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        try { rec.startListening(i); } catch (Exception ex) { listening = false; js("window.SW&&SW.VOICE&&SW.VOICE.err('The phone could not start listening.')"); }
    }
    private void stopRec() {
        if (rec == null) return;
        try { rec.cancel(); rec.destroy(); } catch (Exception ignored) { }
        rec = null;
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        super.onRequestPermissionsResult(code, perms, res);
        if (code == ASK_MIC) js("window.SW&&SW.VOICE&&SW.VOICE.perm(" + (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED) + ")");
    }

    @Override protected void onDestroy() {
        listening = false;
        stopRec();
        if (tts != null) { try { tts.stop(); tts.shutdown(); } catch (Exception ignored) { } tts = null; ttsReady = false; }
        super.onDestroy();
    }

    /** Tell the page something, once it has loaded. */
    private void tell(String call) {
        if (!ready || web == null) { later.add(call); return; }
        String f = call.substring(0, call.indexOf('('));
        web.evaluateJavascript("window.SW&&SW.APP&&SW.APP." + f + "&&SW.APP." + call, null);
    }

    // ---------- files in the app's own folder ----------
    private File dataFile(String name) {
        if (name == null || !name.matches("[a-z0-9-]{1,64}")) return null;
        File d = new File(getFilesDir(), "data");
        if (!d.exists()) d.mkdirs();
        return new File(d, name + ".json");
    }

    /** Write through a temporary file; the old file becomes the backup. */
    private static boolean write(File cur, File bak, String text) {
        try {
            File tmp = new File(cur.getParentFile(), cur.getName() + ".tmp");
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write(text.getBytes(StandardCharsets.UTF_8));
                out.getFD().sync();
            }
            if (bak != null && cur.exists()) { bak.delete(); cur.renameTo(bak); }
            if (!tmp.renameTo(cur)) {
                cur.delete();
                if (!tmp.renameTo(cur)) throw new IllegalStateException("could not replace the file");
            }
            return true;
        } catch (Throwable e) { return false; }
    }

    private static byte[] readBytes(File f) {
        if (f == null || !f.exists()) return null;
        try (FileInputStream in = new FileInputStream(f); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return out.toByteArray();
        } catch (Throwable e) { return null; }
    }

    private static boolean writeBytes(File f, byte[] b) {
        try (FileOutputStream out = new FileOutputStream(f)) { out.write(b); out.getFD().sync(); return true; } catch (Throwable e) { return false; }
    }

    private static String readOk(File f) {
        if (f == null || !f.exists()) return null;
        try (FileInputStream in = new FileInputStream(f); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            String s = new String(out.toByteArray(), StandardCharsets.UTF_8);
            return s.isEmpty() ? null : s;
        } catch (Throwable e) { return null; }
    }

    private void pick(String name, String mime, byte[] bytes) {
            outgoing = bytes;
            File cache = new File(getCacheDir(), OUTGOING);
            if (bytes == null || !writeBytes(cache, bytes)) cache.delete();
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType(mime == null || mime.isEmpty() ? "text/plain" : mime);
                    i.putExtra(Intent.EXTRA_TITLE, name);
                    startActivityForResult(i, SAVE_FILE);
                } catch (Exception e) { outgoing = null; new File(getCacheDir(), OUTGOING).delete(); tell("fileDone('none')"); }
            });
    }

    class Bridge {
        /** Saves text under a name (a-z, 0-9, "-"). The last version is kept as a backup. Answers "ok" or "fail". */
        @JavascriptInterface public synchronized String put(String name, String text) {
            File f = dataFile(name);
            if (f == null || text == null) return "fail";
            return write(f, new File(f.getParentFile(), name + ".bak"), text) ? "ok" : "fail";
        }

        /** The text saved under a name, or the backup if the newest can't be read, or "". */
        @JavascriptInterface public synchronized String get(String name) {
            File f = dataFile(name);
            if (f == null) return "";
            String s = readOk(f);
            if (s == null) s = readOk(new File(f.getParentFile(), name + ".bak"));
            return s == null ? "" : s;
        }

        @JavascriptInterface public synchronized void del(String name) {
            File f = dataFile(name);
            if (f == null) return;
            f.delete();
            new File(f.getParentFile(), name + ".bak").delete();
        }

        @JavascriptInterface public synchronized String list() {
            File d = new File(getFilesDir(), "data");
            JSONArray a = new JSONArray();
            String[] names = d.list();
            if (names != null) for (String n : names) if (n.endsWith(".json")) a.put(n.substring(0, n.length() - 5));
            return a.toString();
        }

        /** Save text to a file the writer picks with the phone's own picker. Answers through SW.APP.fileDone. */
        @JavascriptInterface public void saveFile(String name, String mime, String text) {
            pick(name, mime, text == null ? null : text.getBytes(StandardCharsets.UTF_8));
        }

        /** The same for a binary file (a PDF), sent as base64. */
        @JavascriptInterface public void saveFileB64(String name, String mime, String b64) {
            byte[] b = null;
            try { b = Base64.decode(b64, Base64.DEFAULT); } catch (Throwable ignored) { }
            if (b == null) { tell("fileDone('fail')"); return; }
            pick(name, mime, b);
        }

        /** Shares a file (a PDF or a script file) through the share sheet: written to cache/share/, read-only to the app picked. */
        @JavascriptInterface public String shareFile(String name, String mime, String b64) {
            try {
                if (name == null || !name.matches("[A-Za-z0-9 ._()-]{1,100}") || name.startsWith(".")) return "fail";
                byte[] b = Base64.decode(b64, Base64.DEFAULT);
                File d = new File(getCacheDir(), ShareProvider.DIR);
                if (!d.exists()) d.mkdirs();
                File[] old = d.listFiles();
                if (old != null) for (File f : old) f.delete();
                File out = new File(d, name);
                if (!writeBytes(out, b)) return "fail";
                final Uri u = ShareProvider.uri(name);
                runOnUiThread(() -> {
                    try {
                        Intent i = new Intent(Intent.ACTION_SEND);
                        i.setType(mime);
                        i.putExtra(Intent.EXTRA_STREAM, u);
                        i.putExtra(Intent.EXTRA_SUBJECT, name);
                        i.setClipData(ClipData.newRawUri("", u));
                        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(Intent.createChooser(i, "Share"));
                    } catch (Exception ignored) { }
                });
                return "ok";
            } catch (Throwable e) { return "fail"; }
        }

        /** Pick a file to read. Answers through SW.APP.fileIn, which then calls takeFile and takeFileName. */
        @JavascriptInterface public void openFile() {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("*/*");
                    startActivityForResult(i, OPEN_FILE);
                } catch (Exception e) { tell("fileDone('none')"); }
            });
        }

        @JavascriptInterface public String takeFile() { String s = incoming; incoming = null; return s == null ? "" : s; }
        @JavascriptInterface public String takeFileName() { String s = incomingName; incomingName = null; return s == null ? "" : s; }
        @JavascriptInterface public String takeOpen() { String o = opened; opened = null; return o == null ? "" : o; }

        @JavascriptInterface public void share(String text) {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_SEND);
                    i.setType("text/plain");
                    i.putExtra(Intent.EXTRA_TEXT, text);
                    startActivity(Intent.createChooser(i, "Share"));
                } catch (Exception ignored) { }
            });
        }

        @JavascriptInterface public void haptic(String kind) { runOnUiThread(() -> vibrate(kind)); }

        /** The on-device voices as JSON: [{ id, name, lang }]. The first call starts the speech engine. */
        @JavascriptInterface public String voices() {
            if (tts == null) { runOnUiThread(MainActivity.this::ttsInit); return "[]"; }
            JSONArray a = new JSONArray();
            try {
                int k = 0;
                for (Voice v : localVoices()) {
                    JSONObject o = new JSONObject();
                    Locale l = v.getLocale();
                    o.put("id", v.getName());
                    o.put("name", l.getDisplayLanguage() + (l.getCountry().isEmpty() ? "" : " (" + l.getDisplayCountry() + ")") + " " + (++k));
                    o.put("lang", l.toLanguageTag());
                    a.put(o);
                }
            } catch (Exception ignored) { }
            return a.toString();
        }
        /** Says a line; answers "ok", or "no" when the engine is not ready (the page then times the line itself). */
        @JavascriptInterface public String speak(String text, String voice, String pitch, String rate, String id) {
            if (tts == null) { runOnUiThread(MainActivity.this::ttsInit); return "no"; }
            if (!ttsReady) return "no";
            try {
                for (Voice v : localVoices()) if (v.getName().equals(voice)) { tts.setVoice(v); break; }
                tts.setPitch(Float.parseFloat(pitch));
                tts.setSpeechRate(Float.parseFloat(rate));
                int r = tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, id);
                return r == TextToSpeech.SUCCESS ? "ok" : "no";
            } catch (Exception e) { return "no"; }
        }
        @JavascriptInterface public void hush() { if (tts != null) try { tts.stop(); } catch (Exception ignored) { } }

        @JavascriptInterface public String micAllowed() {
            return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED ? "yes" : "no";
        }
        @JavascriptInterface public void askMic() { runOnUiThread(() -> requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, ASK_MIC)); }
        /** Starts listening; answers "ok", or "none" when the phone has no speech recognition. */
        @JavascriptInterface public String listen(String lang) {
            if (!SpeechRecognizer.isRecognitionAvailable(MainActivity.this)) return "none";
            listenLang = lang == null || lang.isEmpty() ? "en-US" : lang;
            listening = true;
            runOnUiThread(MainActivity.this::startListening);
            return "ok";
        }
        @JavascriptInterface public void stopListen() {
            listening = false;
            runOnUiThread(() -> { stopRec(); js("window.SW&&SW.VOICE&&SW.VOICE.end()"); });
        }

        /** Match the status and navigation bars to the theme; light is "1" for dark icons on a light page. */
        @JavascriptInterface public void bars(String hex, String light) {
            runOnUiThread(() -> {
                try {
                    int c = Color.parseColor(hex);
                    bg = c;
                    getWindow().setStatusBarColor(c);
                    getWindow().setNavigationBarColor(c);
                    if (web != null) web.setBackgroundColor(c);
                    boolean l = "1".equals(light);
                    if (Build.VERSION.SDK_INT >= 30) {
                        WindowInsetsController w = getWindow().getInsetsController();
                        if (w != null) {
                            int m = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                            w.setSystemBarsAppearance(l ? m : 0, m);
                        }
                    } else {
                        View d = getWindow().getDecorView();
                        int f = d.getSystemUiVisibility();
                        int m = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                        d.setSystemUiVisibility(l ? (f | m) : (f & ~m));
                    }
                } catch (Exception ignored) { }
            });
        }
    }

    private void vibrate(String kind) {
        if (web == null) return;
        final int sdk = Build.VERSION.SDK_INT;
        int c;
        switch (kind == null ? "tick" : kind) {
            case "seg": c = sdk >= 34 ? HapticFeedbackConstants.SEGMENT_FREQUENT_TICK : HapticFeedbackConstants.CLOCK_TICK; break;
            case "confirm": c = sdk >= 30 ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.LONG_PRESS; break;
            case "lift": c = sdk >= 30 ? HapticFeedbackConstants.GESTURE_START : HapticFeedbackConstants.CLOCK_TICK; break;
            case "heavy": c = HapticFeedbackConstants.LONG_PRESS; break;
            default: c = HapticFeedbackConstants.KEYBOARD_TAP; break;
        }
        web.performHapticFeedback(c);
    }
}
