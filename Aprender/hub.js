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
    en: { nome: 'inglês', titulo: 'Inglês', bandeira: '<svg class="apr-bandeira" viewBox="0 0 32 23" aria-hidden="true"><path fill="#fff" d="M0 0h32v23H0z"/><path fill="#d8344a" d="M0 0h32v3.3H0zM0 6.6h32v3.3H0zM0 13.2h32v3.3H0zM0 19.8h32V23H0z"/><path fill="#2f4a9c" d="M0 0h15v13.2H0z"/><path fill="#fff" d="M3 2.6h2v2H3zM7 2.6h2v2H7zM11 2.6h2v2h-2zM5 5.8h2v2H5zM9 5.8h2v2H9zM3 9h2v2H3zM7 9h2v2H7zM11 9h2v2h-2z"/></svg>', fala: 'en-US', vozes: [/^en[-_]us/i, /^en[-_]gb/i, /^en([-_]|$)/i],
          conteudo: function () { return window.APRENDER_CONTEUDO; } },
    es: { nome: 'espanhol', titulo: 'Espanhol', bandeira: '<svg class="apr-bandeira" viewBox="0 0 32 23" aria-hidden="true"><path fill="#d8344a" d="M0 0h32v23H0z"/><path fill="#ffc93c" d="M0 5.8h32v11.4H0z"/><circle cx="10" cy="11.5" r="3" fill="#d8344a"/></svg>', fala: 'es-US', vozes: [/^es[-_](419|us|mx)/i, /^es[-_]es/i, /^es([-_]|$)/i],
          arquivo: '/Aprender/conteudo-es.js', conteudo: function () { return window.APRENDER_CONTEUDO_ES; } }
  };
  var _aprIdioma = 'en';                                       // o que está na tela
  function _aprInfo() { return APR_IDIOMAS[_aprIdioma]; }
  function _aprConteudo() { return _aprInfo().conteudo() || { unidades: [] }; }
  function _aprProg() { return _aprEstado[_aprIdioma]; }        // progresso do idioma da tela
  function _aprRev() { return _aprEstado[_aprIdioma === 'en' ? 'rev' : 'rev_' + _aprIdioma]; } // agenda da revisão

  /* ── Corujas e figuras ───────────────────────────────────────
     Troque a arte da coruja aqui, num lugar só. As figuras são do Fluent
     Emoji 3D (Microsoft, licença MIT); o mapa palavra -> figura fica em
     "figuras", no fim de cada arquivo de conteúdo. "*" no fim quer dizer
     que a figura é clara o bastante pro exercício de escolher a figura. */
  var APR_OWL = {
    oi: '/webp/owl-wave.webp', fala: '/webp/owl-point.webp', escuta: '/webp/owl-curious.webp', ideia: '/webp/owl-idea.webp',
    pensa: '/webp/owl-thinking.webp', ops: '/webp/owl-surprised.webp', joia: '/webp/owl-thumbsup.webp', festa: '/webp/owl-tada.webp', ri: '/webp/owl-laughing.webp',
    voa: '/webp/owl-celebrate-flying.webp', trofeu: '/webp/owl-trophy.webp'
  };
  // Quem acompanha cada unidade na trilha
  var APR_OWL_TRILHA = ['oi', 'ideia', 'joia', 'ri', 'escuta', 'festa', 'pensa', 'oi', 'fala', 'voa'];
  function _aprImg(nome, classe) { return '<img src="/Aprender/img/figuras/' + nome + '.webp" alt=""' + (classe ? ' class="' + classe + '"' : '') + ' loading="lazy">'; }
  function _aprOwl(pose, classe) { return '<img src="' + APR_OWL[pose] + '" alt="" class="' + classe + '">'; }
  function _aprFigura(p) {
    var f = (_aprConteudo().figuras || {})[p.en];
    return f ? { nome: f.replace('*', ''), clara: f.slice(-1) === '*' } : null;
  }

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

  /* ── Áudio ───────────────────────────────────────────────────
     Cada palavra, exemplo e frase tem uma gravação em
     /Aprender/audio/<idioma>/<código do texto>.mp3 (geradas com a voz
     aberta Kokoro, licença Apache; receita em
     ferramentas/aprender-vozes/). Sem a gravação (sem rede, texto novo),
     cai na voz do próprio aparelho. */
  // O mesmo cálculo existe em ferramentas/aprender-vozes/gerar.py.
  function _aprCodigo(texto) {
    var h = 2166136261;
    for (var i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619) >>> 0;
    return ('0000000' + h.toString(16)).slice(-8);
  }
  function _aprUrlFala(texto) { return '/Aprender/audio/' + _aprIdioma + '/' + _aprCodigo(texto) + '.mp3'; }

  // Um tocador só pra fala (uma nova sempre corta a anterior) e outro pros
  // efeitos. O arquivo vem por fetch e vira blob: assim passa pelo cache do
  // Service Worker, que não atende os pedidos em pedaços do <audio>.
  var _aprVoz = new Audio(), _aprEfeito = new Audio(), _aprCorujaVoz = new Audio();
  var _aprBlobs = {}, _aprPedido = 0;
  function _aprBaixar(url) {
    if (!_aprBlobs[url]) {
      _aprBlobs[url] = fetch(url).then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.blob();
      }).then(function (b) { return URL.createObjectURL(b); });
      _aprBlobs[url].catch(function () { delete _aprBlobs[url]; });
    }
    return _aprBlobs[url];
  }
  // O iPhone só deixa tocar som depois de um toque: ao abrir a lição (que é
  // um toque) os tocadores já são "destravados" com um trecho mudo.
  var _aprDestravado = false;
  function _aprDestravar() {
    if (_aprDestravado) return;
    _aprDestravado = true;
    [_aprVoz, _aprEfeito, _aprCorujaVoz].forEach(function (a) {
      a.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
      var pr = a.play(); if (pr && pr.catch) pr.catch(function () {});
    });
  }

  // Toca um texto no idioma estudado. Retorna uma promessa que resolve
  // quando a fala termina (ou é cortada por outra).
  function _aprFalar(texto, lento) {
    if (!texto) return Promise.resolve();
    var pedido = ++_aprPedido;
    _aprVoz.pause();
    if (_aprVoz.aoFim) _aprVoz.aoFim();
    return _aprBaixar(_aprUrlFala(texto)).then(function (src) {
      if (pedido !== _aprPedido) return;
      return new Promise(function (fim) {
        _aprVoz.aoFim = function () { _aprVoz.aoFim = null; fim(); };
        _aprVoz.onended = _aprVoz.onerror = _aprVoz.aoFim;
        _aprVoz.src = src;
        _aprVoz.playbackRate = lento ? 0.62 : 1;
        var pr = _aprVoz.play();
        if (pr && pr.catch) pr.catch(function () { if (_aprVoz.aoFim) _aprVoz.aoFim(); });
      });
    }).catch(function () { if (pedido === _aprPedido) _aprFalarAparelho(texto, lento); });
  }

  // Reserva: a voz do aparelho, só se houver uma do idioma (uma voz em
  // português lendo inglês ensinaria errado). O Android devolve "en_US".
  function _aprFalarAparelho(texto, lento) {
    if (typeof speechSynthesis === 'undefined') return;
    try {
      var vozes = speechSynthesis.getVoices() || [], ordem = _aprInfo().vozes, voz = null;
      for (var i = 0; i < ordem.length && !voz; i++) voz = vozes.filter(function (v) { return ordem[i].test(v.lang); })[0];
      if (!voz) return;
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(texto);
      u.voice = voz; u.lang = _aprInfo().fala; u.rate = lento ? 0.55 : 0.92;
      speechSynthesis.speak(u);
    } catch (e) {}
  }
  function _aprCalar() {
    _aprPedido++;
    _aprVoz.pause();
    if (_aprVoz.aoFim) _aprVoz.aoFim();
    if (typeof speechSynthesis !== 'undefined') { try { speechSynthesis.cancel(); } catch (e) {} }
  }

  function _aprSonsLigados() { return typeof _uiSonsLigados !== 'function' || _uiSonsLigados(); }
  // Efeitos (acerto, erro, combo, ficha, licao, unidade) e falas da
  // Corujinha (f-...): respeitam "Sons do app" da Minha conta.
  function _aprSom(nome) {
    if (!_aprSonsLigados()) return;
    var a = nome.indexOf('f-') === 0 ? _aprCorujaVoz : _aprEfeito;
    _aprBaixar('/Aprender/audio/sons/' + nome + '.mp3').then(function (src) {
      if (!_aprenderAberto()) return;
      a.src = src;
      var pr = a.play(); if (pr && pr.catch) pr.catch(function () {});
    }).catch(function () {});
  }

  // Desligado por "Não posso ouvir agora", até fechar o app.
  var _aprSemOuvir = false;
  function _aprPodeOuvir() { return !_aprSemOuvir; }

  // Fala que começa sozinha: respeita "Sons do app" (Minha conta) e só sai
  // se a pessoa ainda estiver no mesmo passo da mesma lição.
  // "sempre" é do exercício de ouvir, que não existe sem o som.
  function _aprFalarSozinho(texto, sempre) {
    if (!sempre && !_aprSonsLigados()) return;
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
    return _aprFalar(texto, lento);
  }

  // Cria o botão de áudio (sempre IRMÃO do botão de opção/pergunta, nunca
  // filho — <button> não pode conter <button>). Retorna null sem suporte.
  function _aprCriarBotaoAudio(texto) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'apr-som';
    b.setAttribute('aria-label', 'Ouvir ' + texto);
    b.title = 'Toque de novo para ouvir devagar';
    b.innerHTML = '<i class="fa fa-volume-up"></i>';
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      b.classList.add('apr-tocando');
      _aprFalarToque(texto).then(function () { b.classList.remove('apr-tocando'); });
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

  // O visual (aprender.css) só é baixado aqui. A área abre quando ele
  // chega, ou em até 4 s se a rede falhar.
  var _aprCss = new Promise(function (ok) {
    var l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = '/Aprender/aprender.css';
    l.onload = l.onerror = ok;
    setTimeout(ok, 4000);
    document.head.appendChild(l);
  });

  function _abrirAprender() { _aprCss.then(_aprAbrirArea); }

  function _aprAbrirArea() {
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
    var lingua = document.getElementById('apr-topo-lingua');
    if (lingua) lingua.innerHTML = _aprInfo().bandeira + '<span class="apr-lingua-nome">' + _aprInfo().titulo + '</span>';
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
      '<div class="apr-palco">' + _aprOwl('oi', 'apr-resultado-owl') + '</div>' +
      '<h2 class="apr-resultado-titulo">Oi! O que você quer aprender?</h2>' +
      _aprIdiomasHtml(false) +
      '<p class="apr-place-texto">Dá para trocar quando quiser, sem perder nada.</p><div class="apr-place-acoes"></div></div>';
    document.getElementById('apr-place-sair').addEventListener('click', function () { _sairDoAprender(); });
    tela.querySelectorAll('[data-idioma]').forEach(function (b) {
      b.addEventListener('click', function () { _aprDestravar(); _aprSom('f-oi'); _aprTrocarIdioma(b.dataset.idioma); });
    });
    _aprMostrarTela('placement');
  }

  // Bandeira do topo: folha pra trocar de idioma. Ocupa um nível do
  // history, então o "voltar" do celular fecha só ela.
  function _aprFolhaIdiomas() {
    if (document.getElementById('apr-folha')) return;
    var div = document.createElement('div');
    div.id = 'apr-folha';
    div.className = 'apr-confirma';
    div.setAttribute('role', 'dialog');
    div.setAttribute('aria-label', 'Escolher idioma');
    div.innerHTML = '<div class="apr-confirma-caixa"><h3>Meus idiomas</h3>' + _aprIdiomasHtml(true) + '</div>';
    document.getElementById('aprender-hub').appendChild(div);
    _aprHistIr(2);
    div.addEventListener('click', function (e) { if (e.target === div) { _aprFecharFolha(); _aprHistIr(1); } });
    div.querySelectorAll('[data-idioma]').forEach(function (b) {
      b.addEventListener('click', function () {
        _aprFecharFolha();
        if (b.dataset.idioma === _aprIdioma) _aprHistIr(1); else _aprTrocarIdioma(b.dataset.idioma);
      });
    });
  }
  window._aprFolhaIdiomas = _aprFolhaIdiomas;
  function _aprFecharFolha() {
    var f = document.getElementById('apr-folha');
    if (f) f.remove();
    return !!f;
  }

  /* ── Botão voltar do celular: desce UM nível por vez ───────────
     Cada nível empilha uma entrada no history (trilha 1; lição, guia ou
     troca de idioma 2). Quem recebe o "voltar" é o handler único do app.js, que chama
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
    if (_aprFecharFolha()) return true;
    if (_aprTela === 'licao' && _aprPedirSaida()) return true;
    _aprCalar();
    _aprLicaoAtual = null;
    if (_aprTela === 'placement' && _aprPlacementFase === 'quiz') _aprMostrarPlacementIntro(_aprPlacementRefazer);
    else { _aprPlacementFase = null; _aprVoltarMenu(); }
    return true;
  }

  function _fecharAprender(viaPopstate) {
    var hub = document.getElementById('aprender-hub');
    if (!hub) return;
    if (viaPopstate && _aprVoltarNivel()) return;
    _aprCalar();
    _aprFecharConfirma();
    _aprFecharFolha();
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
  // Só uma tela aparece por vez; todas têm altura 100% do hub, que já
  // desconta a área segura do iPhone. O topo (bandeira, ofensiva, XP) é só
  // da trilha.
  var _aprTela = 'menu';
  function _aprMostrarTela(nome) {
    _aprTela = nome;
    if (nome === 'unidade' || nome === 'licao' || nome === 'resultado') _aprHistIr(2);
    else if (nome === 'placement') _aprHistIr(_aprPlacementFase === 'quiz' || _aprPlacementRefazer ? 2 : 1);
    else _aprHistIr(1);
    var telas = { menu: 'apr-menu-unidades', unidade: 'apr-tela-unidade', licao: 'apr-tela-licao', resultado: 'apr-tela-resultado', placement: 'apr-tela-placement' };
    Object.keys(telas).forEach(function (k) {
      var el = document.getElementById(telas[k]);
      if (el) el.style.display = (k !== nome) ? 'none' : (k === 'unidade' ? 'block' : 'flex');
    });
    var topo = document.getElementById('apr-topo');
    if (topo) topo.style.display = (nome === 'menu') ? 'flex' : 'none';
    var hub = document.getElementById('aprender-hub');
    if (hub) hub.scrollTop = 0;
  }

  function _aprRenderStats() {
    var chama = document.getElementById('apr-topo-chama');
    var num = document.getElementById('apr-streak-num'), xp = document.getElementById('apr-xp-pill');
    var en = _aprProg();
    if (chama) chama.classList.toggle('apr-apagada', en.lastDate !== _aprDataStr(0));
    if (num) num.textContent = _aprStreakViva() ? en.streak : 0;
    if (xp) xp.textContent = en.totalXp || 0;
  }
  function _aprStreakViva() {
    var d = _aprProg().lastDate;
    return d === _aprDataStr(0) || d === _aprDataStr(-1);
  }

  // Toque na chama ou na estrela do topo: explica o número.
  function _aprExplicar(qual) {
    var en = _aprProg(), n = en.streak, dias = n === 1 ? '1 dia seguido' : n + ' dias seguidos';
    if (qual === 'xp') { _aprAvisar('Você tem ' + (en.totalXp || 0) + ' XP em ' + _aprInfo().nome + '. Cada lição nova vale ' + APR_XP_POR_LICAO + '.'); return; }
    if (!n) _aprAvisar('Complete uma lição para começar sua ofensiva!');
    else if (!_aprStreakViva()) _aprAvisar('Sua ofensiva apagou. Uma lição acende de novo!');
    else if (en.lastDate !== _aprDataStr(0)) _aprAvisar(dias + '! Estude hoje para não perder.');
    else {
      var prox = _aprProxMarco(n), falta = prox - n;
      _aprAvisar(dias + '!' + (prox ? (falta === 1 ? ' Falta 1' : ' Faltam ' + falta) + ' para chegar a ' + prox + '.' : ''));
    }
  }
  window._aprExplicar = _aprExplicar;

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
      '<button type="button" class="apr-fechar" id="apr-place-sair" aria-label="Sair do teste"><i class="fa fa-times"></i></button>' +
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
      '<div class="apr-palco">' + _aprOwl('ideia', 'apr-resultado-owl') + '</div>' +
      '<h2 class="apr-resultado-titulo">Qual o seu nível de ' + _aprInfo().nome + '?</h2>' +
      '<p class="apr-place-texto">O teste começa fácil e para sozinho quando achar o seu nível: são no máximo umas ' + total + ' perguntas.</p>' +
      '<div class="apr-place-acoes">' +
      '<button type="button" class="apr-btn" id="apr-place-iniciar">Fazer o teste</button>' +
      '<button type="button" class="apr-btn apr-btn-leve" id="apr-place-pular">' + (refazer ? 'Agora não' : 'Começar do zero') + '</button>' +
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
    if (btnIniciar) btnIniciar.addEventListener('click', function () { _aprDestravar(); _aprIniciarPlacement(); });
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
      '<h2 class="apr-enunciado">Como se diz em ' + _aprInfo().nome + '?</h2>' +
      '<div class="apr-ex-topo">' + _aprOwl('fala', 'apr-ex-owl') +
      '<div class="apr-ex-bolha">' +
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
        _aprSom(acertou ? 'acerto' : 'erro');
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
      owl = 'joia';
      titulo = 'Você já está no lugar certo';
      texto = 'O teste não liberou unidade nova. Siga de onde parou: <b>' + ondeEsta.titulo + '</b>.';
    } else if (!nivel) {
      owl = 'oi';
      titulo = 'Vamos começar do começo!';
      texto = 'Sem pressa: a primeira unidade já ensina a cumprimentar todo mundo.';
    } else if (!proxima) {
      owl = 'trofeu';
      titulo = 'Você mandou muito bem!';
      texto = 'Acertou tudo: todas as unidades disponíveis já entraram como concluídas. Conteúdo novo vem por aí!';
    } else {
      owl = (nivel >= 2) ? 'trofeu' : 'joia';
      titulo = 'Nível encontrado!';
      texto = 'Você já domina ' + nivel + (nivel === 1 ? ' unidade' : ' unidades') +
        '. Vamos direto para <b>' + proxima.titulo + '</b>.';
    }
    tela.innerHTML =
      (nivel ? _aprConfeteHtml() : '') +
      '<div class="apr-place-centro">' +
      '<div class="apr-palco">' + _aprOwl(owl, 'apr-resultado-owl') + '</div>' +
      '<h2 class="apr-resultado-titulo">' + titulo + '</h2>' +
      '<p class="apr-place-texto">' + texto + '</p>' +
      (xpGanho ? '<div class="apr-resultado-stats"><div class="apr-stat apr-stat-xp"><small>XP ganho</small><div>' + _aprImg('2b50') + '+' + xpGanho + '</div></div></div>' : '') +
      '<div class="apr-place-acoes"><button type="button" class="apr-btn" id="apr-place-ver">Ir para a trilha</button></div>' +
      '</div>';
    _aprSom(nivel ? 'licao' : 'acerto');
    var btn = document.getElementById('apr-place-ver');
    if (btn) btn.addEventListener('click', function () {
      _aprPlacementFase = null;
      _aprPlacementRefazer = false;
      _aprRenderStats();
      _aprVoltarMenu();
    });
    _aprMostrarTela('placement');
  }

  /* ── Tela 1: a trilha ────────────────────────────────────────
     Todas as unidades numa coluna só: uma faixa colorida e, embaixo, as
     lições em zigue-zague. Tocar numa lição abre um cartão com o nome
     dela e o botão de começar. */
  var APR_ZIGUE = [0, -46, -70, -46, 0, 46, 70, 46];
  var _aprNoNovo = null; // "u1/l3": lição recém-liberada, pra animar

  function _aprRenderMenu() {
    var wrap = document.getElementById('apr-menu-unidades');
    if (!wrap) return;
    var unidades = _aprUnidades(), atualIdx = _aprUnidadeAtualIdx(), passo = 0;
    var html = _aprRevisarHtml();
    unidades.forEach(function (u, iU) {
      var prog = _aprProgressoUnidade(u.id), aberta = _aprUnidadeDesbloqueada(iU);
      var iL = iU === atualIdx ? _aprLicaoAtualIdx(u, iU, prog) : -1;
      var completa = u.licoes.every(function (l) { return prog.completedLessons.indexOf(l.id) !== -1; });
      html += '<section class="apr-trecho' + (aberta ? '' : ' apr-trecho-preso') + '" data-unidade="' + u.id + '">' +
        '<div class="apr-faixa"><div class="apr-faixa-txt"><small>Unidade ' + (iU + 1) + '</small><h2>' + u.titulo + '</h2></div>' +
        '<button type="button" data-guia="' + u.id + '" aria-label="Guia da unidade ' + u.titulo + '"><i class="fa fa-book"></i></button></div>' +
        '<div class="apr-trilha">';
      u.licoes.forEach(function (l, i) {
        var feita = prog.completedLessons.indexOf(l.id) !== -1, atual = i === iL;
        var solta = feita || _aprLicaoDesbloqueada(u, iU, i);
        html += '<div class="apr-no' + (atual ? ' apr-no-atual' : '') + (solta ? '' : ' apr-no-preso') + (_aprNoNovo === u.id + '/' + l.id ? ' apr-no-novo' : '') +
          '" style="--x:' + APR_ZIGUE[passo++ % APR_ZIGUE.length] + 'px">' +
          (atual ? '<div class="apr-no-balao">' + (_aprTemProgresso(_aprProg()) ? 'Continuar' : 'Começar') + '</div>' : '') +
          '<button type="button" data-unidade="' + u.id + '" data-licao="' + l.id + '" aria-label="' + l.titulo + (feita ? ', concluída' : (solta ? '' : ', bloqueada')) + '">' +
          '<i class="fa ' + (feita ? 'fa-check' : (solta ? 'fa-star' : 'fa-lock')) + '"></i></button></div>';
      });
      // Coruja do lado oposto ao da curva das lições do meio
      var lado = APR_ZIGUE[(passo - 3 + APR_ZIGUE.length) % APR_ZIGUE.length] > 0 ? 'esq' : 'dir';
      html += '<div class="apr-no apr-no-fim' + (completa ? '' : ' apr-no-preso') + '" title="Fim da unidade">' + _aprImg('1f3c6') + '</div>' +
        _aprOwl(APR_OWL_TRILHA[iU % APR_OWL_TRILHA.length], 'apr-trilha-coruja apr-lado-' + lado) + '</div></section>';
    });
    if (atualIdx !== -1 && _aprPlacementPerguntas().length) {
      html += '<button type="button" class="apr-btn apr-btn-leve apr-menu-teste" id="apr-menu-teste">Já sabe mais? Faça o teste de nível</button>';
    }
    wrap.innerHTML = html;
    _aprNoNovo = null;
    wrap.querySelectorAll('.apr-no > button').forEach(function (b) { b.addEventListener('click', function () { _aprAbrirPop(b); }); });
    wrap.querySelectorAll('[data-guia]').forEach(function (b) { b.addEventListener('click', function () { _aprAbrirUnidade(b.dataset.guia); }); });
    var teste = document.getElementById('apr-menu-teste');
    if (teste) teste.addEventListener('click', function () { _aprMostrarPlacementIntro(true); });
    var rev = document.getElementById('apr-hoje-revisar');
    if (rev) rev.addEventListener('click', _aprAbrirRevisao);
  }

  // Cartão da lição, embaixo do botão tocado. Tocar de novo fecha.
  function _aprAbrirPop(botao) {
    var no = botao.parentNode, antigo = document.querySelector('.apr-pop');
    var mesmo = antigo && antigo.previousElementSibling === no;
    if (antigo) antigo.remove();
    if (mesmo) return;
    var u = _aprUnidade(botao.dataset.unidade), l = _aprLicao(u, botao.dataset.licao), i = u.licoes.indexOf(l);
    var feita = _aprProgressoUnidade(u.id).completedLessons.indexOf(l.id) !== -1, preso = no.classList.contains('apr-no-preso');
    var pop = document.createElement('div');
    pop.className = 'apr-pop' + (preso ? ' apr-pop-preso' : '');
    pop.style.setProperty('--x', no.style.getPropertyValue('--x'));
    pop.innerHTML = '<b>' + l.titulo + '</b><p>' + (preso ? 'Termine as lições anteriores para abrir esta.' : 'Lição ' + (i + 1) + ' de ' + u.licoes.length) + '</p>' +
      (preso ? '' : '<button type="button" class="apr-btn" id="apr-pop-ir">' + (feita ? 'Treinar de novo  +' + APR_XP_TREINO : 'Começar  +' + APR_XP_POR_LICAO) + ' XP</button>');
    no.parentNode.insertBefore(pop, no.nextSibling);
    var ir = document.getElementById('apr-pop-ir');
    if (ir) ir.addEventListener('click', function () { _aprAbrirLicao(u.id, l.id); });
    var r = pop.getBoundingClientRect();
    if (r.bottom > window.innerHeight - 12) pop.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }

  // Deixa a lição atual no meio da tela.
  function _aprRolarAteAtual() {
    var hub = document.getElementById('aprender-hub'), no = document.querySelector('.apr-no-atual');
    if (!hub || !no) return;
    var y = no.getBoundingClientRect().top - hub.getBoundingClientRect().top + hub.scrollTop - hub.clientHeight * 0.45;
    if (y > 160) hub.scrollTop = y; // na 1ª unidade fica no topo, com a revisão à vista
  }

  function _aprAvisar(texto) {
    if (typeof showToastSimples === 'function') showToastSimples(texto, '/webp/owl-tip.webp');
  }

  // Lista de idiomas. comProgresso: marca o atual e mostra o XP de cada um.
  function _aprIdiomasHtml(comProgresso) {
    return '<div class="apr-idiomas" role="group" aria-label="Idioma">' + Object.keys(APR_IDIOMAS).map(function (id) {
      var info = APR_IDIOMAS[id], atual = comProgresso && id === _aprIdioma, xp = _aprEstado[id].totalXp;
      return '<button type="button" data-idioma="' + id + '"' + (comProgresso ? ' aria-pressed="' + atual + '"' : '') + '>' + info.bandeira +
        '<span>' + info.titulo + (comProgresso ? '<small>' + (_aprEstado[id].placementDone ? xp + ' XP' : 'Ainda não começou') + '</small>' : '') + '</span>' +
        (atual ? '<i class="fa fa-check"></i>' : '') + '</button>';
    }).join('') + '</div>';
  }

  function _aprRevisarHtml() {
    var aprendidas = _aprPalavrasAprendidas().length;
    if (!aprendidas) return '';
    var fila = _aprFilaRevisao().length, n = Math.min(fila, APR_REV_POR_VEZ);
    return '<button type="button" class="apr-revisar" id="apr-hoje-revisar">' + _aprImg(fila ? '1f9e0' : '1f4aa') +
      '<span><b>' + (fila ? 'Revisar ' + n + (n === 1 ? ' palavra' : ' palavras') : 'Revisão em dia') + '</b>' +
      '<small>' + (fila ? 'Antes que elas fujam da memória' : aprendidas + ' palavras aprendidas. Toque para treinar') + '</small></span></button>';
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
    palavras.forEach(function (p, i) { passos.push(i % 3 === 1 ? _aprGerarOuvir(p, []) : (i % 3 === 2 ? _aprGerarFigura(p, []) : _aprGerarEscolha(p, []))); });
    if (pares.length) passos.splice(3, 0, _aprGerarParear(pares));
    _aprIniciarLicao({ revisao: true, passos: passos });
  }

  /* ── Tela 2: guia da unidade ─────────────────────────────────
     Todas as palavras (com som e figura) e as dicas, lição por lição. */
  var _aprUnidadeAtualId = null;

  function _aprAbrirUnidade(unidadeId) {
    var u = _aprUnidade(unidadeId), tela = document.getElementById('apr-tela-unidade');
    if (!u || !tela) return;
    _aprUnidadeAtualId = unidadeId;
    tela.innerHTML = '<div class="apr-guia-topo"><button type="button" class="apr-fechar" id="apr-guia-voltar" aria-label="Voltar para a trilha"><i class="fa fa-chevron-left"></i></button>' +
      '<h2>' + u.titulo + '</h2></div><div class="apr-guia-corpo"></div>';
    var corpo = tela.querySelector('.apr-guia-corpo');
    u.licoes.forEach(function (l) {
      var h = document.createElement('h3');
      h.textContent = l.titulo;
      corpo.appendChild(h);
      _aprPalavrasDaLicao(l).forEach(function (p) { corpo.appendChild(_aprCriarLinhaPalavra(p)); });
      l.blocos.forEach(function (b) { if (b.dica) corpo.insertAdjacentHTML('beforeend', _aprDicaHtml(b.dica)); });
    });
    document.getElementById('apr-guia-voltar').addEventListener('click', _aprVoltarMenu);
    _aprMostrarTela('unidade');
    tela.scrollTop = 0;
  }
  function _aprDicaHtml(dica) { return '<div class="apr-dica">' + _aprImg('1f4a1') + '<span>' + dica + '</span></div>'; }

  // Linha idioma + português com figura e som.
  function _aprCriarLinhaPalavra(p) {
    var row = document.createElement('div'), fig = _aprFigura(p);
    row.className = 'apr-voc-item';
    row.innerHTML = (fig ? _aprImg(fig.nome) : '') + '<div class="apr-voc-textos"><div class="apr-voc-en" lang="' + _aprIdioma + '">' + p.en + '</div><div class="apr-voc-pt">' + p.pt + '</div></div>';
    var som = _aprCriarBotaoAudio(p.en);
    row.appendChild(som);
    row.addEventListener('click', function () { som.click(); });
    return row;
  }

  function _aprVoltarMenu() {
    _aprCalar();
    _aprMostrarTela('menu');
    _aprRenderMenu();
    _aprRolarAteAtual();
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

  // "Qual destas é ...?": 4 cartões com figura. Só com palavra de figura
  // clara e outras 3 de figura diferente; senão vira múltipla escolha.
  function _aprGerarFigura(palavra, excluirExtra) {
    var fig = _aprFigura(palavra);
    if (!fig || !fig.clara) return _aprGerarEscolha(palavra, excluirExtra);
    var uAlvo = 0, usadas = [fig.nome], fora = excluirExtra.map(function (p) { return p.en; }).concat([palavra.en]);
    _aprPalavrasGlobais().forEach(function (x) { if (x.p === palavra) uAlvo = x.u; });
    var outras = _aprEmbaralhar(_aprPalavrasGlobais()).filter(function (x) {
      var f = _aprFigura(x.p);
      return f && f.clara && fora.indexOf(x.p.en) === -1 && !_aprSaoParecidas(palavra.en, x.p.en);
    }).sort(function (a, b) { return Math.abs(a.u - uAlvo) - Math.abs(b.u - uAlvo); }).filter(function (x) {
      var n = _aprFigura(x.p).nome;
      return usadas.length < 4 && usadas.indexOf(n) === -1 && usadas.push(n);
    }).map(function (x) { return x.p; });
    if (outras.length < 3) return _aprGerarEscolha(palavra, excluirExtra);
    return { tipo: 'figura', cartoes: _aprEmbaralhar([palavra].concat(outras)), correta: palavra.en, _refPalavra: palavra };
  }

  // "Ouça e escolha": só o som, 4 opções no idioma.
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
      // Palavra com figura clara vai primeiro: abre com o exercício visual
      var ordem = _aprEmbaralhar(bloco.palavras).sort(function (a, b) {
        var fa = _aprFigura(a), fb = _aprFigura(b);
        return (fb && fb.clara ? 1 : 0) - (fa && fa.clara ? 1 : 0);
      });
      passos.push(_aprGerarFigura(ordem[0], ordem.slice(1)));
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
    _aprDestravar();
    _aprFecharConfirma();
    _aprGarantirComboBadge();
    _aprPrepararSons(dados.passos);
    _aprMostrarTela('licao');
    _aprRenderPasso();
  }

  // Baixa as falas da lição antes da hora: o toque responde na hora e a
  // lição segue com som mesmo se a rede cair no meio.
  function _aprPrepararSons(passos) {
    var textos = {};
    passos.forEach(function (x) {
      (x.palavras || x._palavras || x.cartoes || []).forEach(function (p) { textos[p.en] = 1; });
      if (x._refPalavra) textos[x._refPalavra.en] = 1;
      if (x.exemplo) textos[x.exemplo.en] = 1;
      if (x.falar) textos[x.falar] = 1;
      if (x.tipo === 'escolha' && x.direcao === 'pt-en') x.opcoes.forEach(function (t) { textos[t] = 1; });
    });
    Object.keys(textos).forEach(function (t) { _aprBaixar(_aprUrlFala(t)).catch(function () {}); });
    if (_aprSonsLigados()) ['acerto', 'erro', 'ficha', 'combo', 'licao'].forEach(function (n) { _aprBaixar('/Aprender/audio/sons/' + n + '.mp3').catch(function () {}); });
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

  // Tela "Palavras novas": um cartão por palavra (figura, som, tradução),
  // um exemplo na boca da coruja e, às vezes, uma dica. As falas tocam
  // sozinhas em sequência, com o cartão da vez aceso.
  function _aprRenderEnsinarPar(passo) {
    var corpo = document.getElementById('apr-exercicio-corpo');
    if (!corpo) return;
    _aprLicaoAtual.passoAtual = passo;
    corpo.innerHTML =
      '<h2 class="apr-enunciado">Palavras novas</h2>' +
      '<div class="apr-novas' + (passo.palavras.length > 2 ? ' apr-novas-3' : '') + '" id="apr-novas"></div>' +
      (passo.exemplo
        ? '<div class="apr-exemplo"><div class="apr-ex-topo">' + _aprOwl(_aprSortear(['fala', 'oi', 'ideia']), 'apr-ex-owl') +
          '<div class="apr-ex-bolha"><div class="apr-ex-pergunta-row"><div class="apr-ex-pergunta"><div class="apr-exemplo-en" lang="' + _aprIdioma + '">' + passo.exemplo.en + '</div>' +
          '<div class="apr-exemplo-pt">' + passo.exemplo.pt + '</div></div></div></div></div></div>'
        : '') +
      (passo.dica ? _aprDicaHtml(passo.dica) : '');

    var grade = document.getElementById('apr-novas');
    var cartoes = passo.palavras.map(function (p) {
      var fig = _aprFigura(p), c = document.createElement('button');
      c.type = 'button';
      c.className = 'apr-nova';
      c.setAttribute('aria-label', 'Ouvir ' + p.en + ', ' + p.pt);
      c.innerHTML = (fig ? _aprImg(fig.nome) : '<i class="fa fa-volume-up"></i>') + '<b lang="' + _aprIdioma + '">' + p.en + '</b><span>' + p.pt + '</span>';
      c.addEventListener('click', function () { seguir = false; acender(c, _aprFalarToque(p.en)); });
      grade.appendChild(c);
      return c;
    });
    if (passo.exemplo) {
      var som = _aprCriarBotaoAudio(passo.exemplo.en);
      som.addEventListener('click', function () { seguir = false; });
      var linha = corpo.querySelector('.apr-exemplo .apr-ex-pergunta-row');
      linha.insertBefore(som, linha.firstChild);
    }

    var seguir = _aprSonsLigados(), licao = _aprLicaoAtual, idx = licao.idx;
    function acender(c, fala) {
      cartoes.forEach(function (x) { x.classList.toggle('apr-falando', x === c); });
      return fala.then(function () { if (c) c.classList.remove('apr-falando'); });
    }
    function daVez() { return seguir && _aprLicaoAtual === licao && licao.idx === idx && _aprTela === 'licao' && _aprenderAberto(); }
    var fila = new Promise(function (ok) { setTimeout(ok, 450); });
    passo.palavras.forEach(function (p, i) {
      fila = fila.then(function () { if (daVez()) return acender(cartoes[i], _aprFalar(p.en)); })
        .then(function () { return new Promise(function (ok) { setTimeout(ok, 260); }); });
    });
    if (passo.exemplo) fila.then(function () { if (daVez()) _aprFalar(passo.exemplo.en); });

    // O botão mora em #apr-licao-rodape, irmão da área que rola.
    var rodape = document.getElementById('apr-licao-rodape');
    if (rodape) {
      rodape.className = 'apr-licao-rodape';
      rodape.innerHTML = '<button type="button" class="apr-btn" id="apr-ensinar-praticar">Continuar</button>';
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
    _aprFecharConfirma();
    _aprLicaoAtual = null;
    _aprVoltarMenu();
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
    _aprHistIr(2); // o "voltar" gastou a entrada: devolve
    var div = document.createElement('div');
    div.id = 'apr-confirma';
    div.className = 'apr-confirma';
    div.setAttribute('role', 'alertdialog');
    div.setAttribute('aria-label', 'Sair da lição?');
    div.innerHTML =
      '<div class="apr-confirma-caixa">' +
      '<img src="' + APR_OWL.ops + '" alt="">' +
      '<h3>Sair agora?</h3>' +
      '<p>' + (_aprLicaoAtual.revisao ? 'As palavras que você já respondeu ficam salvas.' : 'Se sair, esta lição recomeça do início.') + '</p>' +
      '<button type="button" class="apr-btn" id="apr-confirma-ficar">Continuar aqui</button>' +
      '<button type="button" class="apr-btn apr-btn-leve" id="apr-confirma-sair">Sair</button>' +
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
    el.classList.remove('apr-combo-pop');
    if (combo < 2) { el.textContent = ''; return; }
    el.innerHTML = '<span>' + _aprImg('1f525') + combo + ' seguidas</span>';
    void el.offsetWidth; // reinicia a animação a cada novo acerto
    el.classList.add('apr-combo-pop');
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
            btn.classList.add(acertou ? 'apr-btn-certo' : 'apr-btn-erro');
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

  // Cada exercício: um enunciado grande, a cena (coruja e balão) e a área
  // de resposta. "figura" e "ouvir" dispensam a cena.
  function _aprRenderExercicioPasso(ex) {
    if (!_aprLicaoAtual) return;
    var corpo = document.getElementById('apr-exercicio-corpo');
    if (!corpo) return;
    _aprLicaoAtual.passoAtual = ex;
    var lingua = _aprInfo().nome;
    var enunciado = {
      escolha: ex.direcao === 'en-pt' ? 'O que isto quer dizer?' : 'Como se diz em ' + lingua + '?',
      figura: 'Qual destas é', ouvir: 'O que você ouviu?', parear: 'Toque nos pares',
      formar: ex.lingua === 'en' ? 'Escreva em ' + lingua : 'Escreva em português'
    }[ex.tipo];
    var comCena = ex.tipo === 'escolha' || ex.tipo === 'formar';
    corpo.innerHTML = '<h2 class="apr-enunciado">' + enunciado + '</h2>' +
      (comCena
        ? '<div class="apr-ex-topo">' + '<img src="' + APR_OWL[ex.tipo === 'formar' ? 'pensa' : _aprSortear(['fala', 'oi', 'ideia'])] + '" alt="" class="apr-ex-owl" id="apr-ex-owl">' +
          '<div class="apr-ex-bolha" id="apr-ex-bolha"></div></div>'
        : '') +
      '<div class="apr-ex-area" id="apr-ex-area"></div>';
    var bolha = document.getElementById('apr-ex-bolha');
    var area = document.getElementById('apr-ex-area');
    _aprExVerificarFn = null;
    var rodape = document.getElementById('apr-licao-rodape');
    if (rodape) {
      // "parear" se confere sozinho a cada toque: o botão só aparece no fim
      rodape.className = 'apr-licao-rodape' + (ex.tipo === 'parear' ? ' apr-licao-rodape-oculto' : '');
      rodape.innerHTML = '<button type="button" class="apr-btn" id="apr-ex-verificar" disabled>Verificar</button>';
      var btn = document.getElementById('apr-ex-verificar');
      btn.dataset.fase = 'verificar';
      btn.addEventListener('click', _aprExOnClickRodape);
    }
    if (ex.tipo === 'escolha') _aprRenderEscolha(bolha, area, ex);
    else if (ex.tipo === 'figura') _aprRenderFigura(area, ex);
    else if (ex.tipo === 'ouvir') _aprRenderOuvir(area, ex);
    else if (ex.tipo === 'parear') _aprRenderParear(area, ex);
    else if (ex.tipo === 'formar') _aprRenderFormar(bolha, area, ex);
  }

  // Balão: som na frente (quando o texto é no idioma) e o texto.
  function _aprPreencherBolha(bolha, texto, classe, som) {
    bolha.innerHTML = '<div class="apr-ex-pergunta-row"><div class="apr-ex-pergunta' + classe + '"' + (som ? ' lang="' + _aprIdioma + '"' : '') + '>' + texto + '</div></div>';
    if (som) bolha.firstChild.insertBefore(_aprCriarBotaoAudio(som), bolha.firstChild.firstChild);
  }

  function _aprRenderFigura(area, ex) {
    area.insertAdjacentHTML('beforebegin', '<div class="apr-alvo">“' + ex._refPalavra.pt + '”?</div>');
    area.innerHTML = '<div class="apr-figs" id="apr-ex-opcoes"></div>';
    var grade = document.getElementById('apr-ex-opcoes');
    ex.cartoes.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'apr-fig';
      b.innerHTML = _aprImg(_aprFigura(p).nome) + '<span lang="' + _aprIdioma + '">' + p.en + '</span>';
      grade.appendChild(b);
    });
    _aprLigarOpcoes(grade.querySelectorAll('.apr-fig'), ex.cartoes.map(function (p) { return p.en; }), ex.correta, true);
  }

  // Letra menor pra frase longa (empurrava o botão de som pra fora da tela)
  // e pra palavra comprida ("Obrigado" quebrava no meio).
  function _aprTamPergunta(t) {
    var maior = Math.max.apply(null, t.split(/[ -]/).map(function (x) { return x.length; }));
    return t.length > 22 || maior > 9 ? ' apr-ex-pergunta-p' : (t.length > 11 || maior > 5 ? ' apr-ex-pergunta-m' : '');
  }

  // Só o som e 4 opções em inglês. "Não posso ouvir agora" troca este
  // passo (e os próximos de ouvir) por uma múltipla escolha comum.
  function _aprRenderOuvir(area, ex) {
    var p = ex._refPalavra;
    area.innerHTML =
      '<div class="apr-ouvir-botoes">' +
      '<button type="button" class="apr-som apr-ouvir-normal" aria-label="Ouvir"><i class="fa fa-volume-up"></i></button>' +
      '<button type="button" class="apr-som apr-ouvir-lento" aria-label="Ouvir devagar">' + _aprImg('1f422') + '</button>' +
      '</div>' +
      '<div class="apr-ex-opcoes" id="apr-ex-opcoes"></div>' +
      '<button type="button" class="apr-btn apr-btn-leve apr-ouvir-pular" id="apr-ouvir-pular">Não posso ouvir agora</button>';
    function tocar(b, lento) { b.classList.add('apr-tocando'); _aprFalar(p.en, lento).then(function () { b.classList.remove('apr-tocando'); }); }
    var normal = area.querySelector('.apr-ouvir-normal'), devagar = area.querySelector('.apr-ouvir-lento');
    normal.addEventListener('click', function () { tocar(normal, false); });
    devagar.addEventListener('click', function () { tocar(devagar, true); });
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
    _aprPreencherBolha(bolha, ex.pergunta, _aprTamPergunta(ex.pergunta), enPt ? ex.pergunta : null);
    area.innerHTML = '<div class="apr-ex-opcoes" id="apr-ex-opcoes"></div>';
    _aprMontarOpcoes(ex.opcoes, ex.correta, !enPt);
    if (enPt) _aprFalarSozinho(ex.pergunta);
  }

  // Botões de opção. Tocar só SELECIONA e libera o Verificar; a
  // conferência (travar, marcar certo e errado) roda no Verificar.
  // comSom: as opções são no idioma, então falam ao toque.
  function _aprMontarOpcoes(opcoes, correta, comSom) {
    var wrap = document.getElementById('apr-ex-opcoes');
    if (!wrap) return;
    wrap.innerHTML = opcoes.map(function (o) { return '<button type="button" class="apr-ex-opt"' + (comSom ? ' lang="' + _aprIdioma + '"' : '') + '>' + o + '</button>'; }).join('');
    _aprLigarOpcoes(wrap.querySelectorAll('.apr-ex-opt'), opcoes, correta, comSom);
  }

  function _aprLigarOpcoes(botoes, valores, correta, comSom) {
    var escolhida = -1;
    botoes.forEach(function (b, i) {
      b.addEventListener('click', function () {
        if (b.disabled) return;
        if (comSom && _aprSonsLigados()) _aprFalar(valores[i]);
        botoes.forEach(function (x) { x.classList.toggle('apr-ex-opt-selecionada', x === b); });
        escolhida = i;
        _aprExHabilitarVerificar();
      });
    });
    _aprExVerificarFn = function () {
      var acertou = valores[escolhida] === correta;
      var pular = document.getElementById('apr-ouvir-pular');
      if (pular) pular.remove();
      botoes.forEach(function (b, i) {
        b.disabled = true;
        b.classList.remove('apr-ex-opt-selecionada');
        if (valores[i] === correta) b.classList.add('apr-certa');
        else if (i === escolhida) b.classList.add('apr-errada');
      });
      if (acertou && navigator.vibrate) { try { navigator.vibrate(35); } catch (e) {} }
      return acertou;
    };
  }

  /* ── Resposta: o rodapé inteiro muda de cor e diz o resultado e, no
     erro, a resposta certa. Fica até o Continuar. A Corujinha fala só de
     vez em quando (3 e 6 seguidas, 1º erro), pra não cansar nem cobrir a
     pronúncia. ── */
  var _aprTextosCerto = ['Muito bem!', 'Isso aí!', 'Mandou bem!', 'Perfeito!', 'Arrasou!'];
  var _aprTextosErrado = ['Quase!', 'Não foi dessa vez', 'Essa volta já já'];

  function _aprSortear(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function _aprMostrarFeedback(acertou, detalhe) {
    var L = _aprLicaoAtual, combo = (L && L.combo) || 0;
    if (acertou && combo && combo % 3 === 0) {
      _aprSom('combo');
      if (combo <= 6) _aprSom(combo === 3 ? _aprSortear(['f-isso', 'f-mandou', 'f-bom']) : _aprSortear(['f-voando', 'f-arrasou']));
    } else _aprSom(acertou ? 'acerto' : 'erro');
    if (!acertou && L && !L.jaErrou) { L.jaErrou = true; _aprSom(_aprSortear(['f-quase', 'f-denovo'])); }

    // A coruja da cena reage na hora.
    var owlEl = document.getElementById('apr-ex-owl');
    if (owlEl) {
      owlEl.src = APR_OWL[acertou ? _aprSortear(['joia', 'festa', 'ri']) : 'ops'];
      void owlEl.offsetWidth; // reinicia a animação
      owlEl.classList.add('apr-ex-owl-reagindo');
    }
    var rodape = document.getElementById('apr-licao-rodape');
    if (!rodape) return;
    rodape.classList.add(acertou ? 'apr-rodape-certa' : 'apr-rodape-errada');
    var div = document.createElement('div');
    div.className = 'apr-feedback-banner ' + (acertou ? 'apr-feedback-certa' : 'apr-feedback-errada');
    div.setAttribute('role', 'status');
    div.innerHTML =
      '<i class="fa ' + (acertou ? 'fa-check' : 'fa-times') + ' apr-feedback-icone"></i>' +
      '<div class="apr-feedback-texto">' + _aprSortear(acertou ? _aprTextosCerto : _aprTextosErrado) + (detalhe ? '<small>' + detalhe + '</small>' : '') + '</div>';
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

  function _aprRenderParear(area, ex) {
    var esquerda = _aprEmbaralhar(ex.pares.map(function (p) { return p[0]; }));
    var direita = _aprEmbaralhar(ex.pares.map(function (p) { return p[1]; }));
    var mapaCorreto = {};
    ex.pares.forEach(function (p) { mapaCorreto[p[0]] = p[1]; });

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

    function criarItem(valor) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'apr-par-item';
      b.textContent = valor;
      return b;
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
      if (lado === 'dir' && _aprSonsLigados()) _aprFalar(valor);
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
        _aprSom('erro');
        [e.el, d.el].forEach(function (x) {
          x.classList.add('apr-par-errada');
          setTimeout(function () { x.classList.remove('apr-par-errada'); }, 420);
        });
        return;
      }
      [e.el, d.el].forEach(function (x) { x.classList.remove('apr-par-errada'); x.classList.add('apr-par-certa'); x.disabled = true; });
      _aprRevMarcar(palavraDe(e.valor), !erradas[e.valor]);
      matched++;
      if (matched < total) _aprSom('ficha');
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
        btnPar.classList.add('apr-btn-certo');
      }
      _aprMostrarFeedback(true, limpo ? '' : 'Os pares que você errou voltam no final.');
    }

    esquerda.forEach(function (valor) {
      var b = criarItem(valor);
      b.addEventListener('click', function () { tocar('esq', valor, b); });
      colEsq.appendChild(b);
    });
    direita.forEach(function (valor) {
      var b = criarItem(valor);
      b.lang = _aprIdioma;
      b.addEventListener('click', function () { tocar('dir', valor, b); });
      colDir.appendChild(b);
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
    _aprPreencherBolha(bolha, ex.mostrar, ' apr-ex-frase', noIdioma ? null : ex.falar);
    if (!noIdioma) _aprFalarSozinho(ex.falar);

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
        _aprSom('ficha');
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

  // Formata a duração da lição pro card de resultado: "42s" ou "2:05".
  function _aprFormatarDuracao(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return s + 's';
    var m = Math.floor(s / 60), r = s % 60;
    return m + ':' + String(r).padStart(2, '0');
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
    var owl = fechouUnidade || pct >= 1 ? _aprSortear(['trofeu', 'voa']) : (pct >= 0.8 ? 'festa' : (pct >= 0.4 ? 'joia' : 'ideia'));
    var elogio = pct >= 1 ? _aprSortear(['Nenhum erro. Impecável!', 'Tudo certo de primeira!'])
      : (pct >= 0.8 ? 'Quase perfeito!' : (pct >= 0.4 ? 'Você está indo bem!' : 'Cada passo conta. Continue!'));

    // Pra onde ir agora: próxima lição (ou unidade), mais revisão, ou voltar.
    var unidades = _aprUnidades(), seguir = null;
    if (L.revisao) {
      var resta = _aprFilaRevisao().length;
      if (resta) seguir = { texto: 'Revisar mais ' + Math.min(resta, APR_REV_POR_VEZ), ir: _aprAbrirRevisao };
    } else {
      var iU = unidades.indexOf(_aprUnidade(unidadeId)), prox = null;
      unidades[iU].licoes.forEach(function (l, i, ls) { if (l.id === L.licaoId) prox = ls[i + 1]; });
      if (!jaFeita) _aprNoNovo = prox ? unidadeId + '/' + prox.id : (unidades[iU + 1] ? unidades[iU + 1].id + '/' + unidades[iU + 1].licoes[0].id : null);
      if (prox) seguir = { texto: 'Próxima lição', ir: function () { _aprAbrirLicao(unidadeId, prox.id); } };
      else if (unidades[iU + 1] && _aprUnidadeDesbloqueada(iU + 1)) {
        seguir = { texto: 'Próxima unidade', ir: _aprSairDeVez };
      }
    }

    var corpo = document.getElementById('apr-tela-resultado');
    if (corpo) {
      corpo.innerHTML =
        (pct >= 0.8 || fechouUnidade ? _aprConfeteHtml() : '') +
        '<div class="apr-palco">' + _aprOwl(owl, 'apr-resultado-owl') + '</div>' +
        '<h2 class="apr-resultado-titulo">' + (L.revisao ? 'Revisão concluída!' : (fechouUnidade ? 'Unidade concluída!' : 'Lição concluída!')) + '</h2>' +
        '<p class="apr-resultado-sub">' + (fechouUnidade ? 'Você terminou “' + _aprUnidade(unidadeId).titulo + '”.' : elogio) + '</p>' +
        '<div class="apr-resultado-stats">' +
        '<div class="apr-stat apr-stat-xp"><small>XP ganho</small><div>' + _aprImg('2b50') + '+' + xp + '</div></div>' +
        '<div class="apr-stat apr-stat-nota"><small>Acertos</small><div>' + _aprImg('1f3af') + Math.round(pct * 100) + '%</div></div>' +
        '<div class="apr-stat apr-stat-tempo"><small>Tempo</small><div>' + _aprImg('23f1-fe0f') + _aprFormatarDuracao(Date.now() - L.inicio) + '</div></div>' +
        '</div>' +
        (subiu ? '<div class="apr-resultado-fogo">' + _aprImg('1f525') + '<span><b>' + en.streak + (en.streak === 1 ? ' dia de ofensiva' : ' dias de ofensiva') + '</b><small>Volte amanhã para ela crescer.</small></span></div>' : '') +
        (L.errosPalavras.length
          ? '<div class="apr-resultado-olho"><b>Para ficar de olho</b>' + L.errosPalavras.slice(0, 4).map(function (p) { return '<div><span lang="' + _aprIdioma + '">' + p.en + '</span> = ' + p.pt + '</div>'; }).join('') + '</div>'
          : '') +
        '<div class="apr-place-acoes">' +
        (seguir ? '<button type="button" class="apr-btn" id="apr-resultado-seguir">' + seguir.texto + '</button>' : '') +
        '<button type="button" class="' + (seguir ? 'apr-btn apr-btn-leve' : 'apr-btn') + '" id="apr-resultado-continuar">' + 'Voltar para a trilha' + '</button>' +
        '</div>';
      document.getElementById('apr-resultado-continuar').addEventListener('click', _aprSairDeVez);
      var btnSeguir = document.getElementById('apr-resultado-seguir');
      if (btnSeguir) btnSeguir.addEventListener('click', seguir.ir);
    }
    _aprMostrarTela('resultado');
    _aprRenderStats();
    if (corpo) corpo.scrollTop = 0;
    _aprSom(fechouUnidade ? 'unidade' : 'licao');
    var fala = fechouUnidade ? 'f-unidade' : (L.revisao ? 'f-revisao' : (pct >= 0.8 ? 'f-licao' : null));
    if (fala) setTimeout(function () { if (_aprTela === 'resultado') _aprSom(fala); }, 900);
  }

  // Confete simples em CSS puro (sem lib): uma dezena de tarjetas coloridas
  // caindo com posição/cor/atraso aleatórios. Só aparece em lições muito
  // bem-sucedidas (pct >= 0.8) pra manter especial a sensação de conquista.
  var APR_CONFETE_CORES = ['#58c0ff', '#4fd37f', '#ffb21a', '#9b7bff', '#ff7272', '#ff8fd0'];
  function _aprConfeteHtml() {
    var pecas = '';
    for (var i = 0; i < 40; i++) {
      var esquerda = Math.round(Math.random() * 100);
      var atraso = (Math.random() * 0.35).toFixed(2);
      var cor = APR_CONFETE_CORES[i % APR_CONFETE_CORES.length];
      var giro = Math.round(Math.random() * 360);
      pecas += '<span class="apr-confete" style="left:' + esquerda + '%;background:' + cor +
        ';animation-delay:' + atraso + 's;transform:rotate(' + giro + 'deg)"></span>';
    }
    return '<div class="apr-confete-wrap" aria-hidden="true">' + pecas + '</div>';
  }
