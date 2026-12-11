// Ponte JNI: a pagina (WebView) chama o jogo pelas mesmas funcoes web_* da versao para navegador.
#include <jni.h>
#include <string>

extern "C" {
int web_pagina();
void web_comando(int cmd, int a, int b, float x, float y);
const char *web_times();
const char *web_info();
int web_evento();
int web_jogando();
int web_quadros();
int web_passos();
double web_tempo(int i);
void web_escala3d(float e);
void web_simples3d(float s);
void web_tecla(int codigo, int apertada);
}

#define PONTE(tipo, nome) extern "C" JNIEXPORT tipo JNICALL Java_br_com_angatubaon_futebol_Ponte_##nome

static jstring texto(JNIEnv *env, const char *s) { return env->NewStringUTF(s ? s : ""); }

PONTE(jint, pagina)(JNIEnv *, jclass) { return web_pagina(); }
PONTE(void, comando)(JNIEnv *, jclass, jint c, jint a, jint b, jfloat x, jfloat y) { web_comando(c, a, b, x, y); }
PONTE(jstring, times)(JNIEnv *env, jclass) { return texto(env, web_times()); }
PONTE(jstring, info)(JNIEnv *env, jclass) { return texto(env, web_info()); }
PONTE(jint, evento)(JNIEnv *, jclass) { return web_evento(); }
PONTE(jint, jogando)(JNIEnv *, jclass) { return web_jogando(); }
PONTE(jint, quadros)(JNIEnv *, jclass) { return web_quadros(); }
PONTE(jint, passos)(JNIEnv *, jclass) { return web_passos(); }
PONTE(jdouble, tempo)(JNIEnv *, jclass, jint i) { return web_tempo(i); }
PONTE(void, escala3d)(JNIEnv *, jclass, jfloat e) { web_escala3d(e); }
PONTE(void, simples3d)(JNIEnv *, jclass, jfloat s) { web_simples3d(s); }
PONTE(void, tecla)(JNIEnv *, jclass, jint c, jint v) { web_tecla(c, v); }
