/* ═══════════════════════════════════════════════════════════════
   PIANO DA CORUJA — módulo de jogo (lazy-loaded)
   Piano Tiles clássico: 4 colunas, os azulejos descem e você toca
   sempre no MAIS BAIXO ainda não tocado. Errar a coluna ou deixar
   um azulejo passar pelo rodapé encerra a partida. A velocidade
   sobe junto com a pontuação + combo.

   MÚSICA — sintetizada (Web Audio), zero MP3.
   - Domínio público (clássicos + brasileiras antigas)
   - Originais modernas (estilo phonk/funk/eletrônica) — só notas
     MIDI, sem amostra de terceiros → sem risco de direito autoral.

   Retenção: sistema de combo (visual + leve aceleração), mensagens
   de fim motivadoras e seletor com músicas atuais.

   Fala com o app APENAS via window.AngatubaGames (a ponte).
   Expõe window.PianoGame = { preparar, comecar, parar, forcarFimParty,
   suspenderAudio } e mantém window._pnComecar pro onclick inline do
   botão no HTML.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ══════════════════════════════════════════════════════════════
     MELODIAS
     - Domínio público (clássicos + brasileiras antigas)
     - Originais modernas (estilo phonk / funk / eletrônica)
       criadas só com sequências de notas MIDI — sem amostra,
       sem fonograma, sem risco de direito autoral.

     Cada número é nota MIDI (69 = lá central). O ritmo NÃO vem
     daqui: quem dita o andamento é a velocidade da queda.
     Quando a lista acaba, ela recomeça.
  ══════════════════════════════════════════════════════════════ */
  var _PN_MELODIAS = [
    /* ── Clássicos (domínio público) ─────────────────────────── */
    { nome: 'Für Elise', notas: [
      76,75,76,75,76,71,74,72,69,
      60,64,69,71,64,68,71,72,
      64,76,75,76,75,76,71,74,72,69,
      60,64,69,71,64,72,71,69
    ] },
    { nome: 'Ode à Alegria', notas: [
      64,64,65,67,67,65,64,62,60,60,62,64,64,62,62,
      64,64,65,67,67,65,64,62,60,60,62,64,62,60,60
    ] },
    { nome: 'Marcha Turca', notas: [
      71,69,68,69,72,74,72,71,72,76,
      77,76,75,76,83,81,80,81,83,81,80,81,84,83,81,80,81
    ] },
    { nome: 'Canon in D', notas: [
      78,76,74,73,71,69,71,73,
      74,73,71,69,67,66,67,64,
      62,64,66,67,69,71,73,74
    ] },
    { nome: 'Brilha, Brilha, Estrelinha', notas: [
      60,60,67,67,69,69,67,65,65,64,64,62,62,60,
      67,67,65,65,64,64,62,67,67,65,65,64,64,62,
      60,60,67,67,69,69,67,65,65,64,64,62,62,60
    ] },

    /* ── Brasileiras (domínio público) ───────────────────────── */
    { nome: 'Ó Abre Alas', notas: [
      73,73,72,72,70,73,72,70,69,70,
      73,73,72,72,70,73,72,70,69,70,
      70,70,68,68,66,70,68,68,66,65,
      65,69,72,77,75,77,75,73,72,70
    ] },
    { nome: 'Ciranda, Cirandinha', notas: [
      60,65,65,69,69,72,72,
      70,69,67,72,69,67,65,
      69,72,70,69,67,65,64,60,
      70,67,69,65,67,64,65
    ] },
    { nome: 'O Cravo e a Rosa', notas: [
      67,67,64,72,71,69,67,65,
      69,69,65,72,71,69,67,67,
      67,72,72,72,74,72,71,69,
      69,67,71,67,65,62,60,60
    ] },
    { nome: 'Marcha Soldado', notas: [
      72,72,69,65,65,
      69,72,72,72,69,67,
      67,70,70,70,70,67,72,
      72,74,72,70,69,67,65,
      65,69,72,
      72,69,65,65,
      69,72,72,72,69,67,
      69,70,70,70,67,72,72,
      74,72,70,69,67,65
    ] },
    { nome: 'Peixe Vivo', notas: [
      64,67,67,65,65,69,69,67,
      64,67,67,65,62,65,65,64,
      72,72,69,71,72,71,69,67,72,72,
      69,71,72
    ] },

    /* ── Originais modernas (estilo phonk / funk / eletrônica) ──
       Criadas do zero. Só sequência de notas — livre de direito
       autoral. Feitas pra soar atuais e prender o jogador. */
    { nome: 'Drift Phonk', notas: [
      48,51,50,48,55,53,51,48,
      46,48,51,53,55,53,51,48,
      60,58,56,55,53,51,50,48,
      48,51,53,55,58,56,53,51,
      43,46,48,51,53,51,48,46,
      48,55,58,60,58,55,51,48
    ] },
    { nome: 'Automotivo SP', notas: [
      45,45,45,52,45,45,45,57,
      45,45,45,52,45,45,48,45,
      45,45,48,45,52,45,57,52,
      45,45,45,52,45,45,45,57,
      45,48,50,52,55,57,60,57,
      57,55,52,50,48,45,43,40
    ] },
    { nome: 'Night Drive', notas: [
      50,57,54,50,57,61,57,54,
      50,54,57,61,64,61,57,54,
      50,57,61,64,66,64,61,57,
      50,54,57,61,57,54,50,45,
      54,57,61,66,69,66,61,57,
      54,50,45,42,45,50,54,57
    ] },
    { nome: 'Bass Drop', notas: [
      36,36,36,43,36,36,36,48,
      36,38,36,41,36,43,36,46,
      43,43,43,50,43,43,43,55,
      36,36,38,36,41,36,43,36,
      48,46,43,41,38,36,34,31,
      36,31,36,43,48,43,36,31
    ] },
    { nome: 'Neon Pulse', notas: [
      60,67,60,67,64,67,64,67,
      60,72,60,72,67,72,67,72,
      62,69,62,69,65,69,65,69,
      60,67,64,67,60,72,67,64,
      60,64,67,72,76,72,67,64,
      60,67,60,67,64,67,72,67
    ] },
    { nome: 'Shadow Funk', notas: [
      43,46,43,50,48,46,43,41,
      43,46,48,50,53,50,48,46,
      43,43,46,48,46,43,41,38,
      43,46,43,50,48,53,50,48,
      46,43,41,43,46,48,50,53,
      50,48,46,43,41,43,46,43
    ] },
    { nome: 'Hyper Run', notas: [
      62,64,66,67,69,71,73,74,
      73,71,69,67,66,64,62,60,
      62,66,69,73,74,73,69,66,
      62,64,66,69,71,74,73,71,
      69,66,64,62,59,57,55,57,
      60,62,66,69,74,73,69,66
    ] },
    { nome: 'Low Rider', notas: [
      41,41,48,44,41,48,51,48,
      41,41,46,44,41,44,46,41,
      44,44,51,48,44,51,53,51,
      41,41,48,44,41,48,51,48,
      36,41,44,48,51,48,44,41,
      41,44,48,44,41,38,41,44
    ] }
  ];

  /* ══════════════════════════════════════════════════════════════
     SOM — piano sintetizado em Web Audio.
     Cada nota = triangular na fundamental (o corpo) + senoide na
     oitava (o brilho) + um "martelo" curtíssimo agudo no ataque,
     tudo passando por um passa-baixa pra tirar a aspereza. O
     envelope cai exponencialmente, que é o que faz soar percussivo
     como piano em vez de sustentado como órgão.
     Respeita o mudo global (AngatubaSom.ativo()). O AudioContext
     nasce preguiçoso e é acordado no primeiro toque (iOS/Android).
  ══════════════════════════════════════════════════════════════ */
  var _pnAC = null, _pnMaster = null;

  function _pnSomLigado() {
    var S = window.AngatubaSom;
    if (S && typeof S.ativo === 'function') { try { return !!S.ativo(); } catch (e) { return true; } }
    return true;
  }
  function _pnAudio() {
    if (_pnAC) return _pnAC;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      _pnAC = new AC();
      _pnMaster = _pnAC.createGain();
      _pnMaster.gain.value = 0.5;
      _pnMaster.connect(_pnAC.destination);
    } catch (e) { _pnAC = null; }
    return _pnAC;
  }
  function _pnAudioDestravar() {
    var ac = _pnAudio();
    // Fix A1.20: iOS usa o estado 'interrupted' (chamada telefônica, Siri)
    // além do 'suspended' padrão — sem tratar os dois, o som nunca mais
    // voltava depois de uma interrupção.
    if (ac && (ac.state === 'suspended' || ac.state === 'interrupted')) { try { ac.resume(); } catch (e) {} }
  }
  // Fix A1.18: suspende o contexto ao sair do hub — sem isso o indicador de
  // mídia (e a sessão de áudio) ficava preso ativo mesmo com a pessoa de
  // volta na lista de lojas. resume() acontece no próximo _pnAudioDestravar().
  function _pnAudioSuspender() {
    if (_pnAC && _pnAC.state === 'running' && _pnAC.suspend) {
      try { _pnAC.suspend(); } catch (e) {}
    }
  }
  function _pnFreq(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

  // Um oscilador com envelope percussivo. Base de tudo aqui.
  function _pnOsc(ac, destino, t, tipo, freq, vol, dur) {
    var o = ac.createOscillator();
    o.type = tipo;
    o.frequency.setValueAtTime(freq, t);
    var g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(destino);
    o.start(t); o.stop(t + dur + 0.03);
  }

  function _pnTocarNota(midi) {
    if (!_pnSomLigado()) return;
    var ac = _pnAudio(); if (!ac) return;
    var t = ac.currentTime, f = _pnFreq(midi);
    var lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(4200, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + 0.9);
    lp.connect(_pnMaster);
    _pnOsc(ac, lp, t, 'triangle', f, 0.42, 1.15);        // corpo
    _pnOsc(ac, lp, t, 'sine', f * 2, 0.14, 0.60);        // oitava (brilho)
    _pnOsc(ac, lp, t, 'sine', f * 4, 0.05, 0.09);        // martelo do ataque
  }

  /* ══════════════════════════════════════════════════════════════
     BATIDA — bumbo, caixa e chimbal sintetizados, rodando por
     baixo das notas. É percussão pura, sem nota afinada, de
     propósito: assim ela combina com qualquer uma das melodias sem
     brigar com a tonalidade (as dez estão em tons diferentes).

     O andamento acompanha o jogo, mas NÃO na mesma proporção: a
     esteira vai de 1,8 a 7,5 linhas/s, e amarrar a batida nisso
     daria 450 BPM no fim. Em vez disso mapeamos o progresso da
     velocidade para 100-160 BPM, que é faixa de música de verdade.

     O disparo é feito no loop de vídeo (requestAnimationFrame), não
     por agendamento no relógio do áudio. Dá um jitter de ~16ms, que
     seria inaceitável numa base de ritmo, mas aqui é percussão de
     fundo e o custo é bem menor que manter um agendador com fila.
  ══════════════════════════════════════════════════════════════ */
  var _PN_BAT_KEY = 'angatuba_piano_batida';
  var _PN_BPM_MIN = 100, _PN_BPM_MAX = 160;
  // Andamento da batida pela velocidade da esteira (100 → 160 BPM).
  function _pnBpm() {
    var prog = (_pnVel - _PN_VEL_INI) / (_PN_VEL_MAX - _PN_VEL_INI);
    if (prog < 0) prog = 0; else if (prog > 1) prog = 1;
    return _PN_BPM_MIN + (_PN_BPM_MAX - _PN_BPM_MIN) * prog;
  }
  // Os marcos da Sobrevivência com nome de andamento de partitura: é o
  // que aparece no HUD, no aviso de "acelerou" e nas teclas do fim.
  var _PN_ANDAMENTOS = [
    { de: 0,   nome: 'Andante' },
    { de: 50,  nome: 'Allegro' },
    { de: 100, nome: 'Vivace' },
    { de: 200, nome: 'Presto' },
    { de: 350, nome: 'Prestissimo' }
  ];
  function _pnAndIdx(notas) {
    var i = _PN_ANDAMENTOS.length - 1;
    while (i > 0 && notas < _PN_ANDAMENTOS[i].de) i--;
    return i;
  }
  var _pnBatOn = null;                  // null = ainda não lido do storage
  var _pnBatMaster = null, _pnRuidoBuf = null;
  var _pnBatFase = 0, _pnBatStep = -1;

  function _pnBatidaAtiva() {
    if (_pnBatOn === null) {
      try { _pnBatOn = localStorage.getItem(_PN_BAT_KEY) !== '0'; }
      catch (e) { _pnBatOn = true; }
    }
    return _pnBatOn;
  }
  function _pnBatidaBotao() {
    var b = document.getElementById('pn-batida-btn');
    if (!b) return;
    var on = _pnBatidaAtiva();
    if (on) b.classList.remove('off'); else b.classList.add('off');
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  function _pnAlternarBatida() {
    _pnBatOn = !_pnBatidaAtiva();
    try { localStorage.setItem(_PN_BAT_KEY, _pnBatOn ? '1' : '0'); } catch (e) {}
    if (_pnBatOn) _pnAudioDestravar();
    _pnBatidaBotao();
  }

  // Saída própria da percussão, mais baixa que o piano: a melodia
  // é a protagonista, a batida só empurra.
  function _pnBatSaida(ac) {
    if (!_pnBatMaster) {
      _pnBatMaster = ac.createGain();
      _pnBatMaster.gain.value = 0.32;
      _pnBatMaster.connect(ac.destination);
    }
    return _pnBatMaster;
  }
  // Meio segundo de ruído branco, gerado uma vez e reaproveitado —
  // criar buffer a cada chimbal cansaria o GC no Android fraco.
  function _pnRuido(ac) {
    if (_pnRuidoBuf) return _pnRuidoBuf;
    var n = Math.floor(ac.sampleRate * 0.5);
    var buf = ac.createBuffer(1, n, ac.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    _pnRuidoBuf = buf;
    return buf;
  }
  function _pnPercussao(ac, t, dur, vol, tipoFiltro, freq, q) {
    var src = ac.createBufferSource();
    src.buffer = _pnRuido(ac);
    var f = ac.createBiquadFilter();
    f.type = tipoFiltro; f.frequency.value = freq;
    if (q) f.Q.value = q;
    var g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(_pnBatSaida(ac));
    src.start(t, Math.random() * 0.4, dur + 0.03);
    src.stop(t + dur + 0.04);
  }
  function _pnBumbo(ac, t) {
    var o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.10);
    var g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.95, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g); g.connect(_pnBatSaida(ac));
    o.start(t); o.stop(t + 0.25);
  }
  function _pnCaixa(ac, t) {
    _pnPercussao(ac, t, 0.14, 0.55, 'bandpass', 1900, 0.8);
    var o = ac.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(190, t);
    var g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.30, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g); g.connect(_pnBatSaida(ac));
    o.start(t); o.stop(t + 0.11);
  }
  function _pnChimbal(ac, t, aberto) {
    _pnPercussao(ac, t, aberto ? 0.22 : 0.045, aberto ? 0.20 : 0.26, 'highpass', 7200);
  }

  // Grade de 16 semicolcheias: bumbo nos quatro tempos, caixa em 2
  // e 4, chimbal no contratempo (o "tss" entre os bumbos) e um
  // chimbal aberto no fim do compasso pra puxar o próximo.
  function _pnBaterStep(ac, t, passo) {
    if (passo % 4 === 0) _pnBumbo(ac, t);
    if (passo === 4 || passo === 12) _pnCaixa(ac, t);
    if (passo % 4 === 2) _pnChimbal(ac, t, passo === 14);
  }

  function _pnBatidaPasso(dt) {
    if (!_pnBatidaAtiva() || !_pnSomLigado()) return;
    var ac = _pnAudio();
    if (!ac || ac.state !== 'running') return;
    _pnBatFase += dt * (_pnBpm() / 60) * 4;
    // O teto de 8 evita rajada de percussão quando a aba volta do
    // segundo plano com um dt gigante acumulado.
    var guarda = 0;
    while (_pnBatFase >= 1 && guarda++ < 8) {
      _pnBatFase -= 1;
      _pnBatStep = (_pnBatStep + 1) % 16;
      _pnBaterStep(ac, ac.currentTime, _pnBatStep);
    }
    if (_pnBatFase >= 1) _pnBatFase = 0;
  }

  // Erro: o acorde gravado (ElevenLabs) com o "bzzz" sintetizado de reserva.
  function _pnSomErro() {
    if (!_pnSomLigado()) return;
    var SG = window.AngatubaGames && window.AngatubaGames.som;
    if (SG && SG.tocar && SG.tocar('piano-erro', null, 0.8)) return;
    var ac = _pnAudio(); if (!ac) return;
    var t = ac.currentTime;
    var o = ac.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.45);
    var g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.30, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(g); g.connect(_pnMaster);
    o.start(t); o.stop(t + 0.54);
  }

  /* ── Estado / canvas ──────────────────────────────────────────
     TRUQUE DE COORDENADA: a posição vertical dos azulejos (y) é
     guardada em UNIDADES DE LINHA, não em pixels — a tela tem 4
     linhas de altura, então y=3 é a linha de baixo e y=-1 é a que
     acabou de nascer acima do topo. Assim girar o celular ou mudar
     o tamanho do canvas não bagunça nada: só o fator de conversão
     (altura de uma linha em px) muda.
  ─────────────────────────────────────────────────────────────── */
  var _PN_COLS = 4;          // colunas
  var _PN_LINHAS_TELA = 4;   // linhas visíveis (define a altura da linha)

  var _pnCanvas = null, _pnCtx = null;
  var _pnW = 320, _pnH = 560, _pnDpr = 1;
  var _pnEstado = 'inicio';           // 'inicio' | 'jogando' | 'fim'
  var _pnRAF = 0, _pnLast = 0;
  var _pnPausado = false;   // menu unificado do hub (ver _pnRegistrarMenu)
  var _pnInicioMs = 0;      // Date.now() no início da partida (segundos reais — P1-2)
  var _pnPausaTotalMs = 0;  // soma do tempo pausado, descontado do total
  var _pnPausaInicioMs = 0; // Date.now() de quando a pausa atual começou
  var _pnListenersOn = false, _pnResizeOn = false;

  // Skin (tema das teclas) — loja dentro do jogo (hub.js). Clássico =
  // estes valores; tema com 'cores' troca azulejo, tocado ('r,g,b'),
  // onda do acerto e fundo. Lido ao preparar/começar e quando o
  // equipado muda (evento 'angatuba:equipado').
  var _PN_SKIN_CLASSICA = { tecla: '#e3354f', tocada: '33,166,123', onda: '#8ffdd6', fundo: '#0d1420' };
  var _pnSkin = _PN_SKIN_CLASSICA;
  var _pnAzImg = null;   // { tecla, tocada } quando a skin tem arte (ver _pnAplicarSkin)
  function _pnImgOk(im) { return !!(im && im.complete && im.naturalWidth); }
  // Fundo: sala de concerto (opcional — sem a imagem, fica a cor do tema).
  // Escurecida por cima pra os azulejos continuarem saltando à vista.
  var _PN_FUNDO_SRC = '/Jogos/assets/piano/sala-concerto.webp';
  // Skin com 'palco' troca o fundo (ver _pnAplicarSkin).
  var _pnFundoImg = null, _pnFundoOk = false, _pnFundoSrc = _PN_FUNDO_SRC;
  function _pnCarregarFundo() {
    if (_pnFundoImg && _pnFundoImg.getAttribute('src') === _pnFundoSrc) return;
    try {
      var im = new Image();
      im.onload = function () { if (im === _pnFundoImg) { _pnFundoOk = true; if (_pnCtx && _pnEstado !== 'jogando') _pnDraw(); } };
      _pnFundoOk = false;
      _pnFundoImg = im;
      im.src = _pnFundoSrc;
    } catch (e) { _pnFundoImg = null; }
  }
  function _pnAplicarSkin() {
    var G = window.AngatubaGames, it = null;
    try { it = (G && typeof G.skinEquipada === 'function') ? G.skinEquipada('piano_tema') : null; } catch (e) {}
    var c = it && it.cores;
    _pnSkin = (c && c.tecla && c.tocada && c.onda && c.fundo) ? c : _PN_SKIN_CLASSICA;
    // Skin com arte ('azulejos'): a imagem entra no lugar da cor da tecla.
    var az = it && it.azulejos;
    _pnAzImg = null;
    if (az && az.tecla && az.tocada) {
      _pnAzImg = { tecla: new Image(), tocada: new Image() };
      _pnAzImg.tecla.src = az.tecla;
      _pnAzImg.tocada.src = az.tocada;
    }
    var palco = (it && it.palco) || _PN_FUNDO_SRC;
    if (palco !== _pnFundoSrc) { _pnFundoSrc = palco; if (_pnFundoImg) _pnCarregarFundo(); }
    if (_pnCtx && _pnEstado !== 'jogando') _pnDraw();
  }
  window.addEventListener('angatuba:equipado', function (e) {
    if (e && e.detail && e.detail.slot === 'piano_tema') _pnAplicarSkin();
  });

  var _pnAzulejos = [];      // [0] é sempre o mais baixo
  var _pnMovendo = false;    // só anda depois do primeiro toque certo
  var _pnPontos = 0;
  var _pnVel = 0;            // em linhas por segundo
  var _PN_VEL_INI = 1.8, _PN_VEL_MAX = 7.5, _PN_VEL_ACC = 0.045;
  var _pnMelodia = null;
  var _pnOndas = [];         // ripples do toque certo
  var _pnCombo = 0;          // acertos seguidos (retenção)
  var _pnComboMax = 0;       // maior combo da partida
  var _pnComboFlash = 0;     // tempo restante do texto de combo na tela
  // Recorde no começo da partida (Sobrevivência). O azulejo de número
  // _pnRecIni (o que faz passar do recorde) desce DOURADO.
  var _pnRecIni = 0;
  var _pnSprOuro = null;     // sprites do azulejo dourado { k, tecla, alvo }

  /* ══════════════════════════════════════════════════════════════
     MODOS
       'sobrevivencia' — o original: acelera sem parar, errar a
         coluna ou deixar passar encerra. É o que vale ranking.
       'normal' — a música do começo ao fim num ritmo fixo e
         confortável. Errar não encerra: conta como erro e segue.
         A partida acaba quando a melodia termina, e o resultado é
         quantas notas você acertou de quantas. Não vai pro ranking
         de propósito — num modo onde não dá pra perder, tabela de
         recorde não significa nada (todo mundo empataria no total
         de notas da música).
     A nota de cada azulejo é decidida no NASCIMENTO dele, não na
     hora do toque. Sem isso, uma nota perdida no modo Normal
     empurraria a melodia inteira pra trás e a música sairia torta.
  ══════════════════════════════════════════════════════════════ */
  var _PN_VEL_NORMAL = 2.2;      // ritmo fixo do modo Normal
  var _PN_MIN_AZULEJOS = 48;     // piso de partida: melodia curta repete
  var _pnModo = 'sobrevivencia';
  var _pnTotalAzulejos = 0;      // 0 = fila infinita (sobrevivência)
  var _pnCriados = 0;            // quantos já nasceram = índice da nota
  var _pnErros = 0, _pnPerdidas = 0;
  var _pnFlashErro = 0, _pnColErro = -1;   // brilho vermelho ao errar

  /* ── Visual v3 (nov/2026) ─────────────────────────────────────
     Azulejos com relevo (sprite pré-desenhado por tamanho/cor — por quadro
     é só drawImage), placar grande no topo, luzes de palco que crescem com
     o combo, coluna acesa + estouro + nota ♪ subindo no acerto, aviso
     "Acelerou!", e o fim no estilo Piano Tiles: o azulejo errado (ou o que
     passou, com a pista voltando um pouco) pisca em vermelho antes da tela. */
  var _pnSpr = null;          // { k, tecla, alvo, tocada }  sprites dos azulejos
  var _pnLuz = null;          // sprite do cone de luz
  var _pnLane = null;         // sprite da coluna acesa (gradiente vertical)
  var _pnParts = [];          // estilhaços { x, y, vx, vy, r, t0, dur }
  var _pnNotas = [];          // ♪ subindo { x, y, t0, g }
  var _pnLanes = [0, 0, 0, 0];// brilho de cada coluna (0..1)
  var _pnPulso = 0;           // "pulo" do placar a cada acerto (0..1)
  var _pnAviso = null;        // { txt, t0 } "Acelerou!"
  var _pnErroVis = null;      // { col, y, t0, recuo } azulejo vermelho do fim
  var _pnFimRAF = 0;
  var _PN_GLIFOS = ['♪', '♫', '♩', '♬'];
  function _pnMovReduzido() {
    var E = window.AngatubaGames && window.AngatubaGames.efeitos;
    if (E && E.leves) return E.leves();
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function _pnAplicarLeve() { var t = document.getElementById('jogo-piano'); if (t) t.classList.toggle('fx-leve', _pnMovReduzido()); }

  /* ── Persistência ─────────────────────────────────────────────
     Cacheado em memória: o HUD lia localStorage a cada frame nos
     jogos antigos e isso sozinho engasgava Android fraco. */
  var _PN_REC_KEY = 'angatuba_piano_rec';
  var _pnRecCache = null;
  function _pnRec() {
    if (_pnRecCache !== null) return _pnRecCache;
    try { _pnRecCache = Math.max(0, Math.round(Number(localStorage.getItem(_PN_REC_KEY)) || 0)); }
    catch (e) { _pnRecCache = 0; }
    return _pnRecCache;
  }
  function _pnRecSet(v) {
    _pnRecCache = Math.round(v);
    try { localStorage.setItem(_PN_REC_KEY, String(_pnRecCache)); } catch (e) {}
  }

  /* ── HUD (só escreve quando o valor muda) ─────────────────────────
     O número de notas é desenhado no canvas. Aqui fica a faixa da
     música: nome e, embaixo, o andamento (Sobrevivência) ou o quanto
     da música já foi, com os erros (Normal). */
  var _pnElMusica = null, _pnElRitmo = null, _pnElRitmoTxt = null, _pnElProg = null;
  var _pnHudUlt = { m: '', r: '', pr: -1, modo: '' };
  function _pnAtualizarHUD(forcar) {
    if (forcar || !_pnElMusica) {
      _pnElMusica = document.getElementById('pn-musica');
      _pnElRitmo = document.getElementById('pn-ritmo');
      _pnElRitmoTxt = document.getElementById('pn-ritmo-txt');
      _pnElProg = document.getElementById('pn-progresso');
    }
    var mn = _pnMelodia ? _pnMelodia.nome : '—';
    if (_pnElMusica && (forcar || mn !== _pnHudUlt.m)) { _pnElMusica.textContent = mn; _pnHudUlt.m = mn; }
    var normal = (_pnModo === 'normal');
    if (_pnElRitmo && (forcar || _pnModo !== _pnHudUlt.modo)) {
      _pnElRitmo.classList.toggle('pn-normal', normal);
      _pnHudUlt.modo = _pnModo;
    }
    var txt = normal ? (_pnErros ? _pnErros + (_pnErros === 1 ? ' erro' : ' erros') : '')
      : _PN_ANDAMENTOS[_pnAndIdx(_pnPontos)].nome + ' · ' + Math.round(_pnBpm()) + ' bpm';
    if (_pnElRitmoTxt && (forcar || txt !== _pnHudUlt.r)) { _pnElRitmoTxt.textContent = txt; _pnHudUlt.r = txt; }
    if (normal && _pnElProg && _pnTotalAzulejos) {
      var pr = Math.round(1000 * (_pnPontos + _pnPerdidas) / _pnTotalAzulejos) / 1000;
      if (forcar || pr !== _pnHudUlt.pr) { _pnElProg.style.transform = 'scaleX(' + pr + ')'; _pnHudUlt.pr = pr; }
    }
  }

  /* ── Dimensionamento ──────────────────────────────────────────── */
  function _pnDimensionar() {
    if (!_pnCanvas) return;
    var cssW = _pnCanvas.offsetWidth || 320;
    var cssH = _pnCanvas.offsetHeight || 560;
    if (cssW < 2) cssW = 320;
    if (cssH < 2) cssH = 560;
    _pnDpr = Math.min(2, window.devicePixelRatio || 1);
    _pnCanvas.width = Math.round(cssW * _pnDpr);
    _pnCanvas.height = Math.round(cssH * _pnDpr);
    _pnW = cssW; _pnH = cssH;
    if (_pnCtx) _pnCtx.setTransform(_pnDpr, 0, 0, _pnDpr, 0, 0);
  }
  function _pnLinhaH() { return _pnH / _PN_LINHAS_TELA; }
  // Em tela larga (PC, celular deitado) as 4 colunas não esticam pela
  // largura inteira — viravam azulejos "deitados" de quase meio metro.
  // O campo fica com no máximo 3/4 da altura de largura, centralizado
  // (_pnX0 = sobra de cada lado). Em celular em pé: campo = canvas.
  function _pnColW() { return Math.min(_pnW, _pnH * 0.75) / _PN_COLS; }
  function _pnX0() { return (_pnW - _pnColW() * _PN_COLS) / 2; }

  /* ── Geração dos azulejos ─────────────────────────────────────
     Uma coluna por linha. Evitamos três seguidas na mesma coluna:
     sem isso o jogo vira um botão só e perde a graça. */
  function _pnSortearCol() {
    var n = _pnAzulejos.length;
    var col = (Math.random() * _PN_COLS) | 0;
    if (n >= 2) {
      var a = _pnAzulejos[n - 1].col, b = _pnAzulejos[n - 2].col;
      if (a === b && col === a) col = (col + 1 + ((Math.random() * (_PN_COLS - 1)) | 0)) % _PN_COLS;
    }
    return col;
  }
  function _pnNovoAzulejo(y) {
    return { col: _pnSortearCol(), y: y, tocada: false, flash: 0, nota: _pnCriados++ };
  }
  // Ainda cabe mais um na fila? No Normal a fila tem fim (o tamanho
  // da música); na Sobrevivência, não.
  function _pnCabeMais() {
    return !_pnTotalAzulejos || _pnCriados < _pnTotalAzulejos;
  }

  // Melodia da partida: a escolhida no seletor, ou sorteada.
  function _pnEscolherMelodia() {
    var sel = document.getElementById('pn-musica-sel');
    var i = sel ? parseInt(sel.value, 10) : -1;
    if (!(i >= 0 && i < _PN_MELODIAS.length)) i = (Math.random() * _PN_MELODIAS.length) | 0;
    return _PN_MELODIAS[i];
  }

  /* ── Reset ────────────────────────────────────────────────────── */
  function _pnReset(modo) {
    _pnModo = (modo === 'normal') ? 'normal' : 'sobrevivencia';
    _pnAzulejos.length = 0;
    _pnOndas.length = 0;
    _pnPontos = 0; _pnErros = 0; _pnPerdidas = 0;
    _pnCriados = 0;
    _pnFlashErro = 0; _pnColErro = -1;
    _pnCombo = 0; _pnComboMax = 0; _pnComboFlash = 0;
    _pnParts.length = 0; _pnNotas.length = 0; _pnLanes = [0, 0, 0, 0]; _pnPulso = 0; _pnAviso = null; _pnErroVis = null;
    _pnMovendo = false;
    _pnBatFase = 0; _pnBatStep = -1;   // próximo passo será o 0 (bumbo)
    _pnMelodia = _pnEscolherMelodia();
    _pnRecIni = (_pnModo === 'normal') ? 0 : _pnRec();
    if (_pnModo === 'normal') {
      _pnVel = _PN_VEL_NORMAL;
      // Melodia curta repete até dar uma partida de duração decente —
      // Für Elise com 34 notas acabaria em 15 segundos.
      var n = _pnMelodia.notas.length;
      _pnTotalAzulejos = n * Math.max(1, Math.ceil(_PN_MIN_AZULEJOS / n));
    } else {
      _pnVel = _PN_VEL_INI;
      _pnTotalAzulejos = 0;
    }
    // Preenche a tela de baixo pra cima + uma folga acima do topo.
    for (var i = 0; i < _PN_LINHAS_TELA + 2 && _pnCabeMais(); i++) {
      _pnAzulejos.push(_pnNovoAzulejo(_PN_LINHAS_TELA - 1 - i));
    }
    _pnAtualizarHUD(true);
  }

  /* ── Alvo ─────────────────────────────────────────────────────
     O azulejo que o jogador tem que acertar agora: o pendente mais
     baixo QUE JÁ ENTROU NA TELA. A segunda metade da frase é o que
     segura o jogo em pé — sem ela dava pra sair martelando a fila
     inteira, inclusive os azulejos que ainda estavam acima do topo,
     e a partida virava spam de toque. Com o corte, dá pra adiantar
     no máximo o que está visível, exatamente como no original. */
  function _pnAlvo() {
    for (var i = 0; i < _pnAzulejos.length; i++) {
      if (_pnAzulejos[i].tocada) continue;
      return (_pnAzulejos[i].y > -1) ? _pnAzulejos[i] : null;
    }
    return null;
  }

  /* ── Toque ────────────────────────────────────────────────────
     Acertar a COLUNA do alvo basta (não precisa mirar a altura
     exata) — é assim que o Piano Tiles original funciona e é o que
     dá o toque rápido de polegar no celular. Tocar com a fila
     visível toda limpa não pune: só não faz nada. */
  function _pnTocar(clientX, clientY) {
    if (_pnEstado !== 'jogando') return;
    if (!_pnCanvas) return;
    var r = _pnCanvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var x = clientX - r.left;
    if (x < 0 || x > r.width) return;
    // Converte pra coordenada do campo (centralizado em tela larga).
    // Toque nas laterais vazias conta como a coluna da borda mais próxima.
    var col = Math.floor(((x * (_pnW / r.width)) - _pnX0()) / _pnColW());
    if (col < 0) col = 0; if (col >= _PN_COLS) col = _PN_COLS - 1;

    var alvo = _pnAlvo();
    if (!alvo) return;

    if (col !== alvo.col) {
      // No Normal errar não encerra: marca o erro, pisca a coluna e
      // o azulejo continua lá esperando o toque certo.
      if (_pnModo === 'normal') {
        _pnErros++;
        _pnCombo = 0;
        _pnFlashErro = 1; _pnColErro = col;
        _pnSomErro();
        _pnAtualizarHUD();
        return;
      }
      _pnFlashErro = 2; _pnColErro = col;   // a coluna errada fica vermelha na tela de fim
      // azulejo ainda entrando pelo topo: a pista desce um pouco pra ele aparecer
      _pnErroVis = { col: col, y: alvo.y, t0: performance.now(), recuo: Math.min(0, alvo.y - 0.06) };
      _pnGameOver('errou');
      return;
    }

    alvo.tocada = true;
    alvo.flash = 1;
    _pnPontos++;
    _pnCombo++;
    if (_pnCombo > _pnComboMax) _pnComboMax = _pnCombo;
    // Só dispara nos marcos (5, 10, 15...) — não a cada acerto, senão em
    // combo alto (notas mais rápidas que a duração do flash) o texto
    // nunca some e fica poluindo a tela o jogo inteiro.
    if (_pnCombo >= 5 && _pnCombo % 5 === 0) _pnComboFlash = 0.9;
    _pnMovendo = true;                 // a queda só começa no 1º acerto
    if (_pnModo !== 'normal') {
      _pnVel = Math.min(_PN_VEL_MAX, _PN_VEL_INI + _pnPontos * _PN_VEL_ACC);
    }

    var notas = _pnMelodia.notas;
    _pnTocarNota(notas[alvo.nota % notas.length]);

    var lh = _pnLinhaH(), cw = _pnColW();
    _pnOndas.push({
      x: _pnX0() + (alvo.col + 0.5) * cw,
      y: (alvo.y + 0.5) * lh,
      t: 0
    });
    _pnEfeitoAcerto(alvo, cw, lh);
    _pnAtualizarHUD();
  }
  function _pnEfeitoAcerto(alvo, cw, lh) {
    var agora = performance.now(), cx = _pnX0() + (alvo.col + 0.5) * cw, cy = (alvo.y + 0.5) * lh;
    _pnLanes[alvo.col] = 1;
    _pnPulso = 1;
    if (_pnMovReduzido()) return;
    _pnNotas.push({ x: cx + (Math.random() * 2 - 1) * cw * 0.15, y: cy, t0: agora, g: _PN_GLIFOS[_pnPontos % _PN_GLIFOS.length] });
    if (_pnNotas.length > 12) _pnNotas.shift();
    var n = _pnCombo >= 20 ? 10 : 6;
    for (var k = 0; k < n && _pnParts.length < 120; k++) {
      var ang = Math.random() * Math.PI * 2, vel = cw * (0.9 + Math.random() * 1.6);
      _pnParts.push({ x: cx, y: cy, vx: Math.cos(ang) * vel, vy: Math.sin(ang) * vel - cw * 0.6, r: cw * (0.03 + Math.random() * 0.04), t0: agora, dur: 380 + Math.random() * 220 });
    }
    if (_pnModo === 'normal') return;
    // Tocou o azulejo dourado: passou do recorde.
    if (_pnRecIni > 0 && _pnPontos === _pnRecIni + 1) {
      _pnAviso = { txt: 'NOVO RECORDE!', sub: 'passou de ' + _pnRecIni, cor: '#ffd54a', t0: agora };
      return;
    }
    // marcos de velocidade: cada um é um andamento novo
    var ai = _pnAndIdx(_pnPontos);
    if (ai > 0 && _PN_ANDAMENTOS[ai].de === _pnPontos) {
      _pnAviso = { txt: _PN_ANDAMENTOS[ai].nome.toUpperCase() + '!', sub: 'acelerou · ' + Math.round(_pnBpm()) + ' bpm', t0: agora };
      var SA = window.AngatubaGames && window.AngatubaGames.som; if (SA && SA.tocar) SA.tocar('piano-acelerou', null, 0.6);
    }
  }

  /* ── Update ───────────────────────────────────────────────────── */
  function _pnUpdate(dt) {
    var i;
    for (i = 0; i < _pnAzulejos.length; i++) {
      if (_pnAzulejos[i].flash > 0) _pnAzulejos[i].flash = Math.max(0, _pnAzulejos[i].flash - dt * 4);
    }
    if (_pnFlashErro > 0) _pnFlashErro = Math.max(0, _pnFlashErro - dt * 3);
    if (_pnComboFlash > 0) _pnComboFlash = Math.max(0, _pnComboFlash - dt);
    for (i = 0; i < 4; i++) if (_pnLanes[i] > 0) _pnLanes[i] = Math.max(0, _pnLanes[i] - dt * 3.2);
    if (_pnPulso > 0) _pnPulso = Math.max(0, _pnPulso - dt * 5);
    for (i = _pnOndas.length - 1; i >= 0; i--) {
      _pnOndas[i].t += dt;
      if (_pnOndas[i].t > 0.4) _pnOndas.splice(i, 1);
    }
    if (!_pnMovendo) return;
    _pnBatidaPasso(dt);   // só toca depois do 1º acerto, junto com a queda

    var avanco = _pnVel * dt;
    for (i = 0; i < _pnAzulejos.length; i++) _pnAzulejos[i].y += avanco;
    for (i = 0; i < _pnOndas.length; i++) _pnOndas[i].y += avanco * _pnLinhaH();

    // Saiu por baixo? Na Sobrevivência isso encerra; no Normal só
    // conta como nota perdida e a música segue.
    while (_pnAzulejos.length && _pnAzulejos[0].y >= _PN_LINHAS_TELA) {
      if (!_pnAzulejos[0].tocada) {
        if (_pnModo !== 'normal') {
          _pnFlashErro = 2; _pnColErro = _pnAzulejos[0].col;
          // a pista volta um pouco, pra o azulejo que passou aparecer inteiro
          _pnErroVis = { col: _pnAzulejos[0].col, y: _pnAzulejos[0].y, t0: performance.now(), recuo: _pnAzulejos[0].y - (_PN_LINHAS_TELA - 1) + 0.12 };
          _pnGameOver('passou');
          return;
        }
        _pnPerdidas++;
        _pnCombo = 0;   // nota perdida quebra o combo (antes só o toque errado quebrava)
      }
      _pnAzulejos.shift();
    }
    // Repõe em cima. Na Sobrevivência a fila nunca acaba; no Normal
    // ela para quando a música termina — e quando o último azulejo
    // sai da tela, a partida acabou.
    var topo = _pnAzulejos.length ? _pnAzulejos[_pnAzulejos.length - 1].y : 0;
    while (topo > -2 && _pnCabeMais()) {
      topo -= 1;
      _pnAzulejos.push(_pnNovoAzulejo(topo));
    }
    if (_pnModo === 'normal' && !_pnAzulejos.length && !_pnCabeMais()) {
      _pnGameOver('completou');
    }
  }

  /* ── Render ───────────────────────────────────────────────────── */
  function _pnRoundRect(ctx, x, y, w, h, r) {
    if (r > w / 2) r = w / 2;
    if (r > h / 2) r = h / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // ── Sprites (feitos 1x por tamanho/tema) ──────────────────────
  function _pnHex(c) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(c).trim());
    if (!m) return null;
    var n = parseInt(m[1], 16);
    return [n >> 16 & 255, n >> 8 & 255, n & 255];
  }
  function _pnMix(rgb, alvo, f) {
    return 'rgb(' + Math.round(rgb[0] + (alvo - rgb[0]) * f) + ',' + Math.round(rgb[1] + (alvo - rgb[1]) * f) + ',' + Math.round(rgb[2] + (alvo - rgb[2]) * f) + ')';
  }
  // Azulejo com relevo: degradê vertical, faixa de verniz em cima, borda
  // escura embaixo (espessura) e fio de luz na borda. 'alvo' ganha contorno.
  function _pnSpriteTecla(bw, bh, raio, cor, alvo) {
    var dpr = _pnDpr, cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(bw * dpr)); cv.height = Math.max(1, Math.round(bh * dpr));
    var c = cv.getContext('2d'); c.scale(dpr, dpr);
    var rgb = _pnHex(cor) || [227, 53, 79], esp = Math.max(3, bh * 0.07);
    // espessura (lado de baixo)
    c.fillStyle = _pnMix(rgb, 0, 0.55);
    _pnRoundRect(c, 0, esp, bw, bh - esp, raio); c.fill();
    // face
    var g = c.createLinearGradient(0, 0, 0, bh - esp);
    g.addColorStop(0, _pnMix(rgb, 255, 0.28)); g.addColorStop(0.5, cor); g.addColorStop(1, _pnMix(rgb, 0, 0.22));
    c.fillStyle = g;
    _pnRoundRect(c, 0, 0, bw, bh - esp, raio); c.fill();
    // verniz
    var gv = c.createLinearGradient(0, 0, 0, (bh - esp) * 0.45);
    gv.addColorStop(0, 'rgba(255,255,255,0.42)'); gv.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gv;
    _pnRoundRect(c, bw * 0.06, bh * 0.04, bw * 0.88, (bh - esp) * 0.42, raio * 0.8); c.fill();
    // fio de luz
    c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 1;
    _pnRoundRect(c, 0.5, 0.5, bw - 1, bh - esp - 1, raio); c.stroke();
    if (alvo) {
      c.strokeStyle = '#fff'; c.lineWidth = Math.max(2.5, bw * 0.03);
      _pnRoundRect(c, c.lineWidth / 2, c.lineWidth / 2, bw - c.lineWidth, bh - esp - c.lineWidth, raio); c.stroke();
    }
    return cv;
  }
  function _pnSprites(bw, bh, raio) {
    var k = Math.round(bw) + 'x' + Math.round(bh) + '|' + _pnDpr + '|' + _pnSkin.tecla;
    if (_pnSpr && _pnSpr.k === k) return _pnSpr;
    try {
      _pnSpr = { k: k, tecla: _pnSpriteTecla(bw, bh, raio, _pnSkin.tecla, false), alvo: _pnSpriteTecla(bw, bh, raio, _pnSkin.tecla, true) };
    } catch (e) { _pnSpr = null; }
    return _pnSpr;
  }
  // Azulejo do recorde: o mesmo relevo, em dourado (vale pra qualquer skin).
  function _pnSpritesOuro(bw, bh, raio) {
    var k = Math.round(bw) + 'x' + Math.round(bh) + '|' + _pnDpr;
    if (_pnSprOuro && _pnSprOuro.k === k) return _pnSprOuro;
    try {
      _pnSprOuro = { k: k, tecla: _pnSpriteTecla(bw, bh, raio, '#f5b301', false), alvo: _pnSpriteTecla(bw, bh, raio, '#f5b301', true) };
    } catch (e) { _pnSprOuro = null; }
    return _pnSprOuro;
  }
  // Cone de luz (holofote) e coluna acesa — gradientes desenhados 1x.
  function _pnSpritesPalco() {
    if (_pnLuz && _pnLane) return;
    try {
      var l = document.createElement('canvas'); l.width = 128; l.height = 256;
      var c = l.getContext('2d'), g = c.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, 'rgba(255,240,200,0.55)'); g.addColorStop(1, 'rgba(255,240,200,0)');
      c.fillStyle = g;
      c.beginPath(); c.moveTo(56, 0); c.lineTo(72, 0); c.lineTo(128, 256); c.lineTo(0, 256); c.closePath(); c.fill();
      _pnLuz = l;
      var ln = document.createElement('canvas'); ln.width = 4; ln.height = 256;
      var c2 = ln.getContext('2d'), g2 = c2.createLinearGradient(0, 0, 0, 256);
      g2.addColorStop(0, 'rgba(255,255,255,0)'); g2.addColorStop(0.65, 'rgba(255,255,255,0.10)'); g2.addColorStop(1, 'rgba(255,255,255,0.42)');
      c2.fillStyle = g2; c2.fillRect(0, 0, 4, 256);
      _pnLane = ln;
    } catch (e) { _pnLuz = null; _pnLane = null; }
  }

  function _pnDraw() {
    if (!_pnCtx) return;
    var ctx = _pnCtx, W = _pnW, H = _pnH;
    var lh = _pnLinhaH(), cw = _pnColW(), x0 = _pnX0();
    var agora = performance.now(), i;
    _pnSpritesPalco();

    // Fundo + trilhos das colunas
    ctx.fillStyle = _pnSkin.fundo;
    ctx.fillRect(0, 0, W, H);
    if (_pnFundoOk) {
      // "cover": preenche a tela inteira sem distorcer.
      var fi = _pnFundoImg, fs = Math.max(W / fi.naturalWidth, H / fi.naturalHeight);
      var fw = fi.naturalWidth * fs, fh = fi.naturalHeight * fs;
      ctx.drawImage(fi, (W - fw) / 2, (H - fh) / 2, fw, fh);
      ctx.fillStyle = 'rgba(6,9,18,0.58)';
      ctx.fillRect(0, 0, W, H);
    }
    // Holofotes balançando — mais fortes com o combo
    if (_pnLuz && !_pnMovReduzido()) {
      var forca = 0.35 + Math.min(0.65, _pnCombo / 40);
      for (i = 0; i < 2; i++) {
        var ang = Math.sin(agora / (2300 + i * 700) + i * 2) * 0.32 + (i ? -0.22 : 0.22);
        ctx.save();
        ctx.globalAlpha = forca * 0.55;
        ctx.translate(W * (i ? 0.82 : 0.18), -10);
        ctx.rotate(ang);
        ctx.drawImage(_pnLuz, -W * 0.32, 0, W * 0.64, H * 1.1);
        ctx.restore();
      }
    }
    // Tela larga: escurece as laterais fora do campo pra marcar a pista
    if (x0 > 1) {
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(0, 0, x0, H);
      ctx.fillRect(W - x0, 0, x0, H);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1;
    for (var c = (x0 > 1 ? 0 : 1); c <= (x0 > 1 ? _PN_COLS : _PN_COLS - 1); c++) {
      ctx.beginPath();
      ctx.moveTo(x0 + c * cw, 0); ctx.lineTo(x0 + c * cw, H);
      ctx.stroke();
    }
    // Coluna acesa (acerto)
    if (_pnLane) for (i = 0; i < _PN_COLS; i++) {
      if (_pnLanes[i] <= 0) continue;
      ctx.globalAlpha = _pnLanes[i];
      ctx.drawImage(_pnLane, x0 + i * cw, 0, cw, H);
    }
    ctx.globalAlpha = 1;

    // Qual é o próximo a tocar (ganha contorno de dica)
    var alvo = _pnAlvo();

    var pad = Math.max(2, cw * 0.035);
    var raio = Math.min(cw, lh) * 0.12;
    var bwT = cw - pad * 2, bhT = lh - pad * 2;
    var spr = (!_pnAzImg) ? _pnSprites(bwT, bhT, raio) : null;
    // fim de partida: a pista volta um pouco (azulejo que passou)
    var recuo = 0, ev = _pnErroVis;
    if (ev && ev.recuo) recuo = ev.recuo * _pnEaseOut(Math.min(1, (agora - ev.t0) / 260));

    for (i = 0; i < _pnAzulejos.length; i++) {
      var az = _pnAzulejos[i];
      var y = (az.y - recuo) * lh;
      if (y > H || y + lh < 0) continue;          // fora da tela
      var x = x0 + az.col * cw;
      var bx = x + pad, by = y + pad, bw = bwT, bh = bhT;

      if (az.tocada) {
        // Tocado: some encolhendo e clareando, deixa um rastro leve na cor
        // do tema (cor sólida — sem alocar nada por quadro).
        var f = az.flash;
        if (_pnAzImg && _pnImgOk(_pnAzImg.tocada)) {
          ctx.globalAlpha = 0.22 + f * 0.78;
          ctx.drawImage(_pnAzImg.tocada, bx, by, bw, bh);
          ctx.globalAlpha = 1;
        } else {
          if (f > 0 && spr) {
            var esc = 1 + (1 - f) * 0.12;
            ctx.globalAlpha = f * 0.9;
            ctx.drawImage(spr.tecla, bx - bw * (esc - 1) / 2, by - bh * (esc - 1) / 2, bw * esc, bh * esc);
            ctx.globalAlpha = 1;
          }
          ctx.fillStyle = 'rgba(' + _pnSkin.tocada + ',' + (0.16 + f * 0.5).toFixed(3) + ')';
          _pnRoundRect(ctx, bx + bw * 0.04, by + bh * 0.04, bw * 0.92, bh * 0.92, raio); ctx.fill();
        }
      } else if (_pnRecIni > 0 && az.nota === _pnRecIni && _pnSpritesOuro(bwT, bhT, raio)) {
        // O azulejo que passa do recorde desce dourado, com a marca dele.
        ctx.drawImage(az === alvo ? _pnSprOuro.alvo : _pnSprOuro.tecla, bx, by, bw, bh);
        ctx.save();
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#5a3a00';
        var fsR = Math.round(Math.min(bw * 0.17, 18));
        ctx.font = '800 ' + fsR + "px 'Syne','DM Sans',sans-serif";
        ctx.fillText('★', bx + bw / 2, by + bh * 0.36);
        ctx.font = '800 ' + Math.round(fsR * 0.72) + "px 'DM Sans',sans-serif";
        ctx.fillText('RECORDE', bx + bw / 2, by + bh * 0.36 + fsR * 1.1);
        ctx.restore();
      } else if (_pnAzImg && _pnImgOk(_pnAzImg.tecla)) {
        ctx.drawImage(_pnAzImg.tecla, bx, by, bw, bh);
        if (az === alvo) {
          ctx.strokeStyle = 'rgba(255,255,255,0.85)';
          ctx.lineWidth = Math.max(2, cw * 0.022);
          _pnRoundRect(ctx, bx, by, bw, bh, raio); ctx.stroke();
        }
      } else if (spr) {
        ctx.drawImage(az === alvo ? spr.alvo : spr.tecla, bx, by, bw, bh);
      } else {
        ctx.fillStyle = _pnSkin.tecla;
        _pnRoundRect(ctx, bx, by, bw, bh, raio); ctx.fill();
      }
      // Antes do 1º toque: o azulejo de largada diz "COMEÇAR" e pulsa
      if (az === alvo && _pnEstado === 'jogando' && !_pnMovendo) {
        var pz = 0.5 + 0.5 * Math.sin(agora / 220);
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.35 + pz * 0.5).toFixed(3) + ')';
        ctx.lineWidth = 3;
        _pnRoundRect(ctx, bx - 3 - pz * 3, by - 3 - pz * 3, bw + 6 + pz * 6, bh + 6 + pz * 6, raio + 3); ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        var fsC = Math.round(Math.min(bw * 0.2, 22));
        ctx.font = '800 ' + fsC + "px 'Syne','DM Sans',sans-serif";
        var lgC = ctx.measureText('COMEÇAR').width;
        if (lgC > bw * 0.84) { fsC = Math.floor(fsC * bw * 0.84 / lgC); ctx.font = '800 ' + fsC + "px 'Syne','DM Sans',sans-serif"; }
        ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 6;
        ctx.fillText('COMEÇAR', bx + bw / 2, by + bh * 0.47);
        ctx.restore();
      }
    }

    // Fim: a pista escurece e o azulejo do erro (onde errou / o que passou)
    // pisca em vermelho e branco com um X — se destaca em qualquer tema.
    if (ev) {
      var tev = agora - ev.t0, ey = (ev.y - recuo) * lh, ex = x0 + ev.col * cw + pad;
      ctx.fillStyle = 'rgba(0,0,0,' + Math.min(0.55, tev / 400).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
      var branco = Math.floor(tev / 150) % 2 === 1 && tev < 900;
      ctx.save();
      ctx.fillStyle = branco ? '#ffffff' : '#ff2d4b';
      ctx.shadowColor = 'rgba(255,45,75,0.95)'; ctx.shadowBlur = 24;
      _pnRoundRect(ctx, ex, ey + pad, bwT, bhT, raio); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = branco ? '#ff2d4b' : '#ffffff';
      ctx.lineWidth = Math.max(4, bwT * 0.08); ctx.lineCap = 'round';
      var xm = ex + bwT / 2, ym = ey + pad + bhT / 2, t = Math.min(bwT, bhT) * 0.2;
      ctx.beginPath(); ctx.moveTo(xm - t, ym - t); ctx.lineTo(xm + t, ym + t); ctx.moveTo(xm + t, ym - t); ctx.lineTo(xm - t, ym + t); ctx.stroke();
      ctx.restore();
    } else if (_pnFlashErro > 0 && _pnColErro >= 0) {
      // Coluna que o jogador errou (no Normal, onde errar não encerra).
      ctx.fillStyle = 'rgba(255,60,80,' + (_pnFlashErro * 0.20) + ')';
      ctx.fillRect(x0 + _pnColErro * cw, 0, cw, H);
    }

    // Ondas do acerto
    for (i = 0; i < _pnOndas.length; i++) {
      var on = _pnOndas[i];
      var p = on.t / 0.4;
      ctx.globalAlpha = (1 - p) * 0.6;
      ctx.strokeStyle = _pnSkin.onda;
      ctx.lineWidth = Math.max(1.5, cw * 0.035) * (1 - p);
      ctx.beginPath();
      ctx.arc(on.x, on.y, cw * (0.15 + p * 0.6), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Estilhaços
    ctx.fillStyle = _pnSkin.onda;
    for (i = _pnParts.length - 1; i >= 0; i--) {
      var pa = _pnParts[i], tp = (agora - pa.t0) / pa.dur;
      if (tp >= 1) { _pnParts.splice(i, 1); continue; }
      var sg = (agora - pa.t0) / 1000;
      ctx.globalAlpha = 1 - tp;
      ctx.beginPath();
      ctx.arc(pa.x + pa.vx * sg, pa.y + pa.vy * sg + 300 * sg * sg + _pnVel * lh * sg * (_pnMovendo ? 1 : 0), pa.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // ♪ subindo
    if (_pnNotas.length) {
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '700 ' + Math.round(cw * 0.42) + 'px serif';
      ctx.fillStyle = '#fff';
      ctx.shadowColor = _pnSkin.onda; ctx.shadowBlur = 10;
      for (i = _pnNotas.length - 1; i >= 0; i--) {
        var nt = _pnNotas[i], tn = (agora - nt.t0) / 900;
        if (tn >= 1) { _pnNotas.splice(i, 1); continue; }
        ctx.globalAlpha = tn < 0.7 ? 1 : 1 - (tn - 0.7) / 0.3;
        ctx.fillText(nt.g, nt.x + Math.sin(tn * 6) * cw * 0.12, nt.y - tn * lh * 0.9);
      }
      ctx.restore();
    }

    // Placar grande no topo (estilo Piano Tiles), pula a cada acerto
    if (_pnEstado !== 'inicio') {
      var fsP = Math.round(Math.min(W, H) * 0.15 * (1 + _pnPulso * 0.12));
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '800 ' + fsP + "px 'Syne','DM Sans',sans-serif";
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(4, fsP * 0.1);
      ctx.strokeStyle = 'rgba(10,6,20,0.75)';
      var yP = H * 0.13;
      ctx.strokeText(String(_pnPontos), W / 2, yP);
      ctx.fillStyle = (_pnModo === 'normal' ? _pnCombo >= 20 : (_pnRecIni > 0 && _pnPontos > _pnRecIni)) ? '#ffd54a' : '#ffffff';
      ctx.fillText(String(_pnPontos), W / 2, yP);
      ctx.restore();
    }

    // Combo na tela (retenção): pulso curto só nos marcos, logo abaixo do placar.
    if (_pnEstado === 'jogando' && _pnComboFlash > 0 && _pnCombo >= 5) {
      var alpha = Math.min(1, _pnComboFlash * 1.6);
      var tc = 1 - _pnComboFlash / 0.9;
      var escala = (tc < 0.2 ? 0.6 + tc * 2.6 : 1.12 - Math.min(0.12, (tc - 0.2) * 0.4)) * (1 + Math.min(0.25, (_pnCombo - 5) * 0.01));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.translate(W / 2, H * 0.235);
      var fs = Math.round(Math.min(W, H) * 0.062);
      ctx.font = '800 ' + fs + "px 'Syne','DM Sans',sans-serif";
      var corC = _pnCombo >= 30 ? '#ff7a45' : (_pnCombo >= 20 ? '#ffd54a' : (_pnCombo >= 10 ? '#8ffdd6' : '#ffffff'));
      var sufixo = _pnCombo >= 30 ? ' INSANO 🔥' : (_pnCombo >= 20 ? ' FOGO 🔥' : (_pnCombo >= 15 ? ' BOA!' : ''));
      var txtC = _pnCombo + ' COMBO' + sufixo;
      // a Syne é larga: encolhe pra caber com folga na largura da tela
      var lgT = ctx.measureText(txtC).width * escala;
      if (lgT > W * 0.88) escala *= W * 0.88 / lgT;
      ctx.scale(escala, escala);
      ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(4, fs * 0.22); ctx.strokeStyle = 'rgba(10,6,20,0.8)';
      ctx.strokeText(txtC, 0, 0);
      ctx.shadowColor = corC; ctx.shadowBlur = 16;
      ctx.fillStyle = corC;
      ctx.fillText(txtC, 0, 0);
      ctx.restore();
    }
    // Aviso de velocidade
    if (_pnAviso) {
      var ta = (agora - _pnAviso.t0) / 1300;
      if (ta >= 1) _pnAviso = null;
      else {
        ctx.save();
        ctx.globalAlpha = ta < 0.15 ? ta / 0.15 : (ta > 0.75 ? 1 - (ta - 0.75) / 0.25 : 1);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.translate(W / 2, H * 0.42);
        ctx.rotate(-0.06);
        var fa = Math.round(Math.min(W * 0.085, H * 0.06));
        ctx.font = '800 ' + fa + "px 'Syne','DM Sans',sans-serif";
        var lgA = ctx.measureText(_pnAviso.txt).width;
        if (lgA > W * 0.86) { fa = Math.floor(fa * W * 0.86 / lgA); ctx.font = '800 ' + fa + "px 'Syne','DM Sans',sans-serif"; }
        ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(5, fa * 0.24); ctx.strokeStyle = 'rgba(10,6,20,0.85)';
        ctx.strokeText(_pnAviso.txt, 0, 0);
        ctx.fillStyle = _pnAviso.cor || '#ff5470';
        ctx.fillText(_pnAviso.txt, 0, 0);
        if (_pnAviso.sub) {   // "acelerou · 124 bpm" / "passou de 120"
          var fsub = Math.round(fa * 0.55);
          ctx.font = '700 ' + fsub + "px 'DM Sans',sans-serif";
          ctx.lineWidth = Math.max(3, fsub * 0.3);
          ctx.strokeText(_pnAviso.sub, 0, fa * 0.95);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(_pnAviso.sub, 0, fa * 0.95);
        }
        ctx.restore();
      }
    }
  }
  function _pnEaseOut(t) { return 1 - (1 - t) * (1 - t); }

  /* ── Loop ─────────────────────────────────────────────────────── */
  function _pnLoop(ts) {
    if (_pnEstado !== 'jogando') return;
    if (!_pnLast) _pnLast = ts;
    var dt = (ts - _pnLast) / 1000; _pnLast = ts;
    if (dt > 0.05) dt = 0.05;
    _pnPadPoll();                     // controle (Gamepad API) — não tem eventos de botão
    if (_pnEstado !== 'jogando' || _pnPausado) return;   // Start pausou / errou a nota: o loop para aqui
    _pnUpdate(dt);
    if (_pnEstado === 'jogando') { _pnDraw(); _pnRAF = requestAnimationFrame(_pnLoop); }
  }

  /* ── Fim de jogo ──────────────────────────────────────────────── */
  var _pnFimT = 0;   // atraso da tela de fim da Sobrevivência (ver _pnGameOver)
  function _pnGameOver(motivo) {
    if (_pnRAF) { cancelAnimationFrame(_pnRAF); _pnRAF = 0; }
    _pnEstado = 'fim';
    _pnMenuPartida(false);
    _pnMovendo = false;
    _pnDraw();
    // Laço curto só pra animação do fim (azulejo vermelho, estilhaços terminando).
    if (_pnFimRAF) cancelAnimationFrame(_pnFimRAF);
    var fimIni = performance.now();
    (function fimQuadro(t) {
      _pnFimRAF = 0;
      if (_pnEstado !== 'fim' || t - fimIni > 1400) return;
      _pnDraw();
      _pnFimRAF = requestAnimationFrame(fimQuadro);
    })(fimIni);

    var owlEl = document.getElementById('pn-fim-owl');
    var titEl = document.getElementById('pn-fim-titulo');
    var ptsEl = document.getElementById('pn-fim-pontos');
    var msgEl = document.getElementById('pn-fim-msg');
    var slot  = document.getElementById('pn-rank-slot');

    /* ── Modo Normal: fim de música, não fim de jogo ──────────────
       Nada de recorde local, nada de ranking e nada de som de erro:
       o jogador chegou ao fim da música, isso não é derrota. */
    if (_pnModo === 'normal') {
      var total = _pnPontos + _pnPerdidas;
      var perfeito = (_pnPerdidas === 0 && _pnErros === 0);
      if (window.AngatubaGames && window.AngatubaGames.som) window.AngatubaGames.som.fim(perfeito);
      // Precisão: notas acertadas de quantas a música tinha, menos um
      // pouquinho por toque errado. Vira as estrelas (3 = sem errar).
      // (O Normal não paga moeda: nenhum chip de moedas aqui.)
      var prec = total ? Math.max(0, Math.round(100 * (_pnPontos - _pnErros * 0.5) / total)) : 0;
      var estrelas = perfeito ? 3 : (prec >= 90 ? 2 : (prec >= 70 ? 1 : 0));
      if (owlEl) { owlEl.src = perfeito ? '/webp/owl-celebrate-flying.webp' : '/webp/owl-thumbsup.webp'; owlEl.style.display = ''; }
      if (titEl) titEl.textContent = perfeito ? 'Tocou sem errar!' : 'Fim da música!';
      if (ptsEl) ptsEl.textContent = prec + '%';
      if (msgEl) msgEl.innerHTML = '<b>' + _pnPontos + ' de ' + total + '</b> notas de ' + _pnMelodia.nome;
      _pnFimEscada('<b>★</b>'.repeat(estrelas) + '★'.repeat(3 - estrelas), true);
      if (slot) { slot.style.display = 'none'; slot.innerHTML = ''; }
      var itensN = [[_pnErros, _pnErros === 1 ? 'erro' : 'erros']];
      if (_pnPerdidas) itensN.push([_pnPerdidas, _pnPerdidas === 1 ? 'passou' : 'passaram']);
      itensN.push([_pnComboMax, 'melhor combo']);
      _pnFimStats(itensN);
      _pnMostrarOverlay('fim');
      _pnAtualizarHUD(true);
      if (perfeito && window.AngatubaGames && window.AngatubaGames.efeitos) window.AngatubaGames.efeitos.confete('pn-fim', 90);
      return;
    }

    /* ── Sobrevivência: é aqui que vale recorde e ranking ─────────── */
    var score = _pnPontos, rec = _pnRec(), recorde = score > rec;

    // ── Modo Coruja Party: reporta o resultado pro anfitrião e pula a
    // tela de fim solo (o Party cuida da própria tela de resultado). ──
    if (window.AngatubaGames && window.AngatubaGames.party && window.AngatubaGames.party.ativo()) {
      window.AngatubaGames.party.reportarResultado(score);
      return;
    }

    if (recorde) _pnRecSet(score);
    _pnSomErro();
    if (window.AngatubaGames && window.AngatubaGames.som) window.AngatubaGames.som.fim(recorde);
    if (window.AngatubaGames) window.AngatubaGames.rankSubmeter('piano', score);

    // Moedas da Loja da Coruja (teto 25 por partida) + stats locais
    // (partidas/segundos/recorde), no mesmo padrão do Voo da Coruja.
    var moedasGanhas = 0;
    var segundos = Math.max(0, Math.round((Date.now() - _pnInicioMs - _pnPausaTotalMs) / 1000));
    if (window.AngatubaGames) {
      moedasGanhas = Math.max(0, Math.min(25, Math.floor(score / 40)));
      if (moedasGanhas > 0 && typeof window.AngatubaGames.moedasAdd === 'function') {
        window.AngatubaGames.moedasAdd(moedasGanhas, 'piano');
      }
      if (typeof window.AngatubaGames.statsRegistrarPartida === 'function') {
        window.AngatubaGames.statsRegistrarPartida('piano', { segundos: segundos, score: score });
      }
    }
    // Na Sobrevivência qualquer erro acaba a partida, então "melhor
    // combo" seria sempre igual às notas: os números são a música, o
    // tempo tocando e as moedas. O andamento vai nas teclas.
    var mm = Math.floor(segundos / 60), ss = segundos % 60;
    var itensS = [['♫', _pnMelodia.nome], [mm + ':' + (ss < 10 ? '0' : '') + ss, 'tocando']];
    if (moedasGanhas > 0) itensS.push(['+' + moedasGanhas, moedasGanhas === 1 ? 'moeda' : 'moedas', 'pn-chip-moedas']);
    _pnFimStats(itensS);
    var ai = _pnAndIdx(score), ar = rec > 0 ? _pnAndIdx(rec) : -1, teclas = '';
    for (var k = 0; k < _PN_ANDAMENTOS.length; k++) {
      teclas += '<span class="pn-tecla' + (k < ai ? ' pn-acesa' : (k === ai ? ' pn-aqui' : '')) + (k === ar && !recorde ? ' pn-rec' : '') + '">' + _PN_ANDAMENTOS[k].nome + '</span>';
    }
    _pnFimEscada(teclas, false);
    if (owlEl) { owlEl.src = recorde ? '/webp/owl-trophy.webp' : '/webp/owl-surprised.webp'; owlEl.style.display = ''; }
    if (titEl) titEl.textContent = recorde ? 'Novo recorde!' : (motivo === 'passou' ? 'Deixou passar!' : 'Nota errada!');
    var fimBox = document.getElementById('pn-fim'); if (fimBox) fimBox.classList.toggle('pn-fim-recorde', !!recorde);
    if (ptsEl) ptsEl.textContent = score + (score === 1 ? ' nota' : ' notas');
    if (msgEl) msgEl.innerHTML = recorde ? (rec > 0 ? '<b>+' + (score - rec) + '</b> além do recorde, no ' + _PN_ANDAMENTOS[ai].nome : 'Seu primeiro recorde, no ' + _PN_ANDAMENTOS[ai].nome)
      : 'Chegou ao <b>' + _PN_ANDAMENTOS[ai].nome + '</b>' + (rec > 0 ? ' · faltaram <b>' + (rec - score) + '</b> pro recorde' : '');
    _pnAtualizarHUD(true);
    // A tela de fim entra meio segundo depois: dá pra ver a coluna do erro
    // (vermelha) e o toque seguinte de quem vinha tocando rápido não cai
    // sem querer em "Tocar de novo" / "Skins", que ficam bem onde estavam
    // os polegares.
    clearTimeout(_pnFimT);
    _pnFimT = setTimeout(function () {
      _pnFimT = 0;
      if (_pnEstado !== 'fim') return;   // saiu ou recomeçou nesse meio-tempo
      _pnMostrarOverlay('fim');
      if (recorde && window.AngatubaGames && window.AngatubaGames.efeitos) window.AngatubaGames.efeitos.confete('pn-fim', 90);
      if (window.AngatubaGames) window.AngatubaGames.rankFimDeJogo('piano', 'pn-rank-slot', score);
    }, 950);
  }

  // Números da partida na tela de fim: [valor, rótulo, classe extra].
  function _pnFimStats(itens) {
    var el = document.getElementById('pn-fim-stats');
    if (el) el.innerHTML = itens.map(function (it) { return '<span class="pn-chip' + (it[2] ? ' ' + it[2] : '') + '"><b>' + it[0] + '</b> ' + it[1] + '</span>'; }).join('');
  }
  // Teclas dos andamentos (Sobrevivência) ou estrelas (Normal).
  function _pnFimEscada(html, estrelas) {
    var el = document.getElementById('pn-escada');
    if (!el) return;
    el.classList.toggle('pn-estrelas', !!estrelas);
    el.innerHTML = html;
  }

  /* ── Controles ────────────────────────────────────────────────
     touchstart percorre TODOS os changedTouches: com dois polegares
     dá pra encadear dois azulejos no mesmo frame, e é isso que
     permite pontuação alta. Um listener só no primeiro dedo comeria
     o segundo toque. */
  function _pnTouchStart(e) {
    _pnAudioDestravar();
    if (_pnEstado !== 'jogando') return;
    var t = e.changedTouches;
    for (var i = 0; i < t.length; i++) {
      _pnTocar(t[i].clientX, t[i].clientY);
      if (_pnEstado !== 'jogando') break;   // acabou no meio da leva
    }
    if (e.cancelable) e.preventDefault();
  }
  function _pnMouseDown(e) {
    _pnAudioDestravar();
    if (_pnEstado !== 'jogando') return;
    _pnTocar(e.clientX, e.clientY);
    if (e.cancelable) e.preventDefault();
  }
  function _pnKey(e) {
    if (_pnEstado !== 'jogando' || _pnPausado || !_pnCanvas) return;
    // Tecla segurada repete o keydown: virava toque atrás de toque na mesma
    // coluna (fim de jogo na Sobrevivência). Atalhos (Ctrl+S…) não são do jogo.
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    var mapa = { '1': 0, '2': 1, '3': 2, '4': 3,
                 'a': 0, 's': 1, 'd': 2, 'f': 3,
                 'ArrowLeft': 0, 'ArrowDown': 1, 'ArrowUp': 2, 'ArrowRight': 3 };
    var k = e.key, col = mapa[k];
    if (col === undefined && k) col = mapa[k.toLowerCase()];
    if (col === undefined) return;
    _pnAudioDestravar();
    var r = _pnCanvas.getBoundingClientRect();
    _pnTocar(r.left + (_pnX0() + (col + 0.5) * _pnColW()) * (r.width / _pnW), r.top + r.height * 0.5);
    if (e.preventDefault) e.preventDefault();
  }
  function _pnLigarControles() {
    if (_pnListenersOn || !_pnCanvas) return;
    _pnCanvas.addEventListener('touchstart', _pnTouchStart, { passive: false });
    _pnCanvas.addEventListener('mousedown', _pnMouseDown);
    _pnCanvas.__pnKD = function (e) { _pnKey(e); };
    window.addEventListener('keydown', _pnCanvas.__pnKD);
    _pnListenersOn = true;
  }

  /* ══════════════════════════════════════════════════════════════
     CONTROLE (Gamepad API) — mesmo padrão do Ritmo (ritmo.js)
     Lido a cada frame no _pnLoop (a Gamepad API não tem eventos de
     botão). Soma com toque e teclado: cada aperto vira um toque no
     centro da coluna, igual ao _pnKey.
     Mapa = o MESMO do Ritmo no 4K (RT_PAD_PADRAO[4]), pra quem joga
     os dois não ter que reaprender — layout "standard" (Ipega 9076 no
     modo Android/X-input):
       coluna 1: LB (4) · ← (14) · ↑ (12)
       coluna 2: LT (6) · → (15) · ↓ (13)
       coluna 3: RT (7) · X (2)  · A (0)
       coluna 4: RB (5) · B (1)  · Y (3)
       Start (9): pausa (no Coruja Party só abre o menu)
     Cada botão conta sozinho (borda por botão, como no Ritmo): dois
     botões da mesma coluna no mesmo frame = dois toques, igual a dois
     polegares no mesmo azulejo da fila.
     Fora da partida (início, fim, pausa) quem lê o controle é o
     _pnNavLoop (navegação nos menus — ver abaixo).
     Esse é o mapa PADRÃO: em "Configurar botões" (tela inicial, ou
     Select nela) a pessoa escolhe um botão por coluna — ver PN_PAD_ACOES.
  ══════════════════════════════════════════════════════════════ */
  var PN_PAD_MAPA = [[4, 14, 12], [6, 15, 13], [7, 2, 0], [5, 1, 3]];
  var PN_PAD_START = 9;
  var _pnPadAntes = {};   // "gp_botão" → estava apertado no frame anterior
  var _pnPadUsado = false;

  function _pnPadLista() {
    var out = [];
    try {
      var l = navigator.getGamepads ? navigator.getGamepads() : [];
      for (var i = 0; i < l.length; i++) if (l[i] && l[i].connected !== false) out.push(l[i]);
    } catch (e) {}
    return out;
  }
  function _pnBotaoApertado(gp, b) {
    var x = gp.buttons && gp.buttons[b];
    return !!x && (x.pressed || x.value > 0.5);
  }

  /* ── Configurar botões (igual ao "Configurar botões" do Ritmo) ──────
     Um botão por ação, na ordem de PN_PAD_ACOES, salvo neste aparelho
     (PN_PAD_KEY). Com mapa salvo, ele manda; sem, vale o "padrao" de
     cada ação. O analógico continua valendo sempre e o Start fica de
     fora (é sempre pausa). Abre pela linha "🎮 Controle conectado" da
     tela inicial (ou Select nela); durante a configuração, Start cancela.
  ─────────────────────────────────────────────────────────────────── */
  var PN_PAD_ACOES = [
    { k: 'c1', nome: 'Coluna 1', padrao: PN_PAD_MAPA[0] },
    { k: 'c2', nome: 'Coluna 2', padrao: PN_PAD_MAPA[1] },
    { k: 'c3', nome: 'Coluna 3', padrao: PN_PAD_MAPA[2] },
    { k: 'c4', nome: 'Coluna 4', padrao: PN_PAD_MAPA[3] }
  ];
  var PN_PAD_KEY = 'angatuba_pad_piano';
  var PN_PAD_NOMES = { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT', 8: 'Select', 9: 'Start', 10: 'L3', 11: 'R3', 12: '↑', 13: '↓', 14: '←', 15: '→' };
  var _pnPadCfg = _pnPadCfgLer();   // { ação: botão } ou null (= padrão)
  var _pnPadCal = null;              // configuração aberta: { botoes, antes, raf, primeiro, el }

  function _pnPadCfgLer() {
    try {
      var c = JSON.parse(localStorage.getItem(PN_PAD_KEY) || 'null');
      if (!c || typeof c !== 'object') return null;
      for (var i = 0; i < PN_PAD_ACOES.length; i++) if (typeof c[PN_PAD_ACOES[i].k] !== 'number') return null;
      return c;
    } catch (e) { return null; }
  }
  // Botões que valem pra ação a agora (personalizado tem prioridade).
  function _pnPadBotoes(a) {
    if (_pnPadCfg) return [_pnPadCfg[a]];
    for (var i = 0; i < PN_PAD_ACOES.length; i++) if (PN_PAD_ACOES[i].k === a) return PN_PAD_ACOES[i].padrao;
    return [];
  }
  function _pnPadAlgum(gp, a) {
    var l = _pnPadBotoes(a);
    for (var i = 0; i < l.length; i++) if (_pnBotaoApertado(gp, l[i])) return true;
    return false;
  }

  function _pnPadCalAbrir() {
    if (_pnPadCal) return;
    var tela = document.getElementById('jogo-piano');
    if (!tela) return;
    var ov = document.createElement('div');
    ov.className = 'jpad-ov';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', 'Configurar controle');
    ov.innerHTML = '<div class="jpad-caixa"><div class="jpad-tit">Configurar controle · Piano</div>' +
      '<div class="jpad-msg"></div><div class="jpad-slots"></div>' +
      '<div class="jpad-rodape">O analógico continua valendo. Start cancela.</div>' +
      '<button type="button" class="jpad-link">Cancelar</button></div>';
    ov.querySelector('.jpad-link').addEventListener('click', _pnPadCalFechar);
    tela.appendChild(ov);
    _pnPadCal = { botoes: [], antes: {}, raf: 0, primeiro: true, el: ov };
    _pnPadCalRender();
    _pnPadCal.raf = requestAnimationFrame(_pnPadCalPoll);
  }
  function _pnPadCalFechar() {
    var c = _pnPadCal;
    _pnPadCal = null;
    if (c) {
      if (c.raf) cancelAnimationFrame(c.raf);
      if (c.el && c.el.parentNode) c.el.parentNode.removeChild(c.el);
    }
    _pnPadLinhaAtualizar();
  }
  function _pnPadCalRender() {
    var c = _pnPadCal;
    if (!c) return;
    var A = PN_PAD_ACOES, n = c.botoes.length, h = '';
    c.el.querySelector('.jpad-msg').innerHTML = n < A.length
      ? 'Aperte o botão pra <b>' + A[n].nome + '</b>.'
      : '✔ Pronto! Botões salvos neste aparelho.';
    for (var i = 0; i < A.length; i++) {
      var b = c.botoes[i];
      h += '<span class="jpad-slot' + (i === n ? ' jpad-slot-agora' : '') + (b !== undefined ? ' jpad-slot-ok' : '') + '">' +
           A[i].nome + '<b>' + (b !== undefined ? (PN_PAD_NOMES[b] || ('B' + b)) : '?') + '</b></span>';
    }
    c.el.querySelector('.jpad-slots').innerHTML = h;
  }
  function _pnPadCalPoll() {
    var c = _pnPadCal;
    if (!c) return;
    c.raf = 0;
    var A = PN_PAD_ACOES, pads = _pnPadLista();
    for (var i = 0; i < pads.length; i++) {
      var gp = pads[i];
      for (var b = 0; b < (gp.buttons || []).length; b++) {
        var chave = gp.index + '_' + b, ap = _pnBotaoApertado(gp, b);
        // no 1º frame só registra o que já estava apertado (não conta)
        if (ap && !c.antes[chave] && !c.primeiro && c.botoes.length < A.length) {
          if (b === PN_PAD_START) { _pnPadCalFechar(); return; }
          if (c.botoes.indexOf(b) === -1) {
            c.botoes.push(b);
            if (c.botoes.length === A.length) {
              var cfg = {};
              for (var j = 0; j < A.length; j++) cfg[A[j].k] = c.botoes[j];
              _pnPadCfg = cfg;
              try { localStorage.setItem(PN_PAD_KEY, JSON.stringify(cfg)); } catch (e) {}
              setTimeout(function () { if (_pnPadCal === c) _pnPadCalFechar(); }, 900);
            }
            _pnPadCalRender();
          }
        }
        c.antes[chave] = ap;
      }
    }
    c.primeiro = false;
    if (c.botoes.length < A.length) c.raf = requestAnimationFrame(_pnPadCalPoll);
  }
  function _pnPadUsarPadrao() {
    _pnPadCfg = null;
    try { localStorage.removeItem(PN_PAD_KEY); } catch (e) {}
    _pnPadLinhaAtualizar();
  }
  // Linha "🎮 Controle conectado · Configurar botões" na tela inicial
  // (criada na 1ª vez, pra não mexer no HTML; só aparece com controle).
  function _pnPadLinhaAtualizar() {
    var pads = _pnPadLista(), cx = document.getElementById('pn-inicio');
    if (!cx) return;
    var el = cx.querySelector('.jpad-linha');
    if (!el) {
      if (!pads.length) return;
      el = document.createElement('div');
      el.className = 'jpad-linha';
      el.innerHTML = '<span>🎮 <span class="jpad-txt">Controle conectado</span></span>' +
        '<button type="button" class="jpad-btn" data-jpad="cfg">Configurar botões</button>' +
        '<button type="button" class="jpad-btn" data-jpad="padrao">Usar padrão</button>';
      el.querySelector('[data-jpad="cfg"]').addEventListener('click', function (ev) { ev.currentTarget.blur(); _pnPadCalAbrir(); });
      el.querySelector('[data-jpad="padrao"]').addEventListener('click', function (ev) { ev.currentTarget.blur(); _pnPadUsarPadrao(); });
      cx.insertBefore(el, cx.querySelector('.jogo-btn-skins'));
    }
    el.style.display = pads.length ? '' : 'none';
    el.querySelector('[data-jpad="padrao"]').style.display = _pnPadCfg ? '' : 'none';
    var p = pads[0];
    el.querySelector('.jpad-txt').textContent = 'Controle conectado' +
      (_pnPadCfg ? ' · botões personalizados' : (p && p.mapping !== 'standard' ? ' — configure os botões' : ''));
  }
  // Marca como "já apertado" tudo que está pressionado agora: o Ⓐ que
  // começou a música não vira toque na coluna 3 no 1º frame.
  function _pnPadSnapshot() {
    _pnPadAntes = {};
    var pads = _pnPadLista();
    for (var i = 0; i < pads.length; i++) {
      var gp = pads[i];
      for (var b = 0; b < (gp.buttons || []).length; b++) if (_pnBotaoApertado(gp, b)) _pnPadAntes[gp.index + '_' + b] = true;
    }
  }
  // Lido todo frame durante a música.
  function _pnPadPoll() {
    var pads = _pnPadLista();
    if (!pads.length || !_pnCanvas) return;
    var M = _pnMenu(), aberto = !!(M && M.aberto && M.aberto('jogo-piano'));
    var mapa = PN_PAD_ACOES.map(function (a) { return _pnPadBotoes(a.k); });   // coluna → botões (padrão ou personalizado)
    for (var i = 0; i < pads.length; i++) {
      var gp = pads[i];
      // Start: abre o menu (pausa fora do Party). Fechar é com o _pnNavLoop.
      var kS = gp.index + '_' + PN_PAD_START, apS = _pnBotaoApertado(gp, PN_PAD_START);
      if (apS && !_pnPadAntes[kS] && M && !aberto && _pnEstado === 'jogando') {
        M.abrir('jogo-piano');
        aberto = !!(M.aberto && M.aberto('jogo-piano'));
      }
      _pnPadAntes[kS] = apS;
      for (var c = 0; c < mapa.length; c++) {
        for (var j = 0; j < mapa[c].length; j++) {
          var b = mapa[c][j], chave = gp.index + '_' + b, ap = _pnBotaoApertado(gp, b);
          if (ap && !_pnPadAntes[chave] && !aberto && !_pnPausado && _pnEstado === 'jogando') {
            _pnPadUsado = true;
            _pnAudioDestravar();
            var r = _pnCanvas.getBoundingClientRect();
            _pnTocar(r.left + (_pnX0() + (c + 0.5) * _pnColW()) * (r.width / _pnW), r.top + r.height * 0.5);
          }
          _pnPadAntes[chave] = ap;
        }
      }
    }
  }

  // 🎮 no HUD quando tem controle conectado (criado na 1ª vez, pra não
  // precisar mexer no index.html).
  function _pnPadIndicador() {
    _pnPadLinhaAtualizar();
    var tem = _pnPadLista().length > 0;
    var el = document.getElementById('pn-pad');
    if (!el && tem) {
      var hud = document.querySelector('#jogo-piano .pn-musica-linha');
      if (!hud) return;
      el = document.createElement('span');
      el.id = 'pn-pad';
      el.title = 'Controle conectado';
      el.setAttribute('aria-label', 'Controle conectado');
      el.textContent = '🎮';
      el.style.cssText = 'align-self:center;font-size:16px;opacity:.85;line-height:1;';
      hud.appendChild(el);
    }
    if (el) el.style.display = tem ? '' : 'none';
  }
  window.addEventListener('gamepadconnected', function () { _pnPadIndicador(); });
  window.addEventListener('gamepaddisconnected', function (e) {
    // Caiu no meio da música: esquece os botões daquele controle e, se
    // ele estava sendo usado, pausa (no Party não dá pra pausar).
    var idx = e && e.gamepad ? e.gamepad.index : null;
    for (var k in _pnPadAntes) if (idx === null || k.indexOf(idx + '_') === 0) delete _pnPadAntes[k];
    if (_pnEstado === 'jogando' && !_pnPausado && _pnPadUsado && !_pnNaParty()) {
      var M = _pnMenu();
      if (M && M.abrir) M.abrir('jogo-piano');
    }
    if (!_pnPadLista().length) _pnPadUsado = false;
    _pnPadIndicador();
  });

  /* ══════════════════════════════════════════════════════════════
     NAVEGAÇÃO COM O CONTROLE (fora da partida) — mesmo esquema do
     _rtNavLoop do Ritmo. Um laço leve (_pnNavLoop) roda enquanto a
     tela do Piano está aberta; cada tela é um "contexto":
       inicio  ↑↓←→ item · na Música, ←→ trocam a música · Ⓐ/Start
               confirma (Normal / Sobrevivência / Skins / 🥁) · Ⓑ volta aos jogos
       fim     ↑↓ botão · Ⓐ/Start confirma ("Tocar de novo") ·
               Ⓑ trocar música ou modo
       pausa   ↑↓ opção · Ⓐ confirma · Ⓑ/Start continua
       loja    Ⓑ fecha
       jogo    nada — a música é do _pnPadPoll
     ↑↓←→ = D-pad ou analógico; segurar repete. O foco anda pro item
     mais próximo naquela direção e aparece com .pn-foco. Na troca de
     contexto, o que já estava apertado é ignorado até soltar — e, fora
     da partida, o _pnPadAntes acompanha o controle.
  ══════════════════════════════════════════════════════════════ */
  var _pnNav = { raf: 0, ctx: '', antes: {}, desde: {}, rep: {}, foco: null };

  function _pnNavIniciar() { if (!_pnNav.raf) _pnNav.raf = requestAnimationFrame(_pnNavLoop); }
  function _pnNavCtx() {
    var tela = document.getElementById('jogo-piano');
    if (!tela || tela.style.display === 'none' || !_pnCanvas) return null;
    var loja = document.getElementById('lojajogo-overlay');
    if (_pnPadCal) return 'cal';                // configurando botões: é com o _pnPadCalPoll
    if (loja && loja.parentNode === tela && loja.style.display !== 'none') return 'loja';
    if (_pnEstado === 'jogando') {
      var M = _pnMenu();
      return (M && M.aberto && M.aberto('jogo-piano')) ? 'pausa' : 'jogo';
    }
    return _pnEstado === 'fim' ? 'fim' : 'inicio';
  }
  // Estado "lógico" de cada comando juntando todos os controles + analógico.
  function _pnNavLer(pads) {
    var st = {};
    for (var i = 0; i < pads.length; i++) {
      var gp = pads[i], ax = gp.axes || [];
      if (_pnBotaoApertado(gp, 12) || (ax[1] || 0) < -0.6) st.cima = true;
      if (_pnBotaoApertado(gp, 13) || (ax[1] || 0) > 0.6) st.baixo = true;
      if (_pnBotaoApertado(gp, 14) || (ax[0] || 0) < -0.6) st.esq = true;
      if (_pnBotaoApertado(gp, 15) || (ax[0] || 0) > 0.6) st.dir = true;
      if (_pnBotaoApertado(gp, 0)) st.a = true;
      if (_pnBotaoApertado(gp, 1)) st.b = true;
      if (_pnBotaoApertado(gp, 8)) st.select = true;
      if (_pnBotaoApertado(gp, PN_PAD_START)) st.start = true;
    }
    return st;
  }
  // Itens navegáveis do contexto (só os visíveis e habilitados). No
  // início/fim entram também a lista de música e o 🥁 da batida.
  function _pnNavItens(ctx) {
    var cx = ctx === 'pausa' ? document.querySelector('#jogo-piano .jm-overlay .jm-caixa')
           : document.getElementById(ctx === 'fim' ? 'pn-fim' : 'pn-inicio');
    if (!cx) return [];
    var l = Array.prototype.slice.call(cx.querySelectorAll('button, select'));
    var bat = document.getElementById('pn-batida-btn');
    if (ctx !== 'pausa' && bat) l.unshift(bat);
    return l.filter(function (b) { return b.offsetParent !== null && !b.disabled; });
  }
  // Foco inicial de cada tela: o botão "principal".
  function _pnNavPadrao(ctx, l) {
    var sel = ctx === 'pausa' ? '[data-jm="continuar"]' : ctx === 'fim' ? '.pn-play' : '.pn-btn-modo';
    for (var i = 0; i < l.length; i++) if (l[i].matches(sel)) return l[i];
    return l[0] || null;
  }
  // Próximo item na direção n. Primeiro os "alinhados" (mesma linha pra
  // ←→, mesma coluna pra ↑↓), o mais perto ganha. ←→ sem ninguém na linha
  // fica parado; ↑↓ sem ninguém na coluna vai pro mais perto, penalizando
  // o desvio lateral.
  function _pnNavMover(l, el, n) {
    var r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var horiz = n === 'dir' || n === 'esq', melhor = null, nota = Infinity, alinhado = false;
    for (var i = 0; i < l.length; i++) {
      if (l[i] === el) continue;
      var q = l[i].getBoundingClientRect(), dx = q.left + q.width / 2 - cx, dy = q.top + q.height / 2 - cy;
      var frente = n === 'dir' ? dx : n === 'esq' ? -dx : n === 'baixo' ? dy : -dy;
      if (frente <= 4) continue;
      var al = horiz ? (q.top < r.bottom && q.bottom > r.top) : (q.left < r.right && q.right > r.left);
      if (horiz && !al) continue;
      var v = al ? frente : frente + (horiz ? Math.abs(dy) : Math.abs(dx)) * 2;
      if ((al && !alinhado) || (al === alinhado && v < nota)) { nota = v; melhor = l[i]; alinhado = al; }
    }
    return melhor || el;
  }
  function _pnNavFocoLimpar() {
    var l = document.querySelectorAll('#jogo-piano .pn-foco');
    for (var i = 0; i < l.length; i++) l[i].classList.remove('pn-foco');
  }
  function _pnNavFocar(el) {
    _pnNavFocoLimpar();
    _pnNav.foco = el;
    if (!el) return;
    el.classList.add('pn-foco');
    try { el.scrollIntoView({ block: 'nearest' }); } catch (e) {}
  }
  // Lista de música com o controle: ←→ (ou Ⓐ) troca a opção — o <select>
  // nativo não abre pelo controle. O jogo lê o valor ao começar.
  function _pnNavTrocarOpcao(sel, passo, girar) {
    var n = sel.options.length;
    if (!n) return;
    var i = sel.selectedIndex + passo;
    if (girar) i = (i + n) % n; else i = Math.max(0, Math.min(n - 1, i));
    if (i === sel.selectedIndex) return;
    sel.selectedIndex = i;
    try { sel.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
  }

  function _pnNavLoop() {
    _pnNav.raf = 0;
    var ctx = _pnNavCtx();
    if (!ctx) { _pnNavFocoLimpar(); _pnNav.ctx = ''; _pnNav.foco = null; return; }   // tela fechada: o laço para (preparar religa)
    var pads = _pnPadLista();
    if (!pads.length) {
      if (_pnNav.ctx) { _pnNavFocoLimpar(); _pnNav.ctx = ''; _pnNav.foco = null; }
      _pnNav.raf = requestAnimationFrame(_pnNavLoop);
      return;
    }
    var st = _pnNavLer(pads), agora = performance.now();
    if (ctx !== _pnNav.ctx) {
      // trocou de tela: o que já está apertado não conta até soltar
      _pnNav.antes = {}; for (var k0 in st) _pnNav.antes[k0] = true;
      _pnNav.ctx = ctx; _pnNav.foco = null;
      _pnNavFocoLimpar();
    }
    if (ctx === 'jogo' || ctx === 'loja' || ctx === 'cal') {
      if (ctx === 'loja' && st.b && !_pnNav.antes.b && typeof window.lojaJogoFechar === 'function') window.lojaJogoFechar();
      _pnNav.antes = {}; for (var k1 in st) _pnNav.antes[k1] = true;
    } else {
      var l = _pnNavItens(ctx), ev = [];
      if (!_pnNav.foco || l.indexOf(_pnNav.foco) === -1) _pnNavFocar(_pnNavPadrao(ctx, l));
      ['cima', 'baixo', 'esq', 'dir', 'a', 'b', 'start', 'select'].forEach(function (n) {
        var ap = !!st[n], seta = n === 'cima' || n === 'baixo' || n === 'esq' || n === 'dir';
        if (ap && !_pnNav.antes[n]) { ev.push(n); _pnNav.desde[n] = agora; _pnNav.rep[n] = agora; }
        else if (ap && seta && agora - _pnNav.desde[n] > 420 && agora - _pnNav.rep[n] > 120) { ev.push(n); _pnNav.rep[n] = agora; }   // segurar rola
        _pnNav.antes[n] = ap;
      });
      for (var i = 0; i < ev.length; i++) {
        _pnNavAcao(ctx, ev[i], l);
        if (ev[i] !== 'cima' && ev[i] !== 'baixo' && ev[i] !== 'esq' && ev[i] !== 'dir') break;   // trocou de tela: o resto do frame não vale
      }
    }
    if (ctx !== 'jogo') _pnPadSnapshot();
    _pnNav.raf = requestAnimationFrame(_pnNavLoop);
  }

  function _pnNavAcao(ctx, n, l) {
    if (n === 'select') { if (ctx === 'inicio') _pnPadCalAbrir(); return; }   // igual ao Select do Ritmo
    var el = _pnNav.foco, ehSel = !!(el && el.tagName === 'SELECT');
    if (ehSel && (n === 'esq' || n === 'dir')) { _pnNavTrocarOpcao(el, n === 'dir' ? 1 : -1, false); return; }
    if (n === 'cima' || n === 'baixo' || n === 'esq' || n === 'dir') {
      if (el) _pnNavFocar(_pnNavMover(l, el, n));
      return;
    }
    if (ctx === 'pausa' && (n === 'b' || n === 'start')) {
      var M = _pnMenu();
      if (M && M.fechar) M.fechar('jogo-piano', true);
      return;
    }
    if (n === 'a' || n === 'start') {
      if (ehSel) _pnNavTrocarOpcao(el, 1, true);
      else if (el) el.click();      // o foco fica nele (ex.: 🥁); se a tela mudar, o loop refaz
      return;
    }
    if (n === 'b') {
      if (ctx === 'fim') _pnVoltarInicio();
      else if (typeof window._voltarAoMenu === 'function') window._voltarAoMenu();
    }
  }

  /* ── Overlays ─────────────────────────────────────────────────── */
  function _pnMostrarOverlay(qual) {
    var ini = document.getElementById('pn-inicio');
    var fim = document.getElementById('pn-fim');
    if (ini) ini.style.display = (qual === 'inicio') ? '' : 'none';
    if (fim) fim.style.display = (qual === 'fim') ? '' : 'none';
    var rt = document.getElementById('pn-ritmo');
    if (rt) rt.style.display = (qual === 'inicio') ? 'none' : '';   // andamento/progresso só na partida e no fim
  }

  /* ── Tela parada (antes de começar) ───────────────────────────── */
  function _pnDrawIdle() {
    if (!_pnCtx) return;
    _pnDimensionar();
    if (!_pnAzulejos.length) {
      for (var i = 0; i < _PN_LINHAS_TELA + 2; i++) _pnAzulejos.push(_pnNovoAzulejo(_PN_LINHAS_TELA - 1 - i));
    }
    _pnDraw();
  }

  /* ── Ciclo de vida ────────────────────────────────────────────── */
  function _pnPreparar() {
    _pnCarregarFundo();
    var SP = window.AngatubaGames && window.AngatubaGames.som; if (SP && SP.precarregar) SP.precarregar(['piano-erro', 'piano-acelerou']);
    _pnAplicarLeve();
    var Ef = window.AngatubaGames && window.AngatubaGames.efeitos; if (Ef && Ef.medir) Ef.medir(_pnAplicarLeve);
    _pnCanvas = document.getElementById('pn-canvas');
    if (!_pnCanvas) return;
    _pnCtx = _pnCanvas.getContext('2d');
    _pnAplicarSkin();
    _pnLigarControles();
    if (!_pnResizeOn) {
      var reaval = function () {
        if (window._gamesHubAberto && window._gamesHubAberto()) {
          _pnDimensionar();
          if (_pnEstado !== 'jogando') _pnDrawIdle(); else _pnDraw();
        }
      };
      window.addEventListener('resize', reaval);
      window.addEventListener('orientationchange', reaval);
      _pnResizeOn = true;
    }
    _pnEstado = 'inicio';
    _pnRegistrarMenu();
    _pnMenuPartida(false);
    _pnPontos = 0;
    if (!_pnMelodia) _pnMelodia = _PN_MELODIAS[(Math.random() * _PN_MELODIAS.length) | 0];
    _pnMontarSeletor();
    _pnAtualizarHUD(true);
    _pnBatidaBotao();
    _pnMostrarOverlay('inicio');
    _pnDrawIdle();
    _pnPadIndicador();
    _pnNavIniciar();
  }

  // Preenche o seletor de música a partir da própria lista de
  // melodias — assim acrescentar uma nota nova no array já a coloca
  // no seletor, sem tocar no HTML.
  function _pnMontarSeletor() {
    var sel = document.getElementById('pn-musica-sel');
    if (!sel || sel.options.length) return;
    var h = '<option value="-1">🎲 Sortear</option>';
    for (var i = 0; i < _PN_MELODIAS.length; i++) {
      h += '<option value="' + i + '">' + _PN_MELODIAS[i].nome + '</option>';
    }
    sel.innerHTML = h;
  }

  function _pnComecar(modo) {
    _pnCanvas = document.getElementById('pn-canvas');
    if (!_pnCanvas) return;
    if (!_pnCtx) _pnCtx = _pnCanvas.getContext('2d');
    clearTimeout(_pnFimT); _pnFimT = 0;
    if (_pnFimRAF) { cancelAnimationFrame(_pnFimRAF); _pnFimRAF = 0; }
    _pnAudioDestravar();            // veio de um clique: acorda o áudio
    _pnAplicarSkin();
    _pnLigarControles();
    _pnMostrarOverlay(null);
    _pnDimensionar();
    // Sem argumento (ponte do hub ou "jogar de novo"), repete o
    // último modo jogado.
    _pnReset(modo || _pnModo);
    _pnInicioMs = Date.now(); _pnPausaTotalMs = 0; _pnPausaInicioMs = 0;
    _pnEstado = 'jogando'; _pnLast = 0;
    _pnMenuPartida(true);
    _pnPadSnapshot();
    _pnPadIndicador();
    _pnNavIniciar();
    if (_pnRAF) cancelAnimationFrame(_pnRAF);
    _pnRAF = requestAnimationFrame(_pnLoop);
  }

  // Volta pra tela de escolha (modo + música) sem sair do jogo.
  function _pnVoltarInicio() {
    _pnParar();
    _pnEstado = 'inicio';
    _pnMostrarOverlay('inicio');
    _pnDrawIdle();
  }

  function _pnParar() {
    clearTimeout(_pnFimT); _pnFimT = 0;
    if (_pnFimRAF) { cancelAnimationFrame(_pnFimRAF); _pnFimRAF = 0; }
    if (_pnRAF) { cancelAnimationFrame(_pnRAF); _pnRAF = 0; }
    if (_pnEstado === 'jogando') _pnEstado = 'inicio';
    _pnMovendo = false;
    // Fix A2.13: sem isto, _pnDrawIdle só gera azulejos novos se a lista
    // estiver vazia — reabrir o jogo desenhava por cima os da partida
    // anterior (alguns já "tocada", em posições intermediárias).
    _pnAzulejos.length = 0;
    _pnMenuPartida(false);
  }

  /* ── Menu unificado (hub.js → AngatubaGames.menu) ──────────────
     ⏸ no canto durante a música: para o loop (os azulejos congelam onde
     estão) e ao continuar o dt recomeça do zero. Dentro de uma rodada do
     Coruja Party não pausa — o relógio da rodada é do Party, igual pra
     todo mundo; o menu só cobre a tela. */
  function _pnMenu() {
    var G = window.AngatubaGames;
    return (G && G.menu) || null;
  }
  function _pnNaParty() {
    var G = window.AngatubaGames;
    return !!(G && G.party && G.party.ativo());
  }
  function _pnMenuPartida(ativa) {
    _pnPausado = false;
    var M = _pnMenu();
    if (M) M.partida('jogo-piano', ativa);
  }
  function _pnRegistrarMenu() {
    var M = _pnMenu();
    if (!M) return;
    M.registrar('jogo-piano', {
      podePausar: function () { return !_pnNaParty(); },
      opcoes: function () {
        var G = window.AngatubaGames, E = G && G.efeitos, leve = _pnMovReduzido(), l = [
          { icone: 'fa-wand-magic-sparkles', ativo: !leve,
            rotulo: leve ? ('Efeitos: leves' + (E && E.levesAutomatico && E.levesAutomatico() ? ' (automático)' : '')) : 'Efeitos: completos',
            acao: function () { if (E && E.definirLeves) E.definirLeves(!leve); _pnAplicarLeve(); } }
        ];
        if (!_pnNaParty()) l.push({ icone: 'fa-rotate-right', rotulo: 'Recomeçar',
          acao: function () { M.fechar('jogo-piano', false); _pnComecar(); } });
        return l;
      },
      pausar: function () {
        _pnPausado = true;
        _pnPausaInicioMs = Date.now();
        if (_pnRAF) { cancelAnimationFrame(_pnRAF); _pnRAF = 0; }
      },
      continuar: function () {
        if (!_pnPausado) return;
        _pnPausado = false;
        if (_pnPausaInicioMs) { _pnPausaTotalMs += Date.now() - _pnPausaInicioMs; _pnPausaInicioMs = 0; }
        if (_pnEstado === 'jogando' && !_pnRAF) {
          _pnLast = 0;
          _pnRAF = requestAnimationFrame(_pnLoop);
        }
      }
    });
  }

  // Teto de tempo do modo Coruja Party (ver Jogos/party.js): sobrevivência
  // não tem cronômetro próprio (joga até errar), então o Party chama isto
  // depois de alguns segundos pra fechar a rodada com o score alcançado
  // até ali. Só age se ainda estiver jogando em modo sobrevivência — reusa
  // _pnGameOver (já sabe reportar pro Party — ver "Modo Coruja Party" nele).
  function _pnForcarFimParty() {
    if (_pnEstado === 'jogando' && _pnModo === 'sobrevivencia') _pnGameOver('tempoParty');
  }

  /* ── Exposição pública ────────────────────────────────────────── */
  window._pnComecar = _pnComecar;
  window._pnAlternarBatida = _pnAlternarBatida;
  window._pnVoltarInicio = _pnVoltarInicio;
  window.PianoGame = { preparar: _pnPreparar, comecar: _pnComecar, parar: _pnParar, forcarFimParty: _pnForcarFimParty, suspenderAudio: _pnAudioSuspender };
})();
