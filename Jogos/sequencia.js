/* ═══════════════════════════════════════════════════════════════
   SEQUÊNCIA DA CORUJA (Simon/Genius) — módulo de jogo (lazy-loaded)
   Carregado sob demanda por /Jogos/ quando o usuário abre o jogo.
   Comunica-se com o app APENAS via window.AngatubaGames (a ponte).
   Expõe window.SequenciaGame = { preparar, comecar, parar } e mantém
   window._sqComecar pro onclick inline dos botões no HTML.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  // Atalho pra fachada de som da ponte (no-op quando mudo ou não carregou).
  function _som() {
    return (window.AngatubaGames && window.AngatubaGames.som) || null;
  }

  /* -- Sequência da Coruja (estilo Simon/Genius) -- */
  var _SQ_CORES = ['#a855f7', '#f59e0b', '#4ade80', '#3b82f6']; // 4 corujas
  var _sqSeq = [];          // sequência sorteada
  var _sqPasso = 0;         // posição atual na repetição do jogador
  var _sqRodada = 0;        // rodada atual = tamanho da sequência
  var _sqAceitando = false; // true quando é a vez do jogador
  var _sqTocando = false;   // true durante o playback
  var _sqTimers = [];       // timeouts do playback (pra limpar)
  var _sqPausado = false;   // menu unificado do hub (ver _sqRegistrarMenu)
  var _sqInicioMs = 0;      // Date.now() no início da partida (segundos reais — P1-2)
  var _sqPausaTotalMs = 0;  // soma do tempo pausado, descontado do total
  var _sqPausaInicioMs = 0; // Date.now() de quando a pausa atual começou
  var _sqVezAntesPausa = false; // era a vez do jogador quando pausou?

  function _sqRecordeGet() {
    try { return Number(localStorage.getItem('angatuba_seq_rec')) || 0; } catch(e) { return 0; }
  }
  function _sqRecordeSet(v) {
    try { localStorage.setItem('angatuba_seq_rec', String(v)); } catch(e) {}
  }

  function _sqLimparTimers() {
    for (var i = 0; i < _sqTimers.length; i++) clearTimeout(_sqTimers[i]);
    _sqTimers = [];
  }

  // Quantas corujas ficam ativas conforme a rodada. Começa com 4 (grade 2x2)
  // e expande para 6 (2x3) a partir da rodada 6, deixando o jogo mais
  // difícil naturalmente para quem avança.
  function _sqCorujasAtivas(rodada) {
    return rodada >= 6 ? 6 : 4;
  }

  // Trava/destrava as casas extras. Os SEIS lugares ficam sempre na tela
  // (2 colunas × 3 linhas): as casas que ainda não entraram em jogo viram
  // slots travados, com cadeado e sem clique. Antes elas eram escondidas
  // com display:none e a grade virava 3 colunas ao expandir — as corujas
  // trocavam de lugar e parecia que outro jogo tinha começado.
  function _sqAjustarGrade(ativas) {
    var grade = document.getElementById('sq-grade');
    if (!grade) return;
    grade.classList.toggle('sq-grade-6', ativas === 6);
    var btns = grade.querySelectorAll('.sq-btn');
    for (var i = 0; i < btns.length; i++) {
      // limpa o display:none que os dois últimos trazem do index.html
      btns[i].style.display = '';
      btns[i].classList.toggle('sq-travada', i >= ativas);
      btns[i].setAttribute('aria-disabled', i >= ativas ? 'true' : 'false');
    }
  }

  // Apaga a luz de TODAS as corujas (evita botão aceso preso ao reiniciar).
  function _sqApagarTodos() {
    var grade = document.getElementById('sq-grade');
    if (!grade) return;
    var btns = grade.querySelectorAll('.sq-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.remove('sq-on');
      btns[i].classList.remove('sq-nova');
    }
  }

  function _sqPreparar() {
    _sqMenuPartida(false);
    _sqLimparTimers();
    _sqApagarTodos();
    _sqAjustarGrade(4); // sempre começa com 4 corujas (2x2)
    _sqSeq = []; _sqPasso = 0; _sqRodada = 0;
    _sqAceitando = false; _sqTocando = false;
    var rEl = document.getElementById('sq-rodada'); if (rEl) rEl.textContent = '0';
    var recEl = document.getElementById('sq-recorde'); if (recEl) recEl.textContent = _sqRecordeGet();
    var inicio = document.getElementById('sq-inicio'); if (inicio) inicio.style.display = 'flex';
    var fim = document.getElementById('sq-fim'); if (fim) fim.style.display = 'none';
    var st = document.getElementById('sq-status'); if (st) st.textContent = 'Memorize a sequência!';
  }

  function _sqBotoes() {
    var grade = document.getElementById('sq-grade');
    if (!grade) return [];
    return grade.querySelectorAll('.sq-btn');
  }

  // Skin (paleta das corujas) — loja dentro do jogo (hub.js). Tema com
  // 'paleta' (6 cores, na ordem sq-btn-0..5) sobrescreve a --sqc inline;
  // clássico remove o inline e volta às cores do sequencia.css.
  function _sqAplicarSkin() {
    var G = window.AngatubaGames, it = null;
    try { it = (G && typeof G.skinEquipada === 'function') ? G.skinEquipada('sq_tema') : null; } catch (e) {}
    var pal = (it && it.paleta && it.paleta.length >= 6) ? it.paleta : null;
    var btns = _sqBotoes();
    // As corujas coloridas (Jogos/assets/sequencia) são do tema clássico;
    // com paleta da loja volta a coruja neutra, pra cor da arte não brigar
    // com a cor do tema.
    var grade = document.getElementById('sq-grade');
    if (grade) grade.classList.toggle('sq-com-paleta', !!pal);
    for (var i = 0; i < btns.length; i++) {
      if (pal && pal[i]) btns[i].style.setProperty('--sqc', pal[i]);
      else btns[i].style.removeProperty('--sqc');
    }
  }
  window.addEventListener('angatuba:equipado', function (e) {
    if (e && e.detail && e.detail.slot === 'sq_tema') _sqAplicarSkin();
  });

  // Acende uma coruja (visual + vibração leve).
  function _sqAcender(idx, dur) {
    var btns = _sqBotoes();
    if (!btns[idx]) return;
    var b = btns[idx];
    b.classList.add('sq-on');
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch(e) {} }
    if (_som()) _som().nota(idx);   // cada coruja tem sua nota musical
    var t = setTimeout(function(){ b.classList.remove('sq-on'); }, dur || 380);
    _sqTimers.push(t);
  }

  // Dá o pop de entrada nas corujas que acabaram de aparecer. Como as
  // antigas ficam paradas no mesmo lugar, só as novas precisam chamar
  // atenção (antes a grade inteira dava um scale, o que reforçava a
  // impressão de que o jogo tinha recomeçado).
  function _sqDestacarNovas(de, ate) {
    var btns = _sqBotoes();
    for (var i = de; i < ate; i++) {
      var b = btns[i];
      if (!b) continue;
      b.classList.remove('sq-nova');
      void b.offsetWidth;
      b.classList.add('sq-nova');
    }
  }

  // Toca a sequência inteira pro jogador ver.
  function _sqPlayback() {
    _sqAceitando = false;
    _sqTocando = true;
    _sqApagarTodos();
    var st = document.getElementById('sq-status');
    if (st) st.textContent = 'Observe… 👀';
    _sqLimparTimers();

    // velocidade aumenta levemente conforme avança
    var vel = Math.max(320, 620 - _sqRodada * 25);
    var i = 0;
    function passo() {
      if (i >= _sqSeq.length) {
        // fim do playback: passa a vez ao jogador
        var t = setTimeout(function(){
          _sqTocando = false;
          _sqAceitando = true;
          _sqPasso = 0;
          if (st) st.textContent = 'Sua vez! Repita 🦉';
        }, 250);
        _sqTimers.push(t);
        return;
      }
      _sqAcender(_sqSeq[i], vel * 0.6);
      i++;
      var t = setTimeout(passo, vel);
      _sqTimers.push(t);
    }
    passo();
  }

  // Avança pra próxima rodada: adiciona 1 coruja e toca o playback.
  function _sqProximaRodada() {
    _sqRodada++;
    var rEl = document.getElementById('sq-rodada');
    if (rEl) {
      rEl.textContent = _sqRodada;
      rEl.classList.remove('sq-rodada-up'); void rEl.offsetWidth; rEl.classList.add('sq-rodada-up');
    }

    // Ajusta quantas corujas estão em jogo. Se acabou de expandir para 6,
    // avisa e anima SÓ as duas novas — a sequência já vista continua nos
    // mesmos botões, então a pessoa não perde a referência.
    var ativas = _sqCorujasAtivas(_sqRodada);
    var antesAtivas = _sqCorujasAtivas(_sqRodada - 1);
    _sqAjustarGrade(ativas);
    if (ativas > antesAtivas) {
      var st = document.getElementById('sq-status');
      if (st) st.textContent = 'Destravaram 2 corujas! Agora são 6 🔥';
      _sqDestacarNovas(antesAtivas, ativas);
      if (navigator.vibrate) { try { navigator.vibrate([30, 50, 30]); } catch(e) {} }
      if (_som()) _som().nivelUp();
    }

    _sqSeq.push(Math.floor(Math.random() * ativas));
    // Dá um tempinho a mais na rodada que expande, pra pessoa perceber.
    var espera = (ativas > antesAtivas) ? 1300 : 600;
    var t = setTimeout(_sqPlayback, espera);
    _sqTimers.push(t);
  }

  // Jogador tocou numa coruja.
  function _sqTocar(idx) {
    if (!_sqAceitando) return;
    // casa ainda travada não conta (o CSS já bloqueia o clique; isto é a
    // rede de segurança caso o sequencia.css não tenha carregado)
    if (idx >= _sqCorujasAtivas(_sqRodada)) return;
    _sqAcender(idx, 260);

    if (idx === _sqSeq[_sqPasso]) {
      // acertou este passo
      _sqPasso++;
      if (_sqPasso >= _sqSeq.length) {
        // completou a rodada!
        _sqAceitando = false;
        var st = document.getElementById('sq-status');
        if (st) st.textContent = 'Acertou! 🎉';
        if (navigator.vibrate) { try { navigator.vibrate([15, 40, 15]); } catch(e) {} }
        if (_som()) _som().acerto();
        var t = setTimeout(_sqProximaRodada, 700);
        _sqTimers.push(t);
      }
    } else {
      // errou: fim de jogo
      _sqErrou(idx);
    }
  }

  function _sqErrou(tocou) {
    _sqMenuPartida(false);
    _sqAceitando = false;
    _sqTocando = false;
    _sqLimparTimers();
    _sqApagarTodos();
    if (navigator.vibrate) { try { navigator.vibrate(200); } catch(e) {} }
    // buzina gravada do erro (vale também dentro do Coruja Party)
    if (_som()) _som().tocar('seq-erro', 'erro', 0.8);
    var grade = document.getElementById('sq-grade');
    if (grade) { grade.classList.remove('sq-erro'); void grade.offsetWidth; grade.classList.add('sq-erro'); }

    // a rodada alcançada é _sqRodada; pontuação = rodadas completas = _sqRodada - 1
    var alcancado = _sqRodada - 1;

    // ── Modo Coruja Party: reporta o resultado pro anfitrião e pula a
    // tela de fim solo (o Party cuida da própria tela de resultado). ──
    if (window.AngatubaGames && window.AngatubaGames.party && window.AngatubaGames.party.ativo()) {
      window.AngatubaGames.party.reportarResultado(alcancado);
      return;
    }

    var rec = _sqRecordeGet();
    var bateu = alcancado > rec;
    if (bateu) _sqRecordeSet(alcancado);
    if (window.AngatubaGames) window.AngatubaGames.rankSubmeter('sequencia', alcancado);

    // Moedas da Loja da Coruja (teto 25 por partida) + stats locais
    // (partidas/segundos/recorde), no mesmo padrão do Voo da Coruja.
    var moedasGanhas = 0;
    if (window.AngatubaGames) {
      moedasGanhas = Math.max(0, Math.min(25, Math.floor(alcancado * 2)));
      if (moedasGanhas > 0 && typeof window.AngatubaGames.moedasAdd === 'function') {
        window.AngatubaGames.moedasAdd(moedasGanhas, 'sequencia');
      }
      if (typeof window.AngatubaGames.statsRegistrarPartida === 'function') {
        var segundos = Math.max(0, Math.round((Date.now() - _sqInicioMs - _sqPausaTotalMs) / 1000));
        window.AngatubaGames.statsRegistrarPartida('sequencia', { segundos: segundos, score: alcancado });
      }
    }

    // Bateu o recorde: fanfarra + "Novo recorde!" depois da buzina do erro.
    if (bateu && _som()) {
      var Sr = _som();
      setTimeout(function () {
        if (Sr.tocar('recorde', null, 0.8)) setTimeout(function () { Sr.voz('recorde'); }, 900);
        else Sr.fim(true);
      }, 700);
    }
    if (bateu && window.AngatubaGames && window.AngatubaGames.efeitos) {
      window.AngatubaGames.efeitos.confete('sq-card');
    }

    var recEl = document.getElementById('sq-recorde');
    if (recEl) recEl.textContent = _sqRecordeGet();

    var fim = document.getElementById('sq-fim');
    var fimOwl = document.getElementById('sq-fim-owl');
    var fimTit = document.getElementById('sq-fim-titulo');
    var fimMsg = document.getElementById('sq-fim-msg');
    if (fimOwl) {
      fimOwl.src = bateu ? '/webp/owl-celebrate-pro.webp' : '/webp/owl-thumbsup.webp';
      fimOwl.style.display = '';
    }
    if (fimTit) fimTit.textContent = bateu ? 'Novo recorde!' : (alcancado === 1 ? '1 sequência certa' : alcancado + ' sequências certas');
    if (fimMsg) fimMsg.innerHTML = bateu ? (rec > 0 ? '<b>+' + (alcancado - rec) + '</b> acima do recorde de ' + rec : 'Seu primeiro recorde')
      : (rec > 0 ? 'Faltaram <b>' + (rec - alcancado) + '</b> pro recorde de ' + rec : '');
    // A sequência da rodada em que errou: os passos já acertados, o passo
    // do erro com a coruja certa (e a que foi tocada) e os que faltavam.
    var seqEl = document.getElementById('sq-fim-seq');
    if (seqEl) {
      var btns = _sqBotoes(), h = '';
      var bola = function (i, cls) {
        var b = btns[i], cor = b ? getComputedStyle(b).getPropertyValue('--sqc').trim() : '';
        var im = b ? b.querySelector('.sq-img-cor') : null;
        var src = (im && im.style.display !== 'none' && !(document.getElementById('sq-grade') || {}).classList.contains('sq-com-paleta')) ? im.getAttribute('src') : '/webp/owl-portrait.webp';
        return '<i class="' + cls + '" style="--c:' + (cor || '#a855f7') + '"><img src="' + src + '" alt=""></i>';
      };
      for (var k = 0; k < _sqSeq.length; k++) {
        if (k < _sqPasso) h += bola(_sqSeq[k], 'sq-ok');
        else if (k === _sqPasso && tocou != null) h += '<span class="sq-erro-passo">' + bola(_sqSeq[k], 'sq-certa') + bola(tocou, 'sq-tocou') + '</span>';
        else h += bola(_sqSeq[k], 'sq-faltou');
      }
      seqEl.innerHTML = tocou != null && _sqSeq.length
        ? '<div class="sq-fim-seq-tit">Rodada ' + _sqRodada + ' · errou no passo ' + (_sqPasso + 1) + ' de ' + _sqSeq.length + '</div><div class="sq-fim-seq-fila">' + h + '</div>'
        : '';
    }
    var stEl = document.getElementById('sq-fim-stats');
    if (stEl) {
      var segF = Math.max(0, Math.round((Date.now() - _sqInicioMs - _sqPausaTotalMs) / 1000));
      stEl.innerHTML = '<span><b>' + Math.floor(segF / 60) + ':' + ('0' + segF % 60).slice(-2) + '</b> de jogo</span>' +
        (moedasGanhas > 0 ? '<span class="sq-st-moedas"><b>+' + moedasGanhas + '</b> moedas</span>' : '');
    }
    var st = document.getElementById('sq-status');
    if (st) st.textContent = 'Fim de jogo';
    var t = setTimeout(function(){
      if (fim) fim.style.display = 'flex';
      if (window.AngatubaGames) window.AngatubaGames.rankFimDeJogo('sequencia', 'sq-rank-slot', alcancado);
    }, 500);
    _sqTimers.push(t);
  }

  function _sqComecar() {
    _sqAplicarSkin();
    _sqLimparTimers();
    _sqApagarTodos();
    _sqAjustarGrade(4); // recomeça sempre na grade 2x2
    _sqSeq = []; _sqPasso = 0; _sqRodada = 0;
    _sqInicioMs = Date.now(); _sqPausaTotalMs = 0; _sqPausaInicioMs = 0;
    _sqAceitando = false; _sqTocando = false;
    var inicio = document.getElementById('sq-inicio'); if (inicio) inicio.style.display = 'none';
    var fim = document.getElementById('sq-fim'); if (fim) fim.style.display = 'none';
    var recEl = document.getElementById('sq-recorde'); if (recEl) recEl.textContent = _sqRecordeGet();
    _sqMenuPartida(true);
    _sqProximaRodada();
  }

  /* ── Menu unificado (hub.js → AngatubaGames.menu) ──────────────
     ⏸ no canto durante a partida. Pausar apaga as luzes e cancela os
     timers; ao continuar:
       - era a vez do jogador → devolve a vez, do passo em que parou;
       - acabou de completar a rodada → segue pra próxima;
       - estava no meio da demonstração → mostra a sequência de novo
         desde o início (ninguém perde por ter pausado no meio dela).
     No Coruja Party não pausa — o menu só cobre a tela. */
  function _sqMenu() {
    var G = window.AngatubaGames;
    return (G && G.menu) || null;
  }
  function _sqNaParty() {
    var G = window.AngatubaGames;
    return !!(G && G.party && G.party.ativo());
  }
  function _sqMenuPartida(ativa) {
    _sqPausado = false;
    var M = _sqMenu();
    if (M) M.partida('jogo-sequencia', ativa);
  }
  function _sqRegistrarMenu() {
    var M = _sqMenu();
    if (!M) return;
    M.registrar('jogo-sequencia', {
      podePausar: function () { return !_sqNaParty(); },
      pausar: function () {
        if (_sqPausado) return;
        _sqPausado = true;
        _sqPausaInicioMs = Date.now();
        _sqVezAntesPausa = _sqAceitando;
        _sqAceitando = false;
        _sqTocando = false;
        _sqLimparTimers();
        _sqApagarTodos();
      },
      continuar: function () {
        if (!_sqPausado) return;
        _sqPausado = false;
        if (_sqPausaInicioMs) { _sqPausaTotalMs += Date.now() - _sqPausaInicioMs; _sqPausaInicioMs = 0; }
        if (_sqVezAntesPausa) { _sqAceitando = true; return; }
        if (_sqSeq.length && _sqPasso >= _sqSeq.length) _sqProximaRodada();
        else _sqPlayback();
      }
    });
  }

  // Liga os cliques nos botões uma única vez (delegação simples).
  function _sqLigarBotoes() {
    var grade = document.getElementById('sq-grade');
    if (!grade || grade._sqLigado) return;
    grade._sqLigado = true;
    var btns = grade.querySelectorAll('.sq-btn');
    for (var i = 0; i < btns.length; i++) {
      (function(b){
        b.addEventListener('click', function(){
          var idx = Number(b.getAttribute('data-idx'));
          _sqTocar(idx);
        });
      })(btns[i]);
    }
  }

  // Preparação da tela: liga os botões (idempotente) e reseta o estado.
  function _sqPrepararTela() {
    if (_som() && _som().precarregar) _som().precarregar(['tom-1', 'tom-2', 'tom-3', 'tom-4', 'seq-erro', 'recorde', 'voz-recorde']);
    _sqLigarBotoes();
    _sqAplicarSkin();
    _sqRegistrarMenu();
    _sqPreparar();
  }

  window._sqComecar = _sqComecar;

  // Teto de tempo do modo Coruja Party (ver Jogos/party.js): a Sequência
  // não tem cronômetro próprio (é resistência — joga até errar), então o
  // Party chama isto depois de alguns segundos pra fechar a rodada com o
  // que a pessoa alcançou até ali, em vez de deixar os outros esperando
  // indefinidamente. Só age se o jogo ainda estiver rolando; reusa
  // _sqErrou (já sabe reportar pro Party — ver "Modo Coruja Party" acima).
  function _sqForcarFimParty() {
    if (_sqAceitando || _sqTocando) _sqErrou();
  }

  // Fix A2.12: parar() só limpava os timers e deixava _sqAceitando/
  // _sqTocando como estavam — os botões da grade (listeners permanentes)
  // continuavam aceitando toque num jogo que já deveria estar parado, e
  // _sqForcarFimParty (que testa essas duas flags) podia disparar um
  // _sqErrou() tardio reportando placar de uma rodada já encerrada.
  function _sqParar() {
    _sqLimparTimers();
    _sqAceitando = false;
    _sqTocando = false;
    _sqMenuPartida(false);
  }

  // API pública consumida pelo loader do app (_jogoLoader).
  window.SequenciaGame = {
    preparar: _sqPrepararTela,
    comecar:  _sqComecar,
    parar:    _sqParar,
    forcarFimParty: _sqForcarFimParty
  };
})();
