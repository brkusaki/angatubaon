// Ponte JNI: a pagina (WebView) chama o jogo pelas mesmas funcoes web_* da versao para navegador.
#include <jni.h>
#include <string>

extern "C" {
int web_pagina();
void web_comando(int cmd, int a, int b, float x, float y);
const char *web_times();
const char *web_info();
const char *web_hud();
int web_evento();
int web_jogando();
int web_defesa();
int web_quadros();
int web_passos();
double web_tempo(int i);
void web_escala3d(float e);
void web_simples3d(float s);
void web_tecla(int codigo, int apertada);
void web_eixo(float x, float y);
}

#define PONTE(tipo, nome) extern "C" JNIEXPORT tipo JNICALL Java_br_com_angatubaon_futebol_Ponte_##nome

static jstring texto(JNIEnv *env, const char *s) { return env->NewStringUTF(s ? s : ""); }

PONTE(jint, pagina)(JNIEnv *, jclass) { return web_pagina(); }
PONTE(void, comando)(JNIEnv *, jclass, jint c, jint a, jint b, jfloat x, jfloat y) { web_comando(c, a, b, x, y); }
PONTE(jstring, times)(JNIEnv *env, jclass) { return texto(env, web_times()); }
PONTE(jstring, info)(JNIEnv *env, jclass) { return texto(env, web_info()); }
PONTE(jstring, hud)(JNIEnv *env, jclass) { return texto(env, web_hud()); }
PONTE(jint, evento)(JNIEnv *, jclass) { return web_evento(); }
PONTE(jint, jogando)(JNIEnv *, jclass) { return web_jogando(); }
PONTE(jint, defesa)(JNIEnv *, jclass) { return web_defesa(); }
PONTE(jint, quadros)(JNIEnv *, jclass) { return web_quadros(); }
PONTE(jint, passos)(JNIEnv *, jclass) { return web_passos(); }
PONTE(jdouble, tempo)(JNIEnv *, jclass, jint i) { return web_tempo(i); }
PONTE(void, escala3d)(JNIEnv *, jclass, jfloat e) { web_escala3d(e); }
PONTE(void, simples3d)(JNIEnv *, jclass, jfloat s) { web_simples3d(s); }
PONTE(void, tecla)(JNIEnv *, jclass, jint c, jint v) { web_tecla(c, v); }
PONTE(void, eixo)(JNIEnv *, jclass, jfloat x, jfloat y) { web_eixo(x, y); }

// ---- Diagnostico: se o jogo cair, grava o motivo em crash.txt e a saida do motor em log.txt (a Activity mostra na proxima abertura) ----
#include <dlfcn.h>
#include <fcntl.h>
#include <signal.h>
#include <stdio.h>
#include <stdint.h>
#include <string.h>
#include <unistd.h>
#include <unwind.h>

static char caminhoCrash[600];

struct Pilha { void *pcs[48]; int n; };
static _Unwind_Reason_Code coletaPilha(struct _Unwind_Context *c, void *a) {
  Pilha *p = (Pilha *)a;
  uintptr_t pc = _Unwind_GetIP(c);
  if (pc && p->n < 48) p->pcs[p->n++] = (void *)pc;
  return _URC_NO_REASON;
}

static void tratadorSinal(int sig, siginfo_t *si, void *) {
  int fd = open(caminhoCrash, O_WRONLY | O_CREAT | O_TRUNC, 0644);
  if (fd >= 0) {
    dprintf(fd, "sinal %d codigo %d endereco %p\n", sig, si->si_code, si->si_addr);
    Pilha p; p.n = 0;
    _Unwind_Backtrace(coletaPilha, &p);
    for (int i = 0; i < p.n; i++) {
      Dl_info d;
      if (dladdr(p.pcs[i], &d) && d.dli_fname)
        dprintf(fd, "#%d %s+0x%lx %s\n", i, strrchr(d.dli_fname, '/') ? strrchr(d.dli_fname, '/') + 1 : d.dli_fname,
                (unsigned long)((uintptr_t)p.pcs[i] - (uintptr_t)d.dli_fbase), d.dli_sname ? d.dli_sname : "");
      else dprintf(fd, "#%d %p\n", i, p.pcs[i]);
    }
    close(fd);
  }
  signal(sig, SIG_DFL);
  raise(sig);
}

PONTE(void, iniciaLog)(JNIEnv *env, jclass, jstring dir) {
  const char *d = env->GetStringUTFChars(dir, nullptr);
  char ant[600], atual[600];
  snprintf(caminhoCrash, sizeof caminhoCrash, "%s/crash.txt", d);
  snprintf(ant, sizeof ant, "%s/log_anterior.txt", d);
  snprintf(atual, sizeof atual, "%s/log.txt", d);
  rename(atual, ant);
  freopen(atual, "w", stdout);
  dup2(fileno(stdout), 2);
  setvbuf(stdout, nullptr, _IOLBF, 0);
  env->ReleaseStringUTFChars(dir, d);
  struct sigaction sa; memset(&sa, 0, sizeof sa);
  sa.sa_sigaction = tratadorSinal; sa.sa_flags = SA_SIGINFO;
  int sinais[] = {SIGSEGV, SIGABRT, SIGBUS, SIGFPE, SIGILL};
  for (int s : sinais) sigaction(s, &sa, nullptr);
  printf("log iniciado\n");
}
