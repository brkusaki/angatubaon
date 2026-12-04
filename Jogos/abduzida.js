/* ═══════════════════════════════════════════════════════════════
   ABDUZIDA (nome provisório) — prova F0: uma sala em 2.5D
   ------------------------------------------------------------
   - Doc do projeto: claude/jogo-alienigena-design.md.
   - Ainda NÃO está no hub. Abre pela página de teste
     /Jogos/abduzida-teste.html. Expõe window.AbduzidaGame =
     { preparar, parar } (mesmo contrato dos outros jogos) para entrar
     no hub depois sem mudar nada aqui.
   - Jogabilidade 2D num plano só (z = 0, metros). O desenho é 3D:
     cada imagem do Gemini vira um "cartaz" (plano com textura) em
     profundidades diferentes: fundo z −12, meio z −4, jogo z 0,
     frente z +4. A câmera em perspectiva segue a Corujinha e a
     paralaxe sai de graça.
   - Luz: quase nada de ambiente + UMA PointLight presa na brasa do
     lampião. Intensidade e alcance = combustível da brasa.
   - Three.js: /Jogos/vendor/three-naopare.min.js (window.NPTHREE),
     o mesmo pacote do Não Pare/Ping Pong/Corrida.
   - Celular em pé: o palco gira 90° por CSS (igual ao Não Pare). Os
     botões são DOM, então o navegador cuida do toque girado.
   - Som sintetizado (Web Audio).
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
  var CAM_Z = 8.5; // distância da câmera ao plano do jogo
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
  // Plataformas: tamanho da imagem e a linha do "chão" (px do topo)
  var PLAT = [
    null,
    { w: 249, h: 193, topo: 50 },
    { w: 323, h: 236, topo: 92 },
    { w: 275, h: 204, topo: 65 },
    { w: 316, h: 157, topo: 16 },
    { w: 265, h: 172, topo: 34 },
    { w: 303, h: 232, topo: 75 }
  ];
  // A sala de teste: x = centro, y = altura do chão, l = largura do desenho
  var SALA = {
    larg: 64,
    plats: [
      { s: 4, x: 2.2, y: 0.0, l: 4.6 },
      { s: 1, x: 7.0, y: 0.7, l: 3.4 },
      { s: 3, x: 11.0, y: 1.9, l: 3.6 },
      { s: 2, x: 17.4, y: 1.0, l: 4.6 },   // a larva mora aqui (abismo largo antes: planar)
      { s: 6, x: 22.6, y: 2.5, l: 3.8 },
      { s: 5, x: 26.8, y: 1.3, l: 3.4 },
      { s: 4, x: 32.4, y: 0.4, l: 5.2 },
      // corredor da fuga
      { s: 1, x: 37.6, y: 1.2, l: 3.4 },
      { s: 3, x: 41.8, y: 2.0, l: 3.6 },
      { s: 2, x: 46.6, y: 1.0, l: 4.6 },
      { s: 5, x: 51.0, y: 1.8, l: 3.4 },
      { s: 6, x: 55.0, y: 2.6, l: 3.8 },
      { s: 4, x: 60.2, y: 1.2, l: 5.6 },
      // escondida: só aparece (e só segura) com o piado. Chega pulando
      // da árvore (x 22,6) e planando para a esquerda.
      { s: 4, x: 19.0, y: 4.2, l: 3.0, oculta: true }
    ],
    fungos: [{ x: 1.0, y: 0.0 }, { x: 15.9, y: 1.0 }, { x: 61.4, y: 1.2 }],
    vagalumes: [{ x: 18.6, y: 5.0 }],
    larva: { x: 18.6, y: 1.0, min: 16.0, max: 19.4 },
    saida: 61.8,
    abismo: -4.5,
    // fuga: passou da larva, a Coisa acorda atrás e persegue até a saída
    caca: { gatilho: 21.4, cpX: 21.6, cpY: 2.5 }
  };

  /* ── física da coruja (m, s) ─────────────────────────────────── */
  var GRAV = 27, PULO = 10.6, VEL = 4.3, VEL_AR = 4.6, QUEDA_PLANA = 2.1, QUEDA_MAX = 16;
  var COYOTE = 0.11, BUFFER = 0.13, MEIA_L = 0.27;
  var BRASA_GASTO = 1 / 95, GOLPE_GASTO = 0.03, GOLPE_CD = 0.14;
  var VIDA_MAX = 5;                               // penas (como as máscaras do Hollow Knight)
  var ESQ_VEL = 12.5, ESQ_DUR = 0.17, ESQ_CD = 0.55; // esquiva

  /* ══════════════════════════════════════════════════════════════
     ESTADO
  ══════════════════════════════════════════════════════════════ */
  var el = {}, montado = false, ativo = false, raf = 0, tAnt = 0, girar = false;
  var G = null;            // coisas do Three
  var carregandoThree = null, carregandoAst = null, AST = null;
  var estado = 'titulo';   // titulo | jogando | fim
  var ent = { esq: false, dir: false, pulo: false, puloBorda: false, golpe: false, piado: false, esquiva: false };
  var cor, larva, coisa, jogo, tempoGlobal = 0;

  function novoJogo() {
    cor = { x: SALA.plats[0].x - 0.8, y: 0, vx: 0, vy: 0, chao: true, lado: 1, coyote: 0, buffer: 0,
      planando: false, tGolpe: 0, tDano: 0, tAgacha: 0, tAnda: 0, tParado: 0, invul: 0,
      brasa: 1, calma: 1, vida: VIDA_MAX, cpX: SALA.plats[0].x - 0.8, cpY: 0, piadoCd: 0, tOlhar: 0,
      tEsq: 0, esqCd: 0, esqAr: true };
    larva = { x: SALA.larva.x, y: SALA.larva.y, lado: -1, vx: 0, est: 'patrulha', t: 0, vida: 4, tPasso: 0, alerta: 0, recarga: 0, flash: 0 };
    coisa = { acordou: false, avisou: false, ativa: false, x: -20, vx: 0, est: 'ativa', t: 0, espera: 0, estica: 0, cdBote: 0, agarra: -1, bracos: null };
    jogo = { t: 0, vagalumes: 0, quedas: 0, mortes: 0, pegas: 0, revela: 0, pegos: {}, toast: 0, hitstop: 0, shake: 0, corte: null };
  }

  /* ══════════════════════════════════════════════════════════════
     SOM (Web Audio, sintetizado)
  ══════════════════════════════════════════════════════════════ */
  var som = (function () {
    var ctx = null, mestre = null, mudo = false, drone = null, ronco = null, tBatida = 0;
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
      pouso: function () { ton('sine', 120, 60, 0.12, 0.25); },
      golpe: function () { ruido(0.16, 2200, 0.22, 0.9); ton('triangle', 520, 180, 0.15, 0.08); },
      acerto: function () { ton('square', 180, 70, 0.18, 0.12); ruido(0.2, 400, 0.25, 2); },
      dano: function () { ton('sawtooth', 300, 90, 0.35, 0.18); ruido(0.3, 300, 0.2, 1); },
      piado: function () {
        // piado com eco (o "sonar")
        [0, 0.22, 0.44, 0.66].forEach(function (a, i) { ton('sine', 1400, 820, 0.22, 0.22 / (i + 1), a); });
      },
      fungo: function () { ton('sine', 440, 880, 0.4, 0.14); ton('sine', 660, 1320, 0.5, 0.08, 0.08); },
      vagalume: function () { ton('triangle', 1200, 1800, 0.12, 0.12); ton('triangle', 1600, 2400, 0.16, 0.1, 0.1); },
      queda: function () { ton('sine', 500, 60, 0.9, 0.2); },
      susto: function () { ton('sawtooth', 70, 40, 1.2, 0.3); ruido(0.9, 180, 0.35, 0.7); },
      larva: function () { ruido(0.25, 1600, 0.06, 6); },
      esquiva: function () { ruido(0.14, 1400, 0.16, 0.7); },
      chiado: function () { ruido(0.5, 3200, 0.1, 4); ton('sawtooth', 900, 1500, 0.45, 0.04); },
      rosnado: function () { ton('sawtooth', 55, 42, 1.6, 0.22); ruido(1.4, 140, 0.18, 0.6); },
      // mão grudando (tapa molhado); inspiração (o aviso) e a investida
      plante: function () { ruido(0.25, 300, 0.3, 1.2); ton('sine', 140, 60, 0.15, 0.15); },
      inspira: function () { ruido(0.3, 1800, 0.16, 2); ton('sawtooth', 200, 700, 0.3, 0.07); },
      investida: function () { ton('sawtooth', 140, 45, 0.6, 0.3); ruido(0.5, 400, 0.4, 0.7); ruido(0.3, 2400, 0.12, 2); },
      pegou: function () { ton('sine', 90, 40, 0.5, 0.4); ruido(0.6, 300, 0.45, 0.8); ton('sawtooth', 160, 50, 0.9, 0.2, 0.1); },
      rugido: function () {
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
        if (drone) drone.gain.value = lerp(0.16, 0.26, perigo);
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
            '<div class="ab-penas"><i></i><i></i><i></i><i></i><i></i></div>' +
            '<div class="ab-barra ab-b-brasa"><i></i><span><b></b></span></div>' +
            '<div class="ab-barra ab-b-calma"><i></i><span><b></b></span></div>' +
          '</div>' +
          '<div class="ab-vaga">✦ <b>0</b></div>' +
          '<div class="ab-toast"></div>' +
        '</div>' +
        '<div class="ab-toque">' +
          '<div class="ab-setas"><button class="ab-tq" data-d="-1" aria-label="Esquerda">◀</button><button class="ab-tq" data-d="1" aria-label="Direita">▶</button></div>' +
          '<div class="ab-acoes">' +
            '<button class="ab-tq ab-piado" aria-label="Piado">◎</button>' +
            '<button class="ab-tq ab-golpe" aria-label="Golpe">✸</button>' +
            '<button class="ab-tq ab-esquiva" aria-label="Esquiva">»</button>' +
            '<button class="ab-tq ab-pular" aria-label="Pular">⤒</button>' +
          '</div>' +
          '<div class="ab-topo-btns"><button class="ab-tq ab-mini ab-reini" aria-label="Recomeçar">↺</button><button class="ab-tq ab-mini ab-som" aria-label="Som">🔊</button></div>' +
        '</div>' +
        '<div class="ab-tela ab-titulo">' +
          '<h1>ABDUZIDA</h1><p class="ab-sub">sala de teste · F0</p>' +
          '<p class="ab-dica">◀ ▶ andar · ⤒ pular (segure no ar para planar) · » esquiva<br>✸ golpe de brasa (no ar, em cima de um inimigo, golpeia para baixo e quica) · ◎ piado revela o que está escondido</p>' +
          '<button class="ab-btn ab-comecar">Começar</button>' +
        '</div>' +
        '<div class="ab-tela ab-fim" style="display:none"><h1>Você atravessou a sala</h1><p class="ab-res"></p><button class="ab-btn ab-denovo">Jogar de novo</button></div>' +
        '<div class="ab-carregando">Abrindo a nave…</div>' +
      '</div>';
    var q = function (s) { return root.querySelector(s); };
    el = {
      root: root, palco: q('.ab-palco'), canvas: q('.ab-canvas'), carregando: q('.ab-carregando'),
      titulo: q('.ab-titulo'), fim: q('.ab-fim'), res: q('.ab-res'), toast: q('.ab-toast'),
      brasa: q('.ab-b-brasa b'), calma: q('.ab-b-calma b'), barraBrasa: q('.ab-b-brasa'), barraCalma: q('.ab-b-calma'),
      vaga: q('.ab-vaga b'), hud: q('.ab-hud'), penas: root.querySelectorAll('.ab-penas i'), caca: q('.ab-caca-fx'), esquiva: q('.ab-esquiva'), fx: q('.ab-calma-fx'), glifos: q('.ab-glifos'), toque: q('.ab-toque'),
      pular: q('.ab-pular'), golpe: q('.ab-golpe'), piado: q('.ab-piado'), setas: q('.ab-setas'), somBtn: q('.ab-som')
    };
    // setas: arrastar o dedo de uma pra outra troca a direção
    var setaPonteiros = {};
    // (o retângulo na tela já vem girado quando o palco gira 90°)
    function setaDe(e) {
      var bs = el.setas.children, melhor = 0, dMin = 1e9;
      for (var i = 0; i < bs.length; i++) {
        var r = bs[i].getBoundingClientRect(), cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
        var d = Math.hypot(e.clientX - cx, e.clientY - cy);
        if (d < dMin) { dMin = d; melhor = +bs[i].getAttribute('data-d'); }
      }
      return melhor;
    }
    function setasAtualizar() {
      var e = false, d = false;
      for (var k in setaPonteiros) { if (setaPonteiros[k] < 0) e = true; if (setaPonteiros[k] > 0) d = true; }
      ent.esq = e; ent.dir = d;
      el.setas.children[0].classList.toggle('ab-on', e);
      el.setas.children[1].classList.toggle('ab-on', d);
    }
    el.setas.addEventListener('pointerdown', function (e) { e.preventDefault(); try { el.setas.setPointerCapture(e.pointerId); } catch (x) {} setaPonteiros[e.pointerId] = setaDe(e); setasAtualizar(); som.liga(); });
    el.setas.addEventListener('pointermove', function (e) { if (e.pointerId in setaPonteiros) { setaPonteiros[e.pointerId] = setaDe(e); setasAtualizar(); } });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) {
      el.setas.addEventListener(n, function (e) { delete setaPonteiros[e.pointerId]; setasAtualizar(); });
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
    q('.ab-comecar').addEventListener('click', comecar);
    q('.ab-denovo').addEventListener('click', comecar);
    q('.ab-reini').addEventListener('click', function () { if (estado === 'jogando') comecar(); });
    el.somBtn.textContent = som.mudo() ? '🔇' : '🔊';
    el.somBtn.addEventListener('click', function () { el.somBtn.textContent = som.alternar() ? '🔇' : '🔊'; });
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    montado = true;
    return true;
  }

  var TECLAS = { ArrowLeft: 'esq', KeyA: 'esq', ArrowRight: 'dir', KeyD: 'dir', Space: 'pulo', ArrowUp: 'pulo', KeyW: 'pulo', KeyJ: 'golpe', KeyX: 'golpe', KeyK: 'piado', KeyC: 'piado', KeyL: 'esquiva', ShiftLeft: 'esquiva', KeyZ: 'esquiva' };
  function aoTecla(e) {
    var k = TECLAS[e.code]; if (!k) return;
    e.preventDefault(); som.liga();
    if (k === 'pulo' && !ent.pulo) ent.puloBorda = true;
    ent[k] = true;
    if (G && estado !== 'jogando' && k === 'pulo') comecar();
  }
  function aoSoltar(e) { var k = TECLAS[e.code]; if (k) ent[k] = false; }
  function soltarTudo() { ent.esq = ent.dir = ent.pulo = ent.golpe = ent.piado = ent.esquiva = false; }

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
    var nomes = ['coruja', 'fundo', 'meio', 'frente', 'coisaanim', 'mao', 'larva1', 'larva2', 'larva3', 'plat1', 'plat2', 'plat3', 'plat4', 'plat5', 'plat6'];
    var out = {}, feitos = 0;
    carregandoAst = Promise.all(nomes.map(function (n) {
      return new Promise(function (ok, erro) {
        var im = new Image();
        im.onload = function () { out[n] = im; feitos++; if (prog) prog(feitos / nomes.length); ok(); };
        im.onerror = function () { erro(new Error(n)); };
        im.src = A + n + '-v1.webp';
      });
    })).then(function () { AST = out; return out; }, function (e) { carregandoAst = null; throw e; });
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
  // a Coisa: corpo animado (quadros tirados do vídeo do Gemini, sem os braços
  // pintados) + BRAÇOS feitos por código. Os braços são as pernas dela:
  // tentam agarrar a coruja; quando erram, grudam onde bateram e puxam o
  // corpo até lá (como a criatura do Well Dweller).
  var CORPO_H = 7.4, MAO_W = 3.0;
  var CORPO_QUADROS = 30, CORPO_COLS = 6, CORPO_LINS = 5;
  var CORPO_FRENTE = 640 / 720;      // onde a massa acaba no quadro (fração da largura)
  var MAO_PIVO_Y = 0.874;            // onde o antebraço entra na imagem da mão (fração do topo)
  var MAO_PALMA = [0.547, 0.524];    // centro da palma na imagem (fração)
  var MAO_ANG = 0.27;                // a mão da imagem já aponta ~15° para cima
  // ombros: [x a partir da frente, y a partir do centro do corpo, tamanho da mão]
  var OMBROS = [[-0.5, 1.5, 0.85], [-0.2, 0.6, 1], [-0.1, -0.25, 0.95], [-0.35, -1.05, 0.9], [-0.7, -1.8, 0.8]];

  function texOlho() {
    var co = document.createElement('canvas'); co.width = co.height = 64;
    var xo = co.getContext('2d');
    var go = xo.createRadialGradient(32, 32, 2, 32, 32, 30);
    go.addColorStop(0, '#fff6c8'); go.addColorStop(0.55, '#f2d27a'); go.addColorStop(1, 'rgba(240,180,80,0)');
    xo.fillStyle = go; xo.beginPath(); xo.ellipse(32, 32, 30, 20, 0, 0, 7); xo.fill();
    xo.fillStyle = '#c3121e'; xo.beginPath(); xo.arc(32, 32, 11, 0, 7); xo.fill();
    xo.fillStyle = '#000'; xo.beginPath(); xo.ellipse(32, 32, 3, 9, 0, 0, 7); xo.fill();
    var t = new T.CanvasTexture(co); t.colorSpace = T.SRGBColorSpace; return t;
  }
  function texGota() {
    var c = document.createElement('canvas'); c.width = 32; c.height = 64;
    var x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, 'rgba(70,0,10,0)'); g.addColorStop(0.5, 'rgba(90,6,16,.9)'); g.addColorStop(1, 'rgba(40,0,6,1)');
    x.fillStyle = g; x.beginPath(); x.moveTo(16, 0); x.quadraticCurveTo(28, 44, 16, 62); x.quadraticCurveTo(4, 44, 16, 0); x.fill();
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }

  function montarCoisa(tex) {
    var partes = [];
    // corpo: uma malha subdividida (o JS ondula os vértices) com o atlas animado
    var tC = tex.coisaanim;
    tC.repeat.set(1 / CORPO_COLS, 1 / CORPO_LINS);
    var cW = CORPO_H;                // o quadro é quadrado
    var cGeo = new T.PlaneGeometry(cW, CORPO_H, 24, 14);
    cGeo.translate((0.5 - CORPO_FRENTE) * cW, 0, 0);    // x = 0 é a frente da massa
    var corpo = new T.Mesh(cGeo, new T.MeshBasicMaterial({ map: tC, transparent: true, depthWrite: false, fog: false, color: 0xe0d6d6 }));
    corpo.renderOrder = 5;
    partes.push(corpo);
    // braço: faixa escura com veias (usada nos dois segmentos)
    var cb = document.createElement('canvas'); cb.width = 256; cb.height = 64;
    var xb = cb.getContext('2d');
    var gb = xb.createLinearGradient(0, 0, 0, 64);
    gb.addColorStop(0, 'rgba(0,0,0,0)'); gb.addColorStop(0.16, '#141014'); gb.addColorStop(0.42, '#4a4347'); gb.addColorStop(0.55, '#625a5d'); gb.addColorStop(0.84, '#1a1418'); gb.addColorStop(1, 'rgba(0,0,0,0)');
    xb.fillStyle = gb; xb.fillRect(0, 0, 256, 64);
    xb.strokeStyle = 'rgba(130,24,36,.6)'; xb.lineWidth = 2;
    for (var i = 0; i < 4; i++) { xb.beginPath(); xb.moveTo(0, 22 + i * 6); xb.bezierCurveTo(80, 18 + i * 9, 170, 40 - i * 5, 256, 26 + i * 4); xb.stroke(); }
    var tBraco = new T.CanvasTexture(cb); tBraco.colorSpace = T.SRGBColorSpace;
    var matBraco = new T.MeshBasicMaterial({ map: tBraco, transparent: true, depthWrite: false, fog: false });
    var mH = MAO_W * AST.mao.height / AST.mao.width;
    var matMao = new T.MeshBasicMaterial({ map: tex.mao, transparent: true, alphaTest: 0.05, depthWrite: false, fog: false, color: 0xdcd6d2 });
    var tOlho = texOlho();
    var bracos = OMBROS.map(function (o, i) {
      var s1 = new T.Mesh(new T.PlaneGeometry(1, 1), matBraco), s2 = new T.Mesh(new T.PlaneGeometry(1, 1), matBraco);
      s1.renderOrder = 6; s2.renderOrder = 6;
      var mao = plano(MAO_W, mH, matMao, MAO_W / 2, (MAO_PIVO_Y - 0.5) * mH);
      mao.renderOrder = 7;
      var olho = new T.Sprite(new T.SpriteMaterial({ map: tOlho, transparent: true, depthWrite: false, fog: false }));
      olho.renderOrder = 8;
      partes.push(s1, s2, mao, olho);
      return { s1: s1, s2: s2, mao: mao, olho: olho, esc: o[2], fase: i * 1.3 };
    });
    // gotas que pingam do corpo e das mãos
    var tGota = texGota();
    var gotas = [];
    for (i = 0; i < 14; i++) {
      var gs = new T.Sprite(new T.SpriteMaterial({ map: tGota, transparent: true, depthWrite: false, fog: false }));
      gs.visible = false; gs.renderOrder = 9; partes.push(gs);
      gotas.push({ s: gs, x: 0, y: 0, vy: 0, vida: 0 });
    }
    return { corpo: corpo, partes: partes, bracos: bracos, gotas: gotas, palma: [MAO_PALMA[0] * MAO_W, (MAO_PIVO_Y - MAO_PALMA[1]) * mH],
      geo: cGeo, base: cGeo.attributes.position.array.slice(), x0: -CORPO_FRENTE * cW, w: cW };
  }

  // estica um plano 1×1 entre dois pontos (segmento de braço)
  function segmento(m, x0, y0, x1, y1, larg, z) {
    var dx = x1 - x0, dy = y1 - y0;
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, z);
    m.rotation.z = Math.atan2(dy, dx);
    m.scale.set(Math.hypot(dx, dy) + 0.25, larg, 1);
  }

  function plano(w, h, mat, ax, ay) {
    var geo = new T.PlaneGeometry(w, h);
    if (ax || ay) geo.translate(ax || 0, ay || 0, 0);
    return new T.Mesh(geo, mat);
  }

  function montarCena() {
    var cena = new T.Scene();
    var FUNDO = new T.Color(0x04080a);
    cena.background = FUNDO;
    cena.fog = new T.FogExp2(0x0a171b, 0.032);
    var cam = new T.PerspectiveCamera(40, 16 / 9, 0.5, 80);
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
    Object.keys(AST).forEach(function (k) { tex[k] = textura(AST[k]); });

    // fundo distante (z −12): dois painéis espelhados, sem luz (brilho próprio baixo)
    var fundoMat = new T.MeshBasicMaterial({ map: tex.fundo, color: 0xb4c6ca });
    var fH = 19, fW = fH * AST.fundo.width / AST.fundo.height;
    for (var i = 0; i < Math.ceil((SALA.larg + 12) / fW) + 1; i++) {
      var f = plano(fW, fH, fundoMat);
      f.position.set(-6 + i * fW, 3.4, -12);
      if (i % 2) f.scale.x = -1;
      cena.add(f);
    }
    // meio (z −4): painéis orgânicos com bordas esfumadas
    var meioMat = new T.MeshLambertMaterial({ map: tex.meio, transparent: true, alphaTest: 0.02, depthWrite: false, emissive: 0x3d5256, emissiveMap: tex.meio });
    var mH = 9.5, mW = mH * AST.meio.width / AST.meio.height;
    for (i = 0; i < Math.ceil((SALA.larg + 10) / (mW * 0.82)) + 1; i++) {
      var m = plano(mW, mH, meioMat);
      m.position.set(-3 + i * mW * 0.82, 2.6 + (i % 2 ? 0.7 : -0.2), -4);
      if (i % 2) m.scale.x = -1;
      m.renderOrder = -1;
      cena.add(m);
    }

    // plataformas (z 0)
    var plats = [];
    SALA.plats.forEach(function (d) {
      var info = PLAT[d.s], w = d.l, h = w * info.h / info.w, ft = info.topo / info.h;
      var mat = new T.MeshLambertMaterial({ map: tex['plat' + d.s], transparent: true, alphaTest: 0.35, emissive: 0x27373a, emissiveMap: tex['plat' + d.s] });
      if (d.oculta) { mat = mat.clone(); mat.alphaTest = 0; mat.opacity = 0; mat.depthWrite = false; mat.emissive = new T.Color(0x2b5a6a); }
      var me = plano(w, h, mat);
      me.position.set(d.x, d.y + ft * h - h / 2, d.oculta ? -0.05 : 0);
      cena.add(me);
      plats.push({ d: d, x0: d.x - w * 0.38, x1: d.x + w * 0.38, y: d.y, mesh: me, mat: mat });
    });

    // fungos luminosos (pontos de luz / checkpoint)
    var tFungo = texFungo(), tBrilhoVerde = texBrilho(90, 240, 200);
    var fungos = SALA.fungos.map(function (f) {
      var me = plano(0.9, 0.9, new T.MeshBasicMaterial({ map: tFungo, transparent: true, depthWrite: false }), 0, 0.42);
      me.position.set(f.x, f.y - 0.06, 0.05);
      cena.add(me);
      var gl = new T.Sprite(new T.SpriteMaterial({ map: tBrilhoVerde, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55, fog: false }));
      gl.scale.set(2.4, 2.4, 1); gl.position.set(f.x, f.y + 0.45, 0.1);
      cena.add(gl);
      return { x: f.x, y: f.y, mesh: me, brilho: gl };
    });

    // vagalumes (coletáveis)
    var tBrilhoAmar = texBrilho(255, 236, 140);
    var vagas = SALA.vagalumes.map(function (v, k) {
      var s = new T.Sprite(new T.SpriteMaterial({ map: tBrilhoAmar, blending: T.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      s.scale.set(0.7, 0.7, 1); s.position.set(v.x, v.y, 0.2);
      cena.add(s);
      return { x: v.x, y: v.y, s: s, id: k };
    });

    // coruja: um plano só, a pose troca pelo offset da textura
    var tCor = tex.coruja;
    tCor.repeat.set(1 / 4, 1 / 3);
    // sem luz: a coruja fica sempre legível (a brasa está na mão dela)
    var corMat = new T.MeshBasicMaterial({ map: tCor, transparent: true, alphaTest: 0.3, color: 0xe6dcd2 });
    var corMesh = plano(CEL, CEL, corMat, 0, CEL / 2 - 0.03);
    corMesh.position.z = 0.3;
    cena.add(corMesh);
    var tBrilhoBrasa = texBrilho(255, 150, 60);
    var brasa = new T.Sprite(new T.SpriteMaterial({ map: tBrilhoBrasa, blending: T.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
    brasa.scale.set(1.1, 1.1, 1);
    cena.add(brasa);

    // larva-lume
    var larvaMats = [1, 2, 3].map(function (n) {
      return new T.MeshLambertMaterial({ map: tex['larva' + n], color: 0xa89aa8, transparent: true, alphaTest: 0.3, emissive: 0x3a3040, emissiveMap: tex['larva' + n] });
    });
    var lW = 1.9;
    var larvaMesh = plano(lW, lW * AST.larva1.height / AST.larva1.width, larvaMats[0], 0, lW * AST.larva1.height / AST.larva1.width / 2 - 0.05);
    larvaMesh.position.z = 0.15;
    cena.add(larvaMesh);
    var isca = new T.Sprite(new T.SpriteMaterial({ map: tBrilhoAmar, blending: T.AdditiveBlending, depthWrite: false, transparent: true, fog: false, color: 0xd8ffb0 }));
    isca.scale.set(0.9, 0.9, 1);
    cena.add(isca);

    // corte do golpe (meia-lua de brasa)
    var corte = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: texCorte(), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    corte.visible = false;
    cena.add(corte);
    // fantasmas da esquiva (mesma textura da coruja)
    var fantasmas = [0, 1, 2, 3].map(function () {
      var fm = plano(CEL, CEL, new T.MeshBasicMaterial({ map: tCor, transparent: true, depthWrite: false, color: 0xff9a50, blending: T.AdditiveBlending, fog: false }), 0, CEL / 2 - 0.03);
      fm.visible = false; cena.add(fm); return fm;
    });
    // a Coisa (corpo + braço + mão)
    var coisaG = montarCoisa(tex);
    coisaG.partes.forEach(function (p) { p.visible = false; cena.add(p); });

    // anel do piado
    var anel = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: texAnel(), transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0, fog: false }));
    anel.position.z = 0.5;
    cena.add(anel);

    // saída: uma fresta de luz fria no fim da sala
    var saida = new T.Sprite(new T.SpriteMaterial({ map: texBrilho(170, 220, 255), blending: T.AdditiveBlending, depthWrite: false, transparent: true, fog: false, opacity: 0.7 }));
    saida.scale.set(2.6, 6.5, 1); saida.position.set(SALA.saida + 1.1, 2.6, -0.3);
    cena.add(saida);

    // frente (z +4): silhuetas de tentáculos, segue a câmera na vertical
    var frenteMat = new T.MeshBasicMaterial({ map: tex.frente, transparent: true, depthWrite: false, fog: false, color: 0x8fa3a8 });
    var frente = new T.Group();
    var frH = 4.8, frW = frH * AST.frente.width / AST.frente.height;
    for (i = 0; i < Math.ceil((SALA.larg + 8) / (frW * 0.98)) + 1; i++) {
      var fr = plano(frW, frH, frenteMat);
      fr.position.set(-2 + i * frW * 0.98, 0, 0);
      if (i % 2) fr.scale.x = -1;
      fr.renderOrder = 10;
      frente.add(fr);
    }
    frente.position.z = 4;
    cena.add(frente);

    G = { cena: cena, cam: cam, renderer: renderer, luz: luz, hemi: hemi, plats: plats, fungos: fungos, vagas: vagas,
      corMesh: corMesh, tCor: tCor, brasa: brasa, larvaMesh: larvaMesh, larvaMats: larvaMats, isca: isca, anel: anel,
      frente: frente, frW: frW, saida: saida, camX: 0, camY: 2.2, camZ: CAM_Z, tAnel: 9,
      luzCoisa: luzCoisa, corte: corte, fantasmas: fantasmas, rastro: [], coisa: coisaG.corpo, coisaTex: tex.coisaanim, coisaPartes: coisaG.partes, bracos: coisaG.bracos, gotas: coisaG.gotas, tGota: 0, palma: coisaG.palma,
      corpoGeo: coisaG.geo, corpoBase: coisaG.base, corpoX0: coisaG.x0, corpoW: coisaG.w };
  }

  /* ══════════════════════════════════════════════════════════════
     JOGO
  ══════════════════════════════════════════════════════════════ */
  function comecar() {
    novoJogo();
    soltarTudo();
    estado = 'jogando';
    el.titulo.style.display = 'none'; el.fim.style.display = 'none';
    el.toque.style.display = ''; el.hud.style.display = '';
    G.vagas.forEach(function (v) { v.s.visible = true; });
    G.larvaMesh.visible = true; G.isca.visible = true;
    G.coisaPartes.forEach(function (p) { p.visible = false; });
    G.gotas.forEach(function (g) { g.vida = 0; });
    G.camX = cor.x + 3; G.camY = 2.2;
    som.liga();
    toast('Ache a saída. A brasa não dura para sempre.');
  }

  function toast(txt, dur) { el.toast.textContent = txt; el.toast.classList.add('ab-mostra'); jogo.toast = dur || 2.6; }
  function tremer(f) { jogo.shake = Math.max(jogo.shake, f); }

  function platSob(x, yAntes, yDepois) {
    // plataforma de mão única: só segura caindo de cima
    for (var i = 0; i < G.plats.length; i++) {
      var p = G.plats[i];
      if (p.d.oculta && jogo.revela <= 0) continue;
      if (x + MEIA_L * 0.6 < p.x0 || x - MEIA_L * 0.6 > p.x1) continue;
      if (yAntes >= p.y - 0.02 && yDepois <= p.y) return p;
    }
    return null;
  }
  function noChao(x, y) {
    for (var i = 0; i < G.plats.length; i++) {
      var p = G.plats[i];
      if (p.d.oculta && jogo.revela <= 0) continue;
      if (x + MEIA_L * 0.6 >= p.x0 && x - MEIA_L * 0.6 <= p.x1 && Math.abs(y - p.y) < 0.03) return p;
    }
    return null;
  }

  function atualizar(dt) {
    jogo.t += dt;
    var c = cor;
    // agarrada pela mão: só a Coisa se mexe até a fuga recomeçar
    if (coisa.est === 'pegou') { atualizarCoisa(dt); return; }
    // ── entrada horizontal
    var dir = (ent.dir ? 1 : 0) - (ent.esq ? 1 : 0);
    if (c.tDano > 0) dir = 0;
    if (dir && c.tEsq <= 0) c.lado = dir;
    var alvo = dir * (c.chao ? VEL : (c.planando ? VEL_AR * 1.08 : VEL_AR));
    if (c.tEsq > 0) c.vx = c.lado * ESQ_VEL;
    else c.vx = aprox(c.vx, alvo, (c.chao ? 34 : 18) * dt);

    // ── esquiva (dash): curta, com invulnerabilidade, uma vez por pulo
    c.esqCd -= dt;
    if (ent.esquiva) {
      ent.esquiva = false;
      if (c.esqCd <= 0 && (c.chao || c.esqAr) && c.tDano <= 0) {
        c.tEsq = ESQ_DUR; c.esqCd = ESQ_CD; c.vy = 0;
        if (!c.chao) c.esqAr = false;
        c.invul = Math.max(c.invul, ESQ_DUR + 0.05);
        som.esquiva();
      }
    }

    // ── pulo (coyote + buffer)
    c.coyote = c.chao ? COYOTE : c.coyote - dt;
    if (ent.puloBorda) { c.buffer = BUFFER; ent.puloBorda = false; }
    else c.buffer -= dt;
    if (c.buffer > 0 && c.coyote > 0 && c.tDano <= 0) {
      c.vy = PULO; c.chao = false; c.coyote = 0; c.buffer = 0; c.tAgacha = 0; c.tEsq = 0;
      som.pulo();
    }
    // pulo curto ao soltar cedo
    if (!ent.pulo && c.vy > 3.5 && !c.chao) c.vy = aprox(c.vy, 3.5, 60 * dt);

    // ── gravidade e planar (a esquiva suspende a gravidade)
    var planava = c.planando;
    c.planando = !c.chao && ent.pulo && c.vy < 0.5 && c.tDano <= 0 && c.tEsq <= 0;
    if (c.planando && !planava) som.plana();
    if (c.tEsq > 0) { c.tEsq -= dt; c.vy = 0; }
    else c.vy -= GRAV * dt;
    if (c.planando) c.vy = Math.max(c.vy, -QUEDA_PLANA);
    c.vy = Math.max(c.vy, -QUEDA_MAX);

    // ── move e colide
    var yAntes = c.y;
    c.x += c.vx * dt;
    c.x = clamp(c.x, 0.3, SALA.larg - 0.3);
    c.y += c.vy * dt;
    if (c.vy <= 0) {
      var p = platSob(c.x, yAntes, c.y);
      if (p) {
        if (!c.chao && yAntes - p.y > 0.6) { c.tAgacha = 0.09; som.pouso(); }
        c.y = p.y; c.vy = 0; c.chao = true; c.esqAr = true;
      } else if (c.chao && !noChao(c.x, c.y)) c.chao = false;
    } else c.chao = false;
    if (c.chao && !noChao(c.x, c.y)) c.chao = false;

    // ── caiu no abismo: perde uma pena e volta
    if (c.y < SALA.abismo) {
      jogo.quedas++; som.queda();
      c.vida--;
      if (c.vida <= 0) { morrer(); return; }
      respawn('A escuridão te cuspiu de volta.');
    }

    // ── brasa (luz): apaga devagar
    c.brasa = Math.max(0, c.brasa - BRASA_GASTO * dt);

    // ── golpe de brasa (no ar, por cima de um inimigo, vira golpe para baixo)
    c.tGolpe -= dt;
    if (ent.golpe) {
      ent.golpe = false;
      if (c.tGolpe <= -GOLPE_CD && c.tDano <= 0) golpe();
    }

    // ── piado (sonar)
    c.piadoCd -= dt;
    if (ent.piado) {
      ent.piado = false;
      if (c.piadoCd <= 0) {
        c.piadoCd = 3.5; c.tOlhar = 0.5;
        som.piado(); G.tAnel = 0;
        var oc = G.plats.filter(function (q) { return q.d.oculta; })[0];
        if (oc && Math.abs(oc.d.x - c.x) < 9) {
          if (jogo.revela <= 0) toast('O piado ecoou em algo lá em cima…');
          jogo.revela = 7;
        }
        if (Math.abs(larva.x - c.x) < 9 && larva.est === 'patrulha') larva.alerta = 2.5; // o piado acorda a larva
      }
    }
    jogo.revela -= dt;
    c.tOlhar -= dt;

    // ── fungos: reacende a brasa, devolve as penas e vira ponto de volta
    G.fungos.forEach(function (f) {
      if (Math.abs(f.x - c.x) < 0.9 && Math.abs(f.y - c.y) < 1.2) {
        if (c.brasa < 0.9 || c.vida < VIDA_MAX) som.fungo();
        c.brasa = 1; c.vida = VIDA_MAX;
        if (!coisa.ativa) { c.cpX = f.x; c.cpY = f.y; }
        c.calma = Math.min(1, c.calma + 0.25 * dt);
      }
    });
    // ── vagalumes
    G.vagas.forEach(function (v) {
      if (!jogo.pegos[v.id] && Math.abs(v.x - c.x) < 0.7 && Math.abs(v.y - (c.y + 0.5)) < 0.9) {
        jogo.pegos[v.id] = true; jogo.vagalumes++; v.s.visible = false; som.vagalume();
        toast('Um vagalume! Ele vai te seguir até o Ninho.');
      }
    });

    atualizarLarva(dt);
    atualizarCoisa(dt);
    if (estado !== 'jogando') return;

    // ── calma (sanidade): só mexe na imagem e no som, não mata
    var pertoLarva = larva.est !== 'fora' && Math.abs(larva.x - c.x) < 4 && Math.abs(larva.y - c.y) < 2.5;
    var pc = pertoCoisa();
    if (pertoLarva) c.calma -= 0.05 * dt;
    if (pc > 0) c.calma -= 0.22 * pc * dt;
    if (c.brasa < 0.15) c.calma -= 0.035 * dt;
    if (!pertoLarva && !pc && c.brasa > 0.4) c.calma += 0.05 * dt;
    c.calma = clamp(c.calma, 0, 1);

    c.tDano -= dt; c.invul -= dt; c.tAgacha -= dt;
    if (c.chao && Math.abs(c.vx) > 0.3) { c.tAnda += dt; c.tParado = 0; } else { c.tAnda = 0; c.tParado += dt; }

    // ── saída
    if (c.x >= SALA.saida && c.chao) fim();

    if (jogo.toast > 0) { jogo.toast -= dt; if (jogo.toast <= 0) el.toast.classList.remove('ab-mostra'); }
  }

  function golpe() {
    var c = cor, l = larva;
    c.tGolpe = 0.2;
    c.brasa = Math.max(0, c.brasa - GOLPE_GASTO);
    som.golpe();
    var vivo = l.est !== 'fora' && l.est !== 'sumindo';
    var dx = l.x - c.x, dy = l.y - c.y;
    // golpe para baixo: no ar, com o inimigo embaixo
    var baixo = !c.chao && vivo && Math.abs(dx) < 1.2 && dy < -0.15 && dy > -2.4;
    jogo.corte = { t: 0, baixo: baixo, lado: c.lado, x: c.x, y: c.y };
    if (!vivo) return;
    var acertou = baixo || (dx * c.lado > -0.3 && dx * c.lado < 1.8 && Math.abs(dy) < 1.1);
    if (!acertou) return;
    som.acerto();
    jogo.hitstop = 0.06; tremer(0.12);
    c.brasa = Math.min(1, c.brasa + 0.07);  // acertar alimenta a brasa
    if (baixo) { c.vy = 10; c.esqAr = true; c.planando = false; }   // quica no inimigo
    else if (c.chao) c.vx = -c.lado * 3.2;                            // recuo
    l.vida--; l.flash = 0.12;
    l.x = clamp(l.x + (dx >= 0 ? 1 : -1) * 0.7, SALA.larva.min, SALA.larva.max);
    if (l.est === 'investe' || l.est === 'prepara') { l.est = 'atordoa'; l.t = 0.6; }
    if (l.vida <= 0) { l.est = 'sumindo'; l.t = 1; toast('A larva fugiu para dentro da parede.'); }
  }

  function dano(qtd, origemX) {
    var c = cor;
    if (c.invul > 0) return;
    som.dano();
    c.vida -= qtd;
    c.tDano = 0.35; c.invul = 1.3;
    c.vx = (c.x >= origemX ? 1 : -1) * 6; c.vy = 6.5; c.chao = false; c.tEsq = 0;
    c.calma = Math.max(0, c.calma - 0.2);
    jogo.hitstop = 0.12; tremer(0.3);
    el.fx.classList.add('ab-dano'); setTimeout(function () { el.fx.classList.remove('ab-dano'); }, 300);
    if (c.vida <= 0) morrer();
  }

  function morrer() {
    jogo.mortes++; som.susto();
    el.fx.classList.add('ab-susto'); setTimeout(function () { el.fx.classList.remove('ab-susto'); }, 700);
    cor.vida = VIDA_MAX;
    respawn('A brasa quase apagou. Tente de novo.');
  }

  function respawn(msg) {
    cor.x = cor.cpX; cor.y = cor.cpY; cor.vx = cor.vy = 0; cor.chao = true; cor.invul = 1.2; cor.tDano = 0; cor.tEsq = 0;
    cor.brasa = Math.max(cor.brasa, 0.5);
    if (coisa.ativa) reiniciarCoisa();
    toast(msg);
  }

  /* ── larva-lume: patrulha → se arma (aviso) → investe → cansa ── */
  function atualizarLarva(dt) {
    var l = larva, c = cor, lim = SALA.larva;
    if (l.est === 'fora') return;
    l.flash -= dt;
    if (l.est === 'sumindo') { l.t -= dt * 0.8; if (l.t <= 0) { l.est = 'fora'; G.larvaMesh.visible = false; G.isca.visible = false; } return; }
    var dx = c.x - l.x, mesmoNivel = Math.abs(c.y - l.y) < 1.4;
    l.t -= dt; l.alerta -= dt; l.recarga -= dt;
    if (l.est === 'patrulha') {
      if (l.x <= lim.min + 0.1) l.lado = 1;
      if (l.x >= lim.max - 0.1) l.lado = -1;
      l.vx = aprox(l.vx, l.lado * 0.8, 6 * dt);
      if (((Math.abs(dx) < 4.2 && mesmoNivel) || l.alerta > 0) && l.recarga <= 0) {
        l.est = 'prepara'; l.t = 0.6; l.lado = dx < 0 ? -1 : 1; l.vx = 0; som.chiado();
      }
    } else if (l.est === 'prepara') {
      l.vx = 0;
      if (l.t <= 0) { l.est = 'investe'; l.t = 0.55; }
    } else if (l.est === 'investe') {
      l.vx = l.lado * 7.2;
      if (l.t <= 0 || l.x <= lim.min || l.x >= lim.max) { l.est = 'cansada'; l.t = 0.9; }
    } else if (l.est === 'cansada' || l.est === 'atordoa') {
      l.vx = aprox(l.vx, 0, 20 * dt);
      if (l.t <= 0) { l.est = 'patrulha'; l.recarga = 0.7; }
    }
    l.x = clamp(l.x + l.vx * dt, lim.min, lim.max);
    l.tPasso += dt * (0.8 + Math.abs(l.vx) * 0.6);
    if (Math.random() < dt * 0.25) som.larva();
    // encostou: perde uma pena
    if (Math.abs(dx) < 0.8 && c.y - l.y < 0.95 && c.y - l.y > -1.0 && l.est !== 'atordoa') dano(1, l.x);
  }

  /* ── a Coisa: anda com os BRAÇOS ─────────────────────────────────────
     Cada braço (5) faz um ciclo:
       repouso → paira perto do ombro, de olho na coruja
       passo   → estica até um ponto à frente e GRUDA lá (é assim que ela anda)
       mira    → (só um braço por vez) recolhe e treme; o olho da palma abre
       bote    → dispara onde a coruja VAI estar; se errar, gruda onde bateu
       plantado→ fica preso; o corpo é PUXADO até ele (é o "impulso")
       recolhe → solta e volta para o ombro
       pegou   → agarrou a coruja: puxa ela e a fuga recomeça do início
     O corpo só anda puxado pelos braços plantados; se a coruja abrir muita
     distância, os passos ficam mais longos e os puxões mais fortes.       */
  function frenteCoisa() { return coisa.x; }
  function pertoCoisa() { return coisa && coisa.ativa ? clamp(1 - (cor.x - frenteCoisa() - 2) / 5, 0, 1) : 0; }
  function corpoY() { return G.camY - 0.5 + Math.sin(tempoGlobal * 1.7) * 0.15; }
  function ombro(i) {
    var o = OMBROS[i];
    return { x: coisa.x + o[0], y: corpoY() + o[1] };
  }
  // altura do chão mais perto embaixo de x (para o passo grudar em algo)
  function chaoEm(x, yRef) {
    var melhor = null;
    for (var i = 0; i < G.plats.length; i++) {
      var p = G.plats[i];
      if (p.d.oculta || x < p.x0 - 0.3 || x > p.x1 + 0.3) continue;
      if (melhor === null || Math.abs(p.y - yRef) < Math.abs(melhor - yRef)) melhor = p.y;
    }
    return melhor;
  }

  function reiniciarCoisa() {
    var k = coisa, c = cor;
    k.x = c.x - 6.5; k.vx = 0; k.estica = 0;
    k.est = 'ativa'; k.t = 0; k.espera = 1.2; k.cdBote = 1.6; k.agarra = -1;
    k.bracos = OMBROS.map(function (o, i) {
      var s = { x: k.x + o[0], y: corpoY() + o[1] };
      return { est: 'repouso', hx: s.x + 0.6, hy: s.y, px: 0, py: 0, bx: 0, by: 0, t: 0, cd: 0.2 + i * 0.25, olho: 0 };
    });
  }

  // distância do ponto (px,py) ao segmento (x0,y0)-(x1,y1)
  function distSeg(px, py, x0, y0, x1, y1) {
    var vx = x1 - x0, vy = y1 - y0, l2 = vx * vx + vy * vy;
    var u = l2 ? clamp(((px - x0) * vx + (py - y0) * vy) / l2, 0, 1) : 0;
    return Math.hypot(px - (x0 + u * vx), py - (y0 + u * vy));
  }

  function moverPara(b, x, y, vel, dt) {
    var dx = x - b.hx, dy = y - b.hy, d = Math.hypot(dx, dy);
    if (d <= vel * dt || d < 0.001) { b.hx = x; b.hy = y; return true; }
    b.hx += dx / d * vel * dt; b.hy += dy / d * vel * dt;
    return false;
  }

  function atualizarCoisa(dt) {
    var k = coisa, c = cor, cc = SALA.caca;
    if (!k.acordou && c.x > cc.gatilho - 2.5 && !k.avisou) { k.avisou = true; som.rosnado(); tremer(0.08); toast('…tem alguma coisa respirando atrás de você.', 2); }
    if (!k.acordou && c.x > cc.gatilho) {
      k.acordou = true; k.ativa = true;
      G.coisaPartes.forEach(function (p) { if (!p.isSprite || p.userData.sempre) p.visible = true; });
      c.cpX = cc.cpX; c.cpY = cc.cpY;
      reiniciarCoisa(); k.espera = 0.7;
      som.rugido(); tremer(0.6);
      toast('CORRE!', 1.6);
    }
    if (!k.acordou) return;
    var i, b, s;
    // fim da fuga: solta tudo, recolhe e volta para o escuro
    if (!k.ativa) {
      k.x -= 3 * dt;
      for (i = 0; i < k.bracos.length; i++) { s = ombro(i); moverPara(k.bracos[i], s.x + 0.4, s.y, 8, dt); }
      return;
    }
    if (c.x >= SALA.saida - 0.5) { k.ativa = false; som.rugido(); return; }
    var ox = c.x, oy = c.y + 0.5, gap = c.x - k.x;

    // agarrou: o braço puxa a coruja de volta
    if (k.est === 'pegou') {
      b = k.bracos[k.agarra]; s = ombro(k.agarra);
      moverPara(b, s.x + 1, s.y, 4, dt);
      c.x = b.hx; c.y = b.hy - 0.5; c.vx = c.vy = 0; c.tDano = 0.3;
      k.t -= dt;
      if (k.t <= 0) {
        jogo.pegas++;
        c.x = c.cpX; c.y = c.cpY; c.chao = true; c.invul = 1.2; c.tDano = 0; c.tEsq = 0;
        c.brasa = Math.max(c.brasa, 0.6);
        reiniciarCoisa();
        toast('Ela te pegou. De novo… CORRE!');
      }
      return;
    }
    if (k.espera > 0) { k.espera -= dt; }
    else {
      k.cdBote -= dt;
      var plantados = 0, boteAtivo = false;
      k.bracos.forEach(function (bb) { if (bb.est === 'plantado' || bb.est === 'passo') plantados++; if (bb.est === 'mira' || bb.est === 'bote') boteAtivo = true; });
      // escolhe um braço livre para o bote ("do nada": intervalo sorteado)
      if (!boteAtivo && k.cdBote <= 0 && gap < 8) {
        var esc = -1, dMin = 1e9;
        k.bracos.forEach(function (bb, j) {
          if (bb.est !== 'repouso') return;
          var so = ombro(j), d = Math.hypot(ox - so.x, oy - so.y);
          if (d < dMin) { dMin = d; esc = j; }
        });
        if (esc >= 0) { k.bracos[esc].est = 'mira'; k.bracos[esc].t = 0.32; som.inspira(); }
      }
      // passos: até 2 braços grudados ao mesmo tempo
      if (plantados < 2) {
        var livres = k.bracos.filter(function (bb) { return bb.est === 'repouso' && bb.cd <= 0; });
        if (livres.length) {
          b = livres[Math.floor(Math.random() * livres.length)];
          var alcance = clamp(gap - 0.6, 2.5, 7);
          var tx = k.x + alcance * (0.75 + Math.random() * 0.25);
          var ty = chaoEm(tx, c.y);
          b.px = tx; b.py = ty === null ? c.y + (Math.random() - 0.5) * 1.5 : ty + 0.25;
          b.est = 'passo';
        }
      }
    }
    // cada braço
    var puxa = 0;
    for (i = 0; i < k.bracos.length; i++) {
      b = k.bracos[i]; s = ombro(i);
      b.t -= dt; b.cd -= dt;
      b.olho = lerp(b.olho, b.est === 'mira' || b.est === 'bote' ? 1 : 0, Math.min(1, dt * 10));
      if (b.est === 'repouso') {
        var ang = Math.atan2(oy - s.y, ox - s.x);
        moverPara(b, s.x + Math.cos(ang) * 1.1 + Math.sin(tempoGlobal * 2 + i) * 0.2, s.y + Math.sin(ang) * 1.1 + Math.cos(tempoGlobal * 1.7 + i) * 0.2, 6, dt);
      } else if (b.est === 'passo') {
        if (moverPara(b, b.px, b.py, 12, dt)) { b.est = 'plantado'; b.t = 1.3; som.plante(); }
      } else if (b.est === 'mira') {
        moverPara(b, s.x + 0.3, s.y + 0.4 + (Math.random() - 0.5) * 0.25, 6, dt);
        if (b.t <= 0) {
          b.est = 'bote';
          var lx = ox + c.vx * 0.3, ly = oy + (c.chao ? 0 : c.vy * 0.1);
          var dd = Math.hypot(lx - s.x, ly - s.y), maxL = 8;
          if (dd > maxL) { lx = s.x + (lx - s.x) / dd * maxL; ly = s.y + (ly - s.y) / dd * maxL; }
          b.bx = lx; b.by = ly; som.investida(); tremer(0.2);
        }
      } else if (b.est === 'bote') {
        var ax0 = b.hx, ay0 = b.hy;
        var chegou = moverPara(b, b.bx, b.by, 18, dt);
        // agarrou? confere o trecho inteiro percorrido no quadro (a mão é rápida)
        if (c.invul <= 0 && distSeg(ox, oy, ax0, ay0, b.hx, b.hy) < 0.6) {
          k.est = 'pegou'; k.agarra = i; k.t = 1.0; b.est = 'pegou';
          som.pegou(); tremer(0.7);
          el.fx.classList.add('ab-dano'); setTimeout(function () { el.fx.classList.remove('ab-dano'); }, 500);
          return;
        }
        if (chegou) {
          // errou: gruda onde bateu e puxa o corpo
          b.est = 'plantado'; b.t = 1.1; b.px = b.bx; b.py = b.by; som.plante();
          k.cdBote = 1.3 + Math.random() * 2.2;
        }
      } else if (b.est === 'plantado') {
        b.hx = b.px; b.hy = b.py;
        if (b.px > k.x + 0.6) puxa += 8.5 * clamp((b.px - k.x - 0.6) / 2.5, 0, 1);
        if (b.t <= 0 || k.x >= b.px - 1.0) { b.est = 'recolhe'; }
      } else if (b.est === 'recolhe') {
        if (moverPara(b, s.x + 0.8, s.y, 11, dt)) { b.est = 'repouso'; b.cd = 0.15 + Math.random() * 0.5; }
      }
    }
    // o corpo anda puxado pelos braços (e acelera se a coruja abrir distância)
    var alvoV = 0.5 + Math.min(puxa, 11) + (gap > 7 ? (gap - 7) * 1.5 : 0);
    k.vx = lerp(k.vx, alvoV, Math.min(1, dt * 5));
    k.x += k.vx * dt;
    k.estica = lerp(k.estica, clamp((k.vx - 3) / 6, -0.3, 1), Math.min(1, dt * 6));
    // encostou no corpo
    if (c.invul <= 0 && c.x < k.x - 0.2) {
      var mais = 0, dm = 1e9;
      k.bracos.forEach(function (bb, j) { var d2 = Math.hypot(bb.hx - ox, bb.hy - oy); if (d2 < dm) { dm = d2; mais = j; } });
      k.est = 'pegou'; k.agarra = mais; k.t = 1.0; k.bracos[mais].est = 'pegou';
      som.pegou(); tremer(0.7);
    }
  }

  function fim() {
    estado = 'fim';
    soltarTudo();
    som.ronco(0);
    var seg = Math.round(jogo.t);
    el.res.innerHTML = 'Tempo: <b>' + Math.floor(seg / 60) + ':' + ('0' + seg % 60).slice(-2) + '</b> · Vagalumes: <b>' + jogo.vagalumes + '/' + SALA.vagalumes.length + '</b><br>Quedas: ' + jogo.quedas + ' · Vezes que a brasa apagou: ' + jogo.mortes + ' · Vezes que a mão te pegou: ' + jogo.pegas +
      '<br><small>Fim da sala de teste. O resto do Porão vem na F1.</small>';
    el.fim.style.display = '';
    el.toque.style.display = 'none';
  }

  /* ══════════════════════════════════════════════════════════════
     DESENHO
  ══════════════════════════════════════════════════════════════ */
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
    var c = cor || { x: 1.4, y: 0, lado: 1, vx: 0, brasa: 1, calma: 1, vida: VIDA_MAX, chao: true, tParado: 0, tAnda: 0, invul: 0, tEsq: 0 };
    var t = tempoGlobal;
    // ── pose da coruja
    var pz = POSES[poseAtual()];
    G.tCor.offset.set((pz.i % 4) / 4, 1 - (Math.floor(pz.i / 4) + 1) / 3);
    var bob = (c.chao && Math.abs(c.vx) > 0.3) ? Math.abs(Math.sin(c.tAnda * 14)) * 0.05 : Math.sin(t * 2.2) * 0.012;
    var m = G.corMesh;
    m.position.x = c.x; m.position.y = c.y + bob;
    m.scale.x = c.lado * (c.tEsq > 0 ? 1.25 : 1);
    m.scale.y = c.tEsq > 0 ? 0.85 : 1;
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
    var lx = c.x + (pz.lx - 0.5) * CEL * c.lado, ly = c.y + bob + (1 - pz.ly) * CEL - 0.03;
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
    if (larva && larva.est !== 'fora') {
      var l = larva, lm = G.larvaMesh;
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
      G.isca.position.set(l.x - (0.5 - 0.09) * 1.9 * (l.lado < 0 ? 1 : -1), l.y + hL * 0.78 + Math.sin(t * 3) * 0.04, 0.3);
      var pulso = l.est === 'prepara' ? 1.6 : 0.75 + Math.sin(t * 5) * 0.25;
      G.isca.material.opacity = (parada ? 0.25 : Math.min(1, pulso)) * op;
      var is = l.est === 'prepara' ? 1.5 : 0.9;
      G.isca.scale.set(is, is, 1);
    }

    // ── a Coisa
    var perto = 0;
    if (G.coisa.visible && coisa && coisa.bracos) {
      var k = coisa, by = corpoY();
      perto = pertoCoisa();
      // corpo: quadro do vídeo (vai e volta) + ondulação + tranco quando é puxado
      var nq = Math.floor(t * 12) % (CORPO_QUADROS * 2 - 2), q = nq < CORPO_QUADROS ? nq : CORPO_QUADROS * 2 - 2 - nq;
      G.coisaTex.offset.set((q % CORPO_COLS) / CORPO_COLS, 1 - (Math.floor(q / CORPO_COLS) + 1) / CORPO_LINS);
      G.coisa.position.set(k.x, by, 0.75);
      var pa = G.corpoGeo.attributes.position, a = pa.array, bse = G.corpoBase;
      for (var vi = 0; vi < a.length; vi += 3) {
        var bx = bse[vi], byy = bse[vi + 1], u = (bx - G.corpoX0) / G.corpoW, w = u * u;
        a[vi] = bx + (Math.sin(t * 3.4 + byy * 1.4 + u * 3) * 0.12 + k.estica * 0.5) * w;
        a[vi + 1] = byy + Math.sin(t * 2.6 + u * 5 + byy) * 0.1 * w;
      }
      pa.needsUpdate = true;
      // braços: ombro → cotovelo (dobrado para cima, como pata de aranha) → pulso
      var pl = G.palma;
      for (var bi = 0; bi < G.bracos.length; bi++) {
        var gb = G.bracos[bi], bb = k.bracos[bi], o = OMBROS[bi];
        var sx = k.x + o[0], sy = by + o[1];
        var hx = bb.hx, hy = bb.hy;
        if (bb.est === 'mira') { hx += (Math.random() - 0.5) * 0.1; hy += (Math.random() - 0.5) * 0.1; }
        var dx = hx - sx, dy = hy - sy, d = Math.hypot(dx, dy) || 0.01;
        var dobra = Math.min(2.6, 0.22 * d + 0.35) * (dx >= 0 ? 1 : -1);
        var ex = (sx + hx) / 2 - dy / d * dobra, ey = (sy + hy) / 2 + dx / d * dobra;
        // mão aponta na direção do antebraço; plantada, os dedos cravam para baixo
        var angM = Math.atan2(hy - ey, hx - ex);
        var escM = gb.esc * (bb.est === 'mira' ? 1.15 : 1) * (bb.est === 'pegou' ? 0.85 : 1);
        var rot = angM - MAO_ANG, cs = Math.cos(rot), sn = Math.sin(rot);
        var wx = hx - (pl[0] * cs - pl[1] * sn) * escM, wy = hy - (pl[0] * sn + pl[1] * cs) * escM;
        gb.mao.position.set(wx, wy, 0.8 + bi * 0.002);
        gb.mao.rotation.z = rot;
        gb.mao.scale.set(escM, escM * (bb.est === 'plantado' ? 0.85 : 1), 1);
        segmento(gb.s1, sx, sy, ex, ey, 0.72 * gb.esc, 0.77);
        segmento(gb.s2, ex, ey, wx, wy, 0.55 * gb.esc, 0.78);
        // olho na palma: abre no aviso e no bote
        gb.olho.position.set(hx, hy, 0.86);
        var ab = bb.olho;
        gb.olho.visible = ab > 0.05;
        gb.olho.scale.set(0.55 * gb.esc, 0.38 * gb.esc * ab, 1);
      }
      // gotas pingando
      G.tGota -= dt;
      if (G.tGota <= 0 && k.ativa) {
        G.tGota = 0.12;
        var gl = null;
        for (var gi = 0; gi < G.gotas.length; gi++) if (G.gotas[gi].vida <= 0) { gl = G.gotas[gi]; break; }
        if (gl) {
          var src = Math.random() < 0.5 ? k.bracos[Math.floor(Math.random() * k.bracos.length)] : null;
          gl.x = src ? src.hx : k.x - Math.random() * 3; gl.y = src ? src.hy - 0.2 : by - 1 - Math.random() * 2;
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
      var bote = k.bracos.some(function (bb2) { return bb2.est === 'mira' || bb2.est === 'bote'; });
      G.luzCoisa.position.set(k.x - 0.5, by + 0.5, 1.6);
      G.luzCoisa.intensity = k.ativa ? (bote ? 8 : 3.5) + Math.sin(t * 3) : 0;
      som.ronco(k.ativa ? Math.max(perto, 0.25) : 0);
    }

    // ── fungos pulsando, vagalumes flutuando, saída
    G.saida.material.opacity = 0.55 + Math.sin(t * 0.9) * 0.15;
    G.fungos.forEach(function (fg, i) { fg.brilho.material.opacity = 0.4 + Math.sin(t * 1.7 + i) * 0.15; });
    G.vagas.forEach(function (v, i) {
      v.s.position.set(v.x + Math.sin(t * 1.3 + i) * 0.25, v.y + Math.sin(t * 2.1 + i) * 0.18, 0.2);
      var kk = 0.45 + Math.abs(Math.sin(t * 6 + i)) * 0.35; v.s.scale.set(kk, kk, 1);
    });

    // ── plataforma escondida (piado)
    G.plats.forEach(function (p) {
      if (!p.d.oculta || !jogo) return;
      var alvoOp = jogo.revela > 0 ? Math.min(1, jogo.revela / 1.2) : 0;
      p.mat.opacity = lerp(p.mat.opacity, alvoOp * 0.95, Math.min(1, dt * 6));
      p.mat.alphaTest = p.mat.opacity > 0.5 ? 0.3 : 0;
    });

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
    var fuga = coisa && coisa.ativa;
    var alvoX = fuga ? c.x - 0.5 - perto * 0.6 : c.x + c.lado * 1.4 + c.vx * 0.25;
    alvoX = clamp(alvoX, 5.5, SALA.larg - 5.5);
    var alvoY = clamp(c.y + 1.3, 1.4, 6);
    G.camX = lerp(G.camX, alvoX, Math.min(1, dt * 3));
    G.camY = lerp(G.camY, alvoY, Math.min(1, dt * 2.2));
    var calma = c.calma, sh = (calma < 0.35 ? (0.35 - calma) * 0.12 : 0) + perto * 0.06;
    if (jogo) { sh += jogo.shake * 0.5; jogo.shake = Math.max(0, jogo.shake - dt * 1.5); }
    // na fuga a câmera afasta um pouco para caber a Coisa inteira
    G.camZ = lerp(G.camZ, fuga ? CAM_Z + 2 : CAM_Z, Math.min(1, dt * 1.5));
    G.cam.position.set(G.camX + (Math.random() - 0.5) * sh, G.camY + (Math.random() - 0.5) * sh, G.camZ);
    G.cam.lookAt(G.camX, G.camY - 0.5, 0);
    G.frente.position.y = G.camY - 0.4;
    // com a câmera afastada, a frente cresce junto para manter o mesmo enquadramento
    var fs = (G.camZ - 4) / (CAM_Z - 4); G.frente.scale.set(fs, fs, 1);

    // ── HUD e efeitos (DOM)
    el.brasa.style.width = (f * 100).toFixed(1) + '%';
    el.calma.style.width = (calma * 100).toFixed(1) + '%';
    el.barraBrasa.classList.toggle('ab-baixa', f < 0.2);
    el.barraCalma.classList.toggle('ab-baixa', calma < 0.3);
    for (var i = 0; i < el.penas.length; i++) el.penas[i].classList.toggle('ab-perdida', i >= c.vida);
    if (jogo) el.vaga.textContent = jogo.vagalumes;
    var dist = clamp((0.6 - calma) / 0.6, 0, 1);
    el.fx.style.opacity = dist.toFixed(2);
    el.caca.style.opacity = perto.toFixed(2);
    if (dist > 0.45 && Math.random() < dt * 2.5) glifo();

    G.renderer.render(G.cena, G.cam);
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
    if (estado === 'jogando') {
      // hitstop: congela a simulação um instante no acerto/dano
      if (jogo.hitstop > 0) jogo.hitstop -= dt;
      else atualizar(dt);
      var pc = pertoCoisa();
      var perigo = Math.max(pc, clamp(1 - cor.calma, 0, 1) * 0.6 + (larva.est !== 'fora' && Math.abs(larva.x - cor.x) < 4 ? 0.3 : 0));
      som.quadro(dt, clamp(perigo, 0, 1));
    }
    desenhar(dt);
  }

  function iniciarMundo() {
    T = window.NPTHREE;
    if (!G) montarCena();
    layout();
    el.carregando.style.display = 'none';
    if (estado !== 'jogando') { el.titulo.style.display = ''; el.toque.style.display = 'none'; el.hud.style.display = 'none'; }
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
    som.suspender(); soltarTudo();
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {}
    window.removeEventListener('resize', aoRedimensionar);
    window.removeEventListener('orientationchange', aoRedimensionar);
    window.removeEventListener('keydown', aoTecla, true);
    window.removeEventListener('keyup', aoSoltar, true);
    window.removeEventListener('blur', soltarTudo);
    document.removeEventListener('visibilitychange', aoVisibilidade);
  }

  window.AbduzidaGame = {
    preparar: preparar, parar: parar,
    // Só para testes automáticos
    _estado: function () { return { estado: estado, cor: cor, larva: larva, coisa: coisa, jogo: jogo }; },
    _ent: ent,
    _comecar: function () { comecar(); },
    _ir: function (x, y) { cor.x = x; cor.y = y; cor.vx = cor.vy = 0; cor.chao = false; G.camX = x; G.camY = y + 1.6; }
  };
})();
