package br.com.angatubaon.futebol;

import android.annotation.SuppressLint;
import android.content.SharedPreferences;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.os.Bundle;
import android.util.DisplayMetrics;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.MimeTypeMap;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.libsdl.app.SDLActivity;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/** Tela do jogo: o motor desenha na superficie do SDL e a pagina HTML (menus, botoes de toque) fica por cima. */
public class FutebolActivity extends SDLActivity {
    private static final String ORIGEM = "https://app.local/";
    private WebView web;

    @Override
    protected void onCreate(Bundle b) {
        if (android.os.Build.VERSION.SDK_INT >= 28) { // fica fora da area da camera frontal (neste caso o aparelho pinta de preto por cima)
            android.view.WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_NEVER;
            getWindow().setAttributes(lp);
        }
        System.loadLibrary("SDL2");
        System.loadLibrary("main");
        String relatorio = leRelatorio();
        Ponte.iniciaLog(getFilesDir().getAbsolutePath());
        try { preparaDados(); } catch (Exception e) { android.util.Log.e("Futebol", "dados", e); }
        try { ajustaConfig(new File(getFilesDir(), "football.config")); } catch (Exception e) { android.util.Log.e("Futebol", "config", e); }
        // antes de o jogo iniciar (o 3D le esses valores uma vez so, ao criar a tela)
        Ponte.escala3d(ESCALA[nitidez()]);
        Ponte.simples3d(1);
        super.onCreate(b);
        int[] r = resolucao();
        if (mSurface != null) {
            // o SDL poe a superficie com tamanho "do conteudo"; com o buffer fixo ela encolheria: forca a tela toda
            mSurface.setLayoutParams(new android.widget.RelativeLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            mSurface.getHolder().setFixedSize(r[0], r[1]);
        }
        criaWebView();
        if (relatorio != null) mostraRelatorio(relatorio);
    }

    // Copia os dados do jogo do APK para a pasta interna (so na primeira vez de cada versao) e ajusta o football.config.
    private void preparaDados() throws Exception {
        File dir = getFilesDir(); // o SDL abre arquivos relativos a esta pasta, entao os dados ficam direto nela
        SharedPreferences sp = getSharedPreferences("futebol", MODE_PRIVATE);
        int versao = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
        if (sp.getInt("dados", -1) != versao || !new File(dir, "football.config").exists()) {
            // ajustes da pessoa (câmera, som, botões...) sobrevivem à atualização
            File cfg = new File(dir, "football.config");
            String velho = cfg.exists() ? new String(java.nio.file.Files.readAllBytes(cfg.toPath()), StandardCharsets.UTF_8) : null;
            // apaga so o que veio do zip (pastas e arquivos de nivel superior), preservando logs
            try (ZipInputStream zip = new ZipInputStream(getAssets().open("game.zip"))) {
                for (ZipEntry e; (e = zip.getNextEntry()) != null; ) {
                    String topo = e.getName().split("/")[0];
                    apaga(new File(dir, topo));
                }
            }
            try (ZipInputStream zip = new ZipInputStream(getAssets().open("game.zip"))) {
                byte[] buf = new byte[1 << 16];
                for (ZipEntry e; (e = zip.getNextEntry()) != null; ) {
                    File f = new File(dir, e.getName());
                    if (e.isDirectory()) { f.mkdirs(); continue; }
                    f.getParentFile().mkdirs();
                    try (OutputStream o = new FileOutputStream(f)) {
                        for (int n; (n = zip.read(buf)) > 0; ) o.write(buf, 0, n);
                    }
                }
            }
            if (velho != null) mantemAjustes(velho, cfg);
            sp.edit().putInt("dados", versao).apply();
        }
    }

    // Copia para o config novo o que a pessoa mudou no antigo. Ficam de fora os valores que o app define
    // (gameplay_*, resolução), para cada versão poder trocar os padrões.
    private static void mantemAjustes(String velho, File cfg) throws Exception {
        java.util.regex.Pattern p = java.util.regex.Pattern.compile("^\"([^\"]+)\" \"([^\"]*)\"\\s*$", java.util.regex.Pattern.MULTILINE);
        java.util.LinkedHashMap<String, String> m = new java.util.LinkedHashMap<>();
        java.util.regex.Matcher a = p.matcher(new String(java.nio.file.Files.readAllBytes(cfg.toPath()), StandardCharsets.UTF_8));
        while (a.find()) m.put(a.group(1), a.group(2));
        java.util.regex.Matcher v = p.matcher(velho);
        while (v.find()) {
            String k = v.group(1);
            if (k.startsWith("gameplay_") || k.startsWith("context_") || k.startsWith("web_")) continue;
            m.put(k, v.group(2));
        }
        StringBuilder sb = new StringBuilder();
        for (java.util.Map.Entry<String, String> e : m.entrySet()) sb.append('"').append(e.getKey()).append("\" \"").append(e.getValue()).append("\"\n");
        java.nio.file.Files.write(cfg.toPath(), sb.toString().getBytes(StandardCharsets.UTF_8));
    }

    private static void apaga(File f) {
        File[] filhos = f.listFiles();
        if (filhos != null) for (File c : filhos) apaga(c);
        f.delete();
    }

    // Nitidez: 0 = baixa (3D em 360 linhas), 1 = media (540), 2 = alta (720). Sem escolha salva, depende da memoria do aparelho.
    private static final int[] ALTURA = {540, 720, 720};
    private static final float[] ESCALA = {2f / 3, .75f, 1f};

    int nitidez() {
        android.app.ActivityManager.MemoryInfo mi = new android.app.ActivityManager.MemoryInfo();
        ((android.app.ActivityManager) getSystemService(ACTIVITY_SERVICE)).getMemoryInfo(mi);
        int padrao = mi.totalMem > (6L << 30) ? 2 : mi.totalMem > (3L << 30) ? 1 : 0;
        return Math.max(0, Math.min(2, getSharedPreferences("futebol", MODE_PRIVATE).getInt("nitidez", padrao)));
    }

    // A resolucao so vale ao abrir o jogo: salva a escolha e reabre o app.
    void aplicaNitidez(int n) {
        getSharedPreferences("futebol", MODE_PRIVATE).edit().putInt("nitidez", n).commit();
        startActivity(android.content.Intent.makeRestartActivityTask(getComponentName()));
        android.os.Process.killProcess(android.os.Process.myPid());
    }

    // Resolucao da tela do jogo: altura pela nitidez, largura na proporcao da tela real (o hardware amplia para a tela toda).
    private int[] resolucao() {
        DisplayMetrics m = new DisplayMetrics();
        getWindowManager().getDefaultDisplay().getRealMetrics(m);
        double prop = (double) Math.max(m.widthPixels, m.heightPixels) / Math.min(m.widthPixels, m.heightPixels);
        int h = ALTURA[nitidez()];
        return new int[]{(int) (Math.round(h * prop / 8) * 8), h};
    }

    // Mesmos ajustes que a versao web faz: tela na proporcao do celular e jogabilidade estilo FIFA 15.
    private void ajustaConfig(File arq) throws Exception {
        String c = new String(java.nio.file.Files.readAllBytes(arq.toPath()), StandardCharsets.UTF_8);
        int[] r = resolucao();
        c = c.replaceAll("\"context_x\" \"[0-9]+\"", "\"context_x\" \"" + r[0] + "\"").replaceAll("\"context_y\" \"[0-9]+\"", "\"context_y\" \"" + r[1] + "\"");
        String[][] padrao = {{"gameplay_agilityfactor", ".72"}, {"gameplay_accelerationfactor", ".72"}, {"gameplay_shortpass_autodirection", ".7"},
            {"gameplay_shortpass_autopower", ".85"}, {"gameplay_throughpass_autodirection", ".6"}, {"gameplay_throughpass_autopower", ".85"},
            {"gameplay_highpass_autodirection", ".5"}, {"gameplay_highpass_autopower", ".7"}, {"gameplay_shot_autodirection", ".35"},
            {"camera_zoom", ".36"}, {"camera_height", ".3"}};
        StringBuilder sb = new StringBuilder(c);
        for (String[] p : padrao) if (!c.contains("\"" + p[0] + "\"")) sb.append("\n\"").append(p[0]).append("\" \"").append(p[1]).append("\"");
        java.nio.file.Files.write(arq.toPath(), sb.toString().getBytes(StandardCharsets.UTF_8));
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void criaWebView() {
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        web.setFocusable(false);
        web.setFocusableInTouchMode(false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(new Ponte(this), "Ponte");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                String u = r.getUrl().toString();
                if (!u.startsWith(ORIGEM)) return null;
                String caminho = u.substring(ORIGEM.length());
                int q = caminho.indexOf('?'); if (q >= 0) caminho = caminho.substring(0, q);
                try {
                    // "game/..." = arquivos do jogo ja extraidos (escudos dos times)
                    InputStream in = caminho.startsWith("game/") && !caminho.contains("..")
                        ? new java.io.FileInputStream(new File(getFilesDir(), android.net.Uri.decode(caminho.substring(5))))
                        : getAssets().open("futebol/" + android.net.Uri.decode(caminho), AssetManager.ACCESS_STREAMING);
                    String ext = MimeTypeMap.getFileExtensionFromUrl(caminho);
                    String mime = ext.equals("js") ? "text/javascript" : ext.equals("ttf") ? "font/ttf" : MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                    return new WebResourceResponse(mime == null ? "application/octet-stream" : mime, "utf-8", in);
                } catch (Exception e) { return new WebResourceResponse("text/plain", "utf-8", 404, "nao achei", null, null); }
            }
        });
        mLayout.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.addOnLayoutChangeListener((v, a1, a2, a3, a4, a5, a6, a7, a8) -> medeMargens());
        web.loadUrl(ORIGEM + "index.html");
        modoImersivo();
    }

    // Area da direita tomada pela camera ou por barra do sistema: a pagina recua os botoes e mostra a medida em Opcoes.
    private void medeMargens() {
        android.view.WindowInsets in = web.getRootWindowInsets();
        if (in == null) return;
        int barra = in.getSystemWindowInsetRight(), camera = 0;
        if (android.os.Build.VERSION.SDK_INT >= 30) barra = in.getInsets(android.view.WindowInsets.Type.systemBars()).right;
        if (android.os.Build.VERSION.SDK_INT >= 28 && in.getDisplayCutout() != null) camera = in.getDisplayCutout().getSafeInsetRight();
        DisplayMetrics m = new DisplayMetrics();
        getWindowManager().getDefaultDisplay().getRealMetrics(m);
        int[] pos = new int[2];
        web.getLocationOnScreen(pos);
        int fora = Math.max(0, pos[0] + web.getWidth() - m.widthPixels); // pagina passando da tela
        // parte da direita coberta pelo sistema (barra de navegacao escondida que ainda pinta preto, etc.)
        android.graphics.Rect vis = new android.graphics.Rect();
        web.getWindowVisibleDisplayFrame(vis);
        int coberta = Math.max(0, pos[0] + web.getWidth() - vis.right);
        int escondida = 0;
        if (android.os.Build.VERSION.SDK_INT >= 30) escondida = in.getInsetsIgnoringVisibility(android.view.WindowInsets.Type.systemBars()).right;
        Ponte.margemDireita = Math.round(Math.max(Math.max(barra, camera) + fora, Math.max(coberta, escondida)) / m.density);
        Ponte.medidas = "tela " + m.widthPixels + "x" + m.heightPixels + " · pagina " + web.getWidth() + "x" + web.getHeight()
            + " em " + pos[0] + "," + pos[1] + " · barra " + barra + " · camera " + camera
            + " · visivel " + vis.left + "-" + vis.right + " · escondida " + escondida + " · margem " + Ponte.margemDireita + "dp";
    }

    // Se a abertura anterior caiu, mostra o motivo (para tirar print e mandar) por cima do jogo.
    private String leRelatorio() {
        try {
            File crash = new File(getFilesDir(), "crash.txt");
            if (!crash.exists()) return null;
            String r = "QUEDA NA ABERTURA ANTERIOR\n" + new String(java.nio.file.Files.readAllBytes(crash.toPath()), StandardCharsets.UTF_8);
            crash.delete();
            File log = new File(getFilesDir(), "log_anterior.txt");
            if (log.exists()) {
                String[] l = new String(java.nio.file.Files.readAllBytes(log.toPath()), StandardCharsets.UTF_8).split("\n");
                StringBuilder sb = new StringBuilder("\n--- fim do log ---\n");
                for (int i = Math.max(0, l.length - 30); i < l.length; i++) sb.append(l[i], 0, Math.min(l[i].length(), 160)).append('\n');
                r += sb;
            }
            return r;
        } catch (Exception e) { return null; }
    }

    private void mostraRelatorio(String texto) {
        final android.widget.ScrollView sv = new android.widget.ScrollView(this);
        sv.setBackgroundColor(0xEE000000);
        android.widget.TextView t = new android.widget.TextView(this);
        t.setTextColor(Color.WHITE); t.setTextSize(9); t.setPadding(24, 24, 24, 24); t.setText(texto + "\n(toque para fechar)");
        sv.addView(t);
        sv.setOnClickListener(new View.OnClickListener() { @Override public void onClick(View v) { sv.setVisibility(View.GONE); } });
        mLayout.addView(sv, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void modoImersivo() {
        if (android.os.Build.VERSION.SDK_INT >= 30) { // Android 11+: esconde barra de status e de navegacao
            getWindow().setDecorFitsSystemWindows(false);
            android.view.WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                c.hide(android.view.WindowInsets.Type.systemBars());
                c.setSystemBarsBehavior(android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        }
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override public void onWindowFocusChanged(boolean f) {
        super.onWindowFocusChanged(f);
        if (f) { modoImersivo(); web.postDelayed(this::modoImersivo, 600); web.postDelayed(this::medeMargens, 1500); } // o SDL mexe nas barras depois de criar a janela
    }

    // --- Controle Bluetooth: vira o "gamepad" que a pagina le (layout padrao do Gamepad API) ---
    private static int bit(int keyCode) {
        switch (keyCode) {
            case KeyEvent.KEYCODE_BUTTON_A: return 0;
            case KeyEvent.KEYCODE_BUTTON_B: return 1;
            case KeyEvent.KEYCODE_BUTTON_X: return 2;
            case KeyEvent.KEYCODE_BUTTON_Y: return 3;
            case KeyEvent.KEYCODE_BUTTON_L1: return 4;
            case KeyEvent.KEYCODE_BUTTON_R1: return 5;
            case KeyEvent.KEYCODE_BUTTON_L2: return 6;
            case KeyEvent.KEYCODE_BUTTON_R2: return 7;
            case KeyEvent.KEYCODE_BUTTON_SELECT: return 8;
            case KeyEvent.KEYCODE_BUTTON_START: return 9;
            case KeyEvent.KEYCODE_DPAD_UP: return 12;
            case KeyEvent.KEYCODE_DPAD_DOWN: return 13;
            case KeyEvent.KEYCODE_DPAD_LEFT: return 14;
            case KeyEvent.KEYCODE_DPAD_RIGHT: return 15;
        }
        return -1;
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int s = e.getSource();
        // botão voltar do celular: a página decide (volta no menu, pausa na partida); no menu inicial sai do app
        if (e.getKeyCode() == KeyEvent.KEYCODE_BACK && (s & (InputDevice.SOURCE_GAMEPAD | InputDevice.SOURCE_JOYSTICK)) == 0) {
            if (e.getAction() == KeyEvent.ACTION_UP && web != null)
                web.evaluateJavascript("typeof voltarAndroid=='function'?voltarAndroid():1", v -> { if ("1".equals(v)) moveTaskToBack(true); });
            return true;
        }
        if ((s & (InputDevice.SOURCE_GAMEPAD | InputDevice.SOURCE_JOYSTICK | InputDevice.SOURCE_DPAD)) != 0) {
            int b = bit(e.getKeyCode());
            if (b >= 0) {
                if (e.getAction() == KeyEvent.ACTION_DOWN) Ponte.botoes |= (1 << b); else if (e.getAction() == KeyEvent.ACTION_UP) Ponte.botoes &= ~(1 << b);
                return true;
            }
        }
        return super.dispatchKeyEvent(e);
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent e) {
        if ((e.getSource() & InputDevice.SOURCE_JOYSTICK) != 0 && e.getAction() == MotionEvent.ACTION_MOVE) {
            float x = e.getAxisValue(MotionEvent.AXIS_X), y = e.getAxisValue(MotionEvent.AXIS_Y);
            float hx = e.getAxisValue(MotionEvent.AXIS_HAT_X), hy = e.getAxisValue(MotionEvent.AXIS_HAT_Y);
            Ponte.eixoX = Math.abs(hx) > 0.5f ? hx : x;
            Ponte.eixoY = Math.abs(hy) > 0.5f ? hy : y;
            float rt = Math.max(e.getAxisValue(MotionEvent.AXIS_RTRIGGER), e.getAxisValue(MotionEvent.AXIS_GAS));
            float lt = Math.max(e.getAxisValue(MotionEvent.AXIS_LTRIGGER), e.getAxisValue(MotionEvent.AXIS_BRAKE));
            Ponte.botoes = (Ponte.botoes & ~((1 << 6) | (1 << 7))) | (rt > 0.5f ? 1 << 7 : 0) | (lt > 0.5f ? 1 << 6 : 0);
            return true;
        }
        return super.dispatchGenericMotionEvent(e);
    }
}
