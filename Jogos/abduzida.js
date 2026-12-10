/* ═══════════════════════════════════════════════════════════════
   ABDUZIDA (nome provisório) — F1: o Porão de Amostras (metroidvania)
   ------------------------------------------------------------
   - Doc do projeto: claude/jogo-alienigena-design.md e
     claude/abduzida-f1-status.md.
   - Está no hub (card "Abduzida", #abduzida-root) e continua abrindo
     pela página de teste /Jogos/abduzida-teste.html. Expõe
     window.AbduzidaGame = { preparar, parar } (contrato dos outros jogos).
   - 10 salas: ... Abismo → Galeria dos Olhos (olhos de parede, dedos)
     → Câmara da Mão (chefe: A Mão Coletora) → Corredor da Fuga.
   - Bichos de Angatuba nos casulos (galinha, tatu, capivara): soltos,
     vão para o Ninho e cada um dá uma ajuda. Calma zerada = pânico.
   - Olhos, dedos, membranas e bichos ainda são desenhos por código;
     o chefe usa os vídeos da Coisa (menor e pálido) até ter arte própria.
   - Mundo em salas fechadas feitas de quadradinhos de 1 m (SALAS,
     abaixo). Cada sala é montada quando a coruja entra e desmontada
     quando sai. As salas se encaixam num mapa único (mx/my = posição
     da sala no mapa, em células), e é por ele que a coruja passa de
     uma sala para a outra.
   - Jogabilidade 2D num plano só (z = 0, metros). O desenho é 3D:
     fundo z −12, meio z −4, paredes z 0 (com profundidade para trás),
     coruja z 0,3, frente z +4.
   - Luz: quase nada de ambiente + UMA PointLight presa na brasa do
     lampião. A luz vermelha da Coisa já nasce na cena (sem recompilar).
   - Habilidades: começa sem planar (a Pena do Vento, na Câmara da
     Pena, libera). O piado abre paredes falsas (P).
   - Ninho = ponto de salvar. Progresso no localStorage; com conta logada
     o hub sobe a mesma chave para progresso/{uid} (save na nuvem).
   - Três.js: /Jogos/vendor/three-naopare.min.js (window.NPTHREE).
   - Celular em pé: o palco gira 90° por CSS. Botões são DOM.
   - Som: amostras do ElevenLabs (sons/*.mp3) + síntese (Web Audio).
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var THREE_URL = '/Jogos/vendor/three-naopare.min.js?v=187b';
  var A = '/Jogos/assets/abduzida/';
  var T = null;

  /* ── utilidades ─────────────────────────────────────────────── */
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function aprox(v, alvo, passo) { return v < alvo ? Math.min(v + passo, alvo) : Math.max(v - passo, alvo); }

  /* ══════════════════════════════════════════════════════════════
     DADOS
  ══════════════════════════════════════════════════════════════ */
  // Atlas da coruja: 4 colunas × 3 linhas de 224 px. lx/ly = ponto do
  // lampião dentro da célula (0..1, a partir do canto de cima).
  var CAM_Z = 9.5; // distância da câmera ao plano do jogo
  var FOV = 40;
  var CEL = 1.15; // tamanho da célula em metros (coruja em pé ≈ 1 m)
  var POSES = {
    parado:   { i: 0, lx: 0.76, ly: 0.76 },
    andar:    { i: 1, lx: 0.75, ly: 0.76 },
    agachar:  { i: 2, lx: 0.78, ly: 0.83 },
    pulo:     { i: 3, lx: 0.70, ly: 0.47 },
    planar:   { i: 4, lx: 0.55, ly: 0.88 },
    golpe:    { i: 5, lx: 0.78, ly: 0.85 },
    susto:    { i: 6, lx: 0.62, ly: 0.62 },
    dano:     { i: 7, lx: 0.55, ly: 0.60 },
    cansada:  { i: 8, lx: 0.79, ly: 0.79 },
    olhar:    { i: 9, lx: 0.73, ly: 0.77 },
    mergulho: { i: 10, lx: 0.32, ly: 0.86 }
  };

  // As salas. 1 caractere = 1 m; linha 0 = topo.
  // # sólido · = plataforma (só segura de cima) · . vazio · o início
  // F fungo · L larva · N ninho · C casulo · c casulo vazio (enfeite)
  // V vagalume · P parede falsa (o piado abre) · E Pena do Vento · ^ espinho
  // O olho de parede · D dedos (saem do chão no ritmo) · M membrana que fecha
  // atrás de você na luta · X membrana que só abre quando o chefe cai
  // Gerado por ferramentas (rascunho em claude/abduzida-f1-status.md).
  var SALAS = {
    casulo: { nome: 'Casulo', mx: 0, my: 3, saidas: {'d0': ['prateleiras', 'e0']}, mapa: [
      '##############################',
      '##############################',
      '###.........................##',
      '##...........................#',
      '##............................',
      '##.c..o.........F.............',
      '##..........====..............',
      '##...c.............###.......#',
      '##############################',
      '##############################'
    ] },
    prateleiras: { nome: 'Prateleiras', mx: 30, my: 0, saidas: {'e0': ['casulo', 'd0'], 'd0': ['poco', 'e0']}, mapa: [
      '#############################################',
      '#############################################',
      '###......................................####',
      '##.......................................####',
      '##......................=====................',
      '##...............................F...........',
      '##..................####.......####..........',
      '##......===.......#######..===...............',
      '.............===.............................',
      '.........F....L.........L......#####...######',
      '#####..######################################',
      '#####^^######################################'
    ] },
    poco: { nome: 'Poço', mx: 75, my: 4, saidas: {'e0': ['prateleiras', 'd0'], 'd0': ['esconderijo', 'e0'], 'e1': ['ninho', 'd0'], 'd1': ['abismo', 'e0']}, mapa: [
      '####################',
      '####################',
      '#####.............##',
      '...................#',
      '...................#',
      '#######====.......##',
      '##..====..........##',
      '##.................#',
      '##.......====......#',
      '##.................#',
      '##..====...........#',
      '##................P.',
      '##.......====.....P.',
      '##...............###',
      '##..........====...#',
      '##.................#',
      '##......====.......#',
      '##.................#',
      '##..====...........#',
      '##.................#',
      '##.......====......#',
      '##.................#',
      '##..====...........#',
      '##.................#',
      '##.......====......#',
      '##.................#',
      '##..====...........#',
      '..................==',
      '....F...====...L....',
      '....................',
      '####################',
      '####################'
    ] },
    ninho: { nome: 'Ninho', mx: 57, my: 25, saidas: {'d0': ['poco', 'e1']}, mapa: [
      '##################',
      '##################',
      '##################',
      '###.............##',
      '##...............#',
      '##...............#',
      '##..C.......N.....',
      '##...F............',
      '##................',
      '##################',
      '##################'
    ] },
    esconderijo: { nome: 'Esconderijo', mx: 95, my: 11, saidas: {'e0': ['poco', 'd0']}, mapa: [
      '##############',
      '##############',
      '###......V..##',
      '##..........##',
      '.......C....##',
      '............##',
      '##############',
      '##############'
    ] },
    abismo: { nome: 'Abismo', mx: 95, my: 22, saidas: {'e0': ['poco', 'd1'], 'b0': ['pena', 'c0'], 'd0': ['galeria', 'e0']}, mapa: [
      '################################################',
      '################################################',
      '###.........................................####',
      '##..........................................####',
      '##...........................................###',
      '##.............................................#',
      '##............................===..............#',
      '##........F...................................##',
      '##....==========.................===..........##',
      '##............##..............................##',
      '..............###...............===.............',
      '...........######.....................L.........',
      '######...########............###################',
      '######...########^^^^^^^^^^^^###################'
    ] },
    pena: { nome: 'Câmara da Pena', mx: 95, my: 36, saidas: {'c0': ['abismo', 'b0']}, mapa: [
      '######...#######################',
      '######...#######################',
      '###.....=......................#',
      '##......=......................#',
      '##.......=.....................#',
      '##......=......................#',
      '##.......=...............E.....#',
      '##......=...............===....#',
      '##..F..=...L............L......#',
      '##...................===.......#',
      '################################',
      '################################'
    ] },
    galeria: { nome: 'Galeria dos Olhos', mx: 143, my: 24, saidas: {'e0': ['abismo', 'd0'], 'd0': ['mao', 'e0']}, mapa: [
      '########################################################',
      '########################################################',
      '###...............................................O...##',
      '##..........................................C.........##',
      '##......................................========......##',
      '##....................................................##',
      '##..........O.............O.......=====...............##',
      '##....................................................##',
      '..............................====......................',
      '.....F........DD......DDD..L........DD..DD..........F...',
      '########################################################',
      '########################################################'
    ] },
    mao: { nome: 'Câmara da Mão', mx: 199, my: 22, saidas: {'e0': ['galeria', 'd0'], 'd0': ['fuga', 'e0']}, chefe: 'mao', mapa: [
      '########################################',
      '########################################',
      '###..................................###',
      '##....................................##',
      '##....................................##',
      '##....................................##',
      '##....................................##',
      '##....................................##',
      '##...............======...............##',
      '##....................................##',
      '.M......====................====......X.',
      '.M....................................X.',
      '########################################',
      '########################################'
    ] },
    fuga: { nome: 'Corredor da Fuga', mx: 239, my: 24, saidas: {'e0': ['mao', 'd0'], 'd0': ['fim', '']}, caca: { gatilho: 10 }, mapa: [
      '############################################################################',
      '############################################################################',
      '###.......................................................................##',
      '##.........................................................................#',
      '##.........................................................................#',
      '##..................................................=====..................#',
      '##...............................===.......................................#',
      '............................................................................',
      '........................................................................F...',
      '..........####........####.........####........###.............#####........',
      '#######################...######.......########...######...##########.######',
      '#######################^^^######^^^^^^^########^^^######^^^##########^######'
    ] }
  };
  var SALA_INICIO = 'casulo';
  // enfeites de cada sala (imagens enf-*.webp)
  var ENFEITES = {
    casulo: ['vagem', 'ovos'], prateleiras: ['jarra1', 'jarra2', 'tubos', 'jarra1'], poco: ['costela', 'vagem'], ninho: ['ovos'],
    esconderijo: ['vagem'], abismo: ['costela', 'costela', 'vagem'], pena: ['costela'], fuga: ['vagem', 'costela'],
    galeria: ['jarra2', 'costela', 'tubos'], mao: ['costela', 'costela']
  };
  // clima de cada sala: fundo próprio (carrega quando entra), névoa, luz do
  // ambiente, cor dos esporos e as duas cores da sala no mapa
  var ATMOS = {
    casulo:      { nevoa: 0x0b1a1c, ceu: 0x5f93a2, chao: 0x2a1612, tinta: 0xbccccf, esporo: 0x7de6d2, mapa: ['#1d3a38', '#2c5a54'] },
    prateleiras: { nevoa: 0x0a1a12, ceu: 0x6aa88a, chao: 0x1e2a16, tinta: 0xb8ccbc, esporo: 0x9cff9a, mapa: ['#1d3a28', '#2b5a3c'] },
    poco:        { nevoa: 0x0a1418, ceu: 0x7fa0b8, chao: 0x241a1a, tinta: 0xc4ccd4, esporo: 0xc8dcff, mapa: ['#1e2f3c', '#2c4a5c'] },
    ninho:       { nevoa: 0x1a120a, ceu: 0xb08a60, chao: 0x2a1a10, tinta: 0xdcc8b4, esporo: 0xffc878, mapa: ['#3a2c1c', '#5a4228'] },
    esconderijo: { nevoa: 0x140a1c, ceu: 0x9a80c0, chao: 0x2a1a20, tinta: 0xccbcdc, esporo: 0xe6beff, mapa: ['#2e1f3c', '#46305a'] },
    abismo:      { nevoa: 0x1a0808, ceu: 0x8a5a5a, chao: 0x3a1010, tinta: 0xd2b4b4, esporo: 0xff7a5a, mapa: ['#3a1c1c', '#5a2a2a'] },
    pena:        { nevoa: 0x0e161e, ceu: 0x9ab8d0, chao: 0x1e2430, tinta: 0xd4dee8, esporo: 0xdcf0ff, mapa: ['#22303e', '#34485c'] },
    galeria:     { nevoa: 0x160a14, ceu: 0xa07898, chao: 0x2a1020, tinta: 0xd0b8c8, esporo: 0xff9ad8, mapa: ['#341c30', '#522a48'] },
    mao:         { nevoa: 0x12060c, ceu: 0x8a5068, chao: 0x300a14, tinta: 0xc8a8b4, esporo: 0xff6a8a, mapa: ['#3a1424', '#5a1e36'] },
    fuga:        { nevoa: 0x1c0606, ceu: 0xa05050, chao: 0x3a0c0c, tinta: 0xd4acac, esporo: 0xff5a46, mapa: ['#3c1616', '#5c2020'] }
  };

  /* ── física da coruja (m, s) ─────────────────────────────────── */
  var GRAV = 27, PULO = 11.4, VEL = 4.3, VEL_AR = 4.6, QUEDA_PLANA = 2.1, QUEDA_MAX = 16;
  var COYOTE = 0.11, BUFFER = 0.13, MEIA_L = 0.27, ALT = 0.8;
  var BRASA_GASTO = 1 / 140, GOLPE_GASTO = 0.03, GOLPE_CD = 0.14;
  var VIDA_MAX = 5;                               // penas (como as máscaras do Hollow Knight)
  var ESQ_VEL = 12.5, ESQ_DUR = 0.17, ESQ_CD = 0.55; // esquiva
  var SALVO = 'angatuba_abduzida_save1';   // também vai para a nuvem com a conta (hub.js, _progressoChaves)

  /* ── bichos de Angatuba presos nos casulos: soltos, correm para o Ninho;
     quando você descansa lá, eles chegam e cada um ajuda de um jeito ──── */
  var BICHO_DA_SALA = { ninho: 'galinha', esconderijo: 'tatu', galeria: 'capivara' };
  var BICHOS = {
    galinha:  { nome: 'a galinha',  ajuda: 'uma pena a mais (vida)' },
    tatu:     { nome: 'o tatu',     ajuda: 'a brasa dura mais' },
    capivara: { nome: 'a capivara', ajuda: 'a Calma cai mais devagar' }
  };
  function noNinho(b) { return !!(prog && prog.bichos && prog.bichos[b] === 'ninho'); }
  function vidaMax() { return VIDA_MAX + (noNinho('galinha') ? 1 : 0); }
  function fatorBrasa() { return noNinho('tatu') ? 0.6 : 1; }
  function fatorCalma() { return noNinho('capivara') ? 0.6 : 1; }

  /* ══════════════════════════════════════════════════════════════
     ESTADO
  ══════════════════════════════════════════════════════════════ */
  var el = {}, montado = false, ativo = false, raf = 0, tAnt = 0, girar = false;
  var G = null;            // coisas do Three
  var carregandoThree = null, carregandoAst = null, AST = null;
  var estado = 'titulo';   // titulo | jogando | mapa | fim
  var ent = { esq: false, dir: false, eixoX: 0, baixo: false, pulo: false, puloBorda: false, golpe: false, piado: false, esquiva: false };
  var cor, coisa, jogo, sala = null, tempoGlobal = 0;
  // progresso que fica salvo
  var prog = null;

  function progNovo() {
    return { sala: SALA_INICIO, x: null, y: null, hab: { planar: false }, casulos: {}, vagas: {}, paredes: {}, visitadas: {}, bichos: {}, chefes: {}, t: 0, mortes: 0, quedas: 0, pegas: 0 };
  }
  function progLer() {
    try {
      var s = localStorage.getItem(SALVO);
      if (s) {
        var p = JSON.parse(s);
        if (p && SALAS[p.sala]) {
          // saves antigos (antes dos bichos e do chefe)
          p.bichos = p.bichos || {}; p.chefes = p.chefes || {};
          Object.keys(p.casulos || {}).forEach(function (uid) { var b = BICHO_DA_SALA[uid.split(':')[0]]; if (b && !p.bichos[b]) p.bichos[b] = 'livre'; });
          return p;
        }
      }
    } catch (e) {}
    return null;
  }
  function progGravar() {
    if (!prog) return;
    prog.t = jogo ? jogo.t : prog.t;
    try { localStorage.setItem(SALVO, JSON.stringify(prog)); } catch (e) {}
  }

  function novoJogo() {
    cor = { x: 0, y: 0, vx: 0, vy: 0, chao: true, lado: 1, coyote: 0, buffer: 0,
      planando: false, tGolpe: 0, tDano: 0, tAgacha: 0, tAnda: 0, tParado: 0, invul: 0,
      brasa: 1, calma: 1, vida: vidaMax(), cpX: 0, cpY: 0, sx: 0, sy: 0, piadoCd: 0, tOlhar: 0,
      tEsq: 0, esqCd: 0, esqAr: true, descer: 0 };
    coisa = { acordou: false, avisou: false, ativa: false, x: -40, vx: 0, est: 'espera', t: 0, q: 0, tq: 0, ti: 0, cd: 0, vSurto: 0, tPlante: 0 };
    jogo = { t: prog.t || 0, hitstop: 0, shake: 0, corte: null, toast: 0, trava: 0 };
  }

  /* ══════════════════════════════════════════════════════════════
     SOM (Web Audio, sintetizado)
  ══════════════════════════════════════════════════════════════ */
  var som = (function () {
    var ctx = null, mestre = null, mudo = false, drone = null, ronco = null, tBatida = 0, caixaG = null, caixaQuer = false;
    // amostras do ElevenLabs (carregam depois do primeiro toque; até lá vale a síntese)
    var buf = {}, pediuAmostras = false, arrasto = null, DRONE = 0.16, tAmb = 6;
    var AMOSTRAS = ['amb-nave', 'arrasto', 'casulo', 'chiado', 'fungo', 'golpe', 'inspira', 'pegou', 'rugido', 'olho', 'dedo', 'membrana', 'mao', 'piado', 'caixa',
      // textura da nave viva: gotas, passos, pouso, respiros e rangidos de fundo
      'gota1', 'gota2', 'gota3', 'passo1', 'passo2', 'passo3', 'pouso1', 'pouso2', 'respira1', 'respira2', 'range1', 'range2', 'gemido1', 'gemido2', 'gosma1'];
    var AMB = ['respira1', 'respira2', 'range1', 'range2', 'gemido1', 'gemido2', 'gosma1'];
    function sorteia(base, n) { return base + (1 + Math.floor(Math.random() * n)); }
    function carregarAmostras() {
      if (pediuAmostras || !window.fetch) return;
      pediuAmostras = true;
      AMOSTRAS.forEach(function (n) {
        fetch(A + 'sons/' + n + '-v1.mp3').then(function (r) { if (!r.ok) throw new Error(n); return r.arrayBuffer(); })
          .then(function (ab) { return new Promise(function (ok, erro) { ctx.decodeAudioData(ab, ok, erro); }); })
          .then(function (b) { buf[n] = b; if (n === 'amb-nave') ambiente(); if (n === 'caixa') caixa(caixaQuer); })
          .catch(function () {});
      });
    }
    function ambiente() {
      var s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = buf['amb-nave']; s.loop = true; g.gain.value = 0.55;
      s.connect(g); g.connect(mestre); s.start();
      DRONE = 0.07;   // com o ambiente gravado, o zumbido sintetizado fica de fundo
    }
    // caixa de música do Ninho: loop que entra e sai com suavidade
    function caixa(on) {
      caixaQuer = on;
      if (!ctx || mudo && !caixaG) return;
      if (on && !caixaG && buf.caixa) {
        var s = ctx.createBufferSource(); caixaG = ctx.createGain();
        s.buffer = buf.caixa; s.loop = true; caixaG.gain.value = 0;
        s.connect(caixaG); caixaG.connect(mestre); s.start();
      }
      if (caixaG) caixaG.gain.setTargetAtTime(on ? 0.45 : 0, ctx.currentTime, 0.7);
    }
    function amostra(n, vol, taxa) {
      if (!ctx || !buf[n]) return false;
      var s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = buf[n]; s.playbackRate.value = taxa || 1; g.gain.value = vol;
      s.connect(g); g.connect(mestre); s.start();
      return true;
    }
    try { mudo = localStorage.getItem('angatuba_abduzida_mudo') === '1'; } catch (e) {}
    function liga() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      mestre = ctx.createGain(); mestre.gain.value = mudo ? 0 : 0.8; mestre.connect(ctx.destination);
      // zumbido da nave: dois serrotes graves desafinados num passa-baixa com LFO
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160; lp.Q.value = 6;
      var g = ctx.createGain(); g.gain.value = 0.16;
      [43, 43.7, 64.6].forEach(function (f) {
        var o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start();
      });
      var lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 70;
      lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
      lp.connect(g); g.connect(mestre);
      drone = g;
      carregarAmostras();
    }
    function env(no, t0, a, d, pico) {
      no.gain.setValueAtTime(0.0001, t0);
      no.gain.exponentialRampToValueAtTime(pico, t0 + a);
      no.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
    }
    function ton(tipo, f0, f1, dur, vol, atraso) {
      if (!ctx) return;
      var t0 = ctx.currentTime + (atraso || 0);
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = tipo; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      env(g, t0, 0.01, dur, vol); o.connect(g); g.connect(mestre); o.start(t0); o.stop(t0 + dur + 0.05);
    }
    function ruido(dur, freq, vol, q) {
      if (!ctx) return;
      var t0 = ctx.currentTime, n = Math.floor(ctx.sampleRate * dur);
      var b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      var s = ctx.createBufferSource(); s.buffer = b;
      var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q || 1.2;
      var g = ctx.createGain(); env(g, t0, 0.01, dur, vol);
      s.connect(f); f.connect(g); g.connect(mestre); s.start(t0);
    }
    return {
      liga: liga,
      mudo: function () { return mudo; },
      alternar: function () {
        mudo = !mudo;
        try { localStorage.setItem('angatuba_abduzida_mudo', mudo ? '1' : '0'); } catch (e) {}
        if (mestre) mestre.gain.value = mudo ? 0 : 0.8;
        return mudo;
      },
      suspender: function () { if (ctx && ctx.state === 'running') ctx.suspend(); },
      pulo: function () { ruido(0.18, 900, 0.18, 0.8); },
      plana: function () { ruido(0.35, 500, 0.08, 0.6); },
      pouso: function () { if (!amostra(sorteia('pouso', 2), 0.55, 0.95 + Math.random() * 0.1)) ton('sine', 120, 60, 0.12, 0.25); },
      passo: function () { if (!amostra(sorteia('passo', 3), 0.3, 0.92 + Math.random() * 0.2)) ruido(0.05, 500, 0.06, 1); },
      // gota que bate no chão: o volume cai com a distância até a câmera
      gota: function (x, y) {
        var v = (1 - Math.hypot(x - G.camX, y - G.camY) / 11) * 0.6;
        if (!(v >= 0.04)) return;
        if (!amostra(sorteia('gota', 3), v, 0.9 + Math.random() * 0.25)) ton('sine', 1100, 420, 0.07, v * 0.25);
      },
      golpe: function () { if (!amostra('golpe', 0.45, 0.9 + Math.random() * 0.2)) { ruido(0.16, 2200, 0.22, 0.9); ton('triangle', 520, 180, 0.15, 0.08); } },
      acerto: function () { ton('square', 180, 70, 0.18, 0.12); ruido(0.2, 400, 0.25, 2); },
      dano: function () { ton('sawtooth', 300, 90, 0.35, 0.18); ruido(0.3, 300, 0.2, 1); },
      piado: function () {
        // piado com eco (o "sonar")
        if (amostra('piado', 0.7)) return;
        [0, 0.22, 0.44, 0.66].forEach(function (a, i) { ton('sine', 1400, 820, 0.22, 0.22 / (i + 1), a); });
      },
      fungo: function () { if (!amostra('fungo', 0.5)) { ton('sine', 440, 880, 0.4, 0.14); ton('sine', 660, 1320, 0.5, 0.08, 0.08); } },
      casulo: function () { if (!amostra('casulo', 0.7)) ruido(0.4, 500, 0.35, 0.8); ton('triangle', 900, 1500, 0.3, 0.08, 0.15); },
      ninho: function () { [0, 0.15, 0.3].forEach(function (a, i) { ton('sine', 520 + i * 130, 780 + i * 130, 0.5, 0.1, a); }); },
      pena: function () { [0, 0.12, 0.24, 0.36, 0.5].forEach(function (a, i) { ton('triangle', 700 + i * 180, 1100 + i * 220, 0.4, 0.1, a); }); },
      parede: function () { ruido(0.8, 260, 0.3, 0.6); ton('sine', 90, 50, 0.7, 0.2); },
      vagalume: function () { ton('triangle', 1200, 1800, 0.12, 0.12); ton('triangle', 1600, 2400, 0.16, 0.1, 0.1); },
      queda: function () { ton('sine', 500, 60, 0.9, 0.2); },
      susto: function () { ton('sawtooth', 70, 40, 1.2, 0.3); ruido(0.9, 180, 0.35, 0.7); },
      larva: function () { ruido(0.25, 1600, 0.06, 6); },
      // olho de parede gritando, dedos saindo do chão, membrana, golpe que não entra
      olho: function () { if (amostra('olho', 0.8, 0.95 + Math.random() * 0.1)) return; ton('sawtooth', 520, 1900, 0.7, 0.16); ton('sawtooth', 780, 2400, 0.6, 0.08, 0.05); ruido(0.8, 3000, 0.18, 3); },
      dedo: function () { if (amostra('dedo', 0.55, 0.92 + Math.random() * 0.16)) return; ruido(0.18, 700, 0.14, 1.5); ton('sine', 160, 70, 0.14, 0.12); },
      membrana: function () { if (amostra('membrana', 0.7)) return; ruido(0.7, 220, 0.3, 0.8); ton('sine', 80, 45, 0.6, 0.2); },
      // o tapa da Mão no chão (o plante é o da Coisa, curto e repetido)
      caixa: caixa,
      tapa: function () { if (!amostra('mao', 0.9)) som.plante(); },
      clink: function () { ton('square', 900, 520, 0.12, 0.07); ruido(0.1, 2600, 0.12, 3); },
      esquiva: function () { ruido(0.14, 1400, 0.16, 0.7); },
      chiado: function () { if (!amostra('chiado', 0.5, 0.95 + Math.random() * 0.15)) { ruido(0.5, 3200, 0.1, 4); ton('sawtooth', 900, 1500, 0.45, 0.04); } },
      rosnado: function () { ton('sawtooth', 55, 42, 1.6, 0.22); ruido(1.4, 140, 0.18, 0.6); },
      // mão grudando (tapa molhado); inspiração (o aviso) e a investida
      plante: function () { ruido(0.25, 300, 0.3, 1.2); ton('sine', 140, 60, 0.15, 0.15); },
      inspira: function () { if (!amostra('inspira', 0.7)) { ruido(0.3, 1800, 0.16, 2); ton('sawtooth', 200, 700, 0.3, 0.07); } },
      investida: function () { ton('sawtooth', 140, 45, 0.6, 0.3); ruido(0.5, 400, 0.4, 0.7); ruido(0.3, 2400, 0.12, 2); },
      pegou: function () { ton('sine', 90, 40, 0.5, 0.4); if (!amostra('pegou', 0.9)) { ruido(0.6, 300, 0.45, 0.8); ton('sawtooth', 160, 50, 0.9, 0.2, 0.1); } },
      rugido: function () {
        if (amostra('rugido', 0.9)) return;
        ton('sawtooth', 110, 38, 1.8, 0.35); ton('square', 73, 30, 1.6, 0.15, 0.05);
        ruido(1.6, 260, 0.5, 0.5); ruido(1.2, 900, 0.18, 0.8);
      },
      // ronco contínuo da Coisa: sobe com a proximidade (0..1)
      ronco: function (p) {
        if (!ctx) return;
        if (!ronco) {
          var o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter();
          o.type = 'sawtooth'; o.frequency.value = 38; o2.type = 'sawtooth'; o2.frequency.value = 51.5;
          f.type = 'lowpass'; f.frequency.value = 220;
          ronco = ctx.createGain(); ronco.gain.value = 0;
          o.connect(f); o2.connect(f); f.connect(ronco); ronco.connect(mestre); o.start(); o2.start();
        }
        ronco.gain.setTargetAtTime(p * 0.45, ctx.currentTime, 0.15);
        // o arrastar gravado (loop) acompanha a proximidade
        if (!arrasto && buf.arrasto && p > 0) {
          var s = ctx.createBufferSource(); s.buffer = buf.arrasto; s.loop = true;
          arrasto = ctx.createGain(); arrasto.gain.value = 0;
          s.connect(arrasto); arrasto.connect(mestre); s.start();
        }
        if (arrasto) arrasto.gain.setTargetAtTime(p * 0.9, ctx.currentTime, 0.2);
      },
      // batimento: chamado todo quadro; acelera com o perigo
      quadro: function (dt, perigo) {
        if (!ctx || mudo) return;
        tBatida -= dt;
        if (tBatida <= 0) {
          tBatida = lerp(1.25, 0.45, perigo);
          var v = lerp(0.12, 0.32, perigo);
          ton('sine', 62, 38, 0.16, v); ton('sine', 58, 36, 0.14, v * 0.7, 0.2);
        }
        if (drone) drone.gain.value = lerp(DRONE, DRONE + 0.1, perigo);
        // a nave respira, range e geme de longe (de vez em quando, baixinho; some quando a Coisa está perto)
        tAmb -= dt;
        if (tAmb <= 0) { tAmb = 9 + Math.random() * 14; if (perigo < 0.5) amostra(AMB[Math.floor(Math.random() * AMB.length)], 0.16 + Math.random() * 0.14, 0.92 + Math.random() * 0.16); }
      }
    };
  })();

  /* ══════════════════════════════════════════════════════════════
     DOM
  ══════════════════════════════════════════════════════════════ */
  function montarDom() {
    var root = document.getElementById('abduzida-root');
    if (!root) return false;
    root.innerHTML =
      '<div class="ab-palco">' +
        '<canvas class="ab-canvas"></canvas>' +
        '<div class="ab-calma-fx"></div>' +
        '<div class="ab-caca-fx"></div>' +
        '<div class="ab-glifos"></div>' +
        '<div class="ab-hud">' +
          '<div class="ab-barras">' +
            '<div class="ab-penas"><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
            '<div class="ab-barra ab-b-brasa"><i></i><span><b></b></span></div>' +
            '<div class="ab-barra ab-b-calma"><i></i><span><b></b></span></div>' +
          '</div>' +
          '<div class="ab-vaga"><i class="ab-ic ab-ic-vaga">✦</i><b>0</b><i class="ab-ic ab-ic-cas">◍</i><b class="ab-n-cas">0</b></div>' +
          '<div class="ab-sala-nome"></div>' +
          '<div class="ab-chefe" style="display:none"><b>A Mão Coletora</b><span><i></i></span></div>' +
          '<div class="ab-toast"></div>' +
        '</div>' +
        '<div class="ab-toque">' +
          '<div class="ab-zona"></div><div class="ab-stick"><i class="ab-knob"></i></div>' +
          '<div class="ab-acoes">' +
            '<button class="ab-tq ab-piado" aria-label="Piado">◎</button>' +
            '<button class="ab-tq ab-golpe" aria-label="Golpe">✸</button>' +
            '<button class="ab-tq ab-esquiva" aria-label="Esquiva">»</button>' +
            '<button class="ab-tq ab-pular" aria-label="Pular">⤒</button>' +
          '</div>' +
          '<div class="ab-topo-btns"><button class="ab-tq ab-mini ab-mapa-btn" aria-label="Mapa">▦</button><button class="ab-tq ab-mini ab-som" aria-label="Som">🔊</button></div>' +
        '</div>' +
        '<div class="ab-fade"></div>' +
        '<div class="ab-tela ab-mapa" style="display:none"><canvas class="ab-mapa-cv"></canvas>' +
          '<p class="ab-mapa-leg"><i class="ab-lg-voce"></i>você <i class="ab-lg-ninho"></i>ninho <i class="ab-lg-fungo"></i>fungo <i class="ab-lg-casulo"></i>casulo <i class="ab-lg-saida"></i>caminho não explorado · arraste para mover</p>' +
          '<button class="ab-tq ab-tq-texto ab-mapa-x" aria-label="Fechar mapa">✕</button>' +
          '<div class="ab-mapa-zoom"><button class="ab-tq ab-tq-texto ab-zmais" aria-label="Aproximar">+</button><button class="ab-tq ab-tq-texto ab-zmenos" aria-label="Afastar">−</button></div></div>' +
        '<div class="ab-tela ab-titulo">' +
          '<h1>ABDUZIDA</h1><p class="ab-sub">o Porão de Amostras · F1</p>' +
          '<p class="ab-dica">Arraste o dedo na esquerda para andar · ⤒ pular · » esquiva · ✸ golpe de brasa<br>no ar, puxe para baixo + ✸ = golpe para baixo (quica no inimigo) · para baixo + ⤒ desce da plataforma<br>◎ piado: o eco revela o que está escondido e fecha os olhos das paredes · ▦ mapa · o Ninho guarda o jogo<br>solte os bichos de Angatuba presos nos casulos: no Ninho, cada um te ajuda</p>' +
          '<p class="ab-padica">🎮 Controle: <b>analógico</b> anda · <b>A</b> pula · <b>X</b> golpe · <b>B</b> esquiva · <b>Y</b> piado · <b>Start</b> mapa</p>' +
          '<button class="ab-btn ab-continuar" style="display:none">Continuar</button> ' +
          '<button class="ab-btn ab-comecar">Novo jogo</button>' +
        '</div>' +
        '<div class="ab-tela ab-fim" style="display:none"><h1>Você escapou do Porão!</h1><p class="ab-res"></p><button class="ab-btn ab-denovo">Jogar de novo</button></div>' +
        '<div class="ab-carregando">Abrindo a nave…</div>' +
      '</div>';
    var q = function (s) { return root.querySelector(s); };
    el = {
      root: root, palco: q('.ab-palco'), canvas: q('.ab-canvas'), carregando: q('.ab-carregando'),
      titulo: q('.ab-titulo'), fim: q('.ab-fim'), res: q('.ab-res'), toast: q('.ab-toast'),
      brasa: q('.ab-b-brasa b'), calma: q('.ab-b-calma b'), barraBrasa: q('.ab-b-brasa'), barraCalma: q('.ab-b-calma'),
      vaga: q('.ab-vaga b'), nCas: q('.ab-n-cas'), chefe: q('.ab-chefe'), chefeVida: q('.ab-chefe i'), salaNome: q('.ab-sala-nome'), fade: q('.ab-fade'), mapa: q('.ab-mapa'), mapaCv: q('.ab-mapa-cv'), continuar: q('.ab-continuar'), hud: q('.ab-hud'), penas: root.querySelectorAll('.ab-penas i'), caca: q('.ab-caca-fx'), esquiva: q('.ab-esquiva'), fx: q('.ab-calma-fx'), glifos: q('.ab-glifos'), toque: q('.ab-toque'),
      pular: q('.ab-pular'), golpe: q('.ab-golpe'), piado: q('.ab-piado'), zona: q('.ab-zona'), stick: q('.ab-stick'), knob: q('.ab-knob'), somBtn: q('.ab-som')
    };
    // joystick flutuante: encostou na metade esquerda, a base nasce ali e o
    // pino segue o dedo. Eixo x = andar (analógico); para baixo = descer da
    // plataforma (com pulo) e golpe para baixo (no ar).
    var stick = { id: null, ox: 0, oy: 0 };
    // ponto da tela → coordenadas do palco (que pode estar girado 90°)
    function noPalco(e) {
      var r = el.root.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      var sw = el.palco.offsetWidth, sh = el.palco.offsetHeight, dx = e.clientX - cx, dy = e.clientY - cy;
      return girar ? { x: sw / 2 + dy, y: sh / 2 - dx } : { x: sw / 2 + dx, y: sh / 2 + dy };
    }
    function stickRaio() { return parseFloat(el.palco.style.fontSize || '8') * 8; }
    function stickSoltar() {
      stick.id = null; ent.eixoX = 0; ent.esq = ent.dir = ent.baixo = false;
      el.stick.classList.remove('ab-on');
      el.stick.style.left = ''; el.stick.style.top = ''; el.knob.style.transform = '';
    }
    el.zona.addEventListener('pointerdown', function (e) {
      e.preventDefault(); som.liga();
      if (stick.id !== null) return;
      try { el.zona.setPointerCapture(e.pointerId); } catch (x) {}
      var p = noPalco(e);
      stick.id = e.pointerId; stick.ox = p.x; stick.oy = p.y;
      el.stick.style.left = p.x + 'px'; el.stick.style.top = p.y + 'px';
      el.stick.classList.add('ab-on');
    });
    el.zona.addEventListener('pointermove', function (e) {
      if (e.pointerId !== stick.id) return;
      var p = noPalco(e), R = stickRaio(), dx = p.x - stick.ox, dy = p.y - stick.oy, d = Math.hypot(dx, dy);
      // se o dedo for longe demais, a base vem atrás (não precisa voltar o dedo)
      if (d > R) { stick.ox = p.x - dx / d * R; stick.oy = p.y - dy / d * R; dx = dx / d * R; dy = dy / d * R; el.stick.style.left = stick.ox + 'px'; el.stick.style.top = stick.oy + 'px'; }
      el.knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      var ax = dx / R, ay = dy / R;
      ent.eixoX = Math.abs(ax) < 0.18 ? 0 : clamp((Math.abs(ax) - 0.18) / 0.45, 0, 1) * (ax < 0 ? -1 : 1);
      ent.esq = ent.eixoX < 0; ent.dir = ent.eixoX > 0;
      ent.baixo = ay > 0.55 && Math.abs(ax) < 0.8;
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) {
      el.zona.addEventListener(n, function (e) { if (e.pointerId === stick.id) stickSoltar(); });
    });
    function botao(b, chave) {
      b.addEventListener('pointerdown', function (e) {
        e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) {}
        if (!ent[chave]) { ent[chave] = true; if (chave === 'pulo') ent.puloBorda = true; }
        b.classList.add('ab-on'); som.liga();
      });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) {
        b.addEventListener(n, function () { ent[chave] = false; b.classList.remove('ab-on'); });
      });
    }
    botao(el.pular, 'pulo'); botao(el.golpe, 'golpe'); botao(el.piado, 'piado'); botao(el.esquiva, 'esquiva');
    q('.ab-comecar').addEventListener('click', function () { comecar(true); });
    q('.ab-continuar').addEventListener('click', function () { comecar(false); });
    q('.ab-denovo').addEventListener('click', function () { comecar(true); });
    q('.ab-mapa-btn').addEventListener('click', function () { abrirMapa(estado === 'jogando'); });
    q('.ab-mapa-x').addEventListener('click', function () { abrirMapa(false); });
    q('.ab-zmais').addEventListener('click', function () { zoomMapa(1.35); });
    q('.ab-zmenos').addEventListener('click', function () { zoomMapa(1 / 1.35); });
    // mapa: arrastar move, dois dedos (ou a rodinha) dão zoom
    var dedos = {};
    el.mapaCv.addEventListener('pointerdown', function (e) { e.preventDefault(); try { el.mapaCv.setPointerCapture(e.pointerId); } catch (x) {} dedos[e.pointerId] = noPalco(e); });
    el.mapaCv.addEventListener('pointermove', function (e) {
      var ant = dedos[e.pointerId]; if (!ant) return;
      var p = noPalco(e), ids = Object.keys(dedos);
      if (ids.length === 1) moverMapa(p.x - ant.x, p.y - ant.y);
      else if (ids.length === 2) {
        var outro = dedos[ids[0] === String(e.pointerId) ? ids[1] : ids[0]];
        var d0 = Math.hypot(ant.x - outro.x, ant.y - outro.y), d1 = Math.hypot(p.x - outro.x, p.y - outro.y);
        if (d0 > 10) zoomMapa(d1 / d0);
      }
      dedos[e.pointerId] = p;
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { el.mapaCv.addEventListener(n, function (e) { delete dedos[e.pointerId]; }); });
    el.mapaCv.addEventListener('wheel', function (e) { e.preventDefault(); zoomMapa(e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
    el.somBtn.textContent = som.mudo() ? '🔇' : '🔊'; el.somBtn.classList.toggle('ab-mudo', som.mudo());
    el.somBtn.addEventListener('click', function () { var m = som.alternar(); el.somBtn.textContent = m ? '🔇' : '🔊'; el.somBtn.classList.toggle('ab-mudo', m); });
    // tocou na tela de novo: os botões de toque voltam
    root.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse' && PAD.usado) padUso(false); }, true);
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    montado = true;
    carregarArteUI();
    return true;
  }
  // arte do HUD (botões, penas, barras): só liga quando todas as imagens chegaram;
  // até lá (ou se faltar alguma) fica o HUD desenhado em CSS
  var UI_ARTE = ['btn-pular', 'btn-golpe', 'btn-esquiva', 'btn-piado', 'btn-mapa', 'btn-som', 'stick-base', 'stick-pino',
    'ic-pena', 'ic-penaperdida', 'ic-lampiao', 'ic-olho', 'ic-vagalume', 'ic-casulo', 'barra'];
  function carregarArteUI() {
    Promise.all(UI_ARTE.map(function (n) {
      return new Promise(function (ok, erro) { var im = new Image(); im.onload = ok; im.onerror = erro; im.src = A + 'ui/' + n + '-v1.webp'; });
    })).then(function () { if (el.root) el.root.classList.add('ab-arte'); }, function () {});
  }

  var TECLAS = { KeyM: 'mapa', ArrowLeft: 'esq', KeyA: 'esq', ArrowRight: 'dir', KeyD: 'dir', Space: 'pulo', ArrowUp: 'pulo', KeyW: 'pulo', KeyJ: 'golpe', KeyX: 'golpe', KeyK: 'piado', KeyC: 'piado', KeyL: 'esquiva', ShiftLeft: 'esquiva', KeyZ: 'esquiva', ArrowDown: 'baixo', KeyS: 'baixo' };
  function aoTecla(e) {
    var k = TECLAS[e.code]; if (!k) return;
    e.preventDefault(); som.liga();
    if (k === 'pulo' && !ent.pulo) ent.puloBorda = true;
    ent[k] = true;
    if (G && estado === 'titulo' && k === 'pulo') comecar(!progLer());
    if (estado === 'jogando' && e.code === 'KeyM') abrirMapa(true);
  }
  function aoSoltar(e) { var k = TECLAS[e.code]; if (k) ent[k] = false; }
  function soltarTudo() { ent.esq = ent.dir = ent.pulo = ent.golpe = ent.piado = ent.esquiva = ent.baixo = false; ent.eixoX = 0; }

  /* ══════════════════════════════════════════════════════════════
     CONTROLE (Gamepad API) — mesmo esquema dos outros jogos
     Lido a cada quadro no laço (a Gamepad API não tem eventos de botão).
     Mapa (layout "standard", Xbox/Ipega no modo X-input):
       analógico esq. / D-pad ← → .... andar (analógico: proporcional)
       analógico / D-pad ↓ ............. descer da plataforma / golpe para baixo
       A (0) ........................... pular
       X (2) ou RT (7) ................. golpe de brasa
       B (1) ou RB (5) ................. esquiva
       Y (3) ou LB (4) ................. piado (eco)
       Start (9) ou Select (8) ......... abre/fecha o mapa (serve de pausa)
     Título e fim: ↑↓←→ movem o foco, A ou Start confirma.
     Mapa: analógico move, RB/RT aproxima, LB/LT afasta, B/Start fecha.
  ══════════════════════════════════════════════════════════════ */
  var PAD = { on: false, usado: false, antes: {}, seg: {}, bloq: {}, foco: null };
  function padLista() {
    var out = [];
    try {
      var l = navigator.getGamepads ? navigator.getGamepads() : [];
      for (var i = 0; i < l.length; i++) if (l[i] && l[i].connected !== false) out.push(l[i]);
    } catch (e) {}
    return out;
  }
  function padBt(gp, b) { var x = gp.buttons && gp.buttons[b]; return !!x && (x.pressed || x.value > 0.5); }
  function padFocar(b) {
    var l = el.root.querySelectorAll('.ab-foco');
    for (var i = 0; i < l.length; i++) l[i].classList.remove('ab-foco');
    PAD.foco = b; if (b) b.classList.add('ab-foco');
  }
  // o controle só mexe nas teclas que ele mesmo apertou (não atrapalha o toque/teclado)
  function padSet(k, v) {
    if (v) { if (!PAD.seg[k]) { if (k === 'pulo' && !ent.pulo) ent.puloBorda = true; ent[k] = true; } PAD.seg[k] = true; }   // só na apertada (o golpe é consumido pelo jogo)
    else if (PAD.seg[k]) { PAD.seg[k] = false; ent[k] = false; }
  }
  function padSoltar() {
    for (var k in PAD.seg) if (PAD.seg[k]) { PAD.seg[k] = false; ent[k] = false; }
    if (PAD.seg.mov) { PAD.seg.mov = false; ent.eixoX = 0; ent.esq = ent.dir = false; }
  }
  function padUso(u) {
    PAD.usado = u;
    if (el.palco) { el.palco.classList.toggle('ab-padusa', u); el.palco.classList.toggle('ab-padon', PAD.on); }
  }
  function aoPadLigou() { PAD.on = true; padUso(PAD.usado); }
  function aoPadDesligou() {
    if (padLista().length) return;
    PAD.on = false; padSoltar(); padFocar(null); padUso(false);
    // controle caiu no meio do jogo: abre o mapa (que congela tudo)
    if (estado === 'jogando') abrirMapa(true);
  }
  function padPoll() {
    var gp = padLista()[0];
    if (!gp) { if (PAD.on) aoPadDesligou(); return; }
    if (!PAD.on) aoPadLigou();
    var ax = (gp.axes && gp.axes[0]) || 0, ay = (gp.axes && gp.axes[1]) || 0;
    var B = function (i) { return padBt(gp, i); };
    // bordas (apertou agora): botões + analógico como direcional
    var now = { 0: B(0), 1: B(1), 8: B(8), 9: B(9), 100: B(12) || ay < -0.6, 101: B(13) || ay > 0.6, 102: B(14) || ax < -0.6, 103: B(15) || ax > 0.6 };
    var bd = {}, alguma = false;
    for (var i in now) { bd[i] = now[i] && !PAD.antes[i]; PAD.antes[i] = now[i]; if (now[i]) alguma = true; }
    if (!alguma && (B(2) || B(3) || B(4) || B(5) || B(6) || B(7) || Math.abs(ax) > 0.3 || Math.abs(ay) > 0.3)) alguma = true;
    if (alguma && !PAD.usado) padUso(true);

    if (estado === 'jogando') {
      var eixo = (B(14) || B(15)) ? (B(15) ? 1 : -1)
        : (Math.abs(ax) < 0.18 ? 0 : clamp((Math.abs(ax) - 0.18) / 0.45, 0, 1) * (ax < 0 ? -1 : 1));
      if (eixo) { ent.eixoX = eixo; ent.esq = eixo < 0; ent.dir = eixo > 0; PAD.seg.mov = true; }
      else if (PAD.seg.mov) { PAD.seg.mov = false; ent.eixoX = 0; ent.esq = ent.dir = false; }
      var acoes = { pulo: B(0), golpe: B(2) || B(7), esquiva: B(1) || B(5), piado: B(3) || B(4),
        baixo: B(13) || (ay > 0.55 && Math.abs(ax) < 0.8) };
      for (var k in acoes) {
        var v = acoes[k];
        // botão que já estava apertado ao entrar no jogo (ex.: o A do título) só vale depois de soltar
        if (PAD.bloq[k]) { if (!v) PAD.bloq[k] = false; v = false; }
        padSet(k, v);
      }
      if (bd[9] || bd[8]) abrirMapa(true);
      return;
    }
    // fora do jogo: solta tudo e marca o que está apertado como "bloqueado"
    padSoltar();
    PAD.bloq = { pulo: B(0), golpe: B(2) || B(7), esquiva: B(1) || B(5), piado: B(3) || B(4), baixo: B(13) };
    if (estado === 'mapa') {
      if (bd[1] || bd[9] || bd[8]) { abrirMapa(false); return; }
      if (Math.abs(ax) > 0.2 || Math.abs(ay) > 0.2) moverMapa(-ax * 14, -ay * 14);
      if (B(5) || B(7)) zoomMapa(1.04); else if (B(4) || B(6)) zoomMapa(1 / 1.04);
      return;
    }
    // título / fim: foco nos botões visíveis
    var tela = estado === 'fim' ? el.fim : el.titulo;
    var itens = [].filter.call(tela.querySelectorAll('.ab-btn'), function (b) { return b.style.display !== 'none'; });
    if (!itens.length || tela.style.display === 'none') return;
    if (itens.indexOf(PAD.foco) < 0) padFocar(itens[0]);
    var ix = itens.indexOf(PAD.foco);
    if (bd[100] || bd[102]) padFocar(itens[(ix + itens.length - 1) % itens.length]);
    else if (bd[101] || bd[103]) padFocar(itens[(ix + 1) % itens.length]);
    else if (bd[0] || bd[9]) { som.liga(); PAD.foco.click(); padFocar(null); }
  }

  /* ── layout: palco ocupa tudo; em pé, gira 90° ───────────────── */
  function layout() {
    if (!el.root) return;
    var aw = el.root.clientWidth, ah = el.root.clientHeight;
    girar = ah > aw;
    var sw = girar ? ah : aw, sh = girar ? aw : ah;
    var p = el.palco.style;
    p.width = sw + 'px'; p.height = sh + 'px';
    p.fontSize = (Math.min(sw, sh * 16 / 9) / 100) + 'px';
    p.transform = 'translate(-50%,-50%)' + (girar ? ' rotate(90deg)' : '');
    if (G) {
      G.renderer.setSize(sw, sh, false);
      el.canvas.style.width = sw + 'px'; el.canvas.style.height = sh + 'px';
      G.cam.aspect = sw / sh; G.cam.updateProjectionMatrix();
    }
  }
  function travarPaisagem() {
    try { if (screen.orientation && screen.orientation.lock) { var pr = screen.orientation.lock('landscape'); if (pr && pr.catch) pr.catch(function () {}); } } catch (e) {}
  }
  function aoRedimensionar() { if (ativo) { layout(); setTimeout(layout, 200); } }
  function aoVisibilidade() { if (document.hidden) { soltarTudo(); som.suspender(); } }

  /* ══════════════════════════════════════════════════════════════
     ASSETS
  ══════════════════════════════════════════════════════════════ */
  function carregarThree() {
    if (window.NPTHREE) return Promise.resolve(window.NPTHREE);
    if (carregandoThree) return carregandoThree;
    carregandoThree = new Promise(function (ok, erro) {
      var s = document.createElement('script');
      s.src = THREE_URL; s.async = true;
      s.onload = function () { window.NPTHREE ? ok(window.NPTHREE) : erro(new Error('three')); };
      s.onerror = function () { carregandoThree = null; erro(new Error('three')); };
      document.head.appendChild(s);
    });
    return carregandoThree;
  }
  function carregarAssets(prog) {
    if (carregandoAst) return carregandoAst;
    var nomes = ['coruja', 'fundo', 'meio', 'frente', 'coisaarrasta', 'coisaespera', 'coisainvestida', 'larva1', 'larva2', 'larva3', 'parede', 'chao', 'teto', 'borda', 'casulo', 'casulovazio', 'ninho', 'pena',
      'enf-jarra1', 'enf-jarra2', 'enf-tubos', 'enf-ovos', 'enf-costela', 'enf-vagem',
      'pen', 'cre', 'fx', 'pontas', 'veia',
      'olho', 'dedo', 'membrana', 'mao', 'bicho-galinha', 'bicho-tatu', 'bicho-capivara',
      'ui/ic-ninho', 'ui/ic-fungo', 'ui/ic-casulo', 'ui/ic-vagalume', 'ui/ic-pena'];
    var out = {}, feitos = 0;
    // a grade de ocupação dos quadros da Coisa (para a agarrada)
    var grade = fetch(A + 'coisa-grade-v1.json?v=2').then(function (r) { if (!r.ok) throw new Error('grade'); return r.json(); })
      .then(function (j) { GRADE = j; decodificarGrade(); });
    // animações da coruja tiradas de vídeo (opcionais: sem elas, ficam as poses do atlas)
    var anim = fetch(A + 'coruja-anim-v1.json?v=2').then(function (r) { if (!r.ok) throw new Error('anim'); return r.json(); })
      .then(function (j) {
        return Promise.all(Object.keys(j).map(function (k) {
          return new Promise(function (ok) {
            var im = new Image();
            im.onload = function () { j[k].img = im; ANIM[k] = j[k]; ok(); };
            im.onerror = function () { ok(); };
            im.src = A + j[k].arquivo;
          });
        }));
      }).catch(function () {});
    carregandoAst = Promise.all([grade, anim].concat(nomes.map(function (n) {
      return new Promise(function (ok, erro) {
        var im = new Image();
        im.onload = function () { out[n] = im; feitos++; if (prog) prog(feitos / nomes.length); ok(); };
        im.onerror = function () { erro(new Error(n)); };
        im.src = A + n + '-v1.webp';
      });
    }))).then(function () { AST = out; return out; }, function (e) { carregandoAst = null; throw e; });
    return carregandoAst;
  }

  /* ══════════════════════════════════════════════════════════════
     CENA
  ══════════════════════════════════════════════════════════════ */
  function textura(img) {
    var t = new T.CanvasTexture(img);
    t.colorSpace = T.SRGBColorSpace;
    t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter;
    t.needsUpdate = true;
    return t;
  }
  // brilho radial (para sprites aditivos)
  function texBrilho(r, g, b) {
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(' + r + ',' + g + ',' + b + ',1)');
    gr.addColorStop(0.25, 'rgba(' + r + ',' + g + ',' + b + ',.45)');
    gr.addColorStop(1, 'rgba(' + r + ',' + g + ',' + b + ',0)');
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }
  function texAnel() {
    var c = document.createElement('canvas'); c.width = c.height = 256;
    var x = c.getContext('2d');
    var gr = x.createRadialGradient(128, 128, 96, 128, 128, 126);
    gr.addColorStop(0, 'rgba(140,230,255,0)'); gr.addColorStop(0.6, 'rgba(160,240,255,.9)'); gr.addColorStop(1, 'rgba(140,230,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }
  // fungo luminoso desenhado por código (ainda sem imagem do Gemini)
  function texFungo() {
    var c = document.createElement('canvas'); c.width = 128; c.height = 128;
    var x = c.getContext('2d');
    var cabecas = [[40, 70, 20], [74, 52, 26], [100, 80, 15]];
    cabecas.forEach(function (k) {
      x.strokeStyle = 'rgba(150,230,210,.85)'; x.lineWidth = 5;
      x.beginPath(); x.moveTo(k[0], 126); x.quadraticCurveTo(k[0] + 6, (126 + k[1]) / 2, k[0], k[1]); x.stroke();
      var g = x.createRadialGradient(k[0], k[1] - 4, 2, k[0], k[1], k[2]);
      g.addColorStop(0, '#eafffb'); g.addColorStop(0.5, '#59e8c9'); g.addColorStop(1, 'rgba(20,120,110,.2)');
      x.fillStyle = g; x.beginPath(); x.ellipse(k[0], k[1], k[2], k[2] * 0.6, 0, Math.PI, 0); x.fill();
    });
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }

  // meia-lua do golpe: arco grosso, quente no meio e sumindo nas pontas
  function texCorte() {
    var c = document.createElement('canvas'); c.width = c.height = 256;
    var x = c.getContext('2d');
    for (var i = 0; i < 26; i++) {
      var a0 = -1.15 + i * 0.09, k = 1 - Math.abs(i - 12.5) / 13;
      x.strokeStyle = 'rgba(255,' + Math.round(170 + 70 * k) + ',' + Math.round(90 + 120 * k) + ',' + (k * 0.9).toFixed(2) + ')';
      x.lineWidth = 6 + 26 * k;
      x.beginPath(); x.arc(70, 128, 92, a0, a0 + 0.1); x.stroke();
    }
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }
  // a Coisa: três vídeos do Gemini viraram três sequências de quadros
  // (arrastar, espera e investida). O código só escolhe o vídeo, o quadro e
  // move o corpo pelo cenário. A agarrada usa uma grade de ocupação (32×18)
  // tirada de cada quadro: pega se a coruja estiver em cima do desenho.
  var CORPO_H = 7.0, CORPO_W = CORPO_H * 16 / 9;
  var GRADE = null;                 // coisa-grade-v1.json
  var ANIM = {};                    // coruja-anim-v1.json: { andar: {arquivo, cols, rows, n, fps, lx, ly}, ... }
  var CLIPES = { arrasta: 'coisaarrasta', espera: 'coisaespera', investida: 'coisainvestida', mao: 'mao' };   // mao: quadro único do chefe
  // investida: quadros 0–16 = o bote (rápido), 17–29 = recolher
  var INV_BOTE = 17, INV_FPS_BOTE = 18, INV_SEGURA = 0.3, INV_FPS_VOLTA = 12, INV_PICO = 0.4;

  // atlas fx (sangue e gosma): retângulos [x, y, w, h] de cada desenho — gotas 0–5, poças 6–11, manchas 12–17
  var FXR = [[35, 35, 55, 92], [168, 10, 42, 117], [297, 61, 35, 66], [424, 16, 34, 111], [511, 56, 112, 71], [642, 69, 101, 58],
    [9, 227, 107, 29], [129, 220, 119, 36], [260, 225, 109, 31], [394, 231, 94, 25], [509, 218, 115, 38], [636, 235, 114, 21]];
  function recorteFx(i) {
    var r = FXR[i], c = document.createElement('canvas'); c.width = r[2]; c.height = r[3];
    c.getContext('2d').drawImage(AST.fx, r[0], r[1], r[2], r[3], 0, 0, r[2], r[3]);
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }
  function texFx(i) { return G.tfx[i] || (G.tfx[i] = recorteFx(i)); }
  // atlas de detalhes da nave: [x, y, w, h] de cada desenho (pontas das plataformas; pen = pendurados do teto; cre = crescimentos do chão)
  var ATL = {
    pontas: [[12, 2, 195, 213], [231, 2, 197, 213], [2, 219, 216, 212], [224, 219, 211, 212]],
    pen: [[37, 2, 167, 171], [257, 2, 212, 162], [486, 2, 238, 157], [41, 210, 160, 204], [264, 210, 198, 174], [530, 210, 149, 171], [36, 418, 169, 185], [253, 418, 220, 185], [509, 418, 192, 147]],
    cre: [[44, 8, 240, 178], [349, 54, 285, 132], [685, 55, 270, 131], [29, 190, 270, 184], [330, 191, 324, 183], [662, 191, 315, 183], [14, 431, 300, 131], [335, 416, 314, 146], [716, 396, 207, 166]]
  };

  function montarCoisa(tex) {
    var partes = [], mats = {};
    Object.keys(CLIPES).forEach(function (k) {
      var info = GRADE.clips[CLIPES[k]], tx = tex[CLIPES[k]];
      tx.repeat.set(1 / info.cols, 1 / info.rows);
      mats[k] = new T.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, fog: false, color: 0xe2d8d8 });
    });
    var corpo = plano(CORPO_W, CORPO_H, mats.arrasta);
    corpo.renderOrder = 5;
    partes.push(corpo);
    // gotas que pingam
    var tGota = recorteFx(2), gotas = [];
    for (var i = 0; i < 14; i++) {
      var gs = new T.Sprite(new T.SpriteMaterial({ map: tGota, transparent: true, depthWrite: false, fog: false }));
      gs.visible = false; gs.renderOrder = 9; partes.push(gs);
      gotas.push({ s: gs, x: 0, y: 0, vy: 0, vida: 0 });
    }
    return { corpo: corpo, mats: mats, partes: partes, gotas: gotas };
  }

  function plano(w, h, mat, ax, ay) {
    var geo = new T.PlaneGeometry(w, h);
    if (ax || ay) geo.translate(ax || 0, ay || 0, 0);
    return new T.Mesh(geo, mat);
  }

  // espinhos de osso (por código): uma fileira de dentes claros, repete a cada metro
  function texEspinho() {
    var c = document.createElement('canvas'); c.width = 128; c.height = 128;
    var x = c.getContext('2d');
    [[8, 40, 70], [40, 78, 110], [80, 120, 60]].forEach(function (d) {
      var g = x.createLinearGradient(0, 128, 0, 128 - d[2]);
      g.addColorStop(0, '#3a1e22'); g.addColorStop(0.55, '#b9ab92'); g.addColorStop(1, '#efe6d2');
      x.fillStyle = g;
      x.beginPath(); x.moveTo(d[0], 128); x.quadraticCurveTo((d[0] + d[1]) / 2 + 6, 128 - d[2] * 0.5, (d[0] + d[1]) / 2 + 10, 128 - d[2]);
      x.quadraticCurveTo((d[0] + d[1]) / 2 - 2, 128 - d[2] * 0.45, d[1], 128); x.fill();
    });
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = T.RepeatWrapping; return t;
  }
  function repetir(t) { t.wrapS = t.wrapT = T.RepeatWrapping; return t; }
  function texCanvas(w, h, desenha) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    desenha(c.getContext('2d'), w, h);
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }
  // degradê de transparência (alphaMap): 0 no fundo da face, 1 junto do plano do jogo (vertical=true: ao longo de u)
  function texDegrade(vertical) {
    var n = 64, c = document.createElement('canvas'); c.width = vertical ? n : 1; c.height = vertical ? 1 : n;
    var x = c.getContext('2d'), i, g, v;
    for (i = 0; i < n; i++) {
      v = vertical ? (i + 0.5) / n : 1 - (i + 0.5) / n;      // u (ou v) da textura: 0 = fundo, 1 = perto
      g = Math.pow(Math.min(1, v / 0.62), 1.4); g = Math.round(g * 255);
      x.fillStyle = 'rgb(' + g + ',' + g + ',' + g + ')';
      if (vertical) x.fillRect(i, 0, 1, 1); else x.fillRect(0, i, 1, 1);
    }
    return new T.CanvasTexture(c);
  }
  function montarCena() {
    var cena = new T.Scene();
    cena.background = new T.Color(0x04080a);
    cena.fog = new T.FogExp2(0x0a171b, 0.032);
    var cam = new T.PerspectiveCamera(FOV, 16 / 9, 0.5, 80);
    cam.position.set(0, 2.2, CAM_Z);
    var renderer = new T.WebGLRenderer({ canvas: el.canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    renderer.outputColorSpace = T.SRGBColorSpace;

    // luz: ambiente bem fraco + a brasa
    var hemi = new T.HemisphereLight(0x5f93a2, 0x2a1612, 1.0);
    cena.add(hemi);
    var luz = new T.PointLight(0xff9a3c, 8, 10, 1.3);
    cena.add(luz);
    // segunda luz (vermelha) já nasce na cena, apagada: trocar o número de
    // luzes depois obrigaria o Three a recompilar os shaders no meio do jogo
    var luzCoisa = new T.PointLight(0xff2a3a, 0, 11, 1.4);
    cena.add(luzCoisa);

    var tex = {};
    // bordas que somem aos poucos (sem corte reto): o escuro de baixo do chão e o de cima do teto viram transparência,
    // e a ponta das plataformas some no lado que encosta na faixa
    function sm(a, b, v) { var t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
    var ESMAECE = {
      chao: function (i, j, w, h) { return 1 - sm(0.5, 0.97, j / h); },
      teto: function (i, j, w, h) { return sm(0.03, 0.4, j / h); },
      pontas: function (i, j) {
        for (var n = 0; n < ATL.pontas.length; n++) {
          var r = ATL.pontas[n];
          if (i >= r[0] && i < r[0] + r[2] && j >= r[1] && j < r[1] + r[3]) return sm(0, 0.4, (i - r[0]) / r[2]);
        }
        return 1;
      }
    };
    function esmaecer(img, fn) {
      var c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      var x = c.getContext('2d'); x.drawImage(img, 0, 0);
      var d = x.getImageData(0, 0, c.width, c.height), q = d.data;
      for (var j = 0; j < c.height; j++) for (var i = 0; i < c.width; i++) q[(j * c.width + i) * 4 + 3] *= fn(i, j, c.width, c.height);
      x.putImageData(d, 0, 0); return c;
    }
    Object.keys(AST).forEach(function (k) { if (k.indexOf('ui/') !== 0) tex[k] = textura(ESMAECE[k] ? esmaecer(AST[k], ESMAECE[k]) : AST[k]); });

    ['parede', 'chao', 'teto', 'borda', 'veia'].forEach(function (k) { repetir(tex[k]); });

    // materiais compartilhados por todas as salas
    function lambert(map, cor, emis, extra) {
      var o = { map: map, color: cor, emissive: emis, emissiveMap: map };
      if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
      return new T.MeshLambertMaterial(o);
    }
    // tira de imagem com n quadros lado a lado: um material por quadro
    function quadros(tira, n, cor, emis, extra) {
      var l = [];
      for (var i = 0; i < n; i++) {
        var t = tira.clone(); t.repeat.set(1 / n, 1); t.offset.set(i / n, 0); t.needsUpdate = true;
        l.push(lambert(t, cor, emis, extra));
      }
      return l;
    }
    function espelhar(t) { t.wrapS = t.wrapT = 1002; return t; }   // 1002 = repetir espelhando (o build do Three daqui não exporta o nome): a membrana repete sem emenda
    var tFungo = texFungo();
    var mats = {
      fundo: new T.MeshBasicMaterial({ map: tex.fundo, color: 0xb4c6ca }),
      meio: lambert(tex.meio, 0xffffff, 0x3d5256, { transparent: true, alphaTest: 0.02, depthWrite: false }),
      parede: lambert(tex.parede, 0xa8b0b0, 0x1d2a2c),
      // faces de profundidade (topo do chão, fundo do teto, laterais): o fundo delas some em degradê, sem linha reta
      ladoH: lambert(tex.parede, 0x6d7576, 0x0e1517, { transparent: true, depthWrite: false, alphaMap: texDegrade(false) }),
      ladoV: lambert(tex.parede, 0x6d7576, 0x0e1517, { transparent: true, depthWrite: false, alphaMap: texDegrade(true) }),
      chao: lambert(tex.chao, 0xd8d0cc, 0x27373a, { transparent: true, alphaTest: 0.02 }),
      teto: lambert(tex.teto, 0xb8b0ae, 0x1f2c2e, { transparent: true, alphaTest: 0.02 }),
      borda: lambert(tex.borda, 0xd8d0cc, 0x27373a, { transparent: true, alphaTest: 0.3 }),
      espinho: lambert(texEspinho(), 0xffffff, 0x3a1414, { transparent: true, alphaTest: 0.3 }),
      fungo: new T.MeshBasicMaterial({ map: tFungo, transparent: true, depthWrite: false }),
      ninho: lambert(tex.ninho, 0xffffff, 0x4a3a2a, { transparent: true, alphaTest: 0.3 }),
      casulo: lambert(tex.casulo, 0xd8ccd0, 0x3a2a34, { transparent: true, alphaTest: 0.3 }),
      vazio: lambert(tex.casulovazio, 0xc8bcc0, 0x2a1e24, { transparent: true, alphaTest: 0.3 }),
      enfeite: lambert(tex.casulovazio, 0x6a6266, 0x140c10, { transparent: true, alphaTest: 0.3 }),
      pena: new T.MeshBasicMaterial({ map: tex.pena, transparent: true, depthWrite: false, fog: false }),
      // olho: 4 quadros (aberto, meio, fechado, alerta); dedo: 3 (brotando, subindo, no alto)
      olho: quadros(tex.olho, 4, 0xffffff, 0x7a5058, { transparent: true, alphaTest: 0.05, depthWrite: false }),
      dedo: quadros(tex.dedo, 3, 0xf4ece4, 0x6a6058, { transparent: true, alphaTest: 0.3 }),
      membrana: lambert(espelhar(tex.membrana), 0xffffff, 0x4a1020, { transparent: true }),
      vapor: null
    };
    ['galinha', 'tatu', 'capivara'].forEach(function (b) {
      mats['bicho-' + b] = new T.MeshBasicMaterial({ map: tex['bicho-' + b], transparent: true, alphaTest: 0.3, color: 0xe8ddd0 });
    });
    // enfeites do cenário (jarras, tubos, ovos, costela, vagem)
    Object.keys(AST).forEach(function (k) {
      if (k.indexOf('enf-') === 0) mats[k] = lambert(tex[k], 0xd0c8c8, 0x2a2228, { transparent: true, alphaTest: 0.35 });
    });
    // atlas de detalhes: pendurados do teto, crescimentos do chão, pontas das plataformas e a veia das paredes
    ['pen', 'cre', 'pontas', 'veia'].forEach(function (k) { mats[k] = lambert(tex[k], 0xd0c8c8, 0x2a2228, { transparent: true, alphaTest: k === 'pontas' ? 0.04 : 0.3 }); });
    mats.pontas.emissive.setHex(0x4a4248);   // a arte das pontas é escura: um pouco de brilho próprio para não virar mancha
    var brilhos = {
      verde: texBrilho(90, 240, 200), amarelo: texBrilho(255, 236, 140), brasa: texBrilho(255, 150, 60),
      frio: texBrilho(170, 220, 255), quente: texBrilho(255, 190, 110), branco: texBrilho(255, 255, 255), vermelho: texBrilho(255, 50, 60)
    };

    // coruja: um plano só, a pose troca pelo offset da textura
    var tCor = tex.coruja;
    tCor.repeat.set(1 / 4, 1 / 3);
    // sem luz: a coruja fica sempre legível (a brasa está na mão dela)
    var corMat = new T.MeshBasicMaterial({ map: tCor, transparent: true, alphaTest: 0.3, color: 0xe6dcd2 });
    var corMesh = plano(CEL, CEL, corMat, 0, CEL / 2 - 0.03);
    corMesh.position.z = 0.3;
    corMesh.renderOrder = 4;
    cena.add(corMesh);
    var animMats = {};
    Object.keys(ANIM).forEach(function (k) {
      var a = ANIM[k], tx = textura(a.img);
      tx.repeat.set(1 / a.cols, 1 / a.rows);
      animMats[k] = new T.MeshBasicMaterial({ map: tx, transparent: true, alphaTest: 0.3, color: 0xe6dcd2 });
    });
    var brasa = new T.Sprite(new T.SpriteMaterial({ map: brilhos.brasa, blending: T.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
    brasa.scale.set(1.1, 1.1, 1);
    cena.add(brasa);

    // larva-lume (materiais; as larvas nascem em cada sala)
    var larvaMats = [1, 2, 3].map(function (n) {
      return new T.MeshLambertMaterial({ map: tex['larva' + n], color: 0xa89aa8, transparent: true, alphaTest: 0.3, emissive: 0x3a3040, emissiveMap: tex['larva' + n] });
    });

    // corte do golpe (meia-lua de brasa)
    var corte = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: texCorte(), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    corte.visible = false;
    cena.add(corte);
    // fantasmas da esquiva (mesma textura da coruja)
    var fantasmas = [0, 1, 2, 3].map(function () {
      var fm = plano(CEL, CEL, new T.MeshBasicMaterial({ map: tCor, transparent: true, depthWrite: false, color: 0xff9a50, blending: T.AdditiveBlending, fog: false }), 0, CEL / 2 - 0.03);
      fm.visible = false; cena.add(fm); return fm;
    });
    // a Coisa
    var coisaG = montarCoisa(tex);
    coisaG.partes.forEach(function (p) { p.visible = false; cena.add(p); });

    // anel do piado
    var anel = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: texAnel(), transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0, fog: false }));
    anel.position.z = 0.5;
    cena.add(anel);

    // frente (z +4): silhuetas de tentáculos, segue a câmera na vertical
    var frenteMat = new T.MeshBasicMaterial({ map: tex.frente, transparent: true, depthWrite: false, fog: false, color: 0x8fa3a8, opacity: 0.6 });
    var frente = new T.Group();
    frente.position.z = 4;
    cena.add(frente);

    // partículas soltas (poeira, faíscas, gotas, penugem): um estoque fixo de sprites
    var fx = [];
    for (var i = 0; i < 64; i++) {
      var sp = new T.Sprite(new T.SpriteMaterial({ map: brilhos.branco, transparent: true, depthWrite: false, fog: false }));
      sp.visible = false; cena.add(sp);
      fx.push({ s: sp, vida: 0, ini: 1, x: 0, y: 0, vx: 0, vy: 0, g: 0, esc: 0.2, tipo: '' });
    }
    G = { corMat: corMat, animMats: animMats, fx: fx, tfx: {}, cena: cena, cam: cam, renderer: renderer, luz: luz, hemi: hemi, mats: mats, brilhos: brilhos, texFundo: tex.fundo,
      corMesh: corMesh, tCor: tCor, brasa: brasa, larvaMats: larvaMats, anel: anel,
      frente: frente, frenteMat: frenteMat, camX: 0, camY: 2.2, camZ: CAM_Z, tAnel: 9, grupo: null,
      luzCoisa: luzCoisa, corte: corte, fantasmas: fantasmas, rastro: [], coisa: coisaG.corpo, coisaMats: coisaG.mats, coisaPartes: coisaG.partes, gotas: coisaG.gotas, tGota: 0 };
  }

  /* ══════════════════════════════════════════════════════════════
     SALAS: grade, colisão e montagem
  ══════════════════════════════════════════════════════════════ */
  // códigos da grade: 0 vazio · 1 sólido · 2 plataforma · 3 espinho · 4 parede falsa · 5 membrana fechada
  function cel(cx, cy) {
    if (cx < 0 || cy < 0 || cx >= sala.W || cy >= sala.H) return 0;
    return sala.grade[(sala.H - 1 - cy) * sala.W + cx];
  }
  function bloqueia(v) { return v === 1 || v === 3 || v === 4 || v === 5; }
  function livre(x, y) {
    var c0 = Math.floor(x - MEIA_L + 0.001), c1 = Math.floor(x + MEIA_L - 0.001);
    var y0 = Math.floor(y + 0.001), y1 = Math.floor(y + ALT - 0.001);
    for (var cy = y0; cy <= y1; cy++) for (var cx = c0; cx <= c1; cx++) if (bloqueia(cel(cx, cy))) return false;
    return true;
  }
  // primeiro chão (sólido ou plataforma) abaixo do ponto: devolve a altura do topo
  function chaoAbaixo(x, y) {
    var cx = Math.floor(x);
    for (var cy = Math.floor(y); cy >= 0; cy--) { var v = cel(cx, cy); if (v === 1 || v === 2 || v === 3) return cy + 1; }
    return 0;
  }
  // coruja presa dentro de parede (depois de trocar de sala): procura o vão livre mais perto
  function desencalhar(c) {
    if (livre(c.x, c.y)) return;
    for (var d = 0.25; d < 4; d += 0.25) {
      if (livre(c.x, c.y + d)) { c.y += d; return; }
      if (livre(c.x, c.y - d)) { c.y -= d; return; }
      if (livre(c.x + d, c.y)) { c.x += d; return; }
      if (livre(c.x - d, c.y)) { c.x -= d; return; }
    }
  }

  // retângulos que cobrem as células com o código pedido (fusão gulosa)
  function retangulos(teste) {
    var W = sala.W, H = sala.H, usado = new Uint8Array(W * H), out = [];
    for (var r = 0; r < H; r++) for (var c = 0; c < W; c++) {
      var i = r * W + c;
      if (usado[i] || !teste(sala.grade[i])) continue;
      var c1 = c;
      while (c1 + 1 < W && !usado[r * W + c1 + 1] && teste(sala.grade[r * W + c1 + 1])) c1++;
      var r1 = r, ok = true;
      while (ok && r1 + 1 < H) {
        for (var k = c; k <= c1; k++) if (usado[(r1 + 1) * W + k] || !teste(sala.grade[(r1 + 1) * W + k])) { ok = false; break; }
        if (ok) r1++;
      }
      for (var rr = r; rr <= r1; rr++) for (var kk = c; kk <= c1; kk++) usado[rr * W + kk] = 1;
      out.push({ c0: c, r0: r, c1: c1, r1: r1 });
    }
    return out;
  }
  // geometria montada à mão: uma lista de quadriláteros vira um BufferGeometry
  function Malha() { this.p = []; this.n = []; this.u = []; }
  Malha.prototype.quad = function (a, b, c, d, n, ua, ub, uc, ud) {
    // a b c d em sentido anti-horário visto de quem olha a face
    var P = this.p, N = this.n, U = this.u;
    [a, b, c, a, c, d].forEach(function (v) { P.push(v[0], v[1], v[2]); N.push(n[0], n[1], n[2]); });
    [ua, ub, uc, ua, uc, ud].forEach(function (v) { U.push(v[0], v[1]); });
  };
  Malha.prototype.mesh = function (mat) {
    if (!this.p.length) return null;
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2));
    return new T.Mesh(g, mat);
  };
  // faixa horizontal (chão, teto, borda): de x0 a x1, entre yb e yt, textura repetindo a cada rep m
  function faixa(m, x0, x1, yb, yt, z, rep) {
    m.quad([x0, yb, z], [x1, yb, z], [x1, yt, z], [x0, yt, z], [0, 0, 1], [x0 / rep, 0], [x1 / rep, 0], [x1 / rep, 1], [x0 / rep, 1]);
  }

  // um desenho do atlas num retângulo (espelhado se esp): z é a profundidade
  function recorte(m, nome, i, x0, x1, yb, yt, z, esp) {
    var im = AST[nome], r = ATL[nome][i], u0 = r[0] / im.width, u1 = (r[0] + r[2]) / im.width, v1 = 1 - r[1] / im.height, v0 = 1 - (r[1] + r[3]) / im.height;
    if (esp) { var t = u0; u0 = u1; u1 = t; }
    m.quad([x0, yb, z], [x1, yb, z], [x1, yt, z], [x0, yt, z], [0, 0, 1], [u0, v0], [u1, v0], [u1, v1], [u0, v1]);
  }

  var PROF = 2.6;  // profundidade das paredes (para trás do plano do jogo)

  function montarSala(id) {
    if (G.grupo) {
      G.cena.remove(G.grupo);
      G.grupo.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
    }
    var S = SALAS[id], m = S.mapa, H = m.length, W = m[0].length, gr = new T.Group(), M = G.mats;
    G.grupo = gr; G.cena.add(gr);
    sala = { id: id, S: S, H: H, W: W, grade: new Uint8Array(W * H), larvas: [], fungos: [], vagas: [], casulos: [], ninho: null, pena: null,
      saidas: [], falsas: [], matFalsa: null, aberta: !!prog.paredes[id], inicio: null, caca: null, noNinho: false,
      olhos: [], dedos: [], membranas: [], memb: {}, chefe: null, grupoSala: gr, bichosV: [], vigiada: false };
    var cods = { '#': 1, '=': 2, '^': 3, 'P': 4 }, r, c, ch;
    for (r = 0; r < H; r++) for (c = 0; c < W; c++) {
      ch = m[r][c];
      var v = cods[ch] || 0;
      if (v === 4) { sala.falsas.push({ c: c, r: r }); if (sala.aberta) v = 0; }
      if (ch === 'M' || ch === 'X') {
        sala.membranas.push({ c: c, r: r, tipo: ch });
        // X: fechada até o chefe cair; M: aberta até a luta começar
        v = ch === 'X' && !(S.chefe && prog.chefes[S.chefe]) ? 5 : 0;
      }
      sala.grade[r * W + c] = v;
    }
    function yDe(rr) { return H - 1 - rr; }
    function chaoReal(v) { return v === 1 || v === 3; }
    var sorte = function (a, b) { var v = Math.sin(a * 12.9898 + b * 78.233 + id.length * 3.1) * 43758.5453; return v - Math.floor(v); };

    // ── paredes: frente (retângulos) + lados com profundidade
    var frenteM = new Malha(), ladoHM = new Malha(), ladoVM = new Malha(), Z = 0, Zt = -PROF, R = 4;
    retangulos(function (v) { return v === 1 || v === 3; }).forEach(function (q) {
      var x0 = q.c0, x1 = q.c1 + 1, y0 = yDe(q.r1), y1 = yDe(q.r0) + 1;
      frenteM.quad([x0, y0, Z], [x1, y0, Z], [x1, y1, Z], [x0, y1, Z], [0, 0, 1], [x0 / R, y0 / R], [x1 / R, y0 / R], [x1 / R, y1 / R], [x0 / R, y1 / R]);
    });
    function solidoRC(rr, cc) {
      if (cc < 0 || rr < 0 || cc >= W || rr >= H) return true;
      var v = sala.grade[rr * W + cc]; return v === 1 || v === 3;
    }
    for (r = 0; r < H; r++) for (c = 0; c < W; c++) {
      if (!solidoRC(r, c)) continue;
      var x0 = c, x1 = c + 1, y0 = yDe(r), y1 = y0 + 1, d = Zt / R, dp = -d;   // dp: profundidade em tiles (0 = fundo, dp = junto do plano)
      if (!solidoRC(r - 1, c)) ladoHM.quad([x0, y1, Z], [x1, y1, Z], [x1, y1, Zt], [x0, y1, Zt], [0, 1, 0], [x0 / R, dp], [x1 / R, dp], [x1 / R, 0], [x0 / R, 0]);
      if (!solidoRC(r + 1, c)) ladoHM.quad([x0, y0, Zt], [x1, y0, Zt], [x1, y0, Z], [x0, y0, Z], [0, -1, 0], [x0 / R, 0], [x1 / R, 0], [x1 / R, dp], [x0 / R, dp]);
      if (!solidoRC(r, c - 1)) ladoVM.quad([x0, y0, Zt], [x0, y0, Z], [x0, y1, Z], [x0, y1, Zt], [-1, 0, 0], [0, y0 / R], [dp, y0 / R], [dp, y1 / R], [0, y1 / R]);
      if (!solidoRC(r, c + 1)) ladoVM.quad([x1, y0, Z], [x1, y0, Zt], [x1, y1, Zt], [x1, y1, Z], [1, 0, 0], [dp, y0 / R], [0, y0 / R], [0, y1 / R], [dp, y1 / R]);
    }
    // ── faixas: chão (topo de sólido com vazio em cima), teto (fundo de sólido com vazio embaixo), bordas das plataformas
    var chaoM = new Malha(), tetoM = new Malha(), bordaM = new Malha(), espM = new Malha(), veiaM = new Malha(), pontaM = new Malha(), penM = new Malha(), creM = new Malha();
    function corridas(teste, faz) {
      for (var rr = 0; rr < H; rr++) {
        var ini = -1;
        for (var cc = 0; cc <= W; cc++) {
          var ok = cc < W && teste(rr, cc);
          if (ok && ini < 0) ini = cc;
          if (!ok && ini >= 0) { faz(rr, ini, cc); ini = -1; }
        }
      }
    }
    var hC = 0.85, hT = 0.72, hB = 0.6;
    corridas(function (rr, cc) { return sala.grade[rr * W + cc] === 1 && rr > 0 && !chaoReal(sala.grade[(rr - 1) * W + cc]); },
      function (rr, a, b) { var top = yDe(rr) + 1, yt = top + 0.12 * hC; faixa(chaoM, a - 0.05, b + 0.05, yt - hC, yt, 0.03, 4); });
    // paredes verticais: um revestimento de carne/veia em toda borda de sólido que dá para o vazio (acaba com o corte reto)
    function pele(lado) {
      var larg = 0.8, rp = 2.0;   // rp: a textura repete na vertical a cada rp unidades (ela é contínua)
      for (var cc = 1; cc < W - 1; cc++) {
        var ini = -1;
        for (var rr = 0; rr <= H; rr++) {
          var ok = rr < H && sala.grade[rr * W + cc] === 1 && sala.grade[rr * W + cc + lado] === 0;
          if (ok && ini < 0) ini = rr;
          if (!ok && ini >= 0) {
            var yb = yDe(rr - 1) - 0.1, yt = yDe(ini) + 1.1, e = lado < 0 ? cc : cc + 1, xo = e + lado * 0.35, xi = xo - lado * larg, z = 0.035;
            // a borda irregular da imagem fica do lado do vazio (direita); do outro lado, espelhada
            if (lado < 0) veiaM.quad([xo, yb, z], [xi, yb, z], [xi, yt, z], [xo, yt, z], [0, 0, 1], [1, yb / rp], [0, yb / rp], [0, yt / rp], [1, yt / rp]);
            else veiaM.quad([xi, yb, z], [xo, yb, z], [xo, yt, z], [xi, yt, z], [0, 0, 1], [0, yb / rp], [1, yb / rp], [1, yt / rp], [0, yt / rp]);
            ini = -1;
          }
        }
      }
    }
    pele(-1); pele(1);
    corridas(function (rr, cc) { return chaoReal(sala.grade[rr * W + cc]) && rr < H - 1 && !chaoReal(sala.grade[(rr + 1) * W + cc]); },
      function (rr, a, b) { var bot = yDe(rr), yt = bot + 0.7 * hT; faixa(tetoM, a - 0.05, b + 0.05, yt - hT, yt, 0.02, 5); });
    corridas(function (rr, cc) { return sala.grade[rr * W + cc] === 2; },
      function (rr, a, b) {
        var top = yDe(rr) + 1, yt = top + 0.13 * hB;
        faixa(bordaM, a - 0.15, b + 0.15, yt - hB, yt, 0.05, 3);   // o fim da faixa fica escondido debaixo do corpo da ponta
        // pontas orgânicas (desenhadas com a ponta para a direita; a esquerda é o espelho)
        [0, 1].forEach(function (lado) {
          var i = [0, 3, 0, 3][Math.floor(sorte(lado ? b : a, rr) * 4)], r = ATL.pontas[i], wc = 1.0, hc = wc * r[3] / r[2], yTop = yt + 0.02 + 0.11 * hc;
          if (lado) recorte(pontaM, 'pontas', i, b - 0.5, b - 0.5 + wc, yTop - hc, yTop, 0.055, false);
          else recorte(pontaM, 'pontas', i, a + 0.5 - wc, a + 0.5, yTop - hc, yTop, 0.055, true);
        });
      });
    corridas(function (rr, cc) { return sala.grade[rr * W + cc] === 3; },
      function (rr, a, b) { var top = yDe(rr) + 1; faixa(espM, a, b, top - 0.3, top + 0.55, 0.06, 1); });
    // pendurados do teto e crescimentos do chão: poucos, sempre nos mesmos lugares (sorteio com semente), atrás das faixas
    corridas(function (rr, cc) { return chaoReal(sala.grade[rr * W + cc]) && rr < H - 3 && !chaoReal(sala.grade[(rr + 1) * W + cc]); },
      function (rr, a, b) {
        for (var cc = a; cc < b; cc++) {
          if (sala.grade[(rr + 1) * W + cc] !== 0 || sala.grade[(rr + 2) * W + cc] !== 0 || sorte(cc * 1.7, rr + 3) > 0.2) continue;
          var i = Math.floor(sorte(cc, rr * 3) * 9), r = ATL.pen[i], hp = Math.min(0.9 + sorte(cc + 2, rr) * 0.8, 1.7), wp = Math.min(hp * r[2] / r[3], 1.6), yTop = yDe(rr) + 0.15;
          hp = wp * r[3] / r[2];
          var xc = cc + 0.5 + (sorte(cc, rr + 7) - 0.5) * 0.4;
          recorte(penM, 'pen', i, xc - wp / 2, xc + wp / 2, yTop - hp, yTop, 0.015, sorte(cc + 5, rr) > 0.5);
        }
      });
    for (r = 2; r < H; r++) for (c = 2; c < W - 2; c++) {
      if (sala.grade[r * W + c] !== 1 || sala.grade[(r - 1) * W + c] !== 0 || sala.grade[(r - 2) * W + c] !== 0 || m[r - 1][c] !== '.' || sorte(c * 5.3, r) > 0.17) continue;
      var ic = Math.floor(sorte(c, r * 2) * 9), rc = ATL.cre[ic], wg = 0.8 + sorte(c + 4, r) * 0.9, hg = wg * rc[3] / rc[2];
      if (hg > 1.4) { hg = 1.4; wg = hg * rc[2] / rc[3]; }
      var xg = c + 0.5 + (sorte(c, r + 3) - 0.5) * 0.4, yg = yDe(r) + 1 - 0.02;
      recorte(creM, 'cre', ic, xg - wg / 2, xg + wg / 2, yg, yg + hg, 0.025, sorte(c + 8, r) > 0.5);
    }
    [[frenteM, M.parede], [ladoHM, M.ladoH], [ladoVM, M.ladoV], [chaoM, M.chao], [tetoM, M.teto], [bordaM, M.borda], [espM, M.espinho],
      [veiaM, M.veia], [pontaM, M.pontas], [penM, M.pen], [creM, M.cre]].forEach(function (p) {
      var me = p[0].mesh(p[1]); if (me) { if (p[1] === M.pen || p[1] === M.cre) me.renderOrder = -1; gr.add(me); }   // pendurados e crescimentos desenham antes das faixas que os cobrem
    });
    // ── enfeites: espalhados pelo chão (e alguns ovos pendurados no teto),
    // sempre no mesmo lugar (sorteio com semente pela posição)
    var ENF = ENFEITES[id] || [];
    if (ENF.length) {
      var prox = 3;
      for (r = 1; r < H; r++) for (c = 3; c < W - 3; c++) {
        if (sala.grade[r * W + c] !== 1 || sala.grade[(r - 1) * W + c] !== 0 || m[r - 1][c] !== '.') continue;
        if (--prox > 0) continue;
        prox = 5 + Math.floor(sorte(c, r) * 6);
        var nomeE = ENF[Math.floor(sorte(r, c) * ENF.length)], imE = AST['enf-' + nomeE], hE = 0.9 + sorte(c + 1, r) * 0.7;
        if (nomeE === 'costela') hE *= 1.6;
        var eM = plano(hE * imE.width / imE.height, hE, M['enf-' + nomeE], 0, hE / 2 - 0.06);
        eM.position.set(c + 0.5 + (sorte(c, r + 2) - 0.5) * 0.6, yDe(r) + 1, -0.35 - sorte(c + 3, r) * 0.9);
        if (sorte(c + 5, r) > 0.5) eM.scale.x = -1;
        gr.add(eM);
      }
      if (ENF.indexOf('ovos') >= 0 || id === 'casulo' || id === 'poco') {
        for (r = 1; r < H - 3; r++) for (c = 3; c < W - 3; c += 1) {
          if (!chaoReal(sala.grade[r * W + c]) || sala.grade[(r + 1) * W + c] !== 0 || sala.grade[(r + 2) * W + c] !== 0) continue;
          if (sorte(c * 3, r) > 0.12) continue;
          var hO = 1.1 + sorte(c, r * 5) * 0.6, oM = plano(hO * AST['enf-ovos'].width / AST['enf-ovos'].height, hO, M['enf-ovos'], 0, -hO / 2 + 0.1);
          oM.position.set(c + 0.5, yDe(r), -0.6 - sorte(c, r + 9) * 0.8);
          gr.add(oM);
          sala.balanca = sala.balanca || []; sala.balanca.push({ m: oM, f: sorte(r, c) * 6 });
        }
      }
    }
    // ── parede falsa: só a frente, um material próprio para sumir
    if (sala.falsas.length) {
      sala.matFalsa = M.parede.clone();
      sala.matFalsa.transparent = true; sala.matFalsa.color = new T.Color(0xb6bcb6);
      sala.matFalsa.opacity = sala.aberta ? 0 : 1;
      var fm = new Malha();
      sala.falsas.forEach(function (f) {
        var x0 = f.c, x1 = f.c + 1, y0 = yDe(f.r), y1 = y0 + 1;
        fm.quad([x0, y0, 0.01], [x1, y0, 0.01], [x1, y1, 0.01], [x0, y1, 0.01], [0, 0, 1], [x0 / R, y0 / R], [x1 / R, y0 / R], [x1 / R, y1 / R], [x0 / R, y1 / R]);
      });
      sala.meshFalsa = fm.mesh(sala.matFalsa);
      sala.meshFalsa.visible = !sala.aberta;
      gr.add(sala.meshFalsa);
    }

    // ── membranas (M e X): uma malha por tipo, que some/aparece
    ['M', 'X'].forEach(function (tipo) {
      var cels = sala.membranas.filter(function (q) { return q.tipo === tipo; });
      if (!cels.length) return;
      var mm = new Malha();
      cels.forEach(function (q) {
        var x0 = q.c - 0.1, x1 = q.c + 1.1, y0 = yDe(q.r), y1 = y0 + 1;
        mm.quad([x0, y0, 0.02], [x1, y0, 0.02], [x1, y1, 0.02], [x0, y1, 0.02], [0, 0, 1], [0, y0], [1, y0], [1, y1], [0, y1]);
      });
      var fechada = sala.grade[cels[0].r * W + cels[0].c] === 5, mat = M.membrana.clone();
      mat.opacity = fechada ? 0.95 : 0;
      var me = mm.mesh(mat); me.visible = fechada; gr.add(me);
      sala.memb[tipo] = { fechada: fechada, mat: mat, mesh: me };
    });

    // ── fundo (z −12) e meio (z −4): painéis cobrindo a sala com folga
    // fundo próprio da sala (imagem do Gemini, carrega na primeira visita);
    // painéis espelhados em volta do do meio para cobrir a paralaxe
    var fundoMat = fundoDaSala(id), fH = 22, fW = fH * 16 / 9, i, j, k = 0;
    var x0f = W / 2 - fW / 2 - Math.ceil((W / 2 + 14) / fW) * fW;
    for (j = -1; (j - 0.5) * fH < H + 10; j++) for (i = 0; x0f + i * fW < W + 16; i++) {
      var f = plano(fW, fH, fundoMat);
      f.position.set(x0f + fW / 2 + i * fW, H / 2 + j * fH, -12);
      var di = Math.round((x0f + fW / 2 + i * fW - W / 2) / fW);
      if (di % 2) f.scale.x = -1;
      if (j % 2) f.scale.y = -1;
      gr.add(f);
    }
    var mH = 9.5, mW = mH * AST.meio.width / AST.meio.height;
    sala.meios = [];
    for (j = 0; j * mH * 0.8 < H + 4; j++) for (i = 0; i * mW * 0.82 < W + 12; i++) {
      var me = plano(mW, mH, M.meio);
      me.position.set(-5 + i * mW * 0.82, 2.4 + j * mH * 0.8 + (i % 2 ? 0.7 : -0.2), -4);
      if ((i + j + k) % 2) me.scale.x = -1;
      me.renderOrder = -1;
      gr.add(me);
      sala.meios.push({ m: me, x: me.position.x, y: me.position.y, sx: me.scale.x, f: Math.random() * 6 });
    }

    // esporos flutuando (pontos aditivos, cor do clima da sala)
    var NE = Math.round(clamp(W * H / 8, 40, 140)), pe = new Float32Array(NE * 3), ve = [];
    for (i = 0; i < NE; i++) {
      pe[i * 3] = Math.random() * W; pe[i * 3 + 1] = Math.random() * H; pe[i * 3 + 2] = -2.5 + Math.random() * 4;
      ve.push({ vy: 0.08 + Math.random() * 0.25, f: Math.random() * 6, a: 0.15 + Math.random() * 0.35 });
    }
    var ge = new T.BufferGeometry(); ge.setAttribute('position', new T.Float32BufferAttribute(pe, 3));
    var esp = new T.Points(ge, new T.PointsMaterial({ map: G.brilhos.branco, color: (ATMOS[id] || ATMOS.casulo).esporo, size: 0.16, sizeAttenuation: true,
      transparent: true, opacity: 0.75, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    gr.add(esp);
    sala.esporos = { p: esp, v: ve, n: NE };
    // de onde pingam as gotas: bordas de teto com vão embaixo
    sala.pingos = [];
    for (r = 1; r < H - 2; r++) for (c = 1; c < W - 1; c++) {
      if (chaoReal(sala.grade[r * W + c]) && sala.grade[(r + 1) * W + c] === 0 && sala.grade[(r + 2) * W + c] === 0) sala.pingos.push({ x: c + 0.5, y: yDe(r) });
    }

    // ── coisas da sala (pelos caracteres do mapa)
    for (r = 0; r < H; r++) for (c = 0; c < W; c++) {
      ch = m[r][c];
      var ex = c + 0.5, ey = yDe(r), uid = id + ':' + c + ':' + r, chao;
      if (ch === 'o') sala.inicio = { x: ex, y: chaoAbaixo(ex, ey + 0.5) };
      else if (ch === 'F') {
        chao = chaoAbaixo(ex, ey + 0.5);
        var fu = plano(0.9, 0.9, M.fungo, 0, 0.42); fu.position.set(ex, chao - 0.06, 0.05); gr.add(fu);
        var gl = brilho(G.brilhos.verde, 2.4, 0.55); gl.position.set(ex, chao + 0.45, 0.1); gr.add(gl);
        sala.fungos.push({ x: ex, y: chao, brilho: gl });
      } else if (ch === 'V') {
        if (prog.vagas[uid]) continue;
        var vs = brilho(G.brilhos.amarelo, 0.7, 1); vs.position.set(ex, ey + 0.5, 0.2); gr.add(vs);
        sala.vagas.push({ x: ex, y: ey + 0.5, s: vs, id: uid });
      } else if (ch === 'N') {
        chao = chaoAbaixo(ex, ey + 0.5);
        var nw = 2.0, nh = nw * AST.ninho.height / AST.ninho.width;
        var ni = plano(nw, nh, M.ninho, 0, nh / 2 - 0.12); ni.position.set(ex, chao, 0.1); gr.add(ni);
        var ng = brilho(G.brilhos.quente, 3.2, 0.5); ng.position.set(ex, chao + 0.5, 0.2); gr.add(ng);
        sala.ninho = { x: ex, y: chao, brilho: ng };
      } else if (ch === 'C' || ch === 'c') {
        chao = chaoAbaixo(ex, ey + 0.5);
        var enf = ch === 'c', aberto = enf || !!prog.casulos[uid];
        var img = aberto ? AST.casulovazio : AST.casulo, ch2 = enf ? 1.3 : 1.7, cw = ch2 * img.width / img.height;
        var mat = enf ? M.enfeite : (aberto ? M.vazio : M.casulo.clone());
        var cm = plano(cw, ch2, mat, 0, ch2 / 2 - 0.08); cm.position.set(ex, chao, enf ? -0.7 : 0.12); gr.add(cm);
        if (!enf) sala.casulos.push({ x: ex, y: chao, id: uid, vida: 3, aberto: aberto, mesh: cm, flash: 0, treme: 0 });
      } else if (ch === 'E') {
        if (prog.hab.planar) continue;
        var pw = 0.7, ph = pw * AST.pena.height / AST.pena.width;
        var pe = plano(pw, ph, M.pena); pe.position.set(ex, ey + 0.8, 0.25); gr.add(pe);
        var pg = brilho(G.brilhos.quente, 2.2, 0.7); pg.position.set(ex, ey + 0.8, 0.2); gr.add(pg);
        sala.pena = { x: ex, y: ey + 0.8, mesh: pe, brilho: pg };
      } else if (ch === 'O') {
        // olho de parede: desenho em 4 quadros (cada olho com os seus materiais, para o flash) + brilho vermelho da mira
        var om = M.olho.map(function (m) { return m.clone(); });
        var oM = plano(1.7, 1.06, om[0]); oM.position.set(ex, ey + 0.5, -0.3); gr.add(oM);
        var oG = brilho(G.brilhos.vermelho, 3, 0); oG.position.set(ex, ey + 0.5, -0.32); gr.add(oG);
        sala.olhos.push({ x: ex, y: ey + 0.5, mira: 0, aberto: 1, fecha: 0, flash: 0, px: 0, py: 0, grito: 0, mesh: oM, mats: om, f: 0, glow: oG });
      } else if (ch === 'D') {
        chao = chaoAbaixo(ex, ey + 0.5);
        var dM = plano(1.4, 1.6, M.dedo[0], 0, 0.8); dM.position.set(ex, chao - 0.2, 0.08); dM.visible = false; gr.add(dM);
        sala.dedos.push({ x: ex, y: chao, h: 0, off: -ex * 0.16, mesh: dM, f: 0, avisou: false });
      } else if (ch === 'L') {
        chao = chaoAbaixo(ex, ey + 0.5);
        // patrulha: até a parede ou até acabar o chão
        var cy = chao - 1, a = c, b = c;
        while (a > 0 && !bloqueia(cel(a - 1, chao)) && cel(a - 1, cy) !== 0) a--;
        while (b < W - 1 && !bloqueia(cel(b + 1, chao)) && cel(b + 1, cy) !== 0) b++;
        var lW = 1.9, lH = lW * AST.larva1.height / AST.larva1.width;
        var lm = plano(lW, lH, G.larvaMats[0], 0, lH / 2 - 0.05); lm.position.set(ex, chao, 0.15); gr.add(lm);
        var isca = brilho(G.brilhos.amarelo, 0.9, 1); isca.material.color = new T.Color(0xd8ffb0); gr.add(isca);
        sala.larvas.push({ x: ex, y: chao, min: a + 0.75, max: b + 0.25, lado: -1, vx: 0, est: 'patrulha', t: 0, vida: 4, tPasso: Math.random() * 3,
          alerta: 0, recarga: 0, flash: 0, mesh: lm, isca: isca, mat: null });
      }
    }
    // ── aberturas: luz fria (a saída final é mais forte)
    [['e', 0], ['d', W - 1]].forEach(function (lado) {
      var ini = -1;
      for (var rr = 0; rr <= H; rr++) {
        var ab = rr < H && m[rr][lado[1]] !== '#' && m[rr][lado[1]] !== 'P';
        if (ab && ini < 0) ini = rr;
        if (!ab && ini >= 0) {
          var yb = yDe(rr - 1), yt = yDe(ini) + 1, fimJogo = lado[0] === 'd' && S.saidas.d0 && S.saidas.d0[0] === 'fim';
          var s = brilho(G.brilhos.frio, 1, fimJogo ? 0.85 : 0.35);
          s.scale.set(fimJogo ? 3 : 2, (yt - yb) + (fimJogo ? 4 : 2), 1);
          s.position.set(lado[0] === 'e' ? 0.2 : W - 0.2, (yb + yt) / 2, -0.4);
          gr.add(s); sala.saidas.push({ s: s, fim: fimJogo });
          ini = -1;
        }
      }
    });
    // ── a fuga: ponto de volta um pouco antes do gatilho
    if (S.caca) {
      var gx = S.caca.gatilho - 1.5, gy = H - 1;
      while (gy > 0 && bloqueia(cel(Math.floor(gx), gy))) gy--;   // desce pelo teto até o vão
      sala.caca = { gatilho: S.caca.gatilho, cpX: gx, cpY: chaoAbaixo(gx, gy) };
    }

    // ── chefe (ainda vivo)
    if (S.chefe && !prog.chefes[S.chefe]) {
      var ch0 = chaoAbaixo(5.5, 3.5);   // o chão da arena (fora das plataformas)
      sala.chefe = { ativo: false, vida: CH_VIDA, est: 'dorme', t: 0, bx: W + 9, by: ch0 + 3, rot: 0, flip: -1, esc: CH_ESC, alpha: 1,
        clipe: 'espera', q: 0, tq: 0, ti: 0, flash: 0, chao: ch0, tipX0: W - 10, ultimo: '', penultimo: '', fase2: false, duplo: false, impacto: 0, alvoX: W / 2 };
      sala.chefe.aviso = brilho(G.brilhos.vermelho, 1, 0); sala.chefe.aviso.position.set(W / 2, ch0 + 0.3, 0.3); gr.add(sala.chefe.aviso);
    }
    colocarBichos();

    // ── frente (z +4): refeita na largura desta sala
    while (G.frente.children.length) { var fc = G.frente.children.pop(); fc.geometry.dispose(); }
    var frH = 4.8, frW = frH * AST.frente.width / AST.frente.height;
    for (i = 0; i < Math.ceil((W + 10) / (frW * 0.98)) + 1; i++) {
      var fr = plano(frW, frH, G.frenteMat);
      fr.position.set(-4 + i * frW * 0.98, 0, 0);
      if (i % 2) fr.scale.x = -1;
      fr.renderOrder = 10;
      G.frente.add(fr);
    }
  }
  // ── partículas soltas
  function soltarFx(tipo, x, y, vx, vy, vida, esc, cor) {
    var p = null;
    for (var i = 0; i < G.fx.length; i++) if (G.fx[i].vida <= 0) { p = G.fx[i]; break; }
    if (!p) return;
    p.tipo = tipo; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.vida = p.ini = vida; p.esc = esc;
    p.g = tipo === 'gota' ? -9 : tipo === 'poeira' ? 0.6 : tipo === 'faisca' ? -2 : 0;
    var m = p.s.material;
    // gota, respingo e poça vêm do atlas de sangue; o resto é o brilho comum
    p.im = tipo === 'gota' ? 2 : tipo === 'splash' ? 4 + (Math.random() < 0.5 ? 0 : 1) : tipo === 'poca' ? [6, 6, 7, 11][Math.floor(Math.random() * 4)] : -1;
    p.asp = p.im >= 0 ? FXR[p.im][3] / FXR[p.im][2] : 1;
    m.map = p.im >= 0 ? texFx(p.im) : G.brilhos.branco;
    m.blending = tipo === 'faisca' || tipo === 'olhinho' ? T.AdditiveBlending : T.NormalBlending;
    m.color.setHex(cor || 0xffffff);
    p.s.visible = true;
  }
  function poeira(x, y, n) {
    var cor = (ATMOS[sala.id] || ATMOS.casulo).ceu;
    for (var i = 0; i < n; i++) soltarFx('poeira', x + (Math.random() - 0.5) * 0.5, y + 0.05, (Math.random() - 0.5) * 1.6, 0.3 + Math.random() * 0.6, 0.55 + Math.random() * 0.3, 0.22 + Math.random() * 0.18, cor);
  }
  // tudo que se mexe sozinho no cenário: esporos, painéis do meio, paredes respirando, gotas
  function vidaDoCenario(dt, t) {
    if (!sala) return;
    var e = sala.esporos;
    if (e) {
      var a = e.p.geometry.attributes.position, arr = a.array;
      for (var i = 0; i < e.n; i++) {
        var v = e.v[i];
        arr[i * 3] += Math.sin(t * 0.7 + v.f) * 0.004 + 0.002;
        arr[i * 3 + 1] += v.vy * dt;
        if (arr[i * 3 + 1] > sala.H + 1) { arr[i * 3 + 1] = -1; arr[i * 3] = Math.random() * sala.W; }
        if (arr[i * 3] > sala.W + 1) arr[i * 3] = -1;
      }
      a.needsUpdate = true;
      e.p.material.opacity = 0.55 + Math.sin(t * 1.3) * 0.2;
    }
    sala.meios.forEach(function (q) {
      q.m.position.x = q.x + Math.sin(t * 0.25 + q.f) * 0.25;
      q.m.position.y = q.y + Math.sin(t * 0.33 + q.f * 1.7) * 0.12;
      q.m.scale.y = 1 + Math.sin(t * 0.5 + q.f) * 0.025;
    });
    if (sala.balanca) sala.balanca.forEach(function (q) { q.m.rotation.z = Math.sin(t * 0.8 + q.f) * 0.06; });
    var pulso = 1 + Math.sin(t * 0.9) * 0.18 + Math.sin(t * 2.3) * 0.05;
    G.mats.parede.emissiveIntensity = pulso; G.mats.ladoH.emissiveIntensity = pulso; G.mats.ladoV.emissiveIntensity = pulso;
    G.mats.chao.emissiveIntensity = 1 + Math.sin(t * 0.9 + 1) * 0.12;
    // gotas caindo das bordas do teto perto da câmera
    sala.tPingo = (sala.tPingo || 0) - dt;
    if (sala.tPingo <= 0 && sala.pingos.length) {
      sala.tPingo = 0.12 + Math.random() * 0.3;
      var perto = sala.pingos.filter(function (q) { return Math.abs(q.x - G.camX) < 9 && Math.abs(q.y - G.camY) < 6; });
      if (perto.length) { var q = perto[Math.floor(Math.random() * perto.length)]; soltarFx('gota', q.x + (Math.random() - 0.5) * 0.8, q.y, 0, 0, 1.6, 0.17, 0xe8d8d8); }
    }
    G.fx.forEach(function (p) {
      if (p.vida <= 0) return;
      p.vida -= dt; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.tipo === 'gota' && sala && bloqueia(cel(Math.floor(p.x), Math.floor(p.y)))) {
        // bateu no chão: respinga, às vezes deixa uma poça que some devagar, e faz barulho
        p.vida = 0;
        var yf = Math.floor(p.y) + 1;
        soltarFx('splash', p.x, yf - 0.03, 0, 0, 0.3, 0.45 + Math.random() * 0.2, 0xffffff);
        if (Math.random() < 0.3) soltarFx('poca', p.x, yf - 0.03, 0, 0, 5 + Math.random() * 3, 0.6 + Math.random() * 0.5, 0xffffff);
        som.gota(p.x, p.y);
      }
      var k2 = Math.max(0, p.vida / p.ini);
      p.s.visible = p.vida > 0;
      var es = p.tipo === 'poeira' ? p.esc * (1.6 - k2 * 0.6) : p.tipo === 'splash' ? p.esc * (0.7 + (1 - k2) * 0.5) : p.esc;
      p.s.scale.set(es, p.tipo === 'gota' ? es * 2 : es * p.asp, 1);
      // respingo e poça apoiam a base no chão (o sprite é centrado)
      var apoio = p.tipo === 'splash' || p.tipo === 'poca' ? p.s.scale.y / 2 : 0;
      p.s.position.set(p.x, p.y + apoio, p.tipo === 'poeira' ? 0.35 : p.tipo === 'olhinho' ? -1.5 : p.tipo === 'poca' ? 0.04 : 0.5);
      p.s.material.opacity = p.tipo === 'poeira' ? k2 * 0.35 : p.tipo === 'olhinho' ? Math.sin(k2 * Math.PI) * (k2 > 0.4 && k2 < 0.45 ? 0 : 0.9)
        : p.tipo === 'poca' ? 0.9 * Math.min(1, k2 * 1.2, (p.ini - p.vida) * 8) : Math.min(1, k2 * 2);
    });
  }
  // fundo de cada sala: material próprio, a imagem chega depois (até lá, o fundo comum tingido)
  function fundoDaSala(id) {
    G.fundos = G.fundos || {};
    if (G.fundos[id]) return G.fundos[id];
    var at = ATMOS[id] || ATMOS.casulo, mat = new T.MeshBasicMaterial({ map: G.texFundo, color: at.tinta });
    G.fundos[id] = mat;
    var im = new Image();
    im.onload = function () { mat.map = textura(im); mat.color = new T.Color(0xc8ccd0); mat.needsUpdate = true; };
    im.src = A + 'fundo-' + (at.fundo || id) + '-v1.webp';   // salas sem fundo próprio usam o de outra
    return mat;
  }
  function brilho(tx, esc, op) {
    var s = new T.Sprite(new T.SpriteMaterial({ map: tx, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: op, fog: false }));
    s.scale.set(esc, esc, 1);
    return s;
  }

  // entra numa sala: monta, posiciona a coruja e acerta câmera e ponto de volta
  function entrarSala(id, x, y) {
    montarSala(id);
    var c = cor;
    if (x === null || x === undefined) { var ini = sala.inicio || { x: 4, y: 2 }; x = ini.x; y = ini.y; }
    c.x = x; c.y = y; desencalhar(c);
    c.sx = c.x; c.sy = c.y; c.cpX = c.x; c.cpY = c.y;
    coisa.acordou = false; coisa.avisou = false; coisa.ativa = false; coisa.est = 'espera';
    G.coisaPartes.forEach(function (p) { p.visible = false; });
    G.coisa.rotation.z = 0; G.coisa.scale.set(1, 1, 1); G.luzCoisa.intensity = 0;
    if (el.chefe) el.chefe.style.display = 'none';
    G.gotas.forEach(function (g) { g.vida = 0; g.s.visible = false; });
    som.ronco(0); som.caixa(id === 'ninho');
    var nova = !prog.visitadas[id];
    prog.visitadas[id] = true;
    prog.salaAtual = id;
    if (nova) { progGravar(); nomeSala(SALAS[id].nome); }
    // clima da sala: névoa, céu e chão da luz ambiente
    var at = ATMOS[id] || ATMOS.casulo;
    G.cena.fog.color.setHex(at.nevoa);
    G.cena.background.setHex(at.nevoa).multiplyScalar(0.45);
    G.hemi.color.setHex(at.ceu); G.hemi.groundColor.setHex(at.chao);
    // a camada do meio fica translúcida e tingida: quem dá a cara da sala é o fundo próprio
    G.mats.meio.color.setHex(at.tinta); G.mats.meio.opacity = 0.5;
    G.fx.forEach(function (p) { p.vida = 0; p.s.visible = false; });
    mirarCamera(true);
  }
  function nomeSala(txt) {
    el.salaNome.textContent = txt;
    el.salaNome.classList.remove('ab-mostra'); void el.salaNome.offsetWidth; el.salaNome.classList.add('ab-mostra');
  }
  function piscarFade() {
    var f = el.fade.style;
    f.transition = 'none'; f.opacity = '1'; void el.fade.offsetWidth;
    f.transition = 'opacity .35s ease-out'; f.opacity = '0';
  }

  // passou da borda da sala: acha a vizinha pelo mapa global e entra nela
  function trocarSala(lado) {
    var c = cor, S = sala.S, gx = S.mx + c.x, gy = S.my + (sala.H - c.y);  // gy conta de cima para baixo
    var alvo = null, lx = 0, ly = 0;
    Object.keys(S.saidas).forEach(function (k) {
      var id = S.saidas[k][0];
      if (alvo || k[0] !== lado) return;
      if (id === 'fim') { alvo = 'fim'; return; }
      var R = SALAS[id], RH = R.mapa.length, RW = R.mapa[0].length;
      var x = gx - R.mx, y = RH - (gy - R.my);
      if (x > -1.5 && x < RW + 1.5 && y > -1.5 && y < RH + 1.5) { alvo = id; lx = x; ly = y; }
    });
    if (!alvo) {   // não tem sala ali: volta para dentro
      c.x = clamp(c.x, MEIA_L, sala.W - MEIA_L); c.y = clamp(c.y, 0, sala.H - ALT); c.vx = 0;
      return;
    }
    if (alvo === 'fim') { fim(); return; }
    var RW2 = SALAS[alvo].mapa[0].length, RH2 = SALAS[alvo].mapa.length;
    if (lado === 'd') lx = 0.45;
    else if (lado === 'e') lx = RW2 - 0.45;
    else if (lado === 'c') { ly = 0.05; c.vy = Math.max(c.vy, 12.5); }   // subindo pelo buraco: um empurrão para alcançar a borda
    else ly = RH2 - ALT - 0.2;
    entrarSala(alvo, lx, ly);
    c.chao = false;
    jogo.trava = 0.12;
    piscarFade();
  }

  /* ══════════════════════════════════════════════════════════════
     JOGO
  ══════════════════════════════════════════════════════════════ */
  function comecar(novo) {
    prog = novo ? null : progLer();
    if (!prog) { prog = progNovo(); try { localStorage.removeItem(SALVO); } catch (e) {} }
    novoJogo();
    soltarTudo();
    estado = 'jogando';
    el.titulo.style.display = 'none'; el.fim.style.display = 'none'; el.mapa.style.display = 'none';
    el.toque.style.display = ''; el.hud.style.display = '';
    entrarSala(prog.sala, prog.x, prog.y);
    som.liga();
    if (novo) toast('Você acordou dentro de um casulo. Ache a saída.', 3.2);
    else toast('De volta ao Ninho.');
    piscarFade();
  }

  function toast(txt, dur) { el.toast.textContent = txt; el.toast.classList.add('ab-mostra'); jogo.toast = dur || 2.6; }
  function tremer(f) { jogo.shake = Math.max(jogo.shake, f); }
  function contar(o) { return Object.keys(o).length; }
  var TOTAL = { casulos: 0, vagas: 0 };
  Object.keys(SALAS).forEach(function (k) {
    SALAS[k].mapa.forEach(function (l) { TOTAL.casulos += (l.match(/C/g) || []).length; TOTAL.vagas += (l.match(/V/g) || []).length; });
  });

  // em pé em cima de chão ou plataforma?
  function noChao(c) {
    var cy = Math.floor(c.y - 0.01);
    if (Math.abs(c.y - (cy + 1)) > 0.02) return 0;
    var c0 = Math.floor(c.x - MEIA_L + 0.001), c1 = Math.floor(c.x + MEIA_L - 0.001), achou = 0;
    for (var cx = c0; cx <= c1; cx++) {
      var v = cel(cx, cy);
      if (bloqueia(v)) return v;
      if (v === 2 && c.descer <= 0) achou = 2;
    }
    return achou;
  }
  function moverX(c, dx) {
    var nx = c.x + dx, y0 = Math.floor(c.y + 0.02), y1 = Math.floor(c.y + ALT - 0.02), cy, col;
    if (dx > 0) {
      col = Math.floor(nx + MEIA_L);
      for (cy = y0; cy <= y1; cy++) if (bloqueia(cel(col, cy))) { nx = col - MEIA_L - 0.001; c.vx = 0; break; }
    } else if (dx < 0) {
      col = Math.floor(nx - MEIA_L);
      for (cy = y0; cy <= y1; cy++) if (bloqueia(cel(col, cy))) { nx = col + 1 + MEIA_L + 0.001; c.vx = 0; break; }
    }
    c.x = nx;
  }
  // devolve o código do que ela pisou (0 = nada)
  function moverY(c, dy) {
    var ny = c.y + dy, c0 = Math.floor(c.x - MEIA_L + 0.001), c1 = Math.floor(c.x + MEIA_L - 0.001), cx, v, cy, pisou = 0;
    if (dy < 0) {
      cy = Math.floor(ny);
      for (cx = c0; cx <= c1; cx++) {
        v = cel(cx, cy);
        if (bloqueia(v)) { pisou = v === 3 ? 3 : (pisou || v); }
        else if (v === 2 && c.descer <= 0 && c.y >= cy + 1 - 0.001 && !pisou) pisou = 2;
      }
      if (pisou) { c.y = cy + 1; return pisou; }
    } else if (dy > 0) {
      cy = Math.floor(ny + ALT);
      for (cx = c0; cx <= c1; cx++) if (bloqueia(cel(cx, cy))) { ny = cy - ALT - 0.001; c.vy = 0; break; }
    }
    c.y = ny;
    return 0;
  }

  function atualizar(dt) {
    jogo.t += dt;
    var c = cor;
    // agarrada pela mão: só a Coisa se mexe até a fuga recomeçar
    if (coisa.est === 'pegou') { atualizarCoisa(dt); return; }
    if (jogo.trava > 0) jogo.trava -= dt;
    // ── entrada horizontal
    // joystick: analógico; teclado: esq/dir valem 1 inteiro
    var eixo = ent.eixoX || ((ent.dir ? 1 : 0) - (ent.esq ? 1 : 0));
    if (c.tDano > 0) eixo = 0;
    if (eixo && c.tEsq <= 0) c.lado = eixo > 0 ? 1 : -1;
    var alvo = eixo * (c.chao ? VEL : (c.planando ? VEL_AR * 1.08 : VEL_AR));
    if (c.tEsq > 0) c.vx = c.lado * ESQ_VEL;
    else c.vx = aprox(c.vx, alvo, (c.chao ? 34 : 18) * dt);

    // ── esquiva (dash): curta, com invulnerabilidade, uma vez por pulo
    c.esqCd -= dt;
    if (ent.esquiva) {
      ent.esquiva = false;
      if (c.esqCd <= 0 && (c.chao || c.esqAr) && c.tDano <= 0) {
        c.tEsq = ESQ_DUR; c.esqCd = ESQ_CD; c.vy = 0;
        for (var fa = 0; fa < 6; fa++) soltarFx('faisca', c.x, c.y + 0.45, -c.lado * (1 + Math.random() * 3), (Math.random() - 0.5) * 2, 0.4, 0.18, 0xffa860);
        if (!c.chao) c.esqAr = false;
        c.invul = Math.max(c.invul, ESQ_DUR + 0.05);
        som.esquiva();
      }
    }

    // ── pulo (coyote + buffer)
    c.coyote = c.chao ? COYOTE : c.coyote - dt;
    if (ent.puloBorda) { c.buffer = BUFFER; ent.puloBorda = false; }
    else c.buffer -= dt;
    // para baixo + pulo, em pé numa plataforma: desce por ela
    if (c.buffer > 0 && c.chao === 2 && ent.baixo) {
      c.buffer = 0; c.descer = 0.22; c.chao = 0; c.coyote = 0; c.y -= 0.04; c.vy = -1;
    }
    c.descer -= dt;
    if (c.buffer > 0 && c.coyote > 0 && c.tDano <= 0) {
      c.vy = PULO; c.chao = 0; c.coyote = 0; c.buffer = 0; c.tAgacha = 0; c.tEsq = 0;
      c.estica = 0.16; poeira(c.x, c.y, 3);
      som.pulo();
    }
    // pulo curto ao soltar cedo
    if (!ent.pulo && c.vy > 3.5 && !c.chao) c.vy = aprox(c.vy, 3.5, 60 * dt);

    // ── gravidade e planar (só com a Pena do Vento; a esquiva suspende a gravidade)
    var planava = c.planando;
    c.planando = prog.hab.planar && !c.chao && ent.pulo && c.vy < 0.5 && c.tDano <= 0 && c.tEsq <= 0;
    if (c.planando && !planava) som.plana();
    if (c.tEsq > 0) { c.tEsq -= dt; c.vy = 0; }
    else c.vy -= GRAV * dt;
    if (c.planando) c.vy = Math.max(c.vy, -QUEDA_PLANA);
    c.vy = Math.max(c.vy, -QUEDA_MAX);

    // ── move e colide (x depois y, na grade)
    var yAntes = c.y;
    moverX(c, c.vx * dt);
    var pisou = 0;
    if (c.vy <= 0) {
      pisou = moverY(c, c.vy * dt);
      if (pisou) {
        if (!c.chao && yAntes - c.y > 0.6) { c.tAgacha = 0.09; som.pouso(); c.estica = -clamp((yAntes - c.y) * 0.08, 0.08, 0.24); poeira(c.x, c.y, 5); }
        c.vy = 0; c.chao = pisou; c.esqAr = true;
      } else c.chao = noChao(c);
    } else { moverY(c, c.vy * dt); c.chao = 0; }

    // ── passos: um a cada pouco mais de 2 unidades andadas no chão
    if (c.chao && Math.abs(c.vx) > 0.5 && c.tDano <= 0) { c.passoD = (c.passoD || 0) + Math.abs(c.vx) * dt; if (c.passoD > 2.1) { c.passoD = 0; som.passo(); } }
    else if (!c.chao) c.passoD = 1.2;
    // ── espinho: perde uma pena e volta para o último chão seguro
    if (c.chao === 3) { perigo('Os espinhos te jogaram de volta.'); return; }
    // chão seguro (sólido dos dois lados): é para lá que o espinho e o buraco devolvem
    if (c.chao === 1 && cel(Math.floor(c.x - 0.6), Math.floor(c.y - 0.5)) === 1 && cel(Math.floor(c.x + 0.6), Math.floor(c.y - 0.5)) === 1) { c.sx = c.x; c.sy = c.y; }

    // ── bordas da sala: passagem para a vizinha
    var sai = c.x > sala.W ? 'd' : c.x < 0 ? 'e' : c.y + ALT * 0.5 > sala.H ? 'c' : c.y < -0.3 ? 'b' : null;
    if (sai) { trocarSala(sai); return; }

    // ── brasa (luz): apaga devagar
    c.brasa = Math.max(0, c.brasa - BRASA_GASTO * fatorBrasa() * dt);

    // ── golpe de brasa (no ar, por cima de um inimigo, vira golpe para baixo)
    c.tGolpe -= dt;
    if (ent.golpe) {
      ent.golpe = false;
      if (c.tGolpe <= -GOLPE_CD && c.tDano <= 0) golpe();
    }

    // ── piado (sonar): acorda larvas e abre parede falsa por perto
    c.piadoCd -= dt;
    if (ent.piado) {
      ent.piado = false;
      if (c.piadoCd <= 0) {
        c.piadoCd = 2.5; c.tOlhar = 0.5;
        som.piado(); G.tAnel = 0;
        if (!sala.aberta && sala.falsas.some(function (f) { return Math.abs(f.c + 0.5 - c.x) < 8 && Math.abs(sala.H - 0.5 - f.r - c.y) < 6; })) abrirParede();
        sala.larvas.forEach(function (l) { if (Math.abs(l.x - c.x) < 9 && l.est === 'patrulha') l.alerta = 2.5; });
        var fechou = false;
        sala.olhos.forEach(function (o) { if (Math.abs(o.x - c.x) < 10 && Math.abs(o.y - c.y) < 9 && o.fecha <= 0) { o.fecha = 5; o.mira = 0; fechou = true; } });
        if (fechou && !jogo.avisoPiadoOlho) { jogo.avisoPiadoOlho = true; toast('O eco ofuscou os olhos. Eles se fecharam por um tempo.', 2.6); }
      }
    }
    c.tOlhar -= dt;

    // ── fungos: reacende a brasa, devolve as penas e vira ponto de volta
    sala.fungos.forEach(function (f) {
      if (Math.abs(f.x - c.x) < 0.9 && Math.abs(f.y - c.y) < 1.2) {
        if (c.brasa < 0.9 || c.vida < vidaMax()) som.fungo();
        c.brasa = 1; c.vida = vidaMax();
        if (!coisa.ativa) { c.cpX = f.x; c.cpY = f.y; c.sx = f.x; c.sy = f.y; }
        c.calma = Math.min(1, c.calma + 0.25 * dt);
      }
    });
    // ── Ninho: descansa e salva
    var nn = sala.ninho;
    if (nn) {
      var dentro = Math.abs(nn.x - c.x) < 1.1 && Math.abs(nn.y - c.y) < 1.2;
      if (dentro && !sala.noNinho) {
        var chegou = Object.keys(prog.bichos).filter(function (b) { return prog.bichos[b] === 'livre'; });
        chegou.forEach(function (b) { prog.bichos[b] = 'ninho'; });
        c.brasa = 1; c.vida = vidaMax(); c.calma = 1;
        prog.sala = sala.id; prog.x = nn.x; prog.y = nn.y; progGravar();
        som.ninho();
        if (chegou.length) { colocarBichos(); toast(chegou.map(function (b) { return maiuscula(BICHOS[b].nome) + ' chegou ao Ninho: ' + BICHOS[b].ajuda; }).join(' · ') + '. Jogo salvo.', 4.5); }
        else toast('O Ninho. Você descansou e o jogo foi salvo.', 3);
      }
      sala.noNinho = dentro;
    }
    // ── vagalumes
    sala.vagas.forEach(function (v) {
      if (!prog.vagas[v.id] && Math.abs(v.x - c.x) < 0.7 && Math.abs(v.y - (c.y + 0.5)) < 0.9) {
        prog.vagas[v.id] = true; v.s.visible = false; som.vagalume(); progGravar();
        toast('Um vagalume! Ele vai te seguir até o Ninho.');
      }
    });
    // ── Pena do Vento: libera o planar
    var pe = sala.pena;
    if (pe && !prog.hab.planar && Math.abs(pe.x - c.x) < 0.8 && Math.abs(pe.y - (c.y + 0.5)) < 1.1) {
      prog.hab.planar = true; progGravar();
      pe.mesh.visible = false; pe.brilho.visible = false;
      som.pena(); tremer(0.15);
      toast('A Pena do Vento! Segure ⤒ no ar para planar.', 4.5);
    }

    sala.larvas.forEach(function (l) { atualizarLarva(l, dt); });
    atualizarOlhos(dt);
    atualizarDedos(dt);
    if (sala.chefe) atualizarChefe(dt);
    if (estado !== 'jogando') return;
    sala.casulos.forEach(function (k) { k.flash -= dt; k.treme -= dt; });
    atualizarCoisa(dt);
    if (estado !== 'jogando') return;

    // ── calma (sanidade): só mexe na imagem e no som, não mata
    var pertoLarva = sala.larvas.some(function (l) { return l.est !== 'fora' && Math.abs(l.x - c.x) < 4 && Math.abs(l.y - c.y) < 2.5; });
    var pc = pertoCoisa();
    var fc = fatorCalma(), lutando = !!(sala.chefe && sala.chefe.ativo);
    if (pertoLarva) c.calma -= 0.05 * fc * dt;
    if (pc > 0) c.calma -= 0.22 * pc * fc * dt;
    if (c.brasa < 0.15) c.calma -= 0.035 * fc * dt;
    if (sala.vigiada) c.calma -= 0.07 * fc * dt;
    if (lutando) c.calma -= 0.018 * fc * dt;
    if (!pertoLarva && !pc && !sala.vigiada && !lutando && c.brasa > 0.4) c.calma += 0.05 * dt;
    c.calma = clamp(c.calma, 0, 1);
    if (c.calma <= 0) panico();

    c.tDano -= dt; c.invul -= dt; c.tAgacha -= dt;
    if (c.chao && Math.abs(c.vx) > 0.3) { c.tAnda += dt; c.tParado = 0; } else { c.tAnda = 0; c.tParado += dt; }

    if (jogo.toast > 0) { jogo.toast -= dt; if (jogo.toast <= 0) el.toast.classList.remove('ab-mostra'); }
  }

  function abrirParede() {
    sala.aberta = true; prog.paredes[sala.id] = true; progGravar();
    sala.falsas.forEach(function (f) { sala.grade[f.r * sala.W + f.c] = 0; });
    som.parede(); tremer(0.25);
    toast('O eco atravessou a parede… e ela se desfez.', 3);
  }

  function golpe() {
    var c = cor;
    c.tGolpe = 0.2;
    c.brasa = Math.max(0, c.brasa - GOLPE_GASTO);
    som.golpe();
    var paraBaixo = !c.chao && ent.baixo, alvo = null, melhor = 99, baixoAlvo = false;
    // larvas
    sala.larvas.forEach(function (l) {
      if (l.est === 'fora' || l.est === 'sumindo') return;
      var dx = l.x - c.x, dy = l.y - c.y;
      // sem puxar para baixo, mas com a larva bem embaixo, também vira golpe para baixo
      var pb = paraBaixo || (!c.chao && Math.abs(dx) < 1.2 && dy < -0.15 && dy > -2.4);
      var bx = pb && Math.abs(dx) < 1.4 && dy < 0.2 && dy > -2.6;
      var ok = bx || (!pb && dx * c.lado > -0.3 && dx * c.lado < 1.8 && Math.abs(dy) < 1.1);
      if (ok && Math.abs(dx) < melhor) { melhor = Math.abs(dx); alvo = l; baixoAlvo = bx; }
    });
    if (alvo && baixoAlvo) paraBaixo = true;
    jogo.corte = { t: 0, baixo: paraBaixo, lado: c.lado, x: c.x, y: c.y };
    // o chefe e os olhos de parede
    if (!alvo && sala.chefe && golpeChefe(paraBaixo)) return;
    if (!alvo) sala.olhos.forEach(function (o) {
      if (o.fecha > 0 || o.aberto < 0.5) return;
      var dx = o.x - c.x, dy = o.y - (c.y + 0.5);
      if (Math.abs(dy) < 1.4 && dx * c.lado > -0.4 && dx * c.lado < 1.9) {
        o.fecha = 7; o.mira = 0; o.flash = 0.15; som.acerto(); tremer(0.1); jogo.hitstop = 0.04;
        toast('Você acertou o olho. Ele se fechou, sangrando luz.', 2.4);
      }
    });
    // casulos (não quicam)
    if (!alvo) {
      sala.casulos.forEach(function (k) {
        if (k.aberto) return;
        var dx = k.x - c.x, dy = k.y + 0.6 - (c.y + 0.4);
        if (!paraBaixo && dx * c.lado > -0.3 && dx * c.lado < 1.6 && Math.abs(dy) < 1.2) bateCasulo(k);
      });
      return;
    }
    var l = alvo, ddx = l.x - c.x;
    som.acerto();
    jogo.hitstop = 0.06; tremer(0.12);
    c.brasa = Math.min(1, c.brasa + 0.07);  // acertar alimenta a brasa
    if (baixoAlvo) { c.vy = 10; c.esqAr = true; c.planando = false; }   // quica no inimigo
    else if (c.chao) c.vx = -c.lado * 3.2;                               // recuo
    l.vida--; l.flash = 0.12;
    l.x = clamp(l.x + (ddx >= 0 ? 1 : -1) * 0.7, l.min, l.max);
    if (l.est === 'investe' || l.est === 'prepara') { l.est = 'atordoa'; l.t = 0.6; }
    if (l.vida <= 0) { l.est = 'sumindo'; l.t = 1; toast('A larva fugiu para dentro da parede.'); }
  }
  function bateCasulo(k) {
    som.acerto(); tremer(0.1); jogo.hitstop = 0.04;
    k.vida--; k.flash = 0.12; k.treme = 0.25;
    if (k.vida > 0) return;
    k.aberto = true; prog.casulos[k.id] = true; progGravar();
    var img = AST.casulovazio, h = 1.7, w = h * img.width / img.height;
    k.mesh.geometry.dispose(); k.mesh.geometry = new T.PlaneGeometry(w, h); k.mesh.geometry.translate(0, h / 2 - 0.08, 0);
    k.mesh.material = G.mats.vazio;
    som.casulo(); tremer(0.3);
    cor.brasa = Math.min(1, cor.brasa + 0.2);
    var b = BICHO_DA_SALA[sala.id], n = ' (' + contar(prog.casulos) + '/' + TOTAL.casulos + ')';
    if (!b) { toast('Você soltou a criatura presa no casulo!' + n, 3); return; }
    if (sala.ninho) {   // já está no Ninho: chega na hora
      prog.bichos[b] = 'ninho'; progGravar(); colocarBichos();
      cor.vida = vidaMax();
      toast('Você soltou ' + BICHOS[b].nome + '! Ela ficou no Ninho: ' + BICHOS[b].ajuda + '.' + n, 4.2);
    } else {
      prog.bichos[b] = 'livre'; progGravar();
      toast('Você soltou ' + BICHOS[b].nome + '! Correu para o Ninho. Descanse lá para ela ajudar.' + n, 4.2);
    }
  }
  function maiuscula(t) { return t.charAt(0).toUpperCase() + t.slice(1); }

  // calma zerada: um susto e volta para o último ponto de luz (nunca mata)
  function panico() {
    var c = cor;
    som.susto(); tremer(0.4);
    el.fx.classList.add('ab-susto'); setTimeout(function () { el.fx.classList.remove('ab-susto'); }, 700);
    c.calma = 0.45;
    if (coisa.ativa || (sala.chefe && sala.chefe.ativo)) { toast('Respira… respira.', 1.6); return; }
    c.x = c.cpX; c.y = c.cpY; c.vx = c.vy = 0; c.chao = 0; c.invul = 1; c.tDano = 0; c.tEsq = 0;
    desencalhar(c); piscarFade();
    toast('O pânico tomou conta. Você correu de volta para a luz.', 3);
  }

  /* ── olhos de parede: não atacam; se você ficar na mira, gritam e
     agitam a sala (larvas em alerta, dedos mais rápidos). O piado ou um
     golpe fazem eles fecharem por um tempo. ─────────────────────────── */
  function atualizarOlhos(dt) {
    var c = cor;
    sala.vigiada = false;
    sala.olhos.forEach(function (o) {
      o.fecha -= dt; o.flash -= dt;
      o.aberto = aprox(o.aberto, o.fecha > 0 ? 0 : 1, dt * (o.fecha > 0 ? 7 : 1.2));
      var dx = c.x - o.x, dy = (c.y + 0.5) - o.y;
      o.px = lerp(o.px, clamp(dx / 6, -1, 1), Math.min(1, dt * 4));
      o.py = lerp(o.py, clamp(dy / 6, -1, 1), Math.min(1, dt * 4));
      var naMira = o.aberto > 0.8 && Math.abs(dx) < 6.5 && dy < 1.5 && dy > -10;
      if (naMira) {
        o.mira += dt / 1.5 * (0.45 + c.brasa * 0.75);   // a luz da brasa chama atenção
        sala.vigiada = true;
        if (!jogo.avisoOlho) { jogo.avisoOlho = true; toast('Um olho na parede te encarando… saia da mira. O piado ◎ faz ele fechar.', 3.6); }
      } else o.mira = Math.max(0, o.mira - dt * 0.7);
      if (o.mira >= 1) {
        o.mira = 0; o.fecha = -2;
        som.olho(); tremer(0.25);
        c.calma = Math.max(0, c.calma - 0.15);
        sala.frenesi = 6;
        sala.larvas.forEach(function (l) { if (l.est === 'patrulha') l.alerta = 3; });
        o.grito = 1.2;
        if (!jogo.avisoGrito) { jogo.avisoGrito = true; toast('O olho gritou! A sala inteira se agitou.', 2.6); }
      }
      o.grito = (o.grito || 0) - dt;
    });
  }

  /* ── dedos: saem do chão em onda. Avisam (o chão treme e solta poeira),
     sobem, ficam um instante e voltam. Mais rápidos quando um olho grita. */
  var DEDO_CICLO = 2.8;
  function atualizarDedos(dt) {
    if (!sala.dedos.length) return;
    var c = cor;
    sala.frenesi = (sala.frenesi || 0) - dt;
    sala.tDedos = (sala.tDedos || 0) + dt * (sala.frenesi > 0 ? 1.75 : 1);
    sala.dedos.forEach(function (d) {
      var u = ((sala.tDedos + d.off) % DEDO_CICLO + DEDO_CICLO) % DEDO_CICLO, h;
      if (u < 0.6) h = 0.06 + Math.abs(Math.sin(u * 30)) * 0.03;
      else if (u < 0.72) h = (u - 0.6) / 0.12;
      else if (u < 1.35) h = 1;
      else if (u < 1.65) h = 1 - (u - 1.35) / 0.3;
      else h = 0;
      if (u < 0.6 && !d.avisou) { d.avisou = true; if (Math.abs(c.x - d.x) < 10) poeira(d.x, d.y, 2); }
      if (u >= 0.6) d.avisou = false;
      if (d.h < 0.5 && h >= 0.5 && Math.abs(c.x - d.x) < 7) som.dedo();
      d.h = h;
      if (h > 0.6 && Math.abs(c.x - d.x) < 0.62 && c.y < d.y + 1.3 * h && c.y > d.y - 0.6) dano(1, d.x);
    });
  }

  /* ── membranas: M fecha atrás de você quando a luta começa; X só abre
     quando o chefe cai ──────────────────────────────────────────────── */
  function membrana(tipo, fechada) {
    var mb = sala.memb[tipo];
    if (!mb || mb.fechada === fechada) return;
    mb.fechada = fechada;
    sala.membranas.forEach(function (q) { if (q.tipo === tipo) sala.grade[q.r * sala.W + q.c] = fechada ? 5 : 0; });
    som.membrana();
  }

  /* ── A Mão Coletora (chefe do Porão). Desenho único (mao-v1.webp, mão
     espelhada com a ponta dos dedos à direita, como os quadros da Coisa) e
     grade de ocupação própria no coisa-grade-v1.json (clipe "mao").
     ronda → arma → varre (bote rente ao chão) → exausta (VULNERÁVEL) → recolhe
     ronda → mira (some e reaparece no teto, sombra vermelha no chão) →
       esmaga (desce os braços) → presa no chão (VULNERÁVEL) → sobe → volta
     Na metade da vida ela fica furiosa: tudo mais rápido e esmaga duas vezes. */
  var CH_VIDA = 9, CH_ESC = 0.8;
  function chefeLargura(k) { return CORPO_W * k.esc; }
  function chefeAltura(k) { return CORPO_H * k.esc; }
  // ponta dos braços no eixo x do próprio desenho (sem espelhar nem girar)
  function pontaChefe(k) { var inf = infoClipe('mao'); return (-0.5 + inf.alcance[k.q % inf.n] / GRADE.gc) * chefeLargura(k); }
  function chefeOcupa(k, px, py) {
    var inf = infoClipe('mao'), w = chefeLargura(k), h = chefeAltura(k);
    var dx = px - k.bx, dy = py - k.by, cs = Math.cos(k.rot), sn = Math.sin(k.rot);
    var lx = dx * cs + dy * sn, ly = -dx * sn + dy * cs;
    if (k.flip < 0) lx = -lx;
    var u = lx / w + 0.5, v = 0.5 - ly / h;
    if (u < 0 || u >= 1 || v < 0 || v >= 1) return false;
    var bit = Math.floor(v * GRADE.gr) * GRADE.gc + Math.floor(u * GRADE.gc), g = inf.bits[k.q % inf.n];
    return !!(g[bit >> 3] & (128 >> (bit & 7)));
  }
  function chefeRepouso(k) { return { bx: k.tipX0 + pontaChefe(k), by: k.chao + chefeAltura(k) / 2 - 0.35 }; }
  function chefeVulneravel(k) { return k.est === 'exausta' || k.est === 'presa'; }
  function chefeAtaca(k) { return k.est !== 'exausta' && k.est !== 'presa' && k.est !== 'morre' && k.est !== 'fim' && k.est !== 'dorme' && k.alpha > 0.6; }

  function atualizarChefe(dt) {
    var k = sala.chefe, c = cor;
    if (!GRADE || k.est === 'fim') return;
    k.t -= dt; k.flash -= dt;
    if (k.est === 'dorme') {
      if (c.x > 6.5) {
        k.ativo = true; k.est = 'surge'; k.clipe = 'arrasta'; k.alpha = 1; k.rot = 0; k.flip = -1;
        var r0 = chefeRepouso(k); k.bx = sala.W + 9; k.by = r0.by;
        membrana('M', true);
        som.rugido(); tremer(0.6);
        nomeSala('A MÃO COLETORA');
        el.chefe.style.display = '';
      }
      return;
    }
    // quadro do vídeo
    if (k.clipe === 'investida') {
      k.ti += dt;
      if (k.est === 'exausta' || k.est === 'presa') k.q = INV_BOTE - 1;
      else if (k.ti < INV_BOTE / INV_FPS_BOTE) k.q = Math.floor(k.ti * INV_FPS_BOTE);
      else k.q = INV_BOTE - 1;
    } else {
      k.tq += dt * (k.est === 'arma' ? 20 : k.clipe === 'arrasta' ? 9 : 9);
      k.q = Math.floor(k.tq) % infoClipe('mao').n;
    }
    var rp = chefeRepouso(k), rapido = k.fase2 ? 0.7 : 1;
    if (k.est === 'surge' || k.est === 'recolhe' || k.est === 'volta') {
      k.bx = aprox(k.bx, rp.bx, (k.est === 'recolhe' ? 5 : 7) * dt);
      k.by = aprox(k.by, rp.by, 6 * dt);
      if (Math.abs(k.bx - rp.bx) < 0.05) { k.t = (k.est === 'surge' ? 1.4 : 0.8 + Math.random() * 0.8) * rapido; k.est = 'ronda'; k.clipe = 'espera'; }
    } else if (k.est === 'ronda') {
      if (k.t <= 0) {
        // escolhe o ataque: longe da mão, ela esmaga de cima; perto, varre. Nunca 3 iguais.
        var varre = c.x > 9 && Math.random() < 0.55;
        if (k.ultimo === k.penultimo && k.ultimo) varre = k.ultimo !== 'varre';
        k.penultimo = k.ultimo; k.ultimo = varre ? 'varre' : 'esmaga';
        if (varre) { k.est = 'arma'; k.t = 0.62 * rapido; k.tq = 0; som.inspira(); }
        else { k.est = 'some'; k.t = 0.3; som.rosnado(); }
      }
    } else if (k.est === 'arma') {
      if (k.t <= 0) {
        k.est = 'varre'; k.clipe = 'investida'; k.ti = 0; k.q = 0;
        var alvoTip = clamp(c.x + c.vx * 0.3 - 0.35, 4.2, k.tipX0);
        k.vSurto = (alvoTip - (k.bx - pontaChefe(k))) / INV_PICO;
        som.investida(); tremer(0.35);
      }
    } else if (k.est === 'varre') {
      if (k.ti < INV_PICO) k.bx += k.vSurto * dt;
      if (k.ti >= INV_BOTE / INV_FPS_BOTE + INV_SEGURA * 0.5) {
        k.est = 'exausta'; k.t = 2.2 * rapido;
        if (!jogo.avisoChefe) { jogo.avisoChefe = true; toast('Ela cansou! Golpeie os braços ✸ agora!', 2.4); }
      }
    } else if (k.est === 'exausta') {
      if (k.t <= 0) { k.est = 'recolhe'; k.clipe = 'arrasta'; k.tq = 0; }
    } else if (k.est === 'some') {
      k.alpha = Math.max(0, k.t / 0.3);
      if (k.t <= 0) mirarEsmaga(k);
    } else if (k.est === 'mira') {
      // a sombra segue a coruja no começo e trava no fim
      if (k.t > 0.45 * rapido) k.alvoX = lerp(k.alvoX, clamp(c.x, 3.5, sala.W - 3.5), Math.min(1, dt * 3));
      k.bx = k.alvoX;
      if (Math.random() < dt * 14) soltarFx('poeira', k.alvoX + (Math.random() - 0.5) * 3, sala.H - 3, 0, -1.5, 0.9, 0.18, 0x8a5a6a);
      if (k.t <= 0) { k.est = 'esmaga'; k.clipe = 'investida'; k.ti = 0; k.q = 0; som.investida(); }
    } else if (k.est === 'esmaga') {
      var byHit = k.chao + pontaChefe(k) - 0.05;
      k.by = aprox(k.by, byHit, 70 * dt);
      if (k.by <= byHit + 0.001) {
        k.est = 'presa'; k.t = 1.9 * rapido; k.impacto = 0.15;
        som.tapa(); som.pouso(); tremer(0.75);
        for (var i = 0; i < 8; i++) poeira(k.bx + (Math.random() - 0.5) * 4, k.chao, 1);
      }
    } else if (k.est === 'presa') {
      k.impacto -= dt;
      if (k.t <= 0) { k.est = 'sobe'; k.clipe = 'espera'; k.tq = 0; }
    } else if (k.est === 'sobe') {
      k.by += 10 * dt;
      if (k.by > sala.H + chefeLargura(k) / 2 + 1) {
        if (k.fase2 && !k.duplo) { k.duplo = true; mirarEsmaga(k); }
        else {
          k.duplo = false; k.est = 'volta'; k.rot = 0; k.flip = -1; k.clipe = 'arrasta'; k.tq = 0;
          k.bx = sala.W + 9; k.by = rp.by; k.alpha = 1;
        }
      }
    } else if (k.est === 'morre') {
      k.alpha = Math.max(0, k.t / 2.4); k.by -= 0.6 * dt;
      if (Math.random() < dt * 10) tremer(0.2);
      if (k.t <= 0) {
        k.est = 'fim'; k.ativo = false; G.coisa.visible = false; G.luzCoisa.intensity = 0;
        prog.chefes.mao = true; progGravar();
        membrana('M', false); membrana('X', false);
        el.chefe.style.display = 'none';
        som.ronco(0);
        c.vida = vidaMax(); c.brasa = 1;
        toast('A Mão Coletora caiu. A passagem se abriu… e algo acordou mais adiante.', 4.5);
      }
      return;
    }
    // encostou no corpo quando ela ataca: perde uma pena
    var ataca = chefeAtaca(k) && (k.est !== 'presa' || k.impacto > 0) && (k.est !== 'varre' || k.ti < INV_PICO + 0.2);
    if (ataca && c.invul <= 0 && (chefeOcupa(k, c.x, c.y + 0.2) || chefeOcupa(k, c.x, c.y + 0.55) || chefeOcupa(k, c.x, c.y + 0.9))) {
      dano(1, k.rot ? k.bx : k.bx + 3);
    }
  }
  function mirarEsmaga(k) {
    k.est = 'mira'; k.t = 1.05 * (k.fase2 ? 0.75 : 1);
    k.rot = -Math.PI / 2; k.flip = 1; k.clipe = 'investida'; k.q = 0; k.ti = 0; k.alpha = 1;
    k.alvoX = clamp(cor.x, 3.5, sala.W - 3.5); k.bx = k.alvoX;
    k.by = sala.H + chefeLargura(k) / 2 + 1;   // escondida acima do teto
  }
  // golpe da coruja contra o chefe: devolve true se tocou nele
  function golpeChefe(paraBaixo) {
    var k = sala.chefe, c = cor;
    if (!k.ativo || k.est === 'morre' || k.alpha < 0.6) return false;
    var pts = paraBaixo ? [[0, -0.3], [0, -0.9], [0, -1.5]] : [[0.3, 0.4], [0.7, 0.4], [1.1, 0.4], [1.5, 0.4], [0.7, 0.9], [1.2, 0.9]];
    var toca = pts.some(function (p) { return chefeOcupa(k, c.x + p[0] * c.lado, c.y + p[1]); });
    if (!toca) return false;
    if (!chefeVulneravel(k)) {
      som.clink(); c.vx = -c.lado * 4; tremer(0.08);
      if (!jogo.avisoClink) { jogo.avisoClink = true; toast('Não adianta agora. Espere ela cansar ou ficar presa no chão.', 2.6); }
      return true;
    }
    k.vida--; k.flash = 0.12;
    som.acerto(); jogo.hitstop = 0.07; tremer(0.15);
    c.brasa = Math.min(1, c.brasa + 0.07);
    if (paraBaixo) { c.vy = 10; c.esqAr = true; c.planando = false; }
    else if (c.chao) c.vx = -c.lado * 3.2;
    if (k.vida <= Math.floor(CH_VIDA / 2) && !k.fase2) { k.fase2 = true; som.rugido(); toast('Ela ficou furiosa!', 1.8); }
    if (k.vida <= 0) { k.est = 'morre'; k.t = 2.4; som.rugido(); tremer(0.9); jogo.hitstop = 0.2; }
    return true;
  }

  // os bichos que já chegaram ao Ninho ficam em volta dele (desenhos provisórios)
  function colocarBichos() {
    if (!sala.ninho) return;
    if (sala.bichosG) { sala.grupoSala.remove(sala.bichosG); }
    sala.bichosV = [];
    var gB = new T.Group(), lugar = { galinha: -2.1, tatu: 2.2, capivara: -3.9 };
    Object.keys(BICHOS).forEach(function (b, i) {
      if (!noNinho(b)) return;
      var im = AST['bicho-' + b], alt = { galinha: 0.95, tatu: 0.68, capivara: 1.05 }[b], mb = plano(alt * im.width / im.height, alt, G.mats['bicho-' + b], 0, alt / 2 - 0.05);
      var bx = sala.ninho.x + lugar[b];
      mb.position.set(bx, chaoAbaixo(bx, sala.ninho.y + 0.5), 0.08 + i * 0.01);
      if (lugar[b] > 0) mb.scale.x = -1;
      gB.add(mb);
      sala.bichosV.push({ m: mb, f: i * 2.1 });
    });
    sala.bichosG = gB; sala.grupoSala.add(gB);
  }

  function dano(qtd, origemX) {
    var c = cor;
    if (c.invul > 0) return;
    som.dano();
    c.vida -= qtd;
    c.tDano = 0.35; c.invul = 1.3;
    c.vx = (c.x >= origemX ? 1 : -1) * 6; c.vy = 6.5; c.chao = 0; c.tEsq = 0;
    c.calma = Math.max(0, c.calma - 0.2);
    jogo.hitstop = 0.12; tremer(0.3);
    el.fx.classList.add('ab-dano'); setTimeout(function () { el.fx.classList.remove('ab-dano'); }, 300);
    if (c.vida <= 0) morrer();
  }
  // espinho ou buraco: uma pena a menos e volta ao chão seguro (na fuga, ao ponto da fuga)
  function perigo(msg) {
    var c = cor;
    prog.quedas++; som.queda(); tremer(0.25);
    c.vida--;
    if (c.vida <= 0) { morrer(); return; }
    if (coisa.ativa) { c.x = c.cpX; c.y = c.cpY; reiniciarCoisa(); }
    else { c.x = c.sx; c.y = c.sy; }
    c.vx = c.vy = 0; c.chao = 0; c.invul = 1.2; c.tDano = 0; c.tEsq = 0;
    desencalhar(c);
    piscarFade();
    toast(msg);
  }

  // as penas acabaram: volta ao último Ninho (o que já foi pego continua pego)
  function morrer() {
    prog.mortes++; som.susto();
    el.fx.classList.add('ab-susto'); setTimeout(function () { el.fx.classList.remove('ab-susto'); }, 700);
    var c = cor;
    c.vida = vidaMax(); c.brasa = 1; c.calma = 0.7; c.vx = c.vy = 0; c.invul = 1.5; c.tDano = 0; c.tEsq = 0;
    entrarSala(prog.sala, prog.x, prog.y);
    piscarFade();
    toast(prog.x !== null ? 'A brasa quase apagou. Você acordou no Ninho.' : 'A brasa quase apagou. Tente de novo.');
  }

  /* ── larva-lume: patrulha → se arma (aviso) → investe → cansa ── */
  function atualizarLarva(l, dt) {
    var c = cor;
    if (l.est === 'fora') return;
    l.flash -= dt;
    if (l.est === 'sumindo') { l.t -= dt * 0.8; if (l.t <= 0) { l.est = 'fora'; l.mesh.visible = false; l.isca.visible = false; } return; }
    var dx = c.x - l.x, mesmoNivel = Math.abs(c.y - l.y) < 1.4;
    l.t -= dt; l.alerta -= dt; l.recarga -= dt;
    if (l.est === 'patrulha') {
      if (l.x <= l.min + 0.1) l.lado = 1;
      if (l.x >= l.max - 0.1) l.lado = -1;
      l.vx = aprox(l.vx, l.lado * 0.8, 6 * dt);
      if (((Math.abs(dx) < 4.2 && mesmoNivel) || l.alerta > 0) && l.recarga <= 0) {
        l.est = 'prepara'; l.t = 0.6; l.lado = dx < 0 ? -1 : 1; l.vx = 0; som.chiado();
      }
    } else if (l.est === 'prepara') {
      l.vx = 0;
      if (l.t <= 0) { l.est = 'investe'; l.t = 0.55; }
    } else if (l.est === 'investe') {
      l.vx = l.lado * 7.2;
      if (l.t <= 0 || l.x <= l.min || l.x >= l.max) { l.est = 'cansada'; l.t = 0.9; }
    } else if (l.est === 'cansada' || l.est === 'atordoa') {
      l.vx = aprox(l.vx, 0, 20 * dt);
      if (l.t <= 0) { l.est = 'patrulha'; l.recarga = 0.7; }
    }
    l.x = clamp(l.x + l.vx * dt, l.min, l.max);
    l.tPasso += dt * (0.8 + Math.abs(l.vx) * 0.6);
    if (Math.random() < dt * 0.25 && Math.abs(dx) < 10) som.larva();
    // encostou: perde uma pena
    if (Math.abs(dx) < 0.8 && c.y - l.y < 0.95 && c.y - l.y > -1.0 && l.est !== 'atordoa') dano(1, l.x);
  }

  /* ── a Coisa: vídeos + perseguição ───────────────────────────────────
     espera    → se contorcendo (no começo da fuga e no fim)
     arrasta   → o vídeo dos braços batendo no chão e puxando; o corpo anda
                 um pouco mais devagar que a coruja correndo (parou, é pega)
     arma      → o vídeo de espera acelerado por 0,45 s (o aviso)
     investida → o bote do vídeo; o corpo dá um tranco até ~0,6–1 m atrás
                 de onde a coruja VAI estar e depois recolhe
     pegou     → a coruja é puxada para dentro da massa; a fuga recomeça   */
  function infoClipe(k) { return GRADE.clips[CLIPES[k]]; }
  function clipeAtual() { return coisa.est === 'investida' ? 'investida' : (coisa.est === 'arrasta' ? 'arrasta' : 'espera'); }
  // x da ponta dos braços (na faixa do meio) no quadro atual
  function frenteCoisa() {
    var inf = infoClipe(clipeAtual());
    return coisa.x - CORPO_W / 2 + inf.alcance[coisa.q % inf.n] / GRADE.gc * CORPO_W;
  }
  function pertoCoisa() { return coisa && coisa.ativa ? clamp(1 - (cor.x - frenteCoisa() - 0.5) / 5, 0, 1) : 0; }
  function corpoY() { return G.camY - 0.7 + Math.sin(tempoGlobal * 1.7) * 0.12; }
  // o ponto (px, py) está em cima do desenho do quadro atual?
  function ocupado(px, py) {
    var inf = infoClipe(clipeAtual()), by = corpoY();
    var u = (px - (coisa.x - CORPO_W / 2)) / CORPO_W, v = ((by + CORPO_H / 2) - py) / CORPO_H;
    if (u < 0 || u >= 1 || v < 0 || v >= 1) return false;
    var col = Math.floor(u * GRADE.gc), lin = Math.floor(v * GRADE.gr), bit = lin * GRADE.gc + col;
    var g = inf.bits[coisa.q % inf.n];
    return !!(g[bit >> 3] & (128 >> (bit & 7)));
  }
  function decodificarGrade() {
    Object.keys(GRADE.clips).forEach(function (k) {
      var c = GRADE.clips[k];
      c.bits = c.grade.map(function (b64) {
        var s = atob(b64), a = new Uint8Array(s.length);
        for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
        return a;
      });
    });
  }

  function reiniciarCoisa() {
    var k = coisa, c = cor;
    k.est = 'espera'; k.t = 1.2; k.q = 0; k.tq = 0; k.ti = 0; k.vx = 0;
    k.cd = 2.2; k.tPlante = 0.5;
    k.x = 0; k.q = 0;
    // posiciona para a ponta dos braços ficar ~5 m atrás da coruja
    k.x = c.x - 5 - (frenteCoisa() - k.x);
  }

  function atualizarCoisa(dt) {
    var k = coisa, c = cor, cc = sala.caca;
    if (!cc) return;
    if (!k.acordou && c.x > cc.gatilho - 2.5 && !k.avisou) { k.avisou = true; som.rosnado(); tremer(0.08); toast('…tem alguma coisa respirando atrás de você.', 2); }
    if (!k.acordou && c.x > cc.gatilho) {
      k.acordou = true; k.ativa = true;
      G.coisa.visible = true;
      c.cpX = cc.cpX; c.cpY = cc.cpY;
      reiniciarCoisa(); k.t = 0.7;
      som.rugido(); tremer(0.6);
      toast('CORRE!', 1.6);
    }
    if (!k.acordou) return;
    var inf, v = 0;
    // quadro do vídeo
    if (k.est === 'investida') {
      k.ti += dt;
      if (k.ti < INV_BOTE / INV_FPS_BOTE) k.q = Math.floor(k.ti * INV_FPS_BOTE);
      else if (k.ti < INV_BOTE / INV_FPS_BOTE + INV_SEGURA) k.q = INV_BOTE - 1;
      else k.q = Math.min(infoClipe('investida').n - 1, INV_BOTE + Math.floor((k.ti - INV_BOTE / INV_FPS_BOTE - INV_SEGURA) * INV_FPS_VOLTA));
    } else {
      inf = infoClipe(clipeAtual());
      k.tq += dt * (k.est === 'arrasta' ? 8 : (k.est === 'arma' ? 18 : 9));
      k.q = Math.floor(k.tq) % inf.n;
    }
    // fim da fuga: volta a se contorcer e some no escuro
    if (!k.ativa) { k.est = 'espera'; k.x -= 3 * dt; return; }
    if (c.x >= sala.W - 3) { k.ativa = false; som.rugido(); return; }

    if (k.est === 'pegou') {
      // puxada para dentro da massa
      c.x = lerp(c.x, k.x + CORPO_W * 0.1, dt * 2.2); c.y = lerp(c.y, corpoY() - 0.5, dt * 2.2);
      c.vx = c.vy = 0; c.tDano = 0.3;
      k.t -= dt;
      if (k.t <= 0) {
        prog.pegas++;
        c.x = c.cpX; c.y = c.cpY; c.chao = true; c.invul = 1.2; c.tDano = 0; c.tEsq = 0;
        c.brasa = Math.max(c.brasa, 0.6);
        reiniciarCoisa();
        toast('Ela te pegou. De novo… CORRE!');
      }
      return;
    }
    var gap = c.x - frenteCoisa();
    k.t -= dt; k.cd -= dt;
    if (k.est === 'espera') {
      v = 0.3;
      if (k.t <= 0) { k.est = 'arrasta'; k.tq = 0; }
    } else if (k.est === 'arrasta') {
      v = 3.7 + Math.sin(tempoGlobal * 2.6) * 0.9 + (gap > 3 ? (gap - 3) * 1.8 : 0);
      k.tPlante -= dt;
      if (k.tPlante <= 0) { k.tPlante = 0.35 + Math.random() * 0.35; som.plante(); }
      if (k.cd <= 0 && gap < 7) { k.est = 'arma'; k.t = 0.45; k.tq = 0; som.inspira(); }
    } else if (k.est === 'arma') {
      v = 0.5;
      if (k.t <= 0) {
        // calcula o tranco: a ponta dos braços termina ~0,6–1 m atrás de onde
        // a coruja vai estar no pico do bote
        k.est = 'investida'; k.ti = 0; k.q = 0;
        var picoQ = Math.min(INV_BOTE - 1, Math.round(INV_PICO * INV_FPS_BOTE));
        var alcPico = -CORPO_W / 2 + infoClipe('investida').alcance[picoQ] / GRADE.gc * CORPO_W;
        var alvoK = c.x + c.vx * INV_PICO - (0.6 + Math.random() * 0.4) - alcPico;
        k.vSurto = Math.max(4, (alvoK - k.x) / INV_PICO);
        som.investida(); tremer(0.35);
      }
    } else if (k.est === 'investida') {
      if (k.ti < INV_PICO) v = k.vSurto;
      else if (k.ti < INV_BOTE / INV_FPS_BOTE + INV_SEGURA) v = 0.6;
      else v = 2.6;
      if (k.q >= infoClipe('investida').n - 1) { k.est = 'arrasta'; k.tq = 0; k.cd = 2 + Math.random() * 2.5; }   // "do nada"
    }
    k.vx = k.est === 'investida' && k.ti < INV_PICO ? v : lerp(k.vx, v, Math.min(1, dt * 5));
    k.x += k.vx * dt;
    // pegou? confere três pontos da coruja contra o desenho (a esquiva passa)
    if (c.invul <= 0 && k.t <= 0.6 && (ocupado(c.x, c.y + 0.2) || ocupado(c.x, c.y + 0.55) || ocupado(c.x, c.y + 0.9))) {
      k.est = 'pegou'; k.t = 1.0;
      som.pegou(); tremer(0.7);
      el.fx.classList.add('ab-dano'); setTimeout(function () { el.fx.classList.remove('ab-dano'); }, 500);
    }
  }

  function fim() {
    estado = 'fim';
    soltarTudo();
    som.ronco(0);
    progGravar();
    var seg = Math.round(jogo.t);
    var nb = Object.keys(BICHOS).filter(function (b) { return prog.bichos[b]; }).length;
    el.res.innerHTML = 'Tempo: <b>' + Math.floor(seg / 60) + ':' + ('0' + seg % 60).slice(-2) + '</b> · Vagalumes: <b>' + contar(prog.vagas) + '/' + TOTAL.vagas + '</b> · Bichos salvos: <b>' + nb + '/' + Object.keys(BICHOS).length + '</b>' +
      '<br>Quedas: ' + prog.quedas + ' · Vezes que a brasa apagou: ' + prog.mortes + ' · Vezes que a mão te pegou: ' + prog.pegas +
      '<br><small>Fim do Porão de Amostras. O resto da nave vem na F2.</small>';
    el.fim.style.display = '';
    el.toque.style.display = 'none';
  }

  // mapa: as salas já visitadas, desenhadas célula a célula, com contorno,
  // ícones (ninho, fungo, casulo, pena, vagalume) e as passagens que ainda
  // levam a lugar desconhecido. Arrasta para mover, pinça/rodinha para zoom.
  var MAPA = { esc: 0, cx: 0, cy: 0 };
  function abrirMapa(abrir) {
    if (abrir && estado === 'jogando') {
      estado = 'mapa'; soltarTudo();
      el.mapa.style.display = '';
      var S = sala.S;
      MAPA.cx = S.mx + cor.x; MAPA.cy = S.my + sala.H - cor.y;   // centra na coruja
      MAPA.esc = 0;
      desenharMapa();
    } else if (!abrir && estado === 'mapa') {
      estado = 'jogando'; el.mapa.style.display = 'none'; tAnt = 0;
    }
  }
  function moverMapa(dx, dy) { if (!MAPA.esc) return; MAPA.cx -= dx / MAPA.esc; MAPA.cy -= dy / MAPA.esc; desenharMapa(); }
  function zoomMapa(f) { if (!MAPA.esc) return; MAPA.esc = clamp(MAPA.esc * f, 3, 40); desenharMapa(); }
  function corSala(id) { var a = ATMOS[id] || ATMOS.casulo; return a.mapa; }
  function desenharMapa() {
    var cv = el.mapaCv, pw = el.palco.offsetWidth, ph = el.palco.offsetHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (cv.width !== Math.round(pw * dpr)) { cv.width = Math.round(pw * dpr); cv.height = Math.round(ph * dpr); cv.style.width = pw + 'px'; cv.style.height = ph + 'px'; }
    var x = cv.getContext('2d'), W = cv.width, H = cv.height;
    if (!MAPA.esc) MAPA.esc = Math.min(W / 70, H / 36) / dpr;   // ~70 células na largura
    var e = MAPA.esc * dpr, ox = W / 2 - MAPA.cx * e, oy = H / 2 - MAPA.cy * e;
    function X(gx) { return ox + gx * e; }
    function Y(gy) { return oy + gy * e; }
    // fundo: membrana escura com vinheta
    var g = x.createRadialGradient(W / 2, H / 2, H * 0.1, W / 2, H / 2, W * 0.7);
    g.addColorStop(0, '#0d1b1d'); g.addColorStop(1, '#020506');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(120,180,170,.05)'; x.lineWidth = 1;
    for (var gl = Math.floor(-ox / e / 5) * 5; X(gl) < W; gl += 5) { x.beginPath(); x.moveTo(X(gl), 0); x.lineTo(X(gl), H); x.stroke(); }
    for (gl = Math.floor(-oy / e / 5) * 5; Y(gl) < H; gl += 5) { x.beginPath(); x.moveTo(0, Y(gl)); x.lineTo(W, Y(gl)); x.stroke(); }
    var ids = Object.keys(SALAS), visit = ids.filter(function (k) { return prog.visitadas[k]; });
    function vazio(S, k, r, c) {
      if (r < 0 || c < 0 || r >= S.mapa.length || c >= S.mapa[0].length) return false;
      var ch = S.mapa[r][c];
      return ch !== '#' && ch !== '^' && !(ch === 'P' && !prog.paredes[k]);
    }
    // salas vizinhas ainda não visitadas: só o contorno pontilhado (sabe-se que existe uma porta ali)
    visit.forEach(function (k) {
      Object.keys(SALAS[k].saidas).forEach(function (sk) {
        var id = SALAS[k].saidas[sk][0];
        if (!SALAS[id] || prog.visitadas[id]) return;
        var R = SALAS[id];
        x.setLineDash([e * 0.6, e * 0.5]); x.strokeStyle = 'rgba(160,200,190,.25)'; x.lineWidth = Math.max(1, e * 0.15);
        x.strokeRect(X(R.mx) + e, Y(R.my) + e, (R.mapa[0].length - 2) * e, (R.mapa.length - 2) * e);
        x.setLineDash([]);
      });
    });
    visit.forEach(function (k) {
      var S = SALAS[k], atual = k === sala.id, cor0 = corSala(k), r, c;
      // miolo da sala
      x.fillStyle = atual ? cor0[1] : cor0[0];
      for (r = 0; r < S.mapa.length; r++) for (c = 0; c < S.mapa[r].length; c++) {
        if (vazio(S, k, r, c)) x.fillRect(X(S.mx + c) - 0.5, Y(S.my + r) - 0.5, e + 1, e + 1);
      }
      // contorno (onde vazio encosta em parede)
      x.strokeStyle = atual ? '#cfeee6' : '#8fb9b0'; x.lineWidth = Math.max(1.2, e * 0.18); x.lineCap = 'round';
      x.beginPath();
      for (r = 0; r < S.mapa.length; r++) for (c = 0; c < S.mapa[r].length; c++) {
        if (!vazio(S, k, r, c)) continue;
        var gx = S.mx + c, gy = S.my + r;
        if (!vazio(S, k, r - 1, c) && r > 0) { x.moveTo(X(gx), Y(gy)); x.lineTo(X(gx + 1), Y(gy)); }
        if (!vazio(S, k, r + 1, c) && r < S.mapa.length - 1) { x.moveTo(X(gx), Y(gy + 1)); x.lineTo(X(gx + 1), Y(gy + 1)); }
        if (!vazio(S, k, r, c - 1) && c > 0) { x.moveTo(X(gx), Y(gy)); x.lineTo(X(gx), Y(gy + 1)); }
        if (!vazio(S, k, r, c + 1) && c < S.mapa[r].length - 1) { x.moveTo(X(gx + 1), Y(gy)); x.lineTo(X(gx + 1), Y(gy + 1)); }
      }
      x.stroke();
      // plataformas e espinhos
      for (r = 0; r < S.mapa.length; r++) for (c = 0; c < S.mapa[r].length; c++) {
        var ch = S.mapa[r][c];
        if (ch === '=') { x.fillStyle = '#d6ebe4'; x.fillRect(X(S.mx + c), Y(S.my + r), e + 0.5, Math.max(1.5, e * 0.22)); }
        else if (ch === '^') { x.fillStyle = '#c0504a'; x.beginPath(); x.moveTo(X(S.mx + c), Y(S.my + r + 1)); x.lineTo(X(S.mx + c + 0.5), Y(S.my + r + 0.3)); x.lineTo(X(S.mx + c + 1), Y(S.my + r + 1)); x.fill(); }
      }
      // ícones
      for (r = 0; r < S.mapa.length; r++) for (c = 0; c < S.mapa[r].length; c++) {
        ch = S.mapa[r][c];
        var ix = X(S.mx + c + 0.5), iy = Y(S.my + r + 0.5), uid = k + ':' + c + ':' + r, raio = Math.max(3 * dpr, e * 0.55);
        if (ch === 'N') iconeMapa(x, 'ninho', ix, iy, raio * 1.6);
        else if (ch === 'F') iconeMapa(x, 'fungo', ix, iy, raio);
        else if (ch === 'C') iconeMapa(x, prog.casulos[uid] ? 'casuloaberto' : 'casulo', ix, iy, raio * 1.2);
        else if (ch === 'V' && !prog.vagas[uid]) iconeMapa(x, 'vagalume', ix, iy, raio);
        else if (ch === 'E' && !prog.hab.planar) iconeMapa(x, 'pena', ix, iy, raio * 1.3);
      }
      if (S.chefe && !prog.chefes[S.chefe]) iconeMapa(x, 'chefe', X(S.mx + S.mapa[0].length / 2), Y(S.my + S.mapa.length / 2), Math.max(8 * dpr, e * 2.2));
      // portas para o desconhecido: seta pulsante
      Object.keys(S.saidas).forEach(function (sk) {
        var id = S.saidas[sk][0];
        if (id === 'fim' || !SALAS[id] || prog.visitadas[id]) return;
        var lado = sk[0], mm = S.mapa, HH = mm.length, WW = mm[0].length, lista = [];
        for (var i = 0; i < (lado === 'e' || lado === 'd' ? HH : WW); i++) {
          var ch2 = lado === 'e' ? mm[i][0] : lado === 'd' ? mm[i][WW - 1] : lado === 'c' ? mm[0][i] : mm[HH - 1][i];
          if (ch2 !== '#' && ch2 !== 'P' && ch2 !== '^') lista.push(i);
        }
        if (!lista.length) return;
        var m = lista[Math.floor(lista.length / 2)], ax = lado === 'e' ? S.mx - 0.6 : lado === 'd' ? S.mx + WW + 0.6 : S.mx + m + 0.5;
        var ay = lado === 'c' ? S.my - 0.6 : lado === 'b' ? S.my + HH + 0.6 : S.my + m + 0.5;
        iconeMapa(x, 'saida', X(ax), Y(ay), Math.max(5 * dpr, e * 0.9), lado);
      });
    });
    // nomes das salas
    visit.forEach(function (k) {
      var S = SALAS[k], fs = Math.round(clamp(e * 1.5, 11 * dpr, 22 * dpr));
      x.font = '800 ' + fs + 'px Syne, "DM Sans", sans-serif'; x.textAlign = 'center';
      x.fillStyle = 'rgba(0,0,0,.6)'; x.fillText(S.nome.toUpperCase(), X(S.mx + S.mapa[0].length / 2) + dpr, Y(S.my) - fs * 0.35 + dpr);
      x.fillStyle = k === sala.id ? '#ffe2b8' : 'rgba(214,236,228,.85)';
      x.fillText(S.nome.toUpperCase(), X(S.mx + S.mapa[0].length / 2), Y(S.my) - fs * 0.35);
    });
    // a coruja: o rosto do atlas, com halo
    var S2 = sala.S, px = X(S2.mx + cor.x), py = Y(S2.my + sala.H - cor.y - 0.5), rr = Math.max(9 * dpr, e * 1.4);
    var hg = x.createRadialGradient(px, py, 0, px, py, rr * 1.8);
    hg.addColorStop(0, 'rgba(255,170,80,.55)'); hg.addColorStop(1, 'rgba(255,170,80,0)');
    x.fillStyle = hg; x.beginPath(); x.arc(px, py, rr * 1.8, 0, Math.PI * 2); x.fill();
    if (AST && AST.coruja) {
      var cw = AST.coruja.width / 4;
      x.drawImage(AST.coruja, 0, 0, cw, cw * 0.62, px - rr, py - rr * 1.05, rr * 2, rr * 1.24);
    }
  }
  // ícones do mapa: imagem do HUD quando existe, senão desenho simples
  function iconeMapa(x, tipo, ix, iy, r, lado) {
    var im = AST && AST[{ ninho: 'ui/ic-ninho', fungo: 'ui/ic-fungo', casulo: 'ui/ic-casulo', vagalume: 'ui/ic-vagalume', pena: 'ui/ic-pena' }[tipo]];
    if (im) { x.drawImage(im, ix - r, iy - r, r * 2, r * 2); return; }
    x.save(); x.translate(ix, iy);
    if (tipo === 'ninho') { x.fillStyle = '#ffb45a'; x.beginPath(); x.moveTo(-r, 0); x.lineTo(0, -r * 0.9); x.lineTo(r, 0); x.lineTo(r * 0.7, 0); x.lineTo(r * 0.7, r * 0.8); x.lineTo(-r * 0.7, r * 0.8); x.lineTo(-r * 0.7, 0); x.fill(); }
    else if (tipo === 'fungo') { x.fillStyle = '#59e8c9'; x.beginPath(); x.arc(0, 0, r * 0.6, Math.PI, 0); x.fill(); x.fillRect(-r * 0.12, 0, r * 0.24, r * 0.6); }
    else if (tipo === 'casulo' || tipo === 'casuloaberto') { x.fillStyle = tipo === 'casulo' ? '#ff8a4a' : '#5d6a68'; x.beginPath(); x.ellipse(0, 0, r * 0.5, r * 0.75, 0, 0, Math.PI * 2); x.fill(); }
    else if (tipo === 'vagalume') { x.fillStyle = '#ffe98c'; x.beginPath(); x.arc(0, 0, r * 0.45, 0, Math.PI * 2); x.fill(); }
    else if (tipo === 'pena') { x.strokeStyle = '#ffd08a'; x.lineWidth = r * 0.25; x.beginPath(); x.moveTo(-r * 0.5, r * 0.7); x.quadraticCurveTo(r * 0.2, 0, r * 0.4, -r * 0.8); x.stroke(); }
    else if (tipo === 'chefe') {
      x.fillStyle = 'rgba(200,40,60,.85)'; x.beginPath(); x.ellipse(0, 0, r, r * 0.55, 0, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#ffd27a'; x.beginPath(); x.arc(0, 0, r * 0.32, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#100204'; x.beginPath(); x.ellipse(0, 0, r * 0.08, r * 0.28, 0, 0, Math.PI * 2); x.fill();
    }
    else if (tipo === 'saida') {
      var ang = { e: Math.PI, d: 0, c: -Math.PI / 2, b: Math.PI / 2 }[lado] || 0, pul = 0.8 + Math.sin(tempoGlobal * 4) * 0.2;
      x.rotate(ang); x.fillStyle = 'rgba(170,220,255,' + (0.6 + 0.3 * pul) + ')';
      x.beginPath(); x.moveTo(r * pul, 0); x.lineTo(-r * 0.5, -r * 0.6); x.lineTo(-r * 0.2, 0); x.lineTo(-r * 0.5, r * 0.6); x.fill();
    }
    x.restore();
  }

  /* ══════════════════════════════════════════════════════════════
     DESENHO
  ══════════════════════════════════════════════════════════════ */
  // câmera presa na sala: nunca mostra o lado de fora das paredes
  function alvoCamera(fuga, perto, foco) {
    var c = cor, hh = Math.tan(FOV * Math.PI / 360) * G.camZ, hw = hh * G.cam.aspect;
    var ax = fuga ? c.x - 1.8 - perto * 0.6 : c.x + c.lado * 1.4 + c.vx * 0.25;
    // luta: enquadra a coruja e a ponta dos braços do chefe (a coruja nunca sai da tela)
    if (foco !== undefined) ax = clamp((c.x + foco) / 2, c.x - hw + 2.2, c.x + hw - 2.2);
    var ay = c.y + 0.9 + (c.vy < -8 ? -1.6 : 0);   // caindo: olha para baixo
    ax = sala.W > hw * 2 ? clamp(ax, hw, sala.W - hw) : sala.W / 2;
    ay = sala.H > hh * 2 ? clamp(ay, hh, sala.H - hh) : sala.H / 2;
    return { x: ax, y: ay + 0.5 };   // a câmera mira 0,5 m abaixo de onde está
  }
  function mirarCamera() {
    var a = alvoCamera(false, 0);
    G.camX = a.x; G.camY = a.y;
  }

  function poseAtual() {
    var c = cor;
    if (!c) return 'parado';
    if (c.tDano > 0) return 'dano';
    if (c.tGolpe > 0) return 'golpe';
    if (c.tEsq > 0) return 'planar';
    if (!c.chao) {
      if (c.planando) return 'planar';
      if (c.vy < -12) return 'mergulho';
      return 'pulo';
    }
    if (c.tAgacha > 0 || (c.buffer > 0)) return 'agachar';
    if (c.tOlhar > 0) return 'olhar';
    if (Math.abs(c.vx) > 0.3) return (Math.floor(c.tAnda * 7) % 2) ? 'andar' : 'parado';
    if (c.calma < 0.3) return 'susto';
    if (c.brasa < 0.2 && c.tParado > 1.5) return 'cansada';
    return 'parado';
  }

  function desenhar(dt) {
    var c = cor || { x: 1.4, y: 0, lado: 1, vx: 0, brasa: 1, calma: 1, vida: 5, chao: true, tParado: 0, tAnda: 0, invul: 0, tEsq: 0 };
    var t = tempoGlobal;
    // ── pose da coruja
    var nomePose = poseAtual(), pz = POSES[nomePose];
    G.tCor.offset.set((pz.i % 4) / 4, 1 - (Math.floor(pz.i / 4) + 1) / 3);
    // quadro do vídeo (andar, planar, parado) quando a animação existe
    var clipe = null;
    if (ANIM.andar && c.chao && Math.abs(c.vx) > 0.3 && (nomePose === 'andar' || nomePose === 'parado')) clipe = 'andar';
    else if (ANIM.planar && nomePose === 'planar' && c.planando) clipe = 'planar';
    // parada: pose estática (os dois pés no chão) + respiração; o clipe 'parado' do vídeo está sempre em passada
    var matCor = clipe ? G.animMats[clipe] : G.corMat;
    if (G.corMesh.material !== matCor) G.corMesh.material = matCor;
    if (clipe) {
      var an = ANIM[clipe], tq = clipe === 'andar' ? c.tAnda * an.fps * clamp(Math.abs(c.vx) / VEL, 0.6, 1.3) : t * an.fps, qq = Math.floor(tq) % an.n;
      matCor.map.offset.set((qq % an.cols) / an.cols, 1 - (Math.floor(qq / an.cols) + 1) / an.rows);
      pz = { lx: an.lx, ly: an.ly };
    }
    var bob = clipe ? 0 : (c.chao && Math.abs(c.vx) > 0.3) ? Math.abs(Math.sin(c.tAnda * 14)) * 0.05 : Math.sin(t * 2.2) * 0.012;
    var m = G.corMesh;
    m.position.x = c.x; m.position.y = c.y + bob;
    // estica no pulo, achata no pouso (volta sozinha)
    c.estica = (c.estica || 0) * Math.pow(0.0008, dt);
    var es = c.estica + (c.planando ? Math.sin(t * 9) * 0.03 : 0) + (c.chao && nomePose === 'parado' && Math.abs(c.vx) <= 0.3 ? Math.sin(t * 2.2) * 0.014 : 0);
    var escAnim = clipe && ANIM[clipe].esc || 1;
    m.scale.x = c.lado * (c.tEsq > 0 ? 1.25 : 1) * (1 - es * 0.7) * escAnim;
    m.scale.y = (c.tEsq > 0 ? 0.85 : 1) * (1 + es) * escAnim;
    // poeira ao correr
    if (c.chao && Math.abs(c.vx) > 3 && Math.random() < dt * 6) poeira(c.x - c.lado * 0.2, c.y, 1);
    m.visible = !(c.invul > 0 && c.tEsq <= 0 && Math.floor(t * 16) % 2 === 0 && c.tDano <= 0);
    m.rotation.z = c.chao ? 0 : clamp(-c.vx * 0.02 * c.lado, -0.12, 0.12) * c.lado;
    // rastro da esquiva
    if (c.tEsq > 0) G.rastro.unshift({ x: c.x, y: c.y, t: 0.18 });
    G.rastro.length = Math.min(G.rastro.length, G.fantasmas.length);
    G.fantasmas.forEach(function (f, i) {
      var r = G.rastro[i];
      if (r) r.t -= dt;
      f.visible = !!(r && r.t > 0);
      if (f.visible) { f.position.set(r.x, r.y, 0.25 - i * 0.01); f.scale.x = c.lado; f.material.opacity = r.t * 1.8; }
    });

    // ── brasa: luz real + brilho
    var balanco = Math.sin(t * 2.1) * 0.02 + (c.chao && Math.abs(c.vx) > 0.3 ? Math.sin(c.tAnda * 14) * 0.035 : 0);
    var lx = c.x + ((pz.lx - 0.5) * CEL + balanco) * c.lado, ly = c.y + bob + (1 - pz.ly) * CEL - 0.03;
    var tremor = 0.9 + Math.sin(t * 23) * 0.05 + Math.sin(t * 37.3) * 0.04 + (Math.random() - 0.5) * 0.06;
    var f = c.brasa;
    G.luz.position.set(lx, ly + 0.1, 1.4);
    G.luz.intensity = (3 + 7 * f) * tremor;
    G.luz.distance = 5 + 7 * f;
    G.brasa.position.set(lx, ly, 0.45);
    var bs = (0.4 + 0.8 * f) * tremor;
    G.brasa.scale.set(bs, bs, 1);
    G.brasa.material.opacity = 0.55 + 0.45 * f;

    // ── corte do golpe
    var co = jogo && jogo.corte;
    if (co && co.t < 0.16) {
      co.t += dt;
      var k = co.t / 0.16, s = 1.5 + k * 0.5;
      G.corte.visible = true;
      G.corte.material.opacity = (1 - k) * 0.95;
      if (co.baixo) { G.corte.position.set(c.x, c.y - 0.15, 0.4); G.corte.rotation.z = -Math.PI / 2; G.corte.scale.set(s, s * co.lado, 1); }
      else { G.corte.position.set(c.x + co.lado * 0.85, c.y + 0.5, 0.4); G.corte.rotation.z = 0; G.corte.scale.set(s * co.lado, s, 1); }
    } else G.corte.visible = false;

    // ── larva
    sala.larvas.forEach(function (l) {
      if (l.est === 'fora') return;
      var lm = l.mesh;
      var parada = l.est === 'cansada' || l.est === 'atordoa' || l.est === 'sumindo';
      var mat = parada ? G.larvaMats[2] : G.larvaMats[(Math.floor(l.tPasso * 3) % 2) ? 1 : 0];
      if (lm.material !== mat) lm.material = mat;
      var treme = l.est === 'prepara' ? (Math.random() - 0.5) * 0.12 : 0;
      lm.position.set(l.x + treme, l.y, 0.15);
      lm.scale.x = l.lado < 0 ? 1 : -1;     // a imagem olha para a esquerda
      lm.scale.y = (l.est === 'prepara' ? 1.08 : 1) + Math.sin(l.tPasso * 4) * 0.025;
      var op = l.est === 'sumindo' ? Math.max(0, l.t) : 1;
      mat.opacity = op;
      mat.emissive.setHex(l.flash > 0 ? 0xffffff : 0x3a3040);
      // isca brilhando na ponta da antena; acende forte quando ela se arma
      var hL = 1.9 * AST.larva1.height / AST.larva1.width;
      l.isca.position.set(l.x - (0.5 - 0.09) * 1.9 * (l.lado < 0 ? 1 : -1), l.y + hL * 0.78 + Math.sin(t * 3) * 0.04, 0.3);
      var pulso = l.est === 'prepara' ? 1.6 : 0.75 + Math.sin(t * 5) * 0.25;
      l.isca.material.opacity = (parada ? 0.25 : Math.min(1, pulso)) * op;
      var is = l.est === 'prepara' ? 1.5 : 0.9;
      l.isca.scale.set(is, is, 1);
    });

    // ── a Coisa
    var perto = 0;
    if (sala.chefe) desenharChefe(dt, t);
    else if (G.coisa.visible && coisa && GRADE) {
      var k = coisa, by = corpoY(), nomeC = clipeAtual(), inf = infoClipe(nomeC), mt = G.coisaMats[nomeC];
      G.coisa.rotation.z = 0; G.coisa.scale.set(1, 1, 1); mt.opacity = 1; mt.color.setHex(0xe2d8d8);
      perto = pertoCoisa();
      if (G.coisa.material !== mt) G.coisa.material = mt;
      var q = k.q % inf.n;
      mt.map.offset.set((q % inf.cols) / inf.cols, 1 - (Math.floor(q / inf.cols) + 1) / inf.rows);
      var tr = k.est === 'arma' ? (Math.random() - 0.5) * 0.12 : 0;
      G.coisa.position.set(k.x + tr, by + tr, 0.75);
      // gotas pingando da frente
      G.tGota -= dt;
      if (G.tGota <= 0 && k.ativa) {
        G.tGota = 0.12;
        var gl = null;
        for (var gi = 0; gi < G.gotas.length; gi++) if (G.gotas[gi].vida <= 0) { gl = G.gotas[gi]; break; }
        if (gl) {
          gl.x = frenteCoisa() - 0.5 - Math.random() * 4; gl.y = by - Math.random() * 2.5;
          gl.vy = 0; gl.vida = 1.2; gl.s.visible = true;
        }
      }
      G.gotas.forEach(function (g) {
        if (g.vida <= 0) return;
        g.vida -= dt; g.vy -= 9 * dt; g.y += g.vy * dt;
        g.s.position.set(g.x, g.y, 0.9);
        g.s.scale.set(0.12, 0.26 + Math.min(0.3, -g.vy * 0.04), 1);
        g.s.material.opacity = Math.min(1, g.vida * 2);
        if (g.vida <= 0) g.s.visible = false;
      });
      var bote = k.est === 'arma' || k.est === 'investida';
      G.luzCoisa.position.set(frenteCoisa() - 1.5, by + 0.3, 1.6);
      G.luzCoisa.intensity = k.ativa ? (bote ? 8 : 3.5) + Math.sin(t * 3) : 0;
      som.ronco(k.ativa ? Math.max(perto, 0.25) : 0);
    }

    // ── olhos de parede, dedos, membranas, bichos do Ninho
    sala.olhos.forEach(function (o) {
      var grita = o.grito > 0, f = o.aberto < 0.35 ? 2 : (o.aberto < 0.8 ? 1 : (grita || o.mira > 0.45 ? 3 : 0));
      if (o.f !== f) { o.f = f; o.mesh.material = o.mats[f]; }
      o.mesh.scale.set(grita ? 1.12 : 1, grita ? 1.12 : 1, 1);
      o.mats.forEach(function (m) { m.emissive.setHex(o.flash > 0 ? 0xffffff : 0x7a5058); });
      // o olho acompanha a coruja só um pouquinho (o desenho já tem a pupila)
      o.mesh.position.set(o.x + o.px * 0.07 + (grita ? (Math.random() - 0.5) * 0.08 : 0), o.y + o.py * 0.03, -0.3);
      o.glow.material.opacity = grita ? 0.6 : o.mira * 0.5;
      var gs = 2.2 + o.mira * 1.6 + (grita ? 1.2 : 0); o.glow.scale.set(gs, gs * 0.7, 1);
    });
    sala.dedos.forEach(function (d) {
      var f = d.h < 0.4 ? 0 : (d.h < 0.85 ? 1 : 2);
      d.mesh.visible = d.h > 0.04;
      if (d.f !== f) { d.f = f; d.mesh.material = G.mats.dedo[f]; }
      d.mesh.position.x = d.x + (d.h < 0.15 && d.h > 0.05 ? (Math.random() - 0.5) * 0.06 : Math.sin(t * 7 + d.x) * 0.03 * d.h);
      d.mesh.rotation.z = Math.sin(t * 3 + d.x * 2) * 0.04 * d.h;
    });
    Object.keys(sala.memb).forEach(function (tp) {
      var mb = sala.memb[tp];
      mb.mat.opacity = aprox(mb.mat.opacity, mb.fechada ? 0.95 : 0, dt * 2);
      mb.mesh.visible = mb.mat.opacity > 0.01;
      mb.mat.emissiveIntensity = 1 + Math.sin(t * 2.4) * 0.3;
    });
    sala.bichosV.forEach(function (b) { b.m.position.y += Math.sin(t * 3 + b.f) * 0.002; b.m.scale.y = 1 + Math.abs(Math.sin(t * 2 + b.f)) * 0.04; });
    // calma muito baixa: pares de olhinhos vermelhos piscam no escuro (não existem)
    if (c.calma < 0.3 && Math.random() < dt * 1.4) {
      var ax = G.camX + (Math.random() - 0.5) * 14, ay = G.camY + (Math.random() - 0.5) * 6;
      soltarFx('olhinho', ax, ay, 0, 0, 1.3, 0.16, 0xff3040); soltarFx('olhinho', ax + 0.26, ay, 0, 0, 1.3, 0.16, 0xff3040);
    }

    // ── fungos pulsando, vagalumes flutuando, saída
    sala.saidas.forEach(function (sd, i) { sd.s.material.opacity = (sd.fim ? 0.7 : 0.28) + Math.sin(t * 0.9 + i) * 0.1; });
    sala.fungos.forEach(function (fg, i) { fg.brilho.material.opacity = 0.4 + Math.sin(t * 1.7 + i) * 0.15; });
    if (sala.ninho) sala.ninho.brilho.material.opacity = 0.4 + Math.sin(t * 1.3) * 0.12;
    if (sala.pena && sala.pena.mesh.visible) {
      var pb = Math.sin(t * 2) * 0.12;
      sala.pena.mesh.position.y = sala.pena.y + pb; sala.pena.mesh.rotation.z = Math.sin(t * 1.4) * 0.15;
      sala.pena.brilho.position.y = sala.pena.y + pb; sala.pena.brilho.material.opacity = 0.5 + Math.sin(t * 4) * 0.2;
    }
    sala.casulos.forEach(function (k) {
      if (k.aberto) return;
      k.mesh.material.emissive.setHex(k.flash > 0 ? 0xffffff : 0x3a2a34);
      k.mesh.rotation.z = k.treme > 0 ? Math.sin(t * 60) * 0.06 : Math.sin(t * 1.1 + k.x) * 0.015;
      k.mesh.scale.y = 1 + Math.sin(t * 2.3 + k.x) * 0.02;   // respira
    });
    sala.vagas.forEach(function (v, i) {
      v.s.position.set(v.x + Math.sin(t * 1.3 + i) * 0.25, v.y + Math.sin(t * 2.1 + i) * 0.18, 0.2);
      var kk = 0.45 + Math.abs(Math.sin(t * 6 + i)) * 0.35; v.s.scale.set(kk, kk, 1);
    });

    // ── parede falsa se desfazendo
    if (sala.matFalsa && sala.aberta && sala.meshFalsa.visible) {
      sala.matFalsa.opacity = Math.max(0, sala.matFalsa.opacity - dt * 1.2);
      if (sala.matFalsa.opacity <= 0) sala.meshFalsa.visible = false;
    }

    // ── anel do piado
    G.tAnel += dt;
    if (G.tAnel < 1.1) {
      var r = 1 + G.tAnel * 16;
      G.anel.scale.set(r, r, 1);
      G.anel.position.set(c.x, c.y + 0.6, 0.5);
      G.anel.material.opacity = (1 - G.tAnel / 1.1) * 0.9;
    } else G.anel.material.opacity = 0;

    // ── câmera: segue com atraso, olha à frente (mais ainda na fuga)
    // na fuga a câmera recua conforme a Coisa chega perto: ver ela vindo é o medo
    var fuga = coisa && coisa.ativa, ch = sala.chefe, lutando = !!(ch && ch.ativo && ch.est !== 'morre');
    var foco = lutando ? (ch.rot ? ch.alvoX : ch.bx - pontaChefe(ch)) : undefined;
    var alvo = alvoCamera(fuga, perto, foco);
    G.camX = lerp(G.camX, alvo.x, Math.min(1, dt * 3));
    G.camY = lerp(G.camY, alvo.y, Math.min(1, dt * (c.vy < -8 ? 5 : 2.6)));
    var calma = c.calma, sh = (calma < 0.35 ? (0.35 - calma) * 0.12 : 0) + perto * 0.06;
    if (jogo) { sh += jogo.shake * 0.5; jogo.shake = Math.max(0, jogo.shake - dt * 1.5); }
    // na fuga a câmera afasta um pouco para caber a Coisa inteira
    G.camZ = lerp(G.camZ, fuga || lutando ? CAM_Z + 3 : CAM_Z, Math.min(1, dt * 1.5));
    // a câmera respira de leve (nada fica parado de verdade)
    var resp = Math.sin(t * 0.6) * 0.06, resp2 = Math.sin(t * 0.37) * 0.05;
    G.cam.position.set(G.camX + resp2 + (Math.random() - 0.5) * sh, G.camY + resp + (Math.random() - 0.5) * sh, G.camZ);
    vidaDoCenario(dt, t);
    G.cam.lookAt(G.camX, G.camY - 0.5, 0);
    G.frente.position.y = G.camY - 0.3;
    // com a câmera afastada, a frente cresce junto para manter o mesmo enquadramento
    // (um pouco maior que o quadro: a moldura fica mais nas bordas)
    var fs = (G.camZ - 4) / (CAM_Z - 4) * 1.5; G.frente.scale.set(fs, fs, 1);

    // ── HUD e efeitos (DOM)
    el.brasa.style.width = (f * 100).toFixed(1) + '%';
    el.calma.style.width = (calma * 100).toFixed(1) + '%';
    el.barraBrasa.classList.toggle('ab-baixa', f < 0.2);
    el.barraCalma.classList.toggle('ab-baixa', calma < 0.3);
    var vm = prog ? vidaMax() : VIDA_MAX;
    for (var i = 0; i < el.penas.length; i++) { el.penas[i].classList.toggle('ab-perdida', i >= c.vida); el.penas[i].style.display = i < vm ? '' : 'none'; }
    if (sala.chefe && sala.chefe.ativo) el.chefeVida.style.width = (Math.max(0, sala.chefe.vida) / CH_VIDA * 100).toFixed(1) + '%';
    if (prog) { el.vaga.textContent = contar(prog.vagas); el.nCas.textContent = contar(prog.casulos); }
    var dist = clamp((0.6 - calma) / 0.6, 0, 1);
    el.fx.style.opacity = dist.toFixed(2);
    el.caca.style.opacity = perto.toFixed(2);
    if (dist > 0.45 && Math.random() < dt * 2.5) glifo();

    G.renderer.render(G.cena, G.cam);
  }

  function desenharChefe(dt, t) {
    var k = sala.chefe;
    var vis = GRADE && k.est !== 'dorme' && k.est !== 'fim';
    G.coisa.visible = vis;
    k.aviso.material.opacity = 0;
    if (!vis) { G.luzCoisa.intensity = 0; return; }
    var mt = G.coisaMats.mao, inf = infoClipe('mao'), q = k.q % inf.n;
    if (G.coisa.material !== mt) G.coisa.material = mt;
    mt.map.offset.set((q % inf.cols) / inf.cols, 1 - (Math.floor(q / inf.cols) + 1) / inf.rows);
    var tr = k.est === 'arma' || k.est === 'presa' ? (Math.random() - 0.5) * 0.1 : 0;
    var bob = k.rot ? 0 : Math.sin(t * 1.6) * 0.1;
    G.coisa.position.set(k.bx + tr, k.by + bob + tr, 0.75);
    // um desenho só: o corpo se mexe por código (respira parada, estica no bote, recua ao armar)
    var esticar = k.est === 'varre' && k.ti < INV_PICO ? 1.08 : 1, recuo = k.est === 'arma' ? 0.96 : 1;
    G.coisa.rotation.z = k.rot + (k.rot ? 0 : Math.sin(t * 1.3) * 0.015);
    G.coisa.scale.set(k.flip * k.esc * esticar * recuo, k.esc * (1 + Math.sin(t * 2.1) * 0.012), 1);
    mt.opacity = k.alpha;
    // mais pálida e arroxeada que a Coisa; furiosa = avermelhada; acerto = branco
    mt.color.setHex(k.flash > 0 ? 0xffffff : (chefeVulneravel(k) ? 0xfff0e0 : (k.fase2 ? 0xffb4ac : 0xe6e0f0)));
    // luz vermelha na ponta dos braços
    var p = pontaChefe(k), lx = k.rot ? k.bx : k.bx - p, ly = k.rot ? k.by - p + 1 : k.by;
    G.luzCoisa.position.set(lx, ly, 1.6);
    G.luzCoisa.intensity = (k.est === 'arma' || k.est === 'mira' ? 9 : 4) * k.alpha + Math.sin(t * 3);
    // sombra vermelha no chão antes de esmagar
    if (k.est === 'mira') {
      var fr = 1 - Math.max(0, k.t) / 1.05;
      k.aviso.position.set(k.alvoX, k.chao + 0.9, 0.6);
      k.aviso.scale.set(chefeAltura(k) * (0.9 + fr * 0.5), 2.6 + fr * 1.5, 1);
      k.aviso.material.opacity = Math.min(1, 0.55 + fr * 0.6 + Math.sin(t * 20) * 0.15);
      G.luzCoisa.position.set(k.alvoX, k.chao + 1.2, 1.2); G.luzCoisa.intensity = 4 + fr * 8;
    }
    som.ronco(k.ativo ? 0.3 : 0);
  }

  var GLIFOS = '⟟⟒⏃⌇⍜⟊⏁⌰⍀⋔⟒⌖⍙⟟⏚';
  function glifo() {
    var s = document.createElement('span');
    var txt = '';
    for (var i = 0; i < 3 + Math.floor(Math.random() * 5); i++) txt += GLIFOS[Math.floor(Math.random() * GLIFOS.length)];
    s.textContent = txt;
    s.style.left = (8 + Math.random() * 84) + '%'; s.style.top = (10 + Math.random() * 70) + '%';
    s.style.fontSize = (2 + Math.random() * 3) + 'em';
    el.glifos.appendChild(s);
    setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 1400);
  }

  /* ══════════════════════════════════════════════════════════════
     LAÇO
  ══════════════════════════════════════════════════════════════ */
  function laco(t) {
    raf = requestAnimationFrame(laco);
    var dt = tAnt ? (t - tAnt) / 1000 : 0.016;
    tAnt = t;
    if (dt > 0.05) dt = 0.05;
    tempoGlobal += dt;
    padPoll();
    if (estado === 'jogando') {
      // hitstop: congela a simulação um instante no acerto/dano
      if (jogo.hitstop > 0) jogo.hitstop -= dt;
      else atualizar(dt);
      var pc = pertoCoisa();
      var pl = sala.larvas.some(function (l) { return l.est !== 'fora' && Math.abs(l.x - cor.x) < 4 && Math.abs(l.y - cor.y) < 2.5; });
      var perigo = Math.max(pc, clamp(1 - cor.calma, 0, 1) * 0.6 + (pl ? 0.3 : 0), sala.chefe && sala.chefe.ativo ? 0.75 : 0, sala.vigiada ? 0.45 : 0);
      som.quadro(dt, clamp(perigo, 0, 1));
    }
    if (estado !== 'mapa') desenhar(dt);
  }

  function iniciarMundo() {
    T = window.NPTHREE;
    if (!G) montarCena();
    layout();
    // cenário de fundo da tela de título: a primeira sala, sem salvar nada
    if (!sala) {
      prog = progNovo(); novoJogo();
      montarSala(SALA_INICIO);
      cor.x = sala.inicio.x; cor.y = sala.inicio.y; mirarCamera();
    }
    el.carregando.style.display = 'none';
    if (estado !== 'jogando' && estado !== 'mapa') {
      el.titulo.style.display = ''; el.toque.style.display = 'none'; el.hud.style.display = 'none';
      el.continuar.style.display = progLer() ? '' : 'none';
    }
    tAnt = 0;
    if (!raf) raf = requestAnimationFrame(laco);
  }

  function preparar() {
    if (!montado && !montarDom()) return;
    if (!ativo) {
      ativo = true;
      window.addEventListener('resize', aoRedimensionar);
      window.addEventListener('orientationchange', aoRedimensionar);
      window.addEventListener('keydown', aoTecla, true);
      window.addEventListener('keyup', aoSoltar, true);
      window.addEventListener('blur', soltarTudo);
      document.addEventListener('visibilitychange', aoVisibilidade);
      window.addEventListener('gamepadconnected', aoPadLigou);
      window.addEventListener('gamepaddisconnected', aoPadDesligou);
    }
    travarPaisagem();
    layout(); setTimeout(layout, 120); setTimeout(layout, 400);
    if (G) { iniciarMundo(); return; }
    el.carregando.style.display = '';
    carregarThree().then(function () {
      T = window.NPTHREE;
      return carregarAssets(function (f) { el.carregando.textContent = 'Abrindo a nave… ' + Math.round(f * 100) + '%'; });
    }).then(function () {
      if (!ativo) return;
      try { iniciarMundo(); }
      catch (e) { el.carregando.textContent = 'Seu aparelho não conseguiu abrir o 3D deste jogo.'; if (window.console) console.error(e); }
    }).catch(function () {
      el.carregando.textContent = 'Não foi possível carregar o jogo. Verifique a conexão e tente de novo.';
    });
  }

  function parar() {
    if (!ativo) return;
    ativo = false;
    cancelAnimationFrame(raf); raf = 0;
    som.caixa(false); som.suspender(); soltarTudo();
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {}
    window.removeEventListener('resize', aoRedimensionar);
    window.removeEventListener('orientationchange', aoRedimensionar);
    window.removeEventListener('keydown', aoTecla, true);
    window.removeEventListener('keyup', aoSoltar, true);
    window.removeEventListener('blur', soltarTudo);
    document.removeEventListener('visibilitychange', aoVisibilidade);
    window.removeEventListener('gamepadconnected', aoPadLigou);
    window.removeEventListener('gamepaddisconnected', aoPadDesligou);
    padSoltar(); padFocar(null);
  }

  window.AbduzidaGame = {
    preparar: preparar, parar: parar,
    // Só para testes automáticos
    _estado: function () { return { estado: estado, cor: cor, sala: sala, coisa: coisa, jogo: jogo, prog: prog }; },
    _ent: ent, _pad: PAD,
    _comecar: function () { comecar(); },
    _ir: function (x, y) { cor.x = x; cor.y = y; cor.vx = cor.vy = 0; cor.chao = 0; mirarCamera(); },
    _sala: function (id, x, y) { entrarSala(id, x, y); },
    _ocupaChefe: function (x, y) { return sala && sala.chefe ? chefeOcupa(sala.chefe, x, y) : false; }
  };
})();
