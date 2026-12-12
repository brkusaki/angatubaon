package br.com.angatubaon.futebol;

import android.webkit.JavascriptInterface;

/** Liga a pagina (WebView) ao jogo nativo: cada metodo corresponde a uma funcao web_* do motor. */
public class Ponte {
    static native void iniciaLog(String dir);
    static native int pagina();
    static native void comando(int c, int a, int b, float x, float y);
    static native String times();
    static native String info();
    static native String hud();
    static native int evento();
    static native int jogando();
    static native int quadros();
    static native int defesa();
    static native int passos();
    static native double tempo(int i);
    static native void escala3d(float e);
    static native void simples3d(float s);
    static native void tecla(int c, int v);
    static native void eixo(float x, float y);

    // Estado do controle Bluetooth (lido pela Activity): botoes no layout padrao, eixos do direcional/analogico.
    static volatile int botoes = 0;
    static volatile float eixoX = 0, eixoY = 0;

    private final FutebolActivity tela;
    Ponte(FutebolActivity tela) { this.tela = tela; }
    static volatile int margemDireita = 0;
    static volatile String medidas = "";

    @JavascriptInterface public int margem_() { return margemDireita; }
    @JavascriptInterface public String medidas_() { return medidas; }
    @JavascriptInterface public int nitidez_() { return tela.nitidez(); }
    @JavascriptInterface public void aplicaNitidez_(int n) { tela.runOnUiThread(() -> tela.aplicaNitidez(n)); }

    @JavascriptInterface public int pagina_() { return pagina(); }
    @JavascriptInterface public void comando_(int c, int a, int b, float x, float y) { comando(c, a, b, x, y); }
    @JavascriptInterface public String times_() { return times(); }
    @JavascriptInterface public String info_() { return info(); }
    @JavascriptInterface public String hud_() { return hud(); }
    @JavascriptInterface public int evento_() { return evento(); }
    @JavascriptInterface public int jogando_() { return jogando(); }
    @JavascriptInterface public int defesa_() { return defesa(); }
    @JavascriptInterface public int quadros_() { return quadros(); }
    @JavascriptInterface public int passos_() { return passos(); }
    @JavascriptInterface public double tempo_(int i) { return tempo(i); }
    @JavascriptInterface public void escala3d_(float e) { escala3d(e); }
    @JavascriptInterface public void simples3d_(float s) { simples3d(s); }
    @JavascriptInterface public void tecla_(int c, int v) { tecla(c, v); }
    @JavascriptInterface public void eixo_(float x, float y) { eixo(x, y); }
    /** "botoes,x,y": botoes e uma mascara (bit i = botao i do layout padrao do Gamepad API). */
    @JavascriptInterface public String controle_() { return botoes + "," + eixoX + "," + eixoY; }
}
