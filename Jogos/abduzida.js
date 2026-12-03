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
    larg: 36,
    plats: [
      { s: 4, x: 2.2, y: 0.0, l: 4.6 },
      { s: 1, x: 7.0, y: 0.7, l: 3.4 },
      { s: 3, x: 11.0, y: 1.9, l: 3.6 },
      { s: 2, x: 17.4, y: 1.0, l: 4.6 },   // a larva mora aqui (abismo largo antes: planar)
      { s: 6, x: 22.6, y: 2.5, l: 3.8 },
      { s: 5, x: 26.8, y: 1.3, l: 3.4 },
      { s: 4, x: 32.4, y: 0.4, l: 5.2 },
      // escondida: só aparece (e só segura) com o piado. Chega pulando
      // da árvore (x 22,6) e planando para a esquerda.
      { s: 4, x: 19.0, y: 4.2, l: 3.0, oculta: true }
    ],
    fungos: [{ x: 1.0, y: 0.0 }, { x: 15.9, y: 1.0 }, { x: 33.6, y: 0.4 }],
    vagalumes: [{ x: 18.6, y: 5.0 }],
    larva: { x: 18.6, y: 1.0, min: 16.0, max: 19.4 },
    saida: 34.2,
    abismo: -4.5
  };

  /* ── física da coruja (m, s) ─────────────────────────────────── */
  var GRAV = 27, PULO = 10.6, VEL = 4.3, VEL_AR = 4.6, QUEDA_PLANA = 2.1, QUEDA_MAX = 16;
  var COYOTE = 0.11, BUFFER = 0.13, MEIA_L = 0.27;
  var BRASA_GASTO = 1 / 95, GOLPE_GASTO = 0.035;

  /* ══════════════════════════════════════════════════════════════
     ESTADO
  ══════════════════════════════════════════════════════════════ */
  var el = {}, montado = false, ativo = false, raf = 0, tAnt = 0, girar = false;
  var G = null;            // coisas do Three
  var carregandoThree = null, carregandoAst = null, AST = null;
  var estado = 'titulo';   // titulo | jogando | fim
  var ent = { esq: false, dir: false, pulo: false, puloBorda: false, golpe: false, piado: false };
  var cor, larva, jogo, tempoGlobal = 0;

  function novoJogo() {
    cor = { x: SALA.plats[0].x - 0.8, y: 0, vx: 0, vy: 0, chao: true, lado: 1, coyote: 0, buffer: 0,
      planando: false, tGolpe: 0, tDano: 0, tAgacha: 0, tAnda: 0, tParado: 0, invul: 0,
      brasa: 1, calma: 1, cpX: SALA.plats[0].x - 0.8, cpY: 0, piadoCd: 0, tOlhar: 0 };
    larva = { x: SALA.larva.x, y: SALA.larva.y, lado: -1, vx: 0, tAtordoa: 0, vida: 3, fora: false, tPasso: 0, alerta: 0, sumir: 0 };
    jogo = { t: 0, vagalumes: 0, quedas: 0, sustos: 0, revela: 0, pegos: {}, toast: 0 };
  }

  /* ══════════════════════════════════════════════════════════════
     SOM (Web Audio, sintetizado)
  ══════════════════════════════════════════════════════════════ */
  var som = (function () {
    var ctx = null, mestre = null, mudo = false, drone = null, tBatida = 0;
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
        '<div class="ab-glifos"></div>' +
        '<div class="ab-hud">' +
          '<div class="ab-barras">' +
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
            '<button class="ab-tq ab-pular" aria-label="Pular">⤒</button>' +
          '</div>' +
          '<div class="ab-topo-btns"><button class="ab-tq ab-mini ab-reini" aria-label="Recomeçar">↺</button><button class="ab-tq ab-mini ab-som" aria-label="Som">🔊</button></div>' +
        '</div>' +
        '<div class="ab-tela ab-titulo">' +
          '<h1>ABDUZIDA</h1><p class="ab-sub">sala de teste · F0</p>' +
          '<p class="ab-dica">◀ ▶ andar · ⤒ pular (segure no ar para planar)<br>✸ golpe de brasa · ◎ piado (revela o que está escondido)</p>' +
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
      vaga: q('.ab-vaga b'), hud: q('.ab-hud'), fx: q('.ab-calma-fx'), glifos: q('.ab-glifos'), toque: q('.ab-toque'),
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
    botao(el.pular, 'pulo'); botao(el.golpe, 'golpe'); botao(el.piado, 'piado');
    q('.ab-comecar').addEventListener('click', comecar);
    q('.ab-denovo').addEventListener('click', comecar);
    q('.ab-reini').addEventListener('click', function () { if (estado === 'jogando') comecar(); });
    el.somBtn.textContent = som.mudo() ? '🔇' : '🔊';
    el.somBtn.addEventListener('click', function () { el.somBtn.textContent = som.alternar() ? '🔇' : '🔊'; });
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    montado = true;
    return true;
  }

  var TECLAS = { ArrowLeft: 'esq', KeyA: 'esq', ArrowRight: 'dir', KeyD: 'dir', Space: 'pulo', ArrowUp: 'pulo', KeyW: 'pulo', KeyJ: 'golpe', KeyX: 'golpe', KeyK: 'piado', KeyC: 'piado' };
  function aoTecla(e) {
    var k = TECLAS[e.code]; if (!k) return;
    e.preventDefault(); som.liga();
    if (k === 'pulo' && !ent.pulo) ent.puloBorda = true;
    ent[k] = true;
    if (G && estado !== 'jogando' && k === 'pulo') comecar();
  }
  function aoSoltar(e) { var k = TECLAS[e.code]; if (k) ent[k] = false; }
  function soltarTudo() { ent.esq = ent.dir = ent.pulo = ent.golpe = ent.piado = false; }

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
    var nomes = ['coruja', 'fundo', 'meio', 'frente', 'larva1', 'larva2', 'larva3', 'plat1', 'plat2', 'plat3', 'plat4', 'plat5', 'plat6'];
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

  function plano(w, h, mat, ax, ay) {
    var geo = new T.PlaneGeometry(w, h);
    if (ax || ay) geo.translate(ax || 0, ay || 0, 0);
    return new T.Mesh(geo, mat);
  }

  function montarCena() {
    var cena = new T.Scene();
    var FUNDO = new T.Color(0x04080a);
    cena.background = FUNDO;
    cena.fog = new T.FogExp2(0x061013, 0.05);
    var cam = new T.PerspectiveCamera(40, 16 / 9, 0.5, 80);
    cam.position.set(0, 2.2, CAM_Z);
    var renderer = new T.WebGLRenderer({ canvas: el.canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    renderer.outputColorSpace = T.SRGBColorSpace;

    // luz: ambiente bem fraco + a brasa
    var hemi = new T.HemisphereLight(0x3a6a78, 0x120608, 0.42);
    cena.add(hemi);
    var luz = new T.PointLight(0xff9a3c, 8, 8, 1.4);
    cena.add(luz);

    var tex = {};
    Object.keys(AST).forEach(function (k) { tex[k] = textura(AST[k]); });

    // fundo distante (z −12): dois painéis espelhados, sem luz (brilho próprio baixo)
    var fundoMat = new T.MeshBasicMaterial({ map: tex.fundo, color: 0x5d6f74 });
    var fH = 19, fW = fH * AST.fundo.width / AST.fundo.height;
    for (var i = 0; i < 3; i++) {
      var f = plano(fW, fH, fundoMat);
      f.position.set(-6 + i * fW, 3.4, -12);
      if (i % 2) f.scale.x = -1;
      cena.add(f);
    }
    // meio (z −4): painéis orgânicos com bordas esfumadas
    var meioMat = new T.MeshLambertMaterial({ map: tex.meio, transparent: true, alphaTest: 0.02, depthWrite: false, emissive: 0x1a2528, emissiveMap: tex.meio });
    var mH = 9.5, mW = mH * AST.meio.width / AST.meio.height;
    for (i = 0; i < 4; i++) {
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
      var mat = new T.MeshLambertMaterial({ map: tex['plat' + d.s], transparent: true, alphaTest: 0.35, emissive: 0x0d1416, emissiveMap: tex['plat' + d.s] });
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
      return new T.MeshLambertMaterial({ map: tex['larva' + n], color: 0xa89aa8, transparent: true, alphaTest: 0.3, emissive: 0x2a2030, emissiveMap: tex['larva' + n] });
    });
    var lW = 1.9;
    var larvaMesh = plano(lW, lW * AST.larva1.height / AST.larva1.width, larvaMats[0], 0, lW * AST.larva1.height / AST.larva1.width / 2 - 0.05);
    larvaMesh.position.z = 0.15;
    cena.add(larvaMesh);
    var isca = new T.Sprite(new T.SpriteMaterial({ map: tBrilhoAmar, blending: T.AdditiveBlending, depthWrite: false, transparent: true, fog: false, color: 0xd8ffb0 }));
    isca.scale.set(0.9, 0.9, 1);
    cena.add(isca);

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
    for (i = 0; i < 6; i++) {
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
      frente: frente, frW: frW, saida: saida, camX: 0, camY: 2.2, tAnel: 9 };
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
    G.camX = cor.x + 3; G.camY = 2.2;
    som.liga();
    toast('Ache a saída. A brasa não dura para sempre.');
  }

  function toast(txt) { el.toast.textContent = txt; el.toast.classList.add('ab-mostra'); jogo.toast = 2.6; }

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
    // ── entrada horizontal
    var dir = (ent.dir ? 1 : 0) - (ent.esq ? 1 : 0);
    if (c.tDano > 0) dir = 0;
    if (dir) c.lado = dir;
    var alvo = dir * (c.chao ? VEL : (c.planando ? VEL_AR * 1.08 : VEL_AR));
    c.vx = aprox(c.vx, alvo, (c.chao ? 32 : 16) * dt);

    // ── pulo (coyote + buffer)
    c.coyote = c.chao ? COYOTE : c.coyote - dt;
    if (ent.puloBorda) { c.buffer = BUFFER; ent.puloBorda = false; }
    else c.buffer -= dt;
    if (c.buffer > 0 && c.coyote > 0 && c.tDano <= 0) {
      c.vy = PULO; c.chao = false; c.coyote = 0; c.buffer = 0; c.tAgacha = 0;
      som.pulo();
    }
    // pulo curto ao soltar cedo
    if (!ent.pulo && c.vy > 3.5 && !c.chao) c.vy = aprox(c.vy, 3.5, 60 * dt);

    // ── gravidade e planar
    var planava = c.planando;
    c.planando = !c.chao && ent.pulo && c.vy < 0.5 && c.tDano <= 0;
    if (c.planando && !planava) som.plana();
    c.vy -= GRAV * dt;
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
        c.y = p.y; c.vy = 0; c.chao = true;
      } else if (c.chao && !noChao(c.x, c.y)) c.chao = false;
    } else c.chao = false;
    if (c.chao && !noChao(c.x, c.y)) c.chao = false;

    // ── caiu no abismo
    if (c.y < SALA.abismo) {
      jogo.quedas++; som.queda();
      c.calma = Math.max(0, c.calma - 0.15);
      respawn('A escuridão te cuspiu de volta.');
    }

    // ── brasa
    c.brasa = Math.max(0, c.brasa - BRASA_GASTO * dt);

    // ── golpe de brasa
    c.tGolpe -= dt;
    if (ent.golpe && c.tGolpe <= -0.18 && c.tDano <= 0) {
      ent.golpe = false; c.tGolpe = 0.26; som.golpe();
      c.brasa = Math.max(0, c.brasa - GOLPE_GASTO);
      if (!larva.fora && larva.sumir <= 0 && Math.abs(larva.y - c.y) < 1.2) {
        var d = (larva.x - c.x) * c.lado;
        if (d > -0.3 && d < 1.7) acertarLarva();
      }
    }

    // ── piado (sonar)
    c.piadoCd -= dt;
    if (ent.piado && c.piadoCd <= 0) {
      ent.piado = false; c.piadoCd = 3.5; c.tOlhar = 0.5;
      som.piado(); G.tAnel = 0;
      var oc = G.plats.filter(function (q) { return q.d.oculta; })[0];
      if (oc && Math.abs(oc.d.x - c.x) < 9) {
        if (jogo.revela <= 0) toast('O piado ecoou em algo lá em cima…');
        jogo.revela = 7;
      }
      if (Math.abs(larva.x - c.x) < 9 && !larva.fora) larva.alerta = 2.5; // o piado acorda a larva
    }
    ent.piado = false;
    jogo.revela -= dt;
    c.tOlhar -= dt;

    // ── fungos: reacende a brasa e vira ponto de volta
    G.fungos.forEach(function (f) {
      if (Math.abs(f.x - c.x) < 0.9 && Math.abs(f.y - c.y) < 1.2) {
        if (c.brasa < 0.97 || c.cpX !== f.x) { if (c.brasa < 0.9) som.fungo(); }
        c.brasa = 1; c.cpX = f.x; c.cpY = f.y;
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

    // ── calma (sanidade)
    var pertoLarva = !larva.fora && Math.abs(larva.x - c.x) < 4 && Math.abs(larva.y - c.y) < 2.5;
    if (pertoLarva) c.calma -= 0.045 * dt;
    if (c.brasa < 0.15) c.calma -= 0.035 * dt;
    if (!pertoLarva && c.brasa > 0.4) c.calma += 0.02 * dt;
    c.calma = clamp(c.calma, 0, 1);
    if (c.calma <= 0) {
      jogo.sustos++; som.susto();
      c.calma = 0.6;
      respawn('Você perdeu a calma. Respira…');
      el.fx.classList.add('ab-susto'); setTimeout(function () { el.fx.classList.remove('ab-susto'); }, 700);
    }

    c.tDano -= dt; c.invul -= dt; c.tAgacha -= dt;
    if (c.chao && Math.abs(c.vx) > 0.3) { c.tAnda += dt; c.tParado = 0; } else { c.tAnda = 0; c.tParado += dt; }

    // ── saída
    if (c.x >= SALA.saida && c.chao) fim();

    if (jogo.toast > 0) { jogo.toast -= dt; if (jogo.toast <= 0) el.toast.classList.remove('ab-mostra'); }
  }

  function respawn(msg) {
    cor.x = cor.cpX; cor.y = cor.cpY; cor.vx = cor.vy = 0; cor.chao = true; cor.invul = 1.2; cor.tDano = 0;
    cor.brasa = Math.max(cor.brasa, 0.35);
    toast(msg);
  }

  function acertarLarva() {
    som.acerto();
    larva.vida--; larva.tAtordoa = 1.8; larva.vx = 0;
    larva.lado = larva.x > cor.x ? -1 : 1;
    larva.x += (larva.x > cor.x ? 1 : -1) * 0.5;
    if (larva.vida <= 0) { larva.sumir = 1; toast('A larva fugiu para dentro da parede.'); }
  }

  function atualizarLarva(dt) {
    var l = larva, c = cor;
    if (l.fora) return;
    if (l.sumir > 0) { l.sumir -= dt * 0.8; if (l.sumir <= 0) { l.fora = true; G.larvaMesh.visible = false; G.isca.visible = false; } return; }
    var lim = SALA.larva;
    l.alerta -= dt;
    if (l.tAtordoa > 0) { l.tAtordoa -= dt; return; }
    var dx = c.x - l.x, mesmoNivel = Math.abs(c.y - l.y) < 1.4;
    var vel;
    if ((Math.abs(dx) < 3.4 && mesmoNivel) || l.alerta > 0) {
      // investe na coruja (a luz forte da brasa deixa a larva mais lenta)
      l.lado = dx < 0 ? -1 : 1;
      vel = 2.7 * (c.brasa > 0.6 ? 0.7 : 1);
    } else {
      // patrulha devagar
      vel = 0.75;
      if (l.x <= lim.min + 0.1) l.lado = 1;
      if (l.x >= lim.max - 0.1) l.lado = -1;
    }
    l.vx = aprox(l.vx, l.lado * vel, 6 * dt);
    l.x = clamp(l.x + l.vx * dt, lim.min, lim.max);
    l.tPasso += dt * (0.8 + Math.abs(l.vx));
    if (Math.random() < dt * 0.25) som.larva();
    // encostou
    if (Math.abs(dx) < 0.75 && Math.abs(c.y - l.y) < 0.9 && c.invul <= 0) {
      som.dano();
      c.tDano = 0.4; c.invul = 1.3;
      c.vx = (dx >= 0 ? 1 : -1) * 6; c.vy = 6.5; c.chao = false;
      c.calma = Math.max(0, c.calma - 0.25);
      c.brasa = Math.max(0, c.brasa - 0.08);
      el.fx.classList.add('ab-dano'); setTimeout(function () { el.fx.classList.remove('ab-dano'); }, 300);
    }
  }

  function fim() {
    estado = 'fim';
    soltarTudo();
    var seg = Math.round(jogo.t);
    el.res.innerHTML = 'Tempo: <b>' + Math.floor(seg / 60) + ':' + ('0' + seg % 60).slice(-2) + '</b> · Vagalumes: <b>' + jogo.vagalumes + '/' + SALA.vagalumes.length + '</b><br>Quedas: ' + jogo.quedas + ' · Sustos: ' + jogo.sustos +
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
    var c = cor || { x: 1.4, y: 0, lado: 1, vx: 0, brasa: 1, calma: 1, chao: true, tParado: 0, tAnda: 0, invul: 0 };
    var t = tempoGlobal;
    // ── pose da coruja
    var pz = POSES[poseAtual()];
    G.tCor.offset.set((pz.i % 4) / 4, 1 - (Math.floor(pz.i / 4) + 1) / 3);
    var bob = (c.chao && Math.abs(c.vx) > 0.3) ? Math.abs(Math.sin(c.tAnda * 14)) * 0.05 : Math.sin(t * 2.2) * 0.012;
    var m = G.corMesh;
    m.position.x = c.x; m.position.y = c.y + bob;
    m.scale.x = c.lado;
    m.visible = !(c.invul > 0 && Math.floor(t * 16) % 2 === 0 && c.tDano <= 0);
    // inclinação leve com a velocidade no ar
    m.rotation.z = c.chao ? 0 : clamp(-c.vx * 0.02 * c.lado, -0.12, 0.12) * c.lado;

    // ── brasa: luz real + brilho
    var lx = c.x + (pz.lx - 0.5) * CEL * c.lado, ly = c.y + bob + (1 - pz.ly) * CEL - 0.03;
    var tremor = 0.9 + Math.sin(t * 23) * 0.05 + Math.sin(t * 37.3) * 0.04 + (Math.random() - 0.5) * 0.06;
    var f = c.brasa;
    G.luz.position.set(lx, ly + 0.1, 1.4);
    G.luz.intensity = (1.6 + 5.4 * f) * tremor;
    G.luz.distance = 3 + 6 * f;
    G.brasa.position.set(lx, ly, 0.45);
    var bs = (0.35 + 0.8 * f) * tremor;
    G.brasa.scale.set(bs, bs, 1);
    G.brasa.material.opacity = 0.5 + 0.5 * f;

    // ── larva
    if (larva && !larva.fora) {
      var l = larva, lm = G.larvaMesh;
      var mat = l.tAtordoa > 0 || l.sumir > 0 ? G.larvaMats[2] : G.larvaMats[(Math.floor(l.tPasso * 3) % 2) ? 1 : 0];
      if (lm.material !== mat) lm.material = mat;
      lm.position.set(l.x, l.y, 0.15);
      lm.scale.x = l.lado < 0 ? 1 : -1;     // a imagem olha para a esquerda
      lm.scale.y = 1 + Math.sin(l.tPasso * 4) * 0.025;
      var op = l.sumir > 0 ? l.sumir : 1;
      mat.opacity = op;
      // isca brilhando na ponta da antena (≈ 9% da largura, 88% da altura da imagem)
      var hL = 1.9 * AST.larva1.height / AST.larva1.width;
      G.isca.position.set(l.x - (0.5 - 0.09) * 1.9 * (l.lado < 0 ? 1 : -1), l.y + hL * 0.78 + Math.sin(t * 3) * 0.04, 0.3);
      var pulso = 0.75 + Math.sin(t * 5) * 0.25;
      G.isca.material.opacity = (l.tAtordoa > 0 ? 0.25 : pulso) * op;
    }

    G.saida.material.opacity = 0.55 + Math.sin(t * 0.9) * 0.15;
    // ── fungos pulsando, vagalumes flutuando
    G.fungos.forEach(function (fg, i) { fg.brilho.material.opacity = 0.4 + Math.sin(t * 1.7 + i) * 0.15; });
    G.vagas.forEach(function (v, i) {
      v.s.position.set(v.x + Math.sin(t * 1.3 + i) * 0.25, v.y + Math.sin(t * 2.1 + i) * 0.18, 0.2);
      var k = 0.45 + Math.abs(Math.sin(t * 6 + i)) * 0.35; v.s.scale.set(k, k, 1);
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

    // ── câmera: segue com atraso, olha um pouco à frente
    var alvoX = clamp(c.x + c.lado * 1.4 + c.vx * 0.25, 5.5, SALA.larg - 5.5);
    var alvoY = clamp(c.y + 1.3, 1.4, 6);
    G.camX = lerp(G.camX, alvoX, Math.min(1, dt * 3));
    G.camY = lerp(G.camY, alvoY, Math.min(1, dt * 2.2));
    // tremor quando a calma está baixa
    var calma = c.calma, sh = calma < 0.35 ? (0.35 - calma) * 0.12 : 0;
    G.cam.position.set(G.camX + (Math.random() - 0.5) * sh, G.camY + (Math.random() - 0.5) * sh, CAM_Z);
    G.cam.lookAt(G.camX, G.camY - 0.5, 0);
    G.frente.position.y = G.camY - 0.4;
    // (no x a frente fica parada no mundo: perto da câmera, ela passa mais rápido que o resto)

    // ── HUD e efeitos de calma (DOM)
    el.brasa.style.width = (f * 100).toFixed(1) + '%';
    el.calma.style.width = (calma * 100).toFixed(1) + '%';
    el.barraBrasa.classList.toggle('ab-baixa', f < 0.2);
    el.barraCalma.classList.toggle('ab-baixa', calma < 0.3);
    if (jogo) el.vaga.textContent = jogo.vagalumes;
    var dist = clamp((0.6 - calma) / 0.6, 0, 1);
    el.fx.style.opacity = dist.toFixed(2);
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
      atualizar(dt);
      var perigo = clamp(1 - cor.calma, 0, 1) * 0.7 + (larva && !larva.fora && Math.abs(larva.x - cor.x) < 4 ? 0.3 : 0);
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
    _estado: function () { return { estado: estado, cor: cor, larva: larva, jogo: jogo }; },
    _ent: ent,
    _comecar: function () { comecar(); },
    _ir: function (x, y) { cor.x = x; cor.y = y; cor.vx = cor.vy = 0; cor.chao = false; G.camX = x; G.camY = y + 1.6; }
  };
})();
