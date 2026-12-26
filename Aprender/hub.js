'use strict';

/* ══════════════════════════════════════════════════════════════
   MÓDULO APRENDER — Aprender/hub.js
   Aprendizado de idiomas estilo Duolingo (inglês e espanhol). Carrega
   sob demanda (ver _carregarHubAprender em app.js), disparado no
   primeiro toque na pill "Aprender" — quem não usa o módulo nunca
   baixa este código.

   Escopo: menu de unidades, lista de lições de uma unidade, motor de
   exercícios (múltipla escolha, ouvir, parear, montar frase em
   português e no idioma), revisão das palavras, progresso (XP +
   ofensiva) local e sincronizado no Firestore quando logado.

   Roda no MESMO escopo global do app.js (script clássico, sem
   módulo/IIFE) — os dois se enxergam por identificador direto, sem
   precisar de window.* pra se chamar. Depende de app.js já ter
   rodado antes (_injetarScript, _carregarFirebaseAuthCore, _cliUser)
   e de Aprender/conteudo.js já ter carregado (window.APRENDER_CONTEUDO)
   — ambos são injetados juntos por _carregarHubAprender, nessa ordem.
   O espanhol (Aprender/conteudo-es.js) só é baixado por quem escolhe.

   Convenção: no conteúdo e no motor, o campo "en" de uma palavra ou
   frase é o texto no IDIOMA ESTUDADO, seja qual for (veio do tempo em que
   só havia inglês). O mesmo vale pras direções 'pt-en' e 'en-pt'.
══════════════════════════════════════════════════════════════ */

  var APR_XP_POR_LICAO = 10;         // XP simples por lição concluída (MVP)
  var APR_XP_TREINO = 5;             // revisão do dia ou lição repetida
  var APR_CHAVE_LOCAL = 'angatuba_aprender';
  var APR_UNIDADE_IDS = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8', 'u9', 'u10'];

  /* ── Idiomas ─────────────────────────────────────────────────
     Pra somar mais um: uma entrada aqui, o arquivo de conteúdo e a chave
     dele no langProgressValido do firestore.rules (e publicar a regra). */
  var APR_IDIOMAS = {
    en: { nome: 'inglês', titulo: 'Inglês', bandeira: '🇺🇸', fala: 'en-US', vozes: [/^en[-_]us/i, /^en[-_]gb/i, /^en([-_]|$)/i],
          conteudo: function () { return window.APRENDER_CONTEUDO; } },
    es: { nome: 'espanhol', titulo: 'Espanhol', bandeira: '🇪🇸', fala: 'es-US', vozes: [/^es[-_](419|us|mx)/i, /^es[-_]es/i, /^es([-_]|$)/i],
          arquivo: '/Aprender/conteudo-es.js', conteudo: function () { return window.APRENDER_CONTEUDO_ES; } }
  };
  var _aprIdioma = 'en';                                       // o que está na tela
  function _aprInfo() { return APR_IDIOMAS[_aprIdioma]; }
  function _aprConteudo() { return _aprInfo().conteudo() || { unidades: [] }; }
  function _aprProg() { return _aprEstado[_aprIdioma]; }        // progresso do idioma da tela
  function _aprRev() { return _aprEstado[_aprIdioma === 'en' ? 'rev' : 'rev_' + _aprIdioma]; } // agenda da revisão

  /* ── Estado em memória (carregado de localStorage/Firestore) ── */
  // Só "en" e "es" vão pra nuvem. "idioma" (o último escolhido), "dono" (uid da conta que usou por último) e
  // "rev"/"rev_es" (agenda da revisão, ver _aprRevMarcar) ficam só no aparelho.
  var _aprEstado = null;   // { idioma, dono, rev, rev_es, es: {...igual ao en}, en: { totalXp, streak, lastDate, placementDone, placementLevel, units:{u1:{completedLessons:[],xp:0}, ...} } }
  // uid que JÁ foi mesclado com o Firestore nesta sessão (null = nenhum).
  // Guardar o uid (e não só um true/false) faz a troca de conta no mesmo
  // aparelho disparar uma mesclagem nova pra conta que entrou.
  var _aprSincUid = null;
  var _aprSincEmCurso = null;  // uid com leitura/mesclagem em andamento

  function _aprEstadoPadrao() {
    var units = {};
    for (var i = 0; i < APR_UNIDADE_IDS.length; i++) {
      units[APR_UNIDADE_IDS[i]] = { completedLessons: [], xp: 0 };
    }
    return { totalXp: 0, streak: 0, lastDate: null, placementDone: false, placementLevel: 0, units: units };
  }

  // true se a pessoa já concluiu QUALQUER lição — usado pra reconhecer
  // quem vem da versão sem teste de nivelamento.
  function _aprTemProgresso(en) {
    var units = (en && en.units) || {};
    for (var id in units) {
      if (!Object.prototype.hasOwnProperty.call(units, id)) continue;
      if (units[id] && (units[id].completedLessons || []).length) return true;
    }
    return false;
  }

  // Normaliza os campos do nivelamento em um estado vindo do disco ou da
  // nuvem. Quem já tinha progresso antes deste recurso existir entra como
  // "já nivelado" — a pessoa está no meio do caminho, forçar um teste de
  // nível agora seria só atrapalhar.
  function _aprNormalizarPlacement(en) {
    if (!en) return en;
    en.placementDone = !!en.placementDone || _aprTemProgresso(en);
    en.placementLevel = Math.max(0, Math.round(Number(en.placementLevel) || 0));
    return en;
  }

  function _aprEstadoNovo() {
    return { idioma: null, dono: null, rev: {}, rev_es: {}, en: _aprEstadoPadrao(), es: _aprEstadoPadrao() };
  }

  // Progresso de um idioma vindo do disco: garante que todas as unidades
  // existam (e estejam inteiras) mesmo se o conteúdo cresceu ou o dado
  // salvo veio incompleto.
  function _aprArrumarProgresso(x) {
    if (!x) return _aprEstadoPadrao();
    var units = x.units || {};
    x.units = {};
    for (var i = 0; i < APR_UNIDADE_IDS.length; i++) {
      var u = units[APR_UNIDADE_IDS[i]] || {};
      x.units[APR_UNIDADE_IDS[i]] = {
        completedLessons: Array.isArray(u.completedLessons) ? u.completedLessons : [],
        xp: Math.max(0, Math.round(Number(u.xp) || 0))
      };
    }
    x.totalXp = Math.max(0, Math.round(Number(x.totalXp) || 0));
    x.streak = Math.max(0, Math.round(Number(x.streak) || 0));
    x.lastDate = x.lastDate || null;
    return _aprNormalizarPlacement(x);
  }

  function _aprLerLocal(chave) {
    try {
      var obj = JSON.parse(localStorage.getItem(chave || APR_CHAVE_LOCAL) || 'null');
      if (!obj || !obj.en) return _aprEstadoNovo();
      obj.en = _aprArrumarProgresso(obj.en);
      obj.es = _aprArrumarProgresso(obj.es);
      obj.dono = obj.dono || null;
      // Quem já estudava antes do espanhol existir segue no inglês, sem pergunta.
      obj.idioma = APR_IDIOMAS[obj.idioma] ? obj.idioma : (obj.en.placementDone ? 'en' : null);
      ['rev', 'rev_es'].forEach(function (k) { obj[k] = (obj[k] && typeof obj[k] === 'object') ? obj[k] : {}; });
      return obj;
    } catch (e) { return _aprEstadoNovo(); }
  }

  function _aprSalvarLocal() {
    try { localStorage.setItem(APR_CHAVE_LOCAL, JSON.stringify(_aprEstado)); } catch (e) {}
  }

  // Progresso feito sem login entra na primeira conta que logar. Já o de
  // OUTRA conta (celular dividido em casa) é guardado à parte e volta
  // quando ela logar de novo: antes, quem entrava herdava as lições, o XP
  // e a ofensiva de quem saiu. Retorna true se trocou o estado.
  function _aprAssumirConta(uid) {
    var trocou = !!(_aprEstado.dono && _aprEstado.dono !== uid);
    if (trocou) {
      try { localStorage.setItem(APR_CHAVE_LOCAL + '_' + _aprEstado.dono, JSON.stringify(_aprEstado)); } catch (e) {}
      var idioma = _aprEstado.idioma; // o da tela continua: trocar aqui bagunçaria uma lição aberta
      _aprEstado = _aprLerLocal(APR_CHAVE_LOCAL + '_' + uid);
      _aprEstado.idioma = idioma;
    }
    _aprEstado.dono = uid;
    _aprSalvarLocal();
    return trocou;
  }

  /* ── Data local (YYYY-MM-DD) — usada pra ofensiva do módulo ──── */
  function _aprDataStr(offsetDias) {
    var d = new Date();
    if (offsetDias) d.setDate(d.getDate() + offsetDias);
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var dia = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + dia;
  }

  // Marco de dias seguidos (mesma ideia do streak dos jogos, self-contido
  // aqui pra não depender de Jogos/hub.js — Aprender funciona sozinho).
  function _aprProxMarco(dias) {
    var marcos = [3, 7, 14, 30, 60, 100, 200, 365];
    for (var i = 0; i < marcos.length; i++) { if (marcos[i] > dias) return marcos[i]; }
    return null;
  }

  // Registra atividade de hoje na ofensiva do módulo. Chamado ao concluir
  // uma lição. Retorna true se a ofensiva AUMENTOU nesta chamada.
  function _aprRegistrarStreak() {
    _aprUnirStreak();
    var hoje = _aprDataStr(0), en = _aprEstado.en;
    if (en.lastDate === hoje) return false; // já contou hoje
    en.streak = (en.lastDate === _aprDataStr(-1)) ? en.streak + 1 : 1;
    en.lastDate = hoje;
    _aprUnirStreak();
    return true;
  }

  // A ofensiva é uma só: estudar qualquer idioma no dia conta. Fica igual
  // nos dois porque cada um é gravado na nuvem com a sua.
  function _aprUnirStreak() {
    var m = _aprMesclarStreak(_aprEstado.en, _aprEstado.es);
    ['en', 'es'].forEach(function (id) { _aprEstado[id].streak = m.streak; _aprEstado[id].lastDate = m.lastDate; });
  }

  /* ── Firestore (progresso sincronizado quando logado) ─────────
     Reaproveita a mesma sessão do Firebase Auth já carregada por
     app.js (login usado no ranking dos jogos e no cliente); só
     acrescenta o SDK do Firestore, sob demanda, quando o hub abre. */
  var _aprFbCarregado = null;
  function _carregarFirebaseAprender() {
    if (_aprFbCarregado) return _aprFbCarregado;
    _aprFbCarregado = _carregarFirebaseAuthCore().then(function () {
      return _injetarScript(FIREBASE_SDK_BASE + 'firebase-firestore-compat.js');
    }).catch(function (err) { _aprFbCarregado = null; throw err; });
    return _aprFbCarregado;
  }

  var _aprFbDb = null;
  function _aprDb() {
    if (_aprFbDb) return _aprFbDb;
    if (typeof firebase === 'undefined' || !firebase.firestore) return null;
    try { _aprFbDb = firebase.firestore(); } catch (e) { _aprFbDb = null; }
    return _aprFbDb;
  }

  // Junta a ofensiva de dois aparelhos. Cada lado é um trecho de dias
  // seguidos que termina em lastDate: se os trechos se encostam, viram um
  // só; senão vale o mais recente. (Antes ficava o MAIOR número com a data
  // mais nova, e uma ofensiva morta há meses voltava à vida.)
  function _aprMesclarStreak(a, b) {
    function trecho(x) {
      var fim = x && x.lastDate ? Math.round(Date.parse(x.lastDate + 'T00:00:00Z') / 86400000) : NaN;
      var n = Math.round(Number(x && x.streak) || 0);
      return (isNaN(fim) || n < 1) ? null : { ini: fim - n + 1, fim: fim, data: x.lastDate };
    }
    var ta = trecho(a), tb = trecho(b);
    if (!ta || !tb) { var so = ta || tb; return so ? { streak: so.fim - so.ini + 1, lastDate: so.data } : { streak: 0, lastDate: null }; }
    var novo = ta.fim >= tb.fim ? ta : tb;
    var ini = (ta.ini <= tb.fim + 1 && tb.ini <= ta.fim + 1) ? Math.min(ta.ini, tb.ini) : novo.ini;
    return { streak: novo.fim - ini + 1, lastDate: novo.data };
  }

  // Mescla o progresso local com o que veio do Firestore: fica sempre com
  // o "mais avançado" dos dois lados (união das lições concluídas, maior
  // XP/ofensiva) — nunca perde progresso feito em outro aparelho nem no
  // atual. Chamada uma vez por idioma.
  function _aprMesclar(local, remoto) {
    if (!remoto) return local;
    var ofensiva = _aprMesclarStreak(local, remoto);
    var somaUnidades = 0;
    var out = {
      totalXp: Math.max(Math.round(Number(local.totalXp) || 0), Math.round(Number(remoto.totalXp) || 0)),
      streak: ofensiva.streak,
      lastDate: ofensiva.lastDate,
      // Nivelamento: feito num aparelho vale pra todos (OR) e o nível fica
      // sempre o mais avançado (max) — mesma regra "nunca perde progresso"
      // do resto da mesclagem.
      placementDone: !!(local.placementDone || remoto.placementDone),
      placementLevel: Math.max(Number(local.placementLevel) || 0, Number(remoto.placementLevel) || 0),
      units: {}
    };
    for (var i = 0; i < APR_UNIDADE_IDS.length; i++) {
      var id = APR_UNIDADE_IDS[i];
      var lu = (local.units && local.units[id]) || { completedLessons: [], xp: 0 };
      var ru = (remoto.units && remoto.units[id]) || { completedLessons: [], xp: 0 };
      var vistos = {}; var licoes = [];
      (lu.completedLessons || []).concat(ru.completedLessons || []).forEach(function (lid) {
        if (!vistos[lid]) { vistos[lid] = true; licoes.push(lid); }
      });
      // A união pode ter mais lições que cada lado: o XP acompanha.
      var xpU = Math.max(Math.round(Number(lu.xp) || 0), Math.round(Number(ru.xp) || 0), licoes.length * APR_XP_POR_LICAO);
      out.units[id] = { completedLessons: licoes, xp: xpU };
      somaUnidades += xpU;
    }
    out.totalXp = Math.max(out.totalXp, somaUnidades);
    return _aprNormalizarPlacement(out);
  }

  // Chamado ao abrir o hub, ao logar (ver _aprAoMudarConta) e antes da
  // 1ª gravação de cada conta: lê o doc do Firestore uma vez, mescla com o
  // local e regrava dos dois lados. Falha silenciosa — sem Firestore, o
  // módulo segue 100% funcional só com localStorage (e tenta de novo na
  // próxima lição concluída ou na próxima abertura do hub).
  function _aprSincronizarNuvem() {
    if (typeof _cliUser === 'undefined' || !_cliUser) return;
    var uid = _cliUser.uid;
    if (_aprSincUid === uid || _aprSincEmCurso === uid) return;
    if (!_aprEstado) _aprEstado = _aprLerLocal();
    if (_aprAssumirConta(uid)) _aprAtualizarTela();
    _aprSincEmCurso = uid;
    _carregarFirebaseAprender().then(function () {
      var db = _aprDb();
      if (!db) return;
      return db.collection('lang_progress').doc(uid).get().then(function (doc) {
        // Saiu (ou trocou de conta) enquanto lia: descarta, não mistura.
        if (typeof _cliUser === 'undefined' || !_cliUser || _cliUser.uid !== uid) return;
        var remoto = (doc && doc.exists) ? (doc.data() || {}) : {};
        _aprEstado.en = _aprMesclar(_aprEstado.en, remoto.en);
        _aprEstado.es = _aprMesclar(_aprEstado.es, remoto.es);
        _aprUnirStreak();
        _aprSalvarLocal();
        _aprSincUid = uid;
        _aprSalvarNuvem();
        _aprAtualizarTela(); // a mesclagem pode ter trazido progresso de outro aparelho
      });
    }).catch(function (err) {
      if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[aprender] sync falhou:', err && err.message);
    }).then(function () {
      if (_aprSincEmCurso === uid) _aprSincEmCurso = null;
    });
  }

  // Redesenha o que está na tela depois de uma mudança vinda da conta. Uma
  // lição, um quiz ou um resumo em andamento nunca são interrompidos.
  function _aprAtualizarTela() {
    if (!_aprenderAberto()) return;
    _aprRenderStats();
    if (_aprTela === 'unidade') { _aprAbrirUnidade(_aprUnidadeAtualId); return; }
    // Nivelamento já feito em outro aparelho: sai da intro direto pro menu.
    if (_aprPlacementFase === 'intro' && _aprProg().placementDone && !_aprPlacementRefazer) _aprVoltarMenu();
    else if (_aprTela === 'menu') _aprRenderMenu();
  }

  // Grava o estado atual no Firestore (best-effort, silencioso). Chamado
  // depois de cada lição concluída, do nivelamento e da 1ª mesclagem.
  // NUNCA grava antes de mesclar com a nuvem nesta conta: o set(merge)
  // troca os arrays completedLessons INTEIROS, então gravar o local cru
  // (ex.: a 1ª leitura falhou por estar offline) apagaria da nuvem as
  // lições feitas em outro aparelho. Sem mesclagem ainda, pede a
  // mesclagem — ela mesma grava no fim, já com tudo junto.
  function _aprSalvarNuvem() {
    if (typeof _cliUser === 'undefined' || !_cliUser) return;
    if (_aprSincUid !== _cliUser.uid) { _aprSincronizarNuvem(); return; }
    var db = _aprDb();
    if (!db) return;
    // Uma gravação por idioma, de propósito: se a regra publicada no
    // Firestore ainda não aceitar o "es", só ele é recusado (fica no
    // aparelho e tenta de novo na próxima) e o inglês continua salvando.
    var ref = db.collection('lang_progress').doc(_cliUser.uid);
    function gravar(dados) {
      dados.atualizadoEm = firebase.firestore.FieldValue.serverTimestamp();
      return ref.set(dados, { merge: true }).catch(function (err) {
        if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[aprender] gravação na nuvem falhou:', err && err.message);
      });
    }
    var es = _aprEstado.es.placementDone ? _aprEstado.es : null; // nunca abriu o espanhol: nada a gravar
    gravar({ en: _aprEstado.en }).then(function () { if (es) gravar({ es: es }); });
  }

  // Login/logout/troca de conta (chamado pelo onAuthStateChanged em
  // app.js — mesmo esquema do _bibAoMudarConta da Biblioteca). Só age se
  // o módulo já foi aberto nesta sessão; senão a 1ª abertura sincroniza.
  function _aprAoMudarConta() {
    if (!_aprEstado) return;
    _aprSincUid = null;
    _aprSincronizarNuvem();
  }
  window._aprAoMudarConta = _aprAoMudarConta;

  /* ── Conteúdo: helpers de leitura ──────────────────────────── */
  function _aprUnidades() { return _aprConteudo().unidades || []; }
  function _aprUnidade(id) { var us = _aprUnidades(); for (var i = 0; i < us.length; i++) if (us[i].id === id) return us[i]; return null; }
  function _aprLicao(unidade, id) { var ls = unidade.licoes || []; for (var i = 0; i < ls.length; i++) if (ls[i].id === id) return ls[i]; return null; }

  function _aprProgressoUnidade(id) {
    var en = _aprProg();
    return (en.units && en.units[id]) || { completedLessons: [], xp: 0 };
  }

  // Unidade 0 sempre desbloqueada; as demais liberam quando TODAS as
  // lições da unidade anterior estiverem concluídas.
  function _aprUnidadeDesbloqueada(idxUnidade) {
    if (idxUnidade <= 0) return true;
    var anterior = _aprUnidades()[idxUnidade - 1];
    if (!anterior) return true;
    var prog = _aprProgressoUnidade(anterior.id);
    return anterior.licoes.every(function (l) { return prog.completedLessons.indexOf(l.id) !== -1; });
  }

  // 1ª lição de uma unidade desbloqueada libera se a unidade está
  // desbloqueada; as demais liberam quando a lição anterior foi concluída.
  function _aprLicaoDesbloqueada(unidade, idxUnidade, idxLicao) {
    if (!_aprUnidadeDesbloqueada(idxUnidade)) return false;
    if (idxLicao <= 0) return true;
    var prog = _aprProgressoUnidade(unidade.id);
    var anterior = unidade.licoes[idxLicao - 1];
    return prog.completedLessons.indexOf(anterior.id) !== -1;
  }

  // Unidade "atual" pro destaque do menu: a primeira desbloqueada que ainda
  // não está 100% completa. Se tudo estiver completo, não há destaque (-1).
  function _aprUnidadeAtualIdx() {
    var unidades = _aprUnidades();
    for (var i = 0; i < unidades.length; i++) {
      if (!_aprUnidadeDesbloqueada(i)) continue;
      var prog = _aprProgressoUnidade(unidades[i].id);
      var completa = unidades[i].licoes.every(function (l) { return prog.completedLessons.indexOf(l.id) !== -1; });
      if (!completa) return i;
    }
    return -1;
  }

  // Lição "atual" pro destaque da lista: a primeira desbloqueada e não
  // concluída dentro da unidade aberta.
  function _aprLicaoAtualIdx(unidade, idxUnidade, prog) {
    for (var i = 0; i < unidade.licoes.length; i++) {
      if (!_aprLicaoDesbloqueada(unidade, idxUnidade, i)) continue;
      if (prog.completedLessons.indexOf(unidade.licoes[i].id) === -1) return i;
    }
    return -1;
  }

  /* ── Áudio (Web Speech API) — só no idioma estudado ──────────
     Degrada de forma totalmente silenciosa: sem suporte no navegador,
     _aprSuportaAudio() volta false e nenhum botão de áudio é criado em
     lugar nenhum — o resto do módulo funciona exatamente igual. */
  function _aprSuportaAudio() {
    try { return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'; }
    catch (e) { return false; }
  }

  // Pede a lista de vozes já: no Android ela só chega um pouco depois.
  if (_aprSuportaAudio()) { try { speechSynthesis.getVoices(); } catch (e) {} }

  // O Android devolve "en_US" (com _), o resto "en-US".
  function _aprEscolherVoz() {
    if (!_aprSuportaAudio()) return null;
    try {
      var vozes = speechSynthesis.getVoices() || [], ordem = _aprInfo().vozes;
      for (var i = 0; i < ordem.length; i++) {
        for (var j = 0; j < vozes.length; j++) if (ordem[i].test(vozes[j].lang)) return vozes[j];
      }
      return null;
    } catch (e) { return null; }
  }

  // Exercício de ouvir só entra se houver voz DO IDIOMA no aparelho (uma
  // voz em português lendo inglês ensinaria errado) e se a pessoa não
  // tocou em "Não posso ouvir agora" desde que abriu o app.
  var _aprSemOuvir = false;
  function _aprPodeOuvir() { return !_aprSemOuvir && !!_aprEscolherVoz(); }

  // Fala um texto no idioma estudado (best-effort, nunca lança erro pro chamador).
  function _aprFalar(texto, lento) {
    if (!_aprSuportaAudio() || !texto) return;
    try {
      var tocando = speechSynthesis.speaking || speechSynthesis.pending;
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(texto);
      u.lang = _aprInfo().fala;
      u.rate = lento ? 0.55 : 0.92;
      var voz = _aprEscolherVoz();
      if (voz) u.voice = voz;
      // No Chrome do Android, falar colado no cancel() às vezes sai mudo.
      if (tocando) setTimeout(function () { speechSynthesis.speak(u); }, 60);
      else speechSynthesis.speak(u);
    } catch (e) {}
  }
  function _aprCalar() { if (_aprSuportaAudio()) { try { speechSynthesis.cancel(); } catch (e) {} } }

  // Fala que começa sozinha: respeita "Sons do app" (Minha conta) e só sai
  // se a pessoa ainda estiver no mesmo passo da mesma lição.
  // "sempre" é do exercício de ouvir, que não existe sem o som.
  function _aprFalarSozinho(texto, sempre) {
    if (!sempre && typeof _uiSonsLigados === 'function' && !_uiSonsLigados()) return;
    var licao = _aprLicaoAtual, idx = licao ? licao.idx : -1;
    setTimeout(function () {
      if (licao && _aprLicaoAtual === licao && licao.idx === idx && _aprTela === 'licao' && _aprenderAberto()) _aprFalar(texto);
    }, 350);
  }

  // Tocar de novo no mesmo botão logo em seguida repete devagar.
  var _aprUltFala = { texto: '', em: 0, lento: false };
  function _aprFalarToque(texto) {
    var agora = Date.now();
    var lento = _aprUltFala.texto === texto && agora - _aprUltFala.em < 5000 && !_aprUltFala.lento;
    _aprUltFala = { texto: texto, em: agora, lento: lento };
    _aprFalar(texto, lento);
  }

  // Cria o botão de áudio (sempre IRMÃO do botão de opção/pergunta, nunca
  // filho — <button> não pode conter <button>). Retorna null sem suporte.
  function _aprCriarBotaoAudio(texto, classeExtra) {
    if (!_aprSuportaAudio()) return null;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'apr-audio-btn' + (classeExtra ? ' ' + classeExtra : '');
    b.setAttribute('aria-label', 'Ouvir ' + texto);
    b.title = 'Toque de novo para ouvir devagar';
    b.innerHTML = '<i class="fa fa-volume-up"></i>';
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      _aprFalarToque(texto);
    });
    return b;
  }

  /* ── Tela cheia (mesmo mecanismo do hub de jogos, com classe própria
     — os dois hubs nunca ficam abertos ao mesmo tempo, ver mútua
     exclusão em _abrirAprender/_abrirGamesHub) ─────────────────── */
  function _aprenderAberto() {
    var hub = document.getElementById('aprender-hub');
    return !!(hub && hub.style.display !== 'none');
  }

  function _abrirAprender() {
    var hub = document.getElementById('aprender-hub');
    if (!hub) return;
    // Mútua exclusão: se o hub de jogos estava aberto, fecha antes.
    if (typeof _gamesHubAberto === 'function' && _gamesHubAberto()) {
      if (typeof _fecharGamesHub === 'function') _fecharGamesHub();
    }
    if (!_aprEstado) _aprEstado = _aprLerLocal();

    var secao = document.getElementById('home-carousel-wrap');
    var dots = document.getElementById('home-dots');
    var footer = document.querySelector('main.main .footer');
    var siga = document.getElementById('bloco-siga');
    if (secao) secao.style.display = 'none';
    if (dots) dots.style.display = 'none';
    if (footer) footer.style.display = 'none';
    if (siga) siga.style.display = 'none';

    hub.style.display = 'block';
    document.body.classList.add('aprender-fs-open');
    if (typeof hideToast === 'function') hideToast(); // tira o "Carregando…" de cima dos botões
    if (history.state?.modal !== 'aprender-hub') history.pushState({ modal: 'aprender-hub', apr: 1 }, '');
    // Primeira visita: escolhe o idioma e depois vem o teste de nível, pra
    // não começar do zero à toa (ver seção "Tela 0" abaixo). Em qualquer
    // outro caso abre no menu de unidades, como sempre.
    if (!_aprEstado.idioma) _aprMostrarEscolhaIdioma();
    else if (_aprEstado.idioma === _aprIdioma && _aprUnidades().length) _aprAbrirIdioma();
    else { // espanhol: o conteúdo ainda vai baixar (menu vazio por um instante)
      var menu = document.getElementById('apr-menu-unidades');
      if (menu) menu.innerHTML = '';
      _aprMostrarTela('menu');
      _aprTrocarIdioma(_aprEstado.idioma);
    }
    _aprSincronizarNuvem();
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
  }
  // Exposto pra pill "Aprender" (index.html) e pro loader em app.js, que
  // troca este stub pela versão real assim que Aprender/hub.js carrega.
  window._abrirAprender = _abrirAprender;

  // Entra no idioma atual: teste de nível na 1ª vez, senão o menu.
  function _aprAbrirIdioma() {
    var titulo = document.querySelector('#aprender-hub .games-hub-title span');
    if (titulo) titulo.textContent = _aprInfo().titulo;
    if (_aprPrecisaPlacement()) _aprMostrarPlacementIntro();
    else _aprVoltarMenu(); // já renderiza os cards
    _aprRenderStats();
    // Presença rica: amigos veem "Aprendendo inglês" (ver AngatubaPresenca
    // em app.js — só publica se houver conta nomeada logada).
    if (window.AngatubaPresenca && typeof window.AngatubaPresenca.atividade === 'function') {
      window.AngatubaPresenca.atividade('aprender', null, 'Aprendendo ' + _aprInfo().nome);
    }
  }

  // Troca o idioma da área inteira (baixa o conteúdo se faltar). O
  // progresso de cada um é separado; a ofensiva é a mesma.
  function _aprTrocarIdioma(id) {
    var info = APR_IDIOMAS[id];
    if (!info) return;
    var pronto = info.conteudo() ? Promise.resolve() : _injetarScript(info.arquivo);
    pronto.then(function () {
      if (!info.conteudo()) throw new Error('conteúdo não carregou');
      // Fechou o hub ou abriu uma lição enquanto baixava: não atropela.
      if (!_aprenderAberto() || _aprTela === 'licao') return;
      _aprCalar();
      _aprIdioma = id;
      _aprBanco = null;
      _aprUnidadeAtualId = null;
      _aprPlacementFase = null;
      _aprEstado.idioma = id;
      _aprSalvarLocal();
      _aprAbrirIdioma();
    }).catch(function () {
      _aprAvisar('Não deu para abrir o ' + info.nome + '. Verifique a conexão.');
      var menu = document.getElementById('apr-menu-unidades');
      if (_aprenderAberto() && _aprTela === 'menu' && menu && !menu.children.length) _aprAbrirIdioma(); // abriu o hub sem rede
    });
  }

  function _aprMostrarEscolhaIdioma() {
    var tela = document.getElementById('apr-tela-placement');
    if (!tela) { _aprTrocarIdioma('en'); return; }
    _aprPlacementFase = 'idioma';
    tela.innerHTML =
      _aprPlacementTopoHtml(0, 0) +
      '<div class="apr-place-centro">' +
      '<img src="/webp/owl-wave.webp" alt="" class="apr-place-owl" onerror="this.style.display=\'none\'">' +
      '<h2 class="apr-resultado-titulo">O que você quer aprender?</h2>' +
      '<div class="apr-escolha-idioma">' +
      Object.keys(APR_IDIOMAS).map(function (id) {
        return '<button type="button" data-idioma="' + id + '"><span>' + APR_IDIOMAS[id].bandeira + '</span>' + APR_IDIOMAS[id].titulo + '</button>';
      }).join('') +
      '</div><p class="apr-place-texto">Dá para trocar quando quiser, sem perder nada.</p></div>';
    document.getElementById('apr-place-sair').addEventListener('click', function () { _sairDoAprender(); });
    tela.querySelectorAll('[data-idioma]').forEach(function (b) {
      b.addEventListener('click', function () { _aprTrocarIdioma(b.dataset.idioma); });
    });
    _aprMostrarTela('placement');
  }

  /* ── Botão voltar do celular: desce UM nível por vez ───────────
     Cada nível empilha uma entrada no history (menu 1, unidade 2, lição
     3). Quem recebe o "voltar" é o handler único do app.js, que chama
     _fecharAprender(true); antes disso fechava o hub inteiro e jogava
     fora a lição em andamento. */
  function _aprHistIr(nivel) {
    var s = history.state;
    if (!s || s.modal !== 'aprender-hub') return;
    var atual = s.apr || 1;
    while (atual < nivel) { atual++; history.pushState({ modal: 'aprender-hub', apr: atual }, ''); }
    if (atual > nivel) { _popstateNosso = true; history.go(nivel - atual); }
  }

  // Trata o "voltar" dentro do hub. Retorna false quando é pra fechar tudo.
  function _aprVoltarNivel() {
    var s = history.state;
    if (!s || s.modal !== 'aprender-hub') return false;
    if (_aprTela === 'licao' && _aprPedirSaida()) return true;
    _aprCalar();
    _aprLicaoAtual = null;
    if ((s.apr || 1) >= 2 && _aprUnidadeAtualId) _aprAbrirUnidade(_aprUnidadeAtualId);
    else if (_aprTela === 'placement' && _aprPlacementFase === 'quiz') _aprMostrarPlacementIntro(_aprPlacementRefazer);
    else { _aprPlacementFase = null; _aprVoltarMenu(); }
    return true;
  }

  function _fecharAprender(viaPopstate) {
    var hub = document.getElementById('aprender-hub');
    if (!hub) return;
    if (viaPopstate && _aprVoltarNivel()) return;
    _aprCalar();
    _aprFecharConfirma();
    _aprLicaoAtual = null;
    _aprPlacement = null;
    hub.style.display = 'none';
    document.body.classList.remove('aprender-fs-open');
    var secao = document.getElementById('home-carousel-wrap');
    var dots = document.getElementById('home-dots');
    var footer = document.querySelector('main.main .footer');
    var siga = document.getElementById('bloco-siga');
    if (secao) secao.style.display = '';
    if (dots) dots.style.display = '';
    if (footer) footer.style.display = '';
    if (siga) siga.style.display = '';
    var pill = document.getElementById('pill-aprender-btn');
    if (pill) pill.classList.remove('active');
    // Só limpa se a atividade publicada for a do Aprender.
    if (window.AngatubaPresenca && typeof window.AngatubaPresenca.limparAtividade === 'function') {
      window.AngatubaPresenca.limparAtividade('aprender');
    }
    if (!viaPopstate && history.state?.modal === 'aprender-hub') { _popstateNosso = true; history.go(-(history.state.apr || 1)); }
  }
  window._fecharAprender = _fecharAprender;
  window._aprenderAberto = _aprenderAberto;

  // Botão de voltar do cabeçalho (chevron) — sempre sai do hub inteiro,
  // de qualquer tela (menu, unidade ou lição em andamento).
  function _sairDoAprender() {
    _fecharAprender();
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
  }
  window._sairDoAprender = _sairDoAprender;

  /* ── Navegação entre as 4 telas do hub ─────────────────────── */
  // BUG real do botão "preso embaixo" (relatado mesmo após tirar o rodapé
  // da área que rola): #aprender-hub é o container de tela cheia (fixed,
  // 100dvh, overflow-y:auto) e .games-hub-head (título "Aprender Inglês")
  // continua visível e ocupando espaço ACIMA de qualquer sub-tela. Como
  // cada sub-tela (unidade/licão/resultado) também reivindica 100vh de
  // altura, a soma (cabeçalho + sub-tela de 100vh) estoura a altura do
  // container fixo — e é ESSE overflow do #aprender-hub que obriga a
  // rolar pra ver o rodapé, não o scroll interno do #apr-exercicio-corpo
  // (que já está correto). Correção: esconder .games-hub-head assim que
  // qualquer sub-tela abre — mesmo mecanismo já usado no hub de jogos
  // (ver #games-hub.jogo-ativo no styles.css) — cada sub-tela já tem seu
  // próprio botão de voltar/fechar/continuar, então a saída nunca fica
  // bloqueada, só precisa passar pelo menu de novo pra sair do módulo.
  var _aprTela = 'menu';
  function _aprMostrarTela(nome) {
    _aprTela = nome;
    if (nome === 'unidade') _aprHistIr(2);
    else if (nome === 'licao' || nome === 'resultado') _aprHistIr(_aprLicaoAtual && _aprLicaoAtual.revisao ? 2 : 3);
    else if (nome === 'placement') _aprHistIr(_aprPlacementFase === 'quiz' || _aprPlacementRefazer ? 2 : 1);
    else _aprHistIr(1);
    var hub = document.getElementById('aprender-hub');
    var menu = document.getElementById('apr-menu-unidades');
    var tUnidade = document.getElementById('apr-tela-unidade');
    var tLicao = document.getElementById('apr-tela-licao');
    var tResultado = document.getElementById('apr-tela-resultado');
    var tPlacement = document.getElementById('apr-tela-placement');
    var faixa = document.getElementById('apr-stats-faixa');
    [menu, tUnidade, tLicao, tResultado, tPlacement].forEach(function (el) { if (el) el.style.display = 'none'; });
    if (nome === 'menu' && menu) menu.style.display = 'flex'; // flex: é o que faz valer o espaço entre os cards
    if (nome === 'unidade' && tUnidade) tUnidade.style.display = 'block';
    if (nome === 'licao' && tLicao) tLicao.style.display = 'flex';
    if (nome === 'resultado' && tResultado) tResultado.style.display = 'flex';
    if (nome === 'placement' && tPlacement) tPlacement.style.display = 'flex';
    // A faixa de ofensiva/XP só aparece no menu principal (mesma lógica
    // do hub de jogos, que some a faixa durante uma partida).
    if (faixa) faixa.style.display = (nome === 'menu') ? 'flex' : 'none';
    if (hub) { hub.classList.toggle('apr-tela-ativa', nome !== 'menu'); hub.scrollTop = 0; }
  }

  function _aprRenderStats() {
    var faixa = document.getElementById('apr-stats-faixa');
    if (!faixa) return;
    var en = _aprProg();
    var hoje = _aprDataStr(0), ontem = _aprDataStr(-1);
    var vivo = (en.lastDate === hoje || en.lastDate === ontem);
    faixa.classList.toggle('streak-apagada', !vivo && !!en.streak);
    var numEl = document.getElementById('apr-streak-num');
    var subEl = document.getElementById('apr-streak-sub');
    var xpEl = document.getElementById('apr-xp-pill');
    if (numEl) numEl.textContent = en.streak + (en.streak === 1 ? ' dia' : ' dias');
    if (subEl) {
      if (!en.streak) subEl.textContent = 'Complete uma lição pra começar sua ofensiva!';
      else if (!vivo) subEl.textContent = 'Sua ofensiva esfriou! Estude pra reacender 🔥';
      else if (en.lastDate === hoje) {
        var prox = _aprProxMarco(en.streak);
        subEl.textContent = prox ? ((prox - en.streak === 1 ? 'Falta 1' : 'Faltam ' + (prox - en.streak)) + ' pra ' + prox + ' dias 🎯') : 'Você está on fire! 🔥';
      } else {
        subEl.textContent = 'Estude hoje pra manter a ofensiva!';
      }
    }
    if (xpEl) xpEl.textContent = '⭐ ' + (en.totalXp || 0) + ' XP';
  }

  /* ── Tela 0: teste de nivelamento (placement) ──────────────────
     Antes do menu de unidades, na primeira visita de quem nunca estudou
     (e depois pelo botão "teste de nível" no fim do menu): 2
     perguntas por unidade, ver o array "placement" em
     Aprender/conteudo.js. O teste para sozinho na primeira unidade que a
     pessoa não domina: quem começa do zero responde 2 perguntas, não 20.
     Um erro só não derruba ninguém: entra uma pergunta de desempate da
     mesma unidade. As unidades passadas entram como concluídas (com o XP
     das lições) e o menu abre já no ponto certo.

     Reaproveita as peças visuais que já existem (.apr-ex-*, .apr-licao-
     topo/barra, .apr-resultado-*) — a tela nova traz só o mínimo em
     .apr-place-*. A tela inteira é desenhada aqui dentro de
     #apr-tela-placement, que no index.html é um <div> vazio. ───────── */
  var _aprPlacement = null;      // { idx, perguntas, erros: {u1: n} } — só durante o quiz
  var _aprPlacementRefazer = false; // aberto pelo menu, por quem já passou da intro
  var _aprPlacementFase = null;  // 'intro' | 'quiz' | 'resultado' | null

  function _aprPlacementPerguntas() {
    return _aprConteudo().placement || [];
  }

  // Sem conteúdo de placement (ou já nivelado), o módulo se comporta
  // exatamente como antes: abre direto no menu.
  function _aprPrecisaPlacement() {
    return !_aprProg().placementDone && _aprPlacementPerguntas().length > 0;
  }

  // Cabeçalho comum das telas do teste: o X leva pra fora do hub na intro
  // (a pessoa ainda não se comprometeu com nada) e de volta pra intro
  // durante o quiz. Sem ele a tela ficaria sem saída, já que a sub-tela
  // ativa esconde o cabeçalho "Aprender Inglês" (ver _aprMostrarTela).
  // total = 0 é a intro: só o X, sem barra nem contador.
  function _aprPlacementTopoHtml(n, total) {
    return '<div class="apr-licao-topo apr-place-topo">' +
      '<button type="button" class="apr-licao-fechar" id="apr-place-sair" aria-label="Sair do teste"><i class="fa fa-times"></i></button>' +
      (total
        ? '<div class="apr-licao-barra"><div class="apr-licao-barra-fill" style="width:' + Math.round((n / total) * 100) + '%"></div></div>' +
          '<div class="apr-place-contador">' + n + '/' + total + '</div>'
        : '') +
      '</div>';
  }

  function _aprMostrarPlacementIntro(refazer) {
    var tela = document.getElementById('apr-tela-placement');
    if (!tela) { _aprVoltarMenu(); return; }
    _aprPlacementRefazer = !!refazer;
    _aprPlacement = null;
    _aprPlacementFase = 'intro';
    var total = _aprPlacementPerguntas().length;
    tela.innerHTML =
      _aprPlacementTopoHtml(0, 0) +
      '<div class="apr-place-centro">' +
      '<img src="/webp/owl-idea.webp" alt="" class="apr-place-owl" onerror="this.style.display=\'none\'">' +
      '<div class="apr-resultado-eyebrow">Antes de começar</div>' +
      '<h2 class="apr-resultado-titulo">Qual o seu nível de ' + _aprInfo().nome + '?</h2>' +
      '<p class="apr-place-texto">O teste começa fácil e para sozinho quando achar o seu nível (no máximo umas ' + total + ' perguntas). Assim você não perde tempo com lição fácil demais.</p>' +
      '<div class="apr-place-acoes">' +
      '<button type="button" class="apr-resultado-btn" id="apr-place-iniciar">Fazer o teste</button>' +
      '<button type="button" class="apr-place-btn-sec" id="apr-place-pular">' + (refazer ? 'Agora não' : 'Começar do zero') + '</button>' +
      '</div></div>';
    var btnSair = document.getElementById('apr-place-sair');
    if (btnSair) btnSair.addEventListener('click', function () {
      // Veio espiar o outro idioma: o X volta pro que já estudava.
      var outro = Object.keys(APR_IDIOMAS).filter(function (id) { return id !== _aprIdioma && _aprEstado[id].placementDone; })[0];
      if (refazer) _aprPularPlacement();
      else if (outro) _aprTrocarIdioma(outro);
      else _sairDoAprender();
    });
    var btnIniciar = document.getElementById('apr-place-iniciar');
    if (btnIniciar) btnIniciar.addEventListener('click', function () { _aprIniciarPlacement(); });
    var btnPular = document.getElementById('apr-place-pular');
    if (btnPular) btnPular.addEventListener('click', function () { _aprPularPlacement(); });
    _aprMostrarTela('placement');
  }

  function _aprIniciarPlacement() {
    var perguntas = _aprPlacementPerguntas();
    if (!perguntas.length) { _aprPularPlacement(); return; }
    _aprPlacement = { idx: 0, perguntas: perguntas.slice(), erros: {}, desempate: {}, travado: false };
    _aprRenderPlacementPergunta();
    _aprMostrarTela('placement'); // a fase agora é 'quiz': o voltar do celular cai na intro
  }

  // Pergunta extra de uma unidade em que a pessoa errou 1 das 2, montada
  // com uma palavra da unidade que ainda não apareceu no teste.
  function _aprPlacementDesempate(unidadeId) {
    var usadas = _aprPlacement.perguntas.map(function (q) { return q.pergunta; });
    var palavras = _aprPalavrasDaUnidade(_aprUnidade(unidadeId)).filter(function (p) { return usadas.indexOf(p.pt) === -1; });
    if (!palavras.length) return null;
    var ex = _aprGerarEscolha(_aprSortear(palavras), [], 'pt-en');
    return { unidade: unidadeId, pergunta: ex.pergunta, opcoes: ex.opcoes, correta: ex.opcoes.indexOf(ex.correta) };
  }

  function _aprRenderPlacementPergunta() {
    var tela = document.getElementById('apr-tela-placement');
    if (!tela || !_aprPlacement) return;
    var p = _aprPlacement.perguntas[_aprPlacement.idx];
    if (!p) { _aprFinalizarPlacement(); return; }
    _aprPlacementFase = 'quiz';
    var total = _aprPlacement.perguntas.length;
    var correta = p.opcoes[p.correta];
    tela.innerHTML =
      _aprPlacementTopoHtml(_aprPlacement.idx, total) +
      '<div class="apr-ex-topo">' +
      '<img src="/webp/owl-point.webp" alt="" class="apr-ex-owl" onerror="this.style.display=\'none\'">' +
      '<div class="apr-ex-bolha">' +
      '<div class="apr-ex-instrucao">Traduza para o ' + _aprInfo().nome + ':</div>' +
      '<div class="apr-ex-pergunta' + _aprTamPergunta(p.pergunta) + '">' + p.pergunta + '</div>' +
      '</div></div>' +
      '<div class="apr-ex-area"><div class="apr-ex-opcoes" id="apr-place-opcoes"></div></div>';
    var btnSair = document.getElementById('apr-place-sair');
    if (btnSair) btnSair.addEventListener('click', function () { _aprMostrarPlacementIntro(_aprPlacementRefazer); });

    var wrap = document.getElementById('apr-place-opcoes');
    if (!wrap) return;
    var botoes = [];
    // "Não sei" evita o chute, que colocava a pessoa num nível acima do dela.
    _aprEmbaralhar(p.opcoes).concat(['Não sei']).forEach(function (texto, i) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'apr-ex-opt' + (i === p.opcoes.length ? ' apr-ex-opt-naosei' : '');
      btn.textContent = texto;
      btn.addEventListener('click', function () {
        if (!_aprPlacement || _aprPlacement.travado) return;
        _aprPlacement.travado = true;
        var acertou = (texto === correta);
        var erros = _aprPlacement.erros;
        if (!acertou) erros[p.unidade] = (erros[p.unidade] || 0) + 1;
        botoes.forEach(function (b) {
          b.disabled = true;
          if (b.textContent === correta) b.classList.add('apr-certa');
          else if (b === btn) b.classList.add('apr-errada');
        });
        if (acertou && navigator.vibrate) { try { navigator.vibrate(35); } catch (e) {} }
        setTimeout(function () {
          if (!_aprPlacement) return; // saiu do teste enquanto o feedback rodava
          _aprPlacement.travado = false;
          if (erros[p.unidade] >= 2) { _aprFinalizarPlacement(); return; } // achou o nível
          var prox = _aprPlacement.perguntas[_aprPlacement.idx + 1];
          if (erros[p.unidade] && !_aprPlacement.desempate[p.unidade] && (!prox || prox.unidade !== p.unidade)) {
            _aprPlacement.desempate[p.unidade] = true;
            var extra = _aprPlacementDesempate(p.unidade);
            if (extra) _aprPlacement.perguntas.splice(_aprPlacement.idx + 1, 0, extra);
          }
          _aprPlacement.idx++;
          _aprRenderPlacementPergunta();
        }, acertou ? 450 : 1000); // no erro dá tempo de ver qual era a certa
      });
      botoes.push(btn);
      wrap.appendChild(btn);
    });
  }

  // Quantas unidades iniciais dá pra pular: percorre as unidades na ordem e
  // para na primeira com 2 erros — ou que não tem pergunta nenhuma no
  // placement (sem como avaliar, não libera de graça).
  function _aprCalcularNivelPlacement() {
    var unidades = _aprUnidades();
    var perguntas = _aprPlacementPerguntas();
    var nivel = 0;
    for (var i = 0; i < unidades.length; i++) {
      var id = unidades[i].id;
      var temPergunta = perguntas.some(function (q) { return q.unidade === id; });
      if (!temPergunta) break;
      if (_aprPlacement && _aprPlacement.erros[id] >= 2) break;
      nivel++;
    }
    return nivel;
  }

  // Aplica o nível: marca como concluídas as lições das unidades 0..nivel-1
  // (com o XP de cada uma), fecha o nivelamento e salva local + nuvem.
  // Retorna o XP concedido agora, só pra tela de resumo mostrar.
  function _aprAplicarPlacement(nivel) {
    var en = _aprProg();
    var unidades = _aprUnidades();
    var max = Math.max(0, Math.min(nivel, unidades.length));
    var xpGanho = 0;
    for (var i = 0; i < max; i++) {
      var u = unidades[i];
      var prog = en.units[u.id] || (en.units[u.id] = { completedLessons: [], xp: 0 });
      (u.licoes || []).forEach(function (l) {
        if (prog.completedLessons.indexOf(l.id) !== -1) return;
        prog.completedLessons.push(l.id);
        prog.xp = (prog.xp || 0) + APR_XP_POR_LICAO;
        en.totalXp = (en.totalXp || 0) + APR_XP_POR_LICAO;
        xpGanho += APR_XP_POR_LICAO;
      });
    }
    en.placementDone = true;
    en.placementLevel = Math.max(Number(en.placementLevel) || 0, max); // refazer nunca rebaixa
    _aprPlacement = null;
    _aprSalvarLocal();
    _aprSalvarNuvem();
    return xpGanho;
  }

  // "Começar do zero": pula o teste sem penalidade nenhuma — nível 0,
  // nivelamento fechado, menu normal com a u1 desbloqueada.
  function _aprPularPlacement() {
    if (!_aprProg().placementDone) _aprAplicarPlacement(0);
    _aprPlacement = null;
    _aprPlacementFase = null;
    _aprPlacementRefazer = false;
    _aprRenderStats();
    _aprVoltarMenu();
  }

  function _aprFinalizarPlacement() {
    var nivel = _aprCalcularNivelPlacement();
    var xpGanho = _aprAplicarPlacement(nivel);
    _aprMostrarPlacementResultado(nivel, xpGanho);
  }

  function _aprMostrarPlacementResultado(nivel, xpGanho) {
    var tela = document.getElementById('apr-tela-placement');
    if (!tela) { _aprRenderStats(); _aprVoltarMenu(); return; }
    _aprPlacementFase = 'resultado';
    var unidades = _aprUnidades();
    var proxima = unidades[nivel] || null;
    var owl, titulo, texto;
    var ondeEsta = unidades[_aprUnidadeAtualIdx()];
    if (_aprPlacementRefazer && !xpGanho && ondeEsta) {
      owl = '/webp/owl-thumbsup.webp';
      titulo = 'Você já está no lugar certo';
      texto = 'O teste não liberou unidade nova. Siga de onde parou: <b>' + ondeEsta.titulo + '</b>.';
    } else if (!nivel) {
      owl = '/webp/owl-wave.webp';
      titulo = 'Vamos começar do começo!';
      texto = 'Sem pressa — você começa pela primeira unidade e constrói a base direitinho.';
    } else if (!proxima) {
      owl = '/webp/owl-trophy.webp';
      titulo = 'Você mandou muito bem! 🏆';
      texto = 'Acertou tudo: todas as unidades disponíveis já entraram como concluídas. Conteúdo novo vem por aí!';
    } else {
      owl = (nivel >= 2) ? '/webp/owl-trophy.webp' : '/webp/owl-thumbsup.webp';
      titulo = 'Nível encontrado! 🎉';
      texto = 'Você já domina ' + nivel + (nivel === 1 ? ' unidade' : ' unidades') +
        '. Vamos direto para <b>' + proxima.titulo + '</b>.';
    }
    tela.innerHTML =
      (nivel ? _aprConfeteHtml() : '') +
      '<div class="apr-place-centro">' +
      '<img src="' + owl + '" alt="" class="apr-resultado-owl" onerror="this.style.display=\'none\'">' +
      '<div class="apr-resultado-eyebrow">Teste de nível</div>' +
      '<h2 class="apr-resultado-titulo">' + titulo + '</h2>' +
      '<p class="apr-place-texto">' + texto + '</p>' +
      (xpGanho ? '<div class="apr-resultado-stats"><div class="apr-resultado-stat apr-resultado-xp"><span>⭐</span>+' + xpGanho + ' XP</div></div>' : '') +
      '<button type="button" class="apr-resultado-btn" id="apr-place-ver">Ver unidades</button>' +
      '</div>';
    var btn = document.getElementById('apr-place-ver');
    if (btn) btn.addEventListener('click', function () {
      _aprPlacementFase = null;
      _aprPlacementRefazer = false;
      _aprRenderStats();
      _aprVoltarMenu();
    });
    _aprMostrarTela('placement');
  }

  /* ── Tela 1: menu de unidades ──────────────────────────────── */
  function _aprRenderMenu() {
    var wrap = document.getElementById('apr-menu-unidades');
    if (!wrap) return;
    var unidades = _aprUnidades();
    var atualIdx = _aprUnidadeAtualIdx();
    var html = _aprIdiomasHtml() + _aprHojeHtml(atualIdx);
    unidades.forEach(function (u, idx) {
      var prog = _aprProgressoUnidade(u.id);
      var total = u.licoes.length;
      var feitas = u.licoes.filter(function (l) { return prog.completedLessons.indexOf(l.id) !== -1; }).length;
      var desbloqueada = _aprUnidadeDesbloqueada(idx);
      var completa = feitas === total;
      var atual = idx === atualIdx;
      // Coruja da unidade atual: presença de personagem real na tela de
      // unidades (não só decoração) — só aparece na unidade em andamento
      // e ainda não concluída (a concluída já tem a owl-trophy no ícone).
      html += '<button type="button" class="apr-unidade-card' +
        (desbloqueada ? '' : ' apr-unidade-bloqueada') +
        (completa ? ' apr-unidade-completa' : '') +
        (atual ? ' apr-unidade-atual' : '') +
        '" data-unidade="' + u.id + '"' + (desbloqueada ? '' : ' aria-disabled="true"') + '>' +
        (atual && !completa ? '<img src="/webp/owl-wave.webp" class="apr-unidade-atual-owl" alt="" onerror="this.style.display=\'none\'">' : '') +
        '<div class="apr-unidade-icone">' + (desbloqueada ? u.icone : '<i class="fa fa-lock"></i>') +
        (completa ? '<img src="/webp/owl-trophy.webp" class="apr-unidade-owl-mini" alt="" onerror="this.style.display=\'none\'">' : '') +
        '</div>' +
        '<div class="apr-unidade-corpo">' +
        '<div class="apr-unidade-titulo">' + u.titulo + '</div>' +
        '<div class="apr-unidade-sub">Nível ' + (idx + 1) + ' · ' + (completa ? 'concluída ✓' : feitas + '/' + total + ' lições') + '</div>' +
        '<div class="apr-unidade-barra"><div class="apr-unidade-barra-fill" style="width:' + Math.round((total ? feitas / total : 0) * 100) + '%"></div></div>' +
        '</div>' +
        (desbloqueada ? '<i class="fa fa-chevron-right apr-unidade-seta"></i>' : '') +
        '</button>';
    });
    if (atualIdx !== -1 && _aprPlacementPerguntas().length) {
      html += '<button type="button" class="apr-place-btn-sec apr-menu-teste" id="apr-menu-teste">Pular unidades: teste de nível</button>';
    }
    wrap.innerHTML = html;
    wrap.querySelectorAll('.apr-unidade-card').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!btn.classList.contains('apr-unidade-bloqueada')) { _aprAbrirUnidade(btn.dataset.unidade); return; }
        _aprAvisar('Termine “' + unidades[atualIdx].titulo + '” para chegar aqui');
      });
    });
    wrap.querySelectorAll('.apr-idiomas button').forEach(function (b) {
      b.addEventListener('click', function () { if (b.dataset.idioma !== _aprIdioma) _aprTrocarIdioma(b.dataset.idioma); });
    });
    var teste = document.getElementById('apr-menu-teste');
    if (teste) teste.addEventListener('click', function () { _aprMostrarPlacementIntro(true); });
    var cont = document.getElementById('apr-hoje-continuar');
    if (cont) cont.addEventListener('click', function () {
      _aprUnidadeAtualId = cont.dataset.unidade;
      _aprAbrirLicao(cont.dataset.unidade, cont.dataset.licao);
    });
    var rev = document.getElementById('apr-hoje-revisar');
    if (rev) rev.addEventListener('click', _aprAbrirRevisao);
  }

  function _aprAvisar(texto) {
    if (typeof showToastSimples === 'function') showToastSimples(texto, '/webp/owl-tip.webp');
  }

  function _aprIdiomasHtml() {
    return '<div class="apr-idiomas" role="group" aria-label="Idioma">' + Object.keys(APR_IDIOMAS).map(function (id) {
      return '<button type="button" data-idioma="' + id + '" aria-pressed="' + (id === _aprIdioma) + '">' + APR_IDIOMAS[id].bandeira + ' ' + APR_IDIOMAS[id].titulo + '</button>';
    }).join('') + '</div>';
  }

  // Os dois atalhos do topo do menu: a próxima lição e a revisão do dia.
  function _aprHojeHtml(atualIdx) {
    var html = '';
    var u = _aprUnidades()[atualIdx];
    if (u) {
      var iL = _aprLicaoAtualIdx(u, atualIdx, _aprProgressoUnidade(u.id));
      var l = u.licoes[iL];
      if (l) {
        html += '<button type="button" class="apr-hoje apr-hoje-continuar" id="apr-hoje-continuar" data-unidade="' + u.id + '" data-licao="' + l.id + '">' +
          '<span class="apr-hoje-ico"><i class="fa fa-play"></i></span>' +
          '<span class="apr-hoje-txt"><b>' + (_aprTemProgresso(_aprProg()) ? 'Continuar' : 'Começar') + '</b><small>' + u.titulo + ' · ' + l.titulo + '</small></span></button>';
      }
    }
    var aprendidas = _aprPalavrasAprendidas().length;
    if (aprendidas) {
      var fila = _aprFilaRevisao().length;
      html += '<button type="button" class="apr-hoje apr-hoje-revisar' + (fila ? ' apr-hoje-pendente' : '') + '" id="apr-hoje-revisar">' +
        '<span class="apr-hoje-ico"><i class="fa ' + (fila ? 'fa-redo' : 'fa-check') + '"></i></span>' +
        '<span class="apr-hoje-txt"><b>' + (fila ? 'Revisar ' + Math.min(fila, APR_REV_POR_VEZ) + (fila === 1 ? ' palavra' : ' palavras') : 'Revisão em dia') + '</b>' +
        '<small>' + aprendidas + ' palavras aprendidas' + (fila ? '' : ' · treinar mesmo assim') + '</small></span></button>';
    }
    return html ? '<div class="apr-hoje-linha">' + html + '</div>' : '';
  }

  /* ── Revisão do dia (repetição espaçada) ───────────────────────
     Cada palavra tem uma caixa: acertou na data certa, sobe de caixa e
     demora mais pra voltar; errou, volta pra caixa 0 e fica pra hoje.
     Guardado em _aprRev() = { "Hello": [caixa, "AAAA-MM-DD"] }, só no
     aparelho: a regra do Firestore não aceita campo novo, e a LISTA de
     palavras sai das lições concluídas (essas sim na nuvem). Trocar de
     celular só zera a agenda, nunca as palavras. ─────────────────── */
  var APR_REV_DIAS = [0, 1, 3, 7, 14, 30, 60];
  var APR_REV_POR_VEZ = 10;

  function _aprPalavrasDaUnidade(u) {
    var todas = [];
    ((u && u.licoes) || []).forEach(function (l) { todas = todas.concat(_aprPalavrasDaLicao(l)); });
    return todas;
  }
  function _aprPalavrasDaLicao(l) {
    var todas = [];
    (l.blocos || []).forEach(function (b) { todas = todas.concat(b.palavras || []); });
    return todas;
  }

  function _aprPalavrasAprendidas() {
    var todas = [];
    _aprUnidades().forEach(function (u) {
      var feitas = _aprProgressoUnidade(u.id).completedLessons;
      u.licoes.forEach(function (l) { if (feitas.indexOf(l.id) !== -1) todas = todas.concat(_aprPalavrasDaLicao(l)); });
    });
    return todas;
  }

  // Palavra aprendida antes desta revisão existir (ou pulada no teste de
  // nível) não tem agenda: conta como caixa 1, pra hoje.
  function _aprRevItem(p) { return _aprRev()[p.en] || [1, '']; }

  function _aprFilaRevisao() {
    var hoje = _aprDataStr(0);
    return _aprEmbaralhar(_aprPalavrasAprendidas())
      .filter(function (p) { return _aprRevItem(p)[1] <= hoje; })
      .sort(function (a, b) {
        var x = _aprRevItem(a), y = _aprRevItem(b);
        return (x[0] - y[0]) || (x[1] < y[1] ? -1 : (x[1] > y[1] ? 1 : 0));
      });
  }

  function _aprRevMarcar(p, acertou) {
    if (!p || !p.en) return;
    var hoje = _aprDataStr(0);
    var item = _aprRev()[p.en] || (_aprLicaoAtual && _aprLicaoAtual.revisao ? [1, ''] : [0, '']);
    if (!acertou) _aprRev()[p.en] = [0, hoje];
    else if (item[1] <= hoje) { // antes da hora, acertar não conta
      var caixa = Math.min(item[0] + 1, APR_REV_DIAS.length - 1);
      _aprRev()[p.en] = [caixa, _aprDataStr(APR_REV_DIAS[caixa])];
    }
    if (_aprLicaoAtual && _aprLicaoAtual.revisao) _aprSalvarLocal(); // sair no meio não perde
  }

  function _aprAbrirRevisao() {
    var fila = _aprFilaRevisao();
    if (!fila.length) fila = _aprEmbaralhar(_aprPalavrasAprendidas()).sort(function (a, b) { return _aprRevItem(a)[0] - _aprRevItem(b)[0]; });
    var palavras = _aprEmbaralhar(fila.slice(0, APR_REV_POR_VEZ));
    if (!palavras.length) return;
    var passos = [];
    var pares = palavras.length >= 8 ? palavras.splice(0, 4) : [];
    palavras.forEach(function (p, i) { passos.push(i % 3 === 1 ? _aprGerarOuvir(p, []) : _aprGerarEscolha(p, [])); });
    if (pares.length) passos.splice(3, 0, _aprGerarParear(pares));
    _aprIniciarLicao({ revisao: true, passos: passos });
  }

  /* ── Tela 2: lições de uma unidade ─────────────────────────── */
  var _aprUnidadeAtualId = null;

  // SEM linha conectora (removida a pedido — só as bolhas, mais "ar" entre
  // elas, sensação de caminho que sobe/desce sem poluição visual). Volta a
  // ser flexbox simples em coluna: .apr-licao-esq/.apr-licao-dir (ver
  // styles.css) alternam a margem lateral pra dar o zigue-zague só com o
  // posicionamento das próprias bolhas, sem precisar de SVG nem CSS Grid.
  function _aprAbrirUnidade(unidadeId) {
    var unidade = _aprUnidade(unidadeId);
    if (!unidade) return;
    _aprUnidadeAtualId = unidadeId;
    var idxUnidade = _aprUnidades().indexOf(unidade);
    var prog = _aprProgressoUnidade(unidadeId);
    var licaoAtualIdx = _aprLicaoAtualIdx(unidade, idxUnidade, prog);

    var head = document.getElementById('apr-unidade-head');
    if (head) {
      head.innerHTML = '<div class="apr-unidade-head-icone">' + unidade.icone + '</div>' +
        '<h2 class="apr-unidade-head-titulo">' + unidade.titulo + '</h2>' +
        '<img src="/webp/owl-wave.webp" class="apr-unidade-head-owl" alt="" onerror="this.style.display=\'none\'">';
    }
    var lista = document.getElementById('apr-lista-licoes');
    if (lista) {
      lista.setAttribute('data-unidade', unidadeId); // dá cor própria às bolhas (ver CSS)
      var html = '';
      unidade.licoes.forEach(function (l, idx) {
        var feita = prog.completedLessons.indexOf(l.id) !== -1;
        var desbloqueada = _aprLicaoDesbloqueada(unidade, idxUnidade, idx);
        html += '<button type="button" class="apr-licao-item' +
          (feita ? ' apr-licao-feita' : '') + (desbloqueada ? '' : ' apr-licao-bloqueada') +
          (idx === licaoAtualIdx ? ' apr-licao-atual' : '') +
          (idx % 2 === 0 ? ' apr-licao-esq' : ' apr-licao-dir') +
          '" data-licao="' + l.id + '"' + (desbloqueada ? '' : ' aria-disabled="true"') + '>' +
          '<div class="apr-licao-bolha">' + (feita ? '<i class="fa fa-check"></i>' : (desbloqueada ? (idx + 1) : '<i class="fa fa-lock"></i>')) +
          (feita ? '<i class="fa fa-star apr-licao-star"></i>' : '') +
          '</div>' +
          '<div class="apr-licao-titulo">' + l.titulo + '</div>' +
          '</button>';
      });
      lista.innerHTML = html;
      lista.querySelectorAll('.apr-licao-item').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (btn.classList.contains('apr-licao-bloqueada')) _aprAvisar('Faça a lição anterior primeiro');
          else _aprAbrirLicao(unidadeId, btn.dataset.licao);
        });
      });
      _aprRenderPalavras(lista, unidade, prog);
    }
    _aprMostrarTela('unidade');
    var telaU = document.getElementById('apr-tela-unidade');
    if (telaU) telaU.scrollTop = 0;
  }

  // "Palavras desta unidade": o que já foi aprendido aqui, pra consultar e
  // ouvir sem refazer a lição. Fechado por padrão.
  function _aprRenderPalavras(lista, unidade, prog) {
    var antigo = document.getElementById('apr-palavras');
    if (antigo) antigo.remove();
    var palavras = [];
    unidade.licoes.forEach(function (l) { if (prog.completedLessons.indexOf(l.id) !== -1) palavras = palavras.concat(_aprPalavrasDaLicao(l)); });
    if (!palavras.length) return;
    var det = document.createElement('details');
    det.id = 'apr-palavras';
    det.className = 'apr-palavras';
    det.innerHTML = '<summary>Palavras que você já viu aqui (' + palavras.length + ')</summary>';
    palavras.forEach(function (p) { det.appendChild(_aprCriarLinhaPalavra(p)); });
    lista.parentNode.appendChild(det);
  }

  // Linha inglês + português com som (tela "Vamos aprender" e lista acima).
  function _aprCriarLinhaPalavra(p) {
    var row = document.createElement('div');
    row.className = 'apr-voc-item';
    row.innerHTML = '<div class="apr-voc-textos"><div class="apr-voc-en" lang="' + _aprIdioma + '">' + p.en + '</div><div class="apr-voc-pt">' + p.pt + '</div></div>';
    var som = _aprCriarBotaoAudio(p.en);
    if (som) {
      row.appendChild(som);
      row.addEventListener('click', function () { _aprFalarToque(p.en); });
    }
    return row;
  }

  function _aprVoltarMenu() {
    _aprRenderMenu();
    _aprMostrarTela('menu');
  }
  window._aprVoltarMenu = _aprVoltarMenu;

  /* ── Tela 3: motor de exercícios de uma lição ──────────────── */
  // Cada lição declara 2 "blocos" de 2 ou 3 palavras + 1 fraseFinal (ver
  // conteudo.js). O motor MONTA sozinho o roteiro de telas, nessa ordem:
  //   1) ensina o bloco 1 → 1 múltipla escolha desse bloco
  //   2) ensina o bloco 2 → 1 múltipla escolha desse bloco
  //   3) "parear" com todas as palavras da lição
  //   4) as palavras que ainda não caíram sozinhas: 1 de ouvir + 1 escolha
  //   5) monta a fraseFinal em português e depois em inglês
  //   6) reforço (condicional): o que foi errado volta antes do resultado
  // A revisão do dia usa o mesmo motor, com os passos já prontos (ver
  // _aprAbrirRevisao).
  var _aprLicaoAtual = null; // { unidadeId, licaoId, revisao, passos, idx, acertos, totalPontuavel, combo, errosPalavras, errosFrases, passoAtual }

  // Banco de distratores: as palavras de TODAS as lições de TODAS as
  // unidades, com o índice da unidade de cada uma.
  var _aprBanco = null;
  function _aprPalavrasGlobais() {
    if (_aprBanco) return _aprBanco;
    _aprBanco = [];
    _aprUnidades().forEach(function (u, i) {
      _aprPalavrasDaUnidade(u).forEach(function (p) { _aprBanco.push({ p: p, u: i }); });
    });
    return _aprBanco;
  }

  // Quase sinônimos: nunca aparecem como opção errada um do outro (as duas
  // respostas estariam certas). Os do espanhol moram no conteudo-es.js.
  var APR_PARECIDOS = [
    ['No problem', 'No worries', "You're welcome", "Don't worry"], ["I'm sorry", 'Excuse me'], ['Good night', 'At night'],
    ['I need', 'I would like'], ['I think so', 'I agree', "That's true"], ['Hello', 'Welcome!'], ['Near', 'Next to'],
    ['An appointment', 'The meeting'], ["I'll go", "I'm on my way"], ['Every day', 'Today'], ['Later', 'In the end'],
    ['Can you send it?', 'Send me a message'], ['Goodbye', 'Take care', 'See you tomorrow'], ['Free delivery', 'The delivery']
  ];
  function _aprSaoParecidas(a, b) {
    return (_aprConteudo().parecidos || APR_PARECIDOS).some(function (g) { return g.indexOf(a) !== -1 && g.indexOf(b) !== -1; });
  }

  // Opções erradas que confundem de verdade: tamanho parecido, pergunta com
  // pergunta, de preferência de unidade que a pessoa já alcançou. (Antes o
  // sorteio era cego, e "Nós" aparecia como opção pra "What's your name?".)
  // 'campo' é 'en' ou 'pt' (o idioma das OPÇÕES, não da pergunta).
  function _aprDistratores(palavra, campo, excluir, n) {
    var fora = excluir.map(function (p) { return p.en; }).concat([palavra.en]);
    var alvo = palavra[campo], nPal = alvo.split(' ').length, perg = /\?$/.test(alvo);
    var banco = _aprPalavrasGlobais(), uAlvo = 0;
    banco.forEach(function (x) { if (x.p === palavra) uAlvo = x.u; });
    return banco.filter(function (x) { return fora.indexOf(x.p.en) === -1 && !_aprSaoParecidas(palavra.en, x.p.en); })
      .map(function (x) {
        var t = x.p[campo];
        var d = Math.abs(t.split(' ').length - nPal) + (/\?$/.test(t) !== perg ? 2 : 0) +
          (x.u > uAlvo ? 1.5 : 0) + (x.u === uAlvo ? -0.7 : 0) + Math.random() * 1.6;
        return { t: t, d: d };
      })
      .sort(function (a, b) { return a.d - b.d; }).slice(0, n).map(function (x) { return x.t; });
  }

  // Gera 1 múltipla escolha pra UMA palavra. Direção (pt-en/en-pt) sorteada
  // se não vier; excluirExtra são as palavras ensinadas junto agora.
  function _aprGerarEscolha(palavra, excluirExtra, direcao) {
    direcao = direcao || _aprSortear(['pt-en', 'en-pt']);
    var enPt = (direcao === 'en-pt'); // pergunta em inglês, responde em português
    var campo = enPt ? 'pt' : 'en';
    var correta = palavra[campo];
    var opcoes = _aprEmbaralhar([correta].concat(_aprDistratores(palavra, campo, excluirExtra || [], 3)));
    return { tipo: 'escolha', direcao: direcao, pergunta: enPt ? palavra.en : palavra.pt, opcoes: opcoes, correta: correta, _refPalavra: palavra };
  }

  // "Ouça e escolha": só o som, 4 opções em inglês. Sem voz em inglês no
  // aparelho, vira uma múltipla escolha comum.
  function _aprGerarOuvir(palavra, excluirExtra) {
    if (!_aprPodeOuvir()) return _aprGerarEscolha(palavra, excluirExtra);
    var ex = _aprGerarEscolha(palavra, excluirExtra, 'pt-en');
    ex.tipo = 'ouvir';
    return ex;
  }

  function _aprGerarParear(palavras) {
    return { tipo: 'parear', pares: palavras.map(function (p) { return [p.pt, p.en]; }), _palavras: palavras };
  }

  // Guarda o que foi errado pra voltar no reforço do fim (sem repetir).
  function _aprRegistrarErroPalavra(palavra) {
    if (!_aprLicaoAtual || !palavra) return;
    var jaTem = _aprLicaoAtual.errosPalavras.some(function (p) { return p.en === palavra.en; });
    if (!jaTem) _aprLicaoAtual.errosPalavras.push(palavra);
  }

  /* ── Fichas do "monte a frase" ─────────────────────────────────
     Sem pontuação e em minúscula: "Olá," e "dia!" entregavam a primeira e
     a última palavra, e um "Para" no lugar do "para" dava errado mesmo com
     a frase certa. Nome próprio, dia da semana em inglês e "I" ficam. */
  var APR_MAIUSCULAS = /^(I|I'm|I'll|Angatuba|Ana|Paulo|WhatsApp|Monday|Friday|Saturday|Sunday)$/;
  function _aprFicha(t) {
    t = String(t).replace(/^[.,!?¿¡:;]+|[.,!?:;]+$/g, '');
    return APR_MAIUSCULAS.test(t) ? t : t.toLowerCase();
  }
  function _aprFichas(lista) { return lista.map(_aprFicha).filter(function (t) { return t && t !== '—'; }); }

  // Forma única pra comparar: "por favor" e "amanhã" podem vir no começo ou
  // no fim ("Amanhã me manda uma mensagem" também está certo).
  var APR_MOVEIS = ['ontem', 'hoje', 'amanhã', 'mais tarde', 'semana que vem', 'de manhã', 'no sábado', 'na segunda-feira',
    'yesterday', 'today', 'tomorrow', 'later', 'next week', 'in the morning', 'on saturday', 'on monday',
    'ayer', 'hoy', 'mañana', 'más tarde', 'la próxima semana', 'por la mañana', 'el lunes'];
  function _aprFraseCanonica(fichas) {
    var f = ' ' + fichas.join(' ').toLowerCase() + ' ';
    ['por favor', 'please'].forEach(function (c) { if (f.indexOf(' ' + c + ' ') !== -1) f = f.replace(' ' + c + ' ', ' ') + c + ' '; });
    APR_MOVEIS.forEach(function (m) { if (f.indexOf(' ' + m + ' ') === 0) f = f.slice(m.length + 1) + m + ' '; });
    return f.trim();
  }

  // Frase final em português (lingua 'pt', lê em inglês e monta em
  // português) ou em inglês (o contrário: é aqui que se produz inglês).
  function _aprGerarFormar(licao, lingua) {
    var fr = licao.fraseFinal;
    if (lingua === 'pt') {
      return { tipo: 'formar', lingua: 'pt', mostrar: fr.en, falar: fr.en, partes: _aprFichas(fr.pt), distratores: _aprFichas(fr.distratores || []), inteira: fr.pt.join(' '), aceitas: fr.aceitas || [], _licao: licao };
    }
    var partes = _aprFichas(fr.en.split(' '));
    var usadas = partes.map(function (t) { return t.toLowerCase(); }), extras = [];
    var curtas = _aprIdioma === 'es'
      ? ['a', 'el', 'la', 'los', 'las', 'un', 'una', 'de', 'en', 'y', 'o', 'es', 'mi', 'con', 'para', 'por', 'se', 'me', 'te', 'tu', 'que', 'muy']
      : ['a', 'an', 'the', 'is', 'it', "it's", 'i', "i'm", "i'll", 'to', 'of', 'in', 'on', 'at', 'please'];
    _aprEmbaralhar(_aprPalavrasDaLicao(licao)).forEach(function (p) {
      _aprFichas(p.en.split(' ')).forEach(function (t) {
        var k = t.toLowerCase();
        if (extras.length < 2 && usadas.indexOf(k) === -1 && curtas.indexOf(k) === -1) { usadas.push(k); extras.push(t); }
      });
    });
    return { tipo: 'formar', lingua: 'en', mostrar: fr.pt.join(' '), falar: fr.en, partes: partes, distratores: extras, inteira: fr.en, aceitas: fr.aceitasEn || [], _licao: licao };
  }

  // Monta o roteiro principal (sem o reforço, que é condicional e só
  // decidido no fim — ver _aprRenderPasso).
  function _aprMontarRoteiro(licao) {
    var passos = [], sobram = [];
    (licao.blocos || []).forEach(function (bloco) {
      passos.push({ tipo: 'ensinarPar', titulo: licao.titulo, palavras: bloco.palavras, exemplo: bloco.exemplo, dica: bloco.dica });
      var ordem = _aprEmbaralhar(bloco.palavras);
      passos.push(_aprGerarEscolha(ordem[0], ordem.slice(1)));
      sobram = sobram.concat(ordem.slice(1));
    });
    var todas = _aprPalavrasDaLicao(licao);
    if (todas.length) passos.push(_aprGerarParear(todas));
    sobram = _aprEmbaralhar(sobram);
    if (sobram[0]) passos.push(_aprGerarOuvir(sobram[0], []));
    if (sobram[1]) passos.push(_aprGerarEscolha(sobram[1], []));
    if (licao.fraseFinal) {
      passos.push(_aprGerarFormar(licao, 'pt'));
      passos.push(_aprGerarFormar(licao, 'en'));
    }
    return passos;
  }

  function _aprAbrirLicao(unidadeId, licaoId) {
    var unidade = _aprUnidade(unidadeId);
    var licao = unidade && _aprLicao(unidade, licaoId);
    if (!licao) return;
    _aprUnidadeAtualId = unidadeId;
    _aprIniciarLicao({ unidadeId: unidadeId, licaoId: licaoId, passos: _aprMontarRoteiro(licao) });
  }

  function _aprIniciarLicao(dados) {
    _aprLicaoAtual = {
      unidadeId: dados.unidadeId || null, licaoId: dados.licaoId || null, revisao: !!dados.revisao, passos: dados.passos, idx: 0,
      acertos: 0, totalPontuavel: 0, combo: 0, inicio: Date.now(), pct: 0,
      errosPalavras: [], errosFrases: [], reforcoAdicionado: false, passoAtual: null
    };
    _aprFecharConfirma();
    _aprGarantirComboBadge();
    _aprMostrarTela('licao');
    _aprRenderPasso();
  }

  // Despacha o passo atual do roteiro. Ao chegar no fim, decide o reforço
  // (uma vez só): o que foi errado volta e o roteiro continua; sem erros,
  // conclui. O reforço não conta na nota (ela é a da primeira tentativa).
  function _aprRenderPasso() {
    if (!_aprLicaoAtual) return;
    var passo = _aprLicaoAtual.passos[_aprLicaoAtual.idx];
    if (!passo) {
      var erros = _aprLicaoAtual.errosPalavras, frases = _aprLicaoAtual.errosFrases;
      if (!_aprLicaoAtual.reforcoAdicionado && (erros.length || frases.length)) {
        _aprLicaoAtual.reforcoAdicionado = true;
        erros.forEach(function (p) { _aprLicaoAtual.passos.push(_aprGerarEscolha(p, [])); });
        frases.forEach(function (f) { _aprLicaoAtual.passos.push(_aprGerarFormar(f._licao, f.lingua)); });
        _aprRenderPasso();
        return;
      }
      _aprConcluirLicao();
      return;
    }
    _aprAtualizarBarraLicao();
    if (passo.tipo === 'ensinarPar') _aprRenderEnsinarPar(passo);
    else _aprRenderExercicioPasso(passo);
    var corpo = document.getElementById('apr-exercicio-corpo');
    if (corpo) {
      corpo.scrollTop = 0;
      corpo.style.animation = 'none'; void corpo.offsetWidth; corpo.style.animation = ''; // a entrada roda a cada passo
    }
  }

  function _aprProximoPasso() {
    if (!_aprLicaoAtual) return;
    _aprCalar();
    _aprLicaoAtual.idx++;
    _aprRenderPasso();
  }

  // Tela "Vamos aprender": as palavras de UM bloco (inglês em destaque +
  // tradução + áudio), uma frase de exemplo e, às vezes, uma dica curta,
  // antes do exercício imediato. Usa o container #apr-exercicio-corpo.
  function _aprRenderEnsinarPar(passo) {
    var corpo = document.getElementById('apr-exercicio-corpo');
    if (!corpo) return;
    _aprLicaoAtual.passoAtual = passo;
    var owl = _aprSortear(['/webp/owl-wave.webp', '/webp/owl-idea.webp', '/webp/owl-point.webp']);
    corpo.innerHTML =
      '<div class="apr-ensinar-topo">' +
      '<img src="' + owl + '" alt="" class="apr-ensinar-owl" onerror="this.style.display=\'none\'">' +
      '<div class="apr-ensinar-cabecalho">' +
      '<div class="apr-ex-instrucao">Vamos aprender</div>' +
      '<h2 class="apr-ensinar-titulo">' + passo.titulo + '</h2>' +
      '</div></div>' +
      '<div class="apr-voc-lista" id="apr-voc-lista"></div>' +
      (passo.exemplo
        ? '<div class="apr-exemplo"><div class="apr-exemplo-label">Exemplo</div>' +
          '<div class="apr-exemplo-row"><div class="apr-exemplo-en" lang="' + _aprIdioma + '">' + passo.exemplo.en + '</div></div>' +
          '<div class="apr-exemplo-pt">' + passo.exemplo.pt + '</div></div>'
        : '') +
      (passo.dica ? '<div class="apr-dica"><i class="fa fa-lightbulb"></i><span>' + passo.dica + '</span></div>' : '');

    var lista = document.getElementById('apr-voc-lista');
    passo.palavras.forEach(function (p) { lista.appendChild(_aprCriarLinhaPalavra(p)); });
    if (passo.exemplo) {
      var somEx = _aprCriarBotaoAudio(passo.exemplo.en);
      if (somEx) corpo.querySelector('.apr-exemplo-row').appendChild(somEx);
    }
    _aprFalarSozinho((passo.exemplo && passo.exemplo.en) || passo.palavras.map(function (p) { return p.en; }).join(', '));

    // O botão "Continuar" mora em #apr-licao-rodape — elemento IRMÃO de
    // #apr-exercicio-corpo (ver index.html), fora da área que rola.
    var rodape = document.getElementById('apr-licao-rodape');
    if (rodape) {
      rodape.classList.remove('apr-licao-rodape-oculto'); // desfaz estado deixado por um "parear" anterior
      rodape.innerHTML = '<button type="button" class="apr-resultado-btn apr-ensinar-praticar" id="apr-ensinar-praticar">Continuar</button>';
      document.getElementById('apr-ensinar-praticar').addEventListener('click', function () { _aprProximoPasso(); });
    }
  }

  // Botão X da lição (index.html). Com a lição já começada, pergunta antes.
  function _aprSairLicao() {
    if (_aprPedirSaida()) return;
    _aprSairDeVez();
  }
  window._aprSairLicao = _aprSairLicao;

  function _aprSairDeVez() {
    var revisao = _aprLicaoAtual && _aprLicaoAtual.revisao;
    _aprFecharConfirma();
    _aprCalar();
    _aprLicaoAtual = null;
    if (revisao || !_aprUnidadeAtualId) _aprVoltarMenu();
    else _aprAbrirUnidade(_aprUnidadeAtualId);
  }

  function _aprFecharConfirma() {
    var c = document.getElementById('apr-confirma');
    if (c) c.remove();
    return !!c;
  }

  // Mostra "sair agora?" quando há algo a perder. Retorna true se segurou a
  // saída. Um segundo "voltar" com a pergunta aberta sai de verdade.
  function _aprPedirSaida() {
    if (_aprFecharConfirma() || !_aprLicaoAtual || !_aprLicaoAtual.idx) return false;
    _aprHistIr(_aprLicaoAtual.revisao ? 2 : 3); // o "voltar" gastou a entrada: devolve
    var div = document.createElement('div');
    div.id = 'apr-confirma';
    div.className = 'apr-confirma';
    div.setAttribute('role', 'alertdialog');
    div.setAttribute('aria-label', 'Sair da lição?');
    div.innerHTML =
      '<div class="apr-confirma-caixa">' +
      '<img src="/webp/owl-surprised.webp" alt="" onerror="this.style.display=\'none\'">' +
      '<h3>Sair agora?</h3>' +
      '<p>' + (_aprLicaoAtual.revisao ? 'As palavras que você já respondeu ficam salvas.' : 'Se sair, esta lição recomeça do início.') + '</p>' +
      '<button type="button" class="apr-resultado-btn" id="apr-confirma-ficar">Continuar aqui</button>' +
      '<button type="button" class="apr-place-btn-sec" id="apr-confirma-sair">Sair</button>' +
      '</div>';
    document.getElementById('apr-tela-licao').appendChild(div);
    document.getElementById('apr-confirma-ficar').addEventListener('click', _aprFecharConfirma);
    document.getElementById('apr-confirma-sair').addEventListener('click', _aprSairDeVez);
    document.getElementById('apr-confirma-ficar').focus();
    return true;
  }

  function _aprAtualizarBarraLicao() {
    var fill = document.getElementById('apr-licao-barra-fill');
    if (!fill || !_aprLicaoAtual) return;
    // Nunca anda pra trás, nem quando o reforço aumenta o roteiro.
    _aprLicaoAtual.pct = Math.max(_aprLicaoAtual.pct, Math.min(95, Math.round((_aprLicaoAtual.idx / _aprLicaoAtual.passos.length) * 100)));
    fill.style.width = _aprLicaoAtual.pct + '%';
  }

  // Combo de acertos seguidos: mostrado de forma sutil no topo (dentro de
  // .apr-licao-topo, ao lado da barra de progresso já existente no HTML
  // estático). Criado uma vez via JS na primeira lição — evita mexer no
  // esqueleto do index.html só por causa de um badge que só existe quando
  // combo >= 2 (fica vazio/oculto o resto do tempo, ver :empty no CSS).
  function _aprGarantirComboBadge() {
    var topo = document.querySelector('#apr-tela-licao .apr-licao-topo');
    if (topo && !document.getElementById('apr-licao-combo')) {
      var el = document.createElement('div');
      el.id = 'apr-licao-combo';
      el.className = 'apr-licao-combo';
      topo.appendChild(el);
    }
    var badge = document.getElementById('apr-licao-combo');
    if (badge) badge.textContent = ''; // reseta ao abrir uma lição nova
  }

  function _aprRegistrarCombo(acertou) {
    if (!_aprLicaoAtual) return;
    _aprLicaoAtual.combo = acertou ? ((_aprLicaoAtual.combo || 0) + 1) : 0;
    _aprAtualizarComboUI();
  }

  function _aprAtualizarComboUI() {
    var el = document.getElementById('apr-licao-combo');
    if (!el) return;
    var combo = (_aprLicaoAtual && _aprLicaoAtual.combo) || 0;
    if (combo >= 2) {
      el.textContent = '🔥 Combo x' + combo;
      el.classList.remove('apr-combo-pop');
      void el.offsetWidth; // reforça a animação a cada novo acerto
      el.classList.add('apr-combo-pop');
    } else {
      el.textContent = '';
    }
  }

  /* ── Rodapé fixo dos exercícios: botão VERIFICAR → feedback → CONTINUAR.
     Um único botão troca de fase (dataset.fase) em vez de dois elementos —
     cada tipo de exercício só precisa registrar em _aprExVerificarFn como
     conferir a resposta atual (chamado na hora de Verificar) e habilitar
     o botão via _aprExHabilitarVerificar quando já houver algo pra checar.
     "parear" foge um pouco desse padrão (cada par já se autoconfere na
     hora do toque, como no Duolingo real) — usa _aprExRodapeOculto e só
     mostra o CONTINUAR quando todos os pares já foram formados. ────── */
  var _aprExVerificarFn = null;

  function _aprExHabilitarVerificar() {
    var btn = document.getElementById('apr-ex-verificar');
    if (btn && btn.dataset.fase === 'verificar') btn.disabled = false;
  }

  function _aprExOnClickRodape() {
    var btn = document.getElementById('apr-ex-verificar');
    if (!btn) return;
    if (btn.dataset.fase === 'verificar') {
      if (!_aprExVerificarFn || !_aprLicaoAtual) return;
      var acertou = !!_aprExVerificarFn();
      var ex = _aprLicaoAtual.passoAtual;
      if (ex._refPalavra) {
        _aprRevMarcar(ex._refPalavra, acertou);
        if (!acertou) _aprRegistrarErroPalavra(ex._refPalavra);
      } else if (!acertou && ex.tipo === 'formar') _aprLicaoAtual.errosFrases.push(ex);
      _aprPontuar(acertou);
      _aprMostrarFeedback(acertou, _aprDetalheFeedback(ex, acertou));
      btn.textContent = 'Continuar';
      btn.classList.remove('apr-ex-verificar-certa', 'apr-ex-verificar-errada');
      btn.classList.add(acertou ? 'apr-ex-verificar-certa' : 'apr-ex-verificar-errada');
      btn.dataset.fase = 'continuar';
      btn.disabled = false;
    } else {
      _aprProximoPasso();
    }
  }

  // Nota = acertos de primeira. O reforço do fim não soma nem desconta.
  function _aprPontuar(acertou) {
    if (!_aprLicaoAtual.reforcoAdicionado) {
      _aprLicaoAtual.totalPontuavel++;
      if (acertou) _aprLicaoAtual.acertos++;
    }
    _aprRegistrarCombo(acertou);
  }

  // Linha de baixo do feedback: a resposta certa no erro; no exercício de
  // ouvir, também a tradução, que não aparece na tela.
  function _aprDetalheFeedback(ex, acertou) {
    if (ex.tipo === 'formar') return acertou ? '' : 'Resposta: <b>' + ex.inteira + '</b>';
    var p = ex._refPalavra;
    if (!p || (acertou && ex.tipo !== 'ouvir')) return '';
    return '<b>' + p.en + '</b> = ' + p.pt;
  }

  // Coruja "em repouso" no topo do exercício — varia por tipo pra dar a
  // sensação de personagem reagindo ao que está acontecendo na tela (aponta
  // pra pergunta, "pensa" na lacuna, procura os pares). Some pro estado de
  // acerto/erro em _aprMostrarFeedback.
  function _aprOwlIdle(tipo) {
    if (tipo === 'parear') return _aprSortear(['/webp/owl-search.webp', '/webp/owl-point.webp']);
    if (tipo === 'ouvir') return '/webp/owl-curious.webp';
    if (tipo === 'formar') return _aprSortear(['/webp/owl-idea.webp', '/webp/owl-point.webp']);
    return _aprSortear(['/webp/owl-point.webp', '/webp/owl-wave.webp', '/webp/owl-idea.webp']);
  }

  function _aprRenderExercicioPasso(ex) {
    if (!_aprLicaoAtual) return;
    var corpo = document.getElementById('apr-exercicio-corpo');
    if (!corpo) return;
    _aprLicaoAtual.passoAtual = ex;
    // Personagem sempre presente: a coruja + a "bolha de fala" com a
    // instrução/pergunta ficam fixas aqui; cada tipo de exercício só
    // preenche a bolha e a área de opções abaixo. O botão VERIFICAR/
    // CONTINUAR mora em #apr-licao-rodape — irmão de #apr-exercicio-corpo,
    // fora da área que rola (ver comentário em _aprRenderEnsinarPar e o
    // index.html). "parear" começa com o rodapé oculto (cada par já se
    // confere sozinho no toque).
    corpo.innerHTML =
      '<div class="apr-ex-topo">' +
      '<img src="' + _aprOwlIdle(ex.tipo) + '" alt="" class="apr-ex-owl" id="apr-ex-owl" onerror="this.style.display=\'none\'">' +
      '<div class="apr-ex-bolha" id="apr-ex-bolha"></div>' +
      '</div>' +
      '<div class="apr-ex-area" id="apr-ex-area"></div>';
    var bolha = document.getElementById('apr-ex-bolha');
    var area = document.getElementById('apr-ex-area');
    _aprExVerificarFn = null;
    var rodape = document.getElementById('apr-licao-rodape');
    if (rodape) {
      rodape.classList.toggle('apr-licao-rodape-oculto', ex.tipo === 'parear');
      rodape.innerHTML = '<button type="button" class="apr-resultado-btn apr-ex-verificar" id="apr-ex-verificar" disabled>Verificar</button>';
    }
    var btnVerificar = document.getElementById('apr-ex-verificar');
    if (btnVerificar) {
      btnVerificar.dataset.fase = 'verificar';
      btnVerificar.addEventListener('click', _aprExOnClickRodape);
    }
    if (ex.tipo === 'escolha') _aprRenderEscolha(bolha, area, ex);
    else if (ex.tipo === 'ouvir') _aprRenderOuvir(bolha, area, ex);
    else if (ex.tipo === 'parear') _aprRenderParear(bolha, area, ex);
    else if (ex.tipo === 'formar') _aprRenderFormar(bolha, area, ex);
  }

  // Letra menor pra frase longa (empurrava o botão de som pra fora da tela)
  // e pra palavra comprida ("Obrigado" quebrava no meio).
  function _aprTamPergunta(t) {
    var maior = Math.max.apply(null, t.split(/[ -]/).map(function (x) { return x.length; }));
    return t.length > 22 || maior > 9 ? ' apr-ex-pergunta-p' : (t.length > 11 || maior > 5 ? ' apr-ex-pergunta-m' : '');
  }

  // Só o som e 4 opções em inglês. "Não posso ouvir agora" troca este
  // passo (e os próximos de ouvir) por uma múltipla escolha comum.
  function _aprRenderOuvir(bolha, area, ex) {
    var p = ex._refPalavra;
    bolha.innerHTML =
      '<div class="apr-ex-instrucao">O que você ouviu?</div>' +
      '<div class="apr-ouvir-botoes">' +
      '<button type="button" class="apr-audio-btn apr-ouvir-normal" aria-label="Ouvir"><i class="fa fa-volume-up"></i></button>' +
      '<button type="button" class="apr-audio-btn apr-ouvir-lento" aria-label="Ouvir devagar">Devagar</button>' +
      '</div>';
    bolha.querySelector('.apr-ouvir-normal').addEventListener('click', function () { _aprFalar(p.en); });
    bolha.querySelector('.apr-ouvir-lento').addEventListener('click', function () { _aprFalar(p.en, true); });
    area.innerHTML = '<div class="apr-ex-opcoes" id="apr-ex-opcoes"></div>' +
      '<button type="button" class="apr-ouvir-pular" id="apr-ouvir-pular">Não posso ouvir agora</button>';
    _aprMontarOpcoes(ex.opcoes, ex.correta, false); // sem som nas opções: entregaria a resposta
    document.getElementById('apr-ouvir-pular').addEventListener('click', function () {
      if (!_aprLicaoAtual) return;
      _aprSemOuvir = true;
      _aprCalar();
      _aprLicaoAtual.passos = _aprLicaoAtual.passos.map(function (x, i) {
        return (i >= _aprLicaoAtual.idx && x.tipo === 'ouvir') ? _aprGerarEscolha(x._refPalavra, [], 'pt-en') : x;
      });
      _aprRenderPasso();
    });
    _aprFalarSozinho(p.en, true);
  }

  // Múltipla escolha (PT→EN ou EN→PT): pergunta + 4 opções, uma correta.
  // Ganha botão de áudio no lado que estiver em inglês: na pergunta quando
  // en-pt, nas opções quando pt-en (a própria _aprMontarOpcoes decide).
  function _aprRenderEscolha(bolha, area, ex) {
    var enPt = (ex.direcao === 'en-pt');
    var pergLabel = enPt ? 'Traduza para o português:' : 'Traduza para o ' + _aprInfo().nome + ':';
    var audioPergunta = enPt ? _aprCriarBotaoAudio(ex.pergunta) : null;
    if (audioPergunta) {
      bolha.innerHTML =
        '<div class="apr-ex-instrucao">' + pergLabel + '</div>' +
        '<div class="apr-ex-pergunta-row"><div class="apr-ex-pergunta' + _aprTamPergunta(ex.pergunta) + '" lang="' + _aprIdioma + '">' + ex.pergunta + '</div></div>';
      bolha.querySelector('.apr-ex-pergunta-row').appendChild(audioPergunta);
    } else {
      bolha.innerHTML =
        '<div class="apr-ex-instrucao">' + pergLabel + '</div>' +
        '<div class="apr-ex-pergunta' + _aprTamPergunta(ex.pergunta) + '">' + ex.pergunta + '</div>';
    }
    area.innerHTML = '<div class="apr-ex-opcoes" id="apr-ex-opcoes"></div>';
    // en-pt: pergunta em inglês, opções em português — então as opções
    // só são em inglês (e ganham áudio) no sentido pt-en. Mesmo valor do
    // hub.min.js publicado (o fonte passava enPt, invertido).
    _aprMontarOpcoes(ex.opcoes, ex.correta, /* opcoesEmIngles */ !enPt);
  }

  // Monta os botões de opção (reaproveitado por escolha).
  // Estilo Duolingo: tocar numa opção só SELECIONA (destaque azul) e
  // libera o botão VERIFICAR do rodapé; a conferência de verdade (travar,
  // marcar certo/errado, feedback) só roda quando o usuário toca em
  // Verificar — ver _aprExVerificarFn/_aprExOnClickRodape. opcoesEmIngles
  // controla se cada opção ganha um botão de áudio ao lado (irmão, nunca
  // aninhado — <button> não pode conter <button>).
  function _aprMontarOpcoes(opcoes, correta, opcoesEmIngles) {
    var wrap = document.getElementById('apr-ex-opcoes');
    if (!wrap) return;
    var selecionada = null;
    var comAudio = !!opcoesEmIngles && _aprSuportaAudio();
    var botoes = [];
    wrap.innerHTML = '';
    opcoes.forEach(function (opt) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'apr-ex-opt';
      btn.textContent = opt;
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        if (comAudio) _aprFalar(opt); // idem: estava no hub.min.js publicado
        botoes.forEach(function (b) { b.classList.remove('apr-ex-opt-selecionada'); });
        btn.classList.add('apr-ex-opt-selecionada');
        selecionada = opt;
        _aprExHabilitarVerificar();
      });
      botoes.push(btn);
      if (comAudio) {
        var row = document.createElement('div');
        row.className = 'apr-ex-opt-row';
        row.appendChild(btn);
        var botaoAudio = _aprCriarBotaoAudio(opt);
        if (botaoAudio) row.appendChild(botaoAudio);
        wrap.appendChild(row);
      } else {
        wrap.appendChild(btn);
      }
    });
    _aprExVerificarFn = function () {
      var acertou = (selecionada === correta);
      var pular = document.getElementById('apr-ouvir-pular');
      if (pular) pular.remove();
      botoes.forEach(function (b) {
        b.disabled = true;
        if (b.textContent === correta) b.classList.add('apr-certa');
        else if (b.textContent === selecionada) b.classList.add('apr-errada');
      });
      if (acertou && navigator.vibrate) { try { navigator.vibrate(35); } catch (e) {} }
      return acertou;
    };
  }

  /* ── Feedback de acerto/erro: a coruja do topo muda de cara, a tela
     pisca e uma faixa no rodapé diz o resultado e, no erro, a resposta
     certa. A faixa fica ACIMA do botão e só sai no Continuar: antes ela
     cobria o botão por quase 1 segundo e sumia antes de dar pra ler. ── */
  var _aprTextosCerto = ['Muito bem! 🎉', 'Isso aí! 🙌', 'Mandou bem!', 'Perfeito!', 'Você arrasou!'];
  var _aprTextosErrado = ['Quase!', 'Não foi dessa vez', 'Essa volta já já'];
  var _aprOwlsCerto = ['/webp/owl-thumbsup.webp', '/webp/owl-celebrate-pro.webp', '/webp/owl-tada.webp', '/webp/owl-love.webp'];
  var _aprOwlsErrado = ['/webp/owl-surprised.webp', '/webp/owl-thinking.webp'];

  function _aprSortear(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function _aprMostrarFeedback(acertou, detalhe) {
    var tela = document.getElementById('apr-tela-licao');
    if (!tela) return;
    if (typeof _uiSom === 'function') _uiSom(acertou ? 'sucesso' : 'erro');
    var owl = acertou ? _aprSortear(_aprOwlsCerto) : _aprSortear(_aprOwlsErrado);
    var texto = acertou ? _aprSortear(_aprTextosCerto) : _aprSortear(_aprTextosErrado);

    // A coruja-personagem no topo do exercício reage na hora.
    var owlEl = document.getElementById('apr-ex-owl');
    if (owlEl) {
      owlEl.src = owl;
      owlEl.classList.remove('apr-ex-owl-reagindo');
      void owlEl.offsetWidth; // força reflow pra reiniciar a animação
      owlEl.classList.add('apr-ex-owl-reagindo');
    }

    // Flash de cor forte na tela inteira — "cores saturadas em acerto/erro".
    tela.classList.remove('apr-tela-flash-certa', 'apr-tela-flash-errada');
    void tela.offsetWidth;
    tela.classList.add(acertou ? 'apr-tela-flash-certa' : 'apr-tela-flash-errada');
    setTimeout(function () { tela.classList.remove('apr-tela-flash-certa', 'apr-tela-flash-errada'); }, 700);

    var rodape = document.getElementById('apr-licao-rodape');
    if (!rodape) return;
    var div = document.createElement('div');
    div.className = 'apr-feedback-banner ' + (acertou ? 'apr-feedback-certa' : 'apr-feedback-errada');
    div.setAttribute('role', 'status');
    div.innerHTML =
      '<i class="fa ' + (acertou ? 'fa-check-circle' : 'fa-times-circle') + ' apr-feedback-icone"></i>' +
      '<div class="apr-feedback-texto">' + texto + (detalhe ? '<small>' + detalhe + '</small>' : '') + '</div>';
    rodape.insertBefore(div, rodape.firstChild);
  }

  // Parear: duas colunas (PT embaralhado / EN embaralhado). Toca uma
  // palavra de cada coluna, em qualquer ordem, pra formar o par; certo
  // trava em verde, errado pisca vermelho e libera pra tentar de novo.
  function _aprEmbaralhar(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  function _aprRenderParear(bolha, area, ex) {
    var esquerda = _aprEmbaralhar(ex.pares.map(function (p) { return p[0]; }));
    var direita = _aprEmbaralhar(ex.pares.map(function (p) { return p[1]; }));
    var mapaCorreto = {};
    ex.pares.forEach(function (p) { mapaCorreto[p[0]] = p[1]; });

    bolha.innerHTML = '<div class="apr-ex-instrucao">Toque para formar os pares:</div>';
    area.innerHTML =
      '<div class="apr-par-colunas">' +
      '<div class="apr-par-col" id="apr-par-esq"></div>' +
      '<div class="apr-par-col" id="apr-par-dir"></div>' +
      '</div>';

    var colEsq = document.getElementById('apr-par-esq');
    var colDir = document.getElementById('apr-par-dir');
    var sel = { esq: null, dir: null };   // { valor, el } de cada coluna
    var matched = 0;
    var total = ex.pares.length;
    var erradas = {};

    // Item simples (coluna esquerda, português — sem áudio).
    function criarItem(valor) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'apr-par-item';
      b.textContent = valor;
      return b;
    }

    // Item com botão de áudio ao lado (coluna direita, inglês). O botão é
    // IRMÃO do item numa div wrapper, nunca filho dele.
    function criarItemComAudio(valor) {
      var b = criarItem(valor);
      var botaoAudio = _aprCriarBotaoAudio(valor);
      if (!botaoAudio) return { el: b, btn: b };
      var row = document.createElement('div');
      row.className = 'apr-par-item-row';
      row.appendChild(b);
      row.appendChild(botaoAudio);
      return { el: row, btn: b };
    }

    function palavraDe(pt) { return ex._palavras.filter(function (p) { return p.pt === pt; })[0]; }

    // Seleciona de um lado (tocar de novo solta). Com os dois lados
    // escolhidos, confere na hora.
    function tocar(lado, valor, el) {
      if (el.classList.contains('apr-par-certa')) return;
      var antes = sel[lado];
      if (antes) antes.el.classList.remove('apr-par-selecionada');
      if (antes && antes.el === el) { sel[lado] = null; return; }
      sel[lado] = { valor: valor, el: el };
      el.classList.remove('apr-par-errada');
      el.classList.add('apr-par-selecionada');
      if (lado === 'dir' && typeof _uiSonsLigados === 'function' && _uiSonsLigados()) _aprFalar(valor);
      if (sel.esq && sel.dir) conferir();
    }

    function conferir() {
      var e = sel.esq, d = sel.dir;
      sel.esq = sel.dir = null;
      e.el.classList.remove('apr-par-selecionada');
      d.el.classList.remove('apr-par-selecionada');
      if (mapaCorreto[e.valor] !== d.valor) {
        erradas[e.valor] = true;
        _aprRegistrarErroPalavra(palavraDe(e.valor));
        [e.el, d.el].forEach(function (x) {
          x.classList.add('apr-par-errada');
          setTimeout(function () { x.classList.remove('apr-par-errada'); }, 420);
        });
        return;
      }
      [e.el, d.el].forEach(function (x) { x.classList.remove('apr-par-errada'); x.classList.add('apr-par-certa'); x.disabled = true; });
      _aprRevMarcar(palavraDe(e.valor), !erradas[e.valor]);
      matched++;
      if (matched < total || !_aprLicaoAtual) return;
      // Último par: libera o CONTINUAR. Só conta como acerto sem nenhum
      // erro no caminho (antes valia 100% mesmo chutando tudo).
      var limpo = !Object.keys(erradas).length;
      _aprPontuar(limpo);
      var rodapePar = document.getElementById('apr-licao-rodape');
      var btnPar = document.getElementById('apr-ex-verificar');
      if (rodapePar) rodapePar.classList.remove('apr-licao-rodape-oculto');
      if (btnPar) {
        btnPar.textContent = 'Continuar';
        btnPar.disabled = false;
        btnPar.dataset.fase = 'continuar';
        btnPar.classList.add('apr-ex-verificar-certa');
      }
      _aprMostrarFeedback(true, limpo ? '' : 'Os pares que você errou voltam no final.');
    }

    esquerda.forEach(function (valor) {
      var b = criarItem(valor);
      b.addEventListener('click', function () { tocar('esq', valor, b); });
      colEsq.appendChild(b);
    });
    direita.forEach(function (valor) {
      var item = criarItemComAudio(valor);
      item.btn.lang = _aprIdioma;
      item.btn.addEventListener('click', function () { tocar('dir', valor, item.btn); });
      colDir.appendChild(item.el);
    });
  }

  // "Monte a frase": mostra a frase num idioma e um banco de fichas do
  // outro, embaralhadas (as certas + distratores). Tocar numa ficha põe ela
  // na área de montagem; tocar de novo devolve ao banco. A resposta é lida
  // da própria área, na ordem, então fichas iguais ("a ... a") funcionam.
  function _aprRenderFormar(bolha, area, ex) {
    var partes = ex.partes || [];
    var todas = _aprEmbaralhar(partes.concat(ex.distratores || []));
    var noIdioma = ex.lingua === 'en';
    var audioPergunta = noIdioma ? null : _aprCriarBotaoAudio(ex.falar);

    bolha.innerHTML =
      '<div class="apr-ex-instrucao">Monte a frase em ' + (noIdioma ? _aprInfo().nome : 'português') + ':</div>' +
      '<div class="apr-ex-pergunta-row"><div class="apr-ex-pergunta apr-ex-frase">' + ex.mostrar + '</div></div>';
    if (audioPergunta) bolha.querySelector('.apr-ex-pergunta-row').appendChild(audioPergunta);

    area.innerHTML =
      '<div class="apr-formar-montagem apr-formar-vazio" id="apr-formar-montagem"></div>' +
      '<div class="apr-formar-banco" id="apr-formar-banco"></div>';
    var montEl = document.getElementById('apr-formar-montagem');
    var bancoEl = document.getElementById('apr-formar-banco');

    function montadas() { return Array.prototype.map.call(montEl.querySelectorAll('.apr-formar-chip'), function (c) { return c.textContent; }); }
    function atualizarVazio() { montEl.classList.toggle('apr-formar-vazio', !montadas().length); }

    function criarChipBanco(palavra) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'apr-formar-chip';
      chip.textContent = palavra;
      chip.addEventListener('click', function () {
        if (chip.disabled) return;
        chip.disabled = true;
        chip.classList.add('apr-formar-chip-usado');
        if (noIdioma && typeof _uiSonsLigados === 'function' && _uiSonsLigados()) _aprFalar(palavra);
        var chipMontada = document.createElement('button');
        chipMontada.type = 'button';
        chipMontada.className = 'apr-formar-chip apr-formar-chip-montada';
        chipMontada.textContent = palavra;
        chipMontada.addEventListener('click', function () {
          if (chipMontada.disabled) return;
          montEl.removeChild(chipMontada);
          chip.disabled = false;
          chip.classList.remove('apr-formar-chip-usado');
          atualizarVazio();
          if (!montadas().length) document.getElementById('apr-ex-verificar').disabled = true;
        });
        montEl.appendChild(chipMontada);
        atualizarVazio();
        _aprExHabilitarVerificar();
      });
      return chip;
    }

    todas.forEach(function (palavra) { bancoEl.appendChild(criarChipBanco(palavra)); });

    _aprExVerificarFn = function () {
      var resposta = _aprFraseCanonica(montadas());
      var certo = [partes.join(' ')].concat(ex.aceitas).some(function (f) { return _aprFraseCanonica(f.split(' ')) === resposta; });
      if (certo && noIdioma) _aprFalarSozinho(ex.falar);
      bancoEl.querySelectorAll('.apr-formar-chip').forEach(function (c) { c.disabled = true; });
      montEl.querySelectorAll('.apr-formar-chip').forEach(function (c) { c.disabled = true; });
      montEl.classList.add(certo ? 'apr-formar-certa' : 'apr-formar-errada');
      return certo;
    };
  }

  // Formata a duração da lição pro card de resultado: "42s" ou "2m 05s".
  function _aprFormatarDuracao(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return s + 's';
    var m = Math.floor(s / 60), r = s % 60;
    return m + 'm ' + String(r).padStart(2, '0') + 's';
  }

  /* ── Conclusão da lição: grava XP/ofensiva e mostra resultado ── */
  function _aprConcluirLicao() {
    var L = _aprLicaoAtual, unidadeId = L.unidadeId;
    var en = _aprProg();
    var jaFeita = L.revisao, fechouUnidade = false;
    if (!L.revisao) {
      var prog = en.units[unidadeId] || (en.units[unidadeId] = { completedLessons: [], xp: 0 });
      jaFeita = prog.completedLessons.indexOf(L.licaoId) !== -1;
      if (!jaFeita) {
        prog.completedLessons.push(L.licaoId);
        prog.xp = (prog.xp || 0) + APR_XP_POR_LICAO;
        fechouUnidade = _aprUnidade(unidadeId).licoes.every(function (l) { return prog.completedLessons.indexOf(l.id) !== -1; });
      }
    }
    var xp = jaFeita ? APR_XP_TREINO : APR_XP_POR_LICAO;
    en.totalXp = (en.totalXp || 0) + xp;
    var subiu = _aprRegistrarStreak();
    _aprSalvarLocal();
    _aprSalvarNuvem();

    var total = L.totalPontuavel;
    var pct = total ? L.acertos / total : 1;
    var owl, titulo;
    if (pct >= 1) {
      owl = _aprSortear(['/webp/owl-trophy.webp', '/webp/owl-celebrate-flying.webp']);
      titulo = _aprSortear(['Perfeito! 🏆', 'Mandou muito bem!', 'Você arrasou!', 'Impecável!']);
    } else if (pct >= 0.8) {
      owl = _aprSortear(['/webp/owl-celebrate-pro.webp', '/webp/owl-tada.webp']);
      titulo = _aprSortear(['Muito bem!', 'Ótimo trabalho!', 'Mandou bem!']);
    } else if (pct >= 0.4) {
      owl = '/webp/owl-thumbsup.webp';
      titulo = _aprSortear(['Você está indo bem!', 'Continue assim!']);
    } else {
      owl = '/webp/owl-idea.webp';
      titulo = _aprSortear(['Cada passo conta!', 'Vamos praticar mais!']);
    }
    if (fechouUnidade) { owl = '/webp/owl-trophy.webp'; titulo = _aprUnidade(unidadeId).titulo + ' ✓'; }

    // Pra onde ir agora: próxima lição (ou unidade), mais revisão, ou voltar.
    var unidades = _aprUnidades(), seguir = null;
    if (L.revisao) {
      var resta = _aprFilaRevisao().length;
      if (resta) seguir = { texto: 'Revisar mais ' + Math.min(resta, APR_REV_POR_VEZ), ir: _aprAbrirRevisao };
    } else {
      var iU = unidades.indexOf(_aprUnidade(unidadeId)), prox = null;
      unidades[iU].licoes.forEach(function (l, i, ls) { if (l.id === L.licaoId) prox = ls[i + 1]; });
      if (prox) seguir = { texto: 'Próxima lição', ir: function () { _aprAbrirLicao(unidadeId, prox.id); } };
      else if (unidades[iU + 1] && _aprUnidadeDesbloqueada(iU + 1)) {
        seguir = { texto: 'Próxima unidade', ir: function () { _aprLicaoAtual = null; _aprAbrirUnidade(unidades[iU + 1].id); } };
      }
    }

    var corpo = document.getElementById('apr-tela-resultado');
    if (corpo) {
      corpo.innerHTML =
        (pct >= 0.8 || fechouUnidade ? _aprConfeteHtml() : '') +
        '<img src="' + owl + '" alt="" class="apr-resultado-owl" onerror="this.style.display=\'none\'">' +
        '<div class="apr-resultado-eyebrow">' + (L.revisao ? 'Revisão concluída!' : (fechouUnidade ? 'Unidade concluída! 🎉' : 'Lição concluída!')) + '</div>' +
        '<h2 class="apr-resultado-titulo">' + titulo + '</h2>' +
        '<div class="apr-resultado-stats">' +
        '<div class="apr-resultado-stat apr-resultado-xp"><span>⭐</span>+' + xp + ' XP</div>' +
        '<div class="apr-resultado-stat"><span>🎯</span>' + Math.round(pct * 100) + '%</div>' +
        '<div class="apr-resultado-stat"><span>⏱️</span>' + _aprFormatarDuracao(Date.now() - L.inicio) + '</div>' +
        (subiu ? '<div class="apr-resultado-stat"><span>🔥</span>' + en.streak + (en.streak === 1 ? ' dia' : ' dias') + '</div>' : '') +
        '</div>' +
        (L.errosPalavras.length
          ? '<div class="apr-resultado-olho"><b>Para ficar de olho</b>' + L.errosPalavras.slice(0, 4).map(function (p) { return '<div><span lang="' + _aprIdioma + '">' + p.en + '</span> = ' + p.pt + '</div>'; }).join('') + '</div>'
          : '') +
        '<div class="apr-place-acoes">' +
        (seguir ? '<button type="button" class="apr-resultado-btn" id="apr-resultado-seguir">' + seguir.texto + '</button>' : '') +
        '<button type="button" class="' + (seguir ? 'apr-place-btn-sec' : 'apr-resultado-btn') + '" id="apr-resultado-continuar">' + (L.revisao ? 'Voltar ao menu' : 'Voltar às lições') + '</button>' +
        '</div>';
      document.getElementById('apr-resultado-continuar').addEventListener('click', _aprSairDeVez);
      var btnSeguir = document.getElementById('apr-resultado-seguir');
      if (btnSeguir) btnSeguir.addEventListener('click', seguir.ir);
    }
    _aprMostrarTela('resultado');
    _aprRenderStats();
  }

  // Confete simples em CSS puro (sem lib): uma dezena de tarjetas coloridas
  // caindo com posição/cor/atraso aleatórios. Só aparece em lições muito
  // bem-sucedidas (pct >= 0.8) pra manter especial a sensação de conquista.
  var APR_CONFETE_CORES = ['#38bdf8', '#22c55e', '#fbbf24', '#a855f7', '#fb923c', '#f472b6'];
  function _aprConfeteHtml() {
    var pecas = '';
    for (var i = 0; i < 22; i++) {
      var esquerda = Math.round(Math.random() * 100);
      var atraso = (Math.random() * 0.35).toFixed(2);
      var cor = APR_CONFETE_CORES[i % APR_CONFETE_CORES.length];
      var giro = Math.round(Math.random() * 360);
      pecas += '<span class="apr-confete" style="left:' + esquerda + '%;background:' + cor +
        ';animation-delay:' + atraso + 's;transform:rotate(' + giro + 'deg)"></span>';
    }
    return '<div class="apr-confete-wrap" aria-hidden="true">' + pecas + '</div>';
  }
