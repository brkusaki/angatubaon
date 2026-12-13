/* ═══════════════════════════════════════════════════════════════
   A MÁQUINA DA CORUJA — cenário 3D (Three.js)
   ------------------------------------------------------------
   Só DESENHA. A física, os robôs e a rede continuam no maquina.js,
   no mesmo mundo 2D de 90×160: aqui (x, y) do jogo vira (x, altura, z).
   As corujas seguem sendo os sprites de sempre (com cor e skin), em pé
   dentro do cenário. O canvas 2D do minigame fica por cima, só com
   nomes, textos, partículas e joystick.
   Carregado sob demanda pelo maquina.js, depois do Three.js
   (/Jogos/vendor/three-naopare.min.js, o mesmo do Não Pare).
   Sem WebGL ou com erro, o minigame continua no 2D.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var W = 90, H = 160, FOV = 32;
  var T = null, renderer = null, tela = null;   // um só contexto WebGL pra todas as rodadas

  /* ── Texturas feitas no código ───────────────────────────────── */
  function _canvas(w, h, fn) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    fn(c.getContext('2d'), w, h);
    return c;
  }
  function _chapaAco(base, seam) {
    return _canvas(256, 256, function (g, w, h) {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 260; i++) {                 // encardido
        var x = Math.random() * w, y = Math.random() * h, r = 2 + Math.random() * 16;
        g.fillStyle = Math.random() < 0.7 ? 'rgba(0,0,0,.07)' : 'rgba(150,90,50,.07)';
        g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
      }
      g.strokeStyle = seam; g.lineWidth = 4; g.strokeRect(2, 2, w - 4, h - 4);
      g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 2; g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = 'rgba(190,200,210,.45)';
      [[18, 18], [w - 18, 18], [18, h - 18], [w - 18, h - 18]].forEach(function (p) {
        g.beginPath(); g.arc(p[0], p[1], 5, 0, 6.283); g.fill();
      });
      g.strokeStyle = 'rgba(220,230,240,.07)'; g.lineWidth = 1;
      for (var k = 0; k < 40; k++) {
        var ax = Math.random() * w, ay = Math.random() * h;
        g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + Math.random() * 40 - 20, ay + Math.random() * 14 - 7); g.stroke();
      }
    });
  }
  function _faixaPerigo() {
    return _canvas(64, 64, function (g) {
      g.fillStyle = '#d9a90f'; g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#17171b';
      for (var i = -64; i < 128; i += 32) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 80, 64); g.lineTo(i + 64, 64); g.closePath(); g.fill();
      }
      g.fillStyle = 'rgba(40,20,0,.25)'; g.fillRect(0, 48, 64, 16);
    });
  }
  function _bolha(centro, borda) {
    return _canvas(64, 64, function (g) {
      var r = g.createRadialGradient(32, 32, 2, 32, 32, 31);
      r.addColorStop(0, centro); r.addColorStop(1, borda);
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    });
  }

  /* ── Serra: estrela dentada com espessura (raio 1) ───────────── */
  function _geoSerra() {
    var N = 14, pts = [], i;
    for (i = 0; i < N; i++) {
      [[0, 0.86], [0.55, 1.13]].forEach(function (p) {
        var a = (i + p[0]) / N * 6.283;
        pts.push([Math.cos(a) * p[1], Math.sin(a) * p[1]]);
      });
    }
    var topo = [], uv = [], lado = [], e = 0.13;
    for (i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length];
      topo.push(0, e, 0, b[0], e, b[1], a[0], e, a[1]);
      uv.push(0.5, 0.5, 0.5 + b[0] / 2.3, 0.5 - b[1] / 2.3, 0.5 + a[0] / 2.3, 0.5 - a[1] / 2.3);
      lado.push(a[0], e, a[1], b[0], e, b[1], b[0], -e, b[1]);
      lado.push(a[0], e, a[1], b[0], -e, b[1], a[0], -e, a[1]);
    }
    var gt = new T.BufferGeometry();
    gt.setAttribute('position', new T.Float32BufferAttribute(topo, 3));
    gt.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    gt.computeVertexNormals();
    var gl = new T.BufferGeometry();
    gl.setAttribute('position', new T.Float32BufferAttribute(lado, 3));
    gl.computeVertexNormals();
    return { topo: gt, lado: gl };
  }

  /* ── Montagem de uma rodada ──────────────────────────────────── */
  // cfg: { tipo: 'laminas'|'empurra', palco, arte(chave) }
  function criar(cfg) {
    T = window.NPTHREE;
    if (!T) return null;
    if (!renderer) {
      tela = document.createElement('canvas');
      tela.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none';
      renderer = new T.WebGLRenderer({ canvas: tela, antialias: true, powerPreference: 'high-performance' });
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.shadowMap.enabled = true;
    }

    var cena = new T.Scene();
    cena.background = new T.Color(0x0b0c0f);
    var cam = new T.PerspectiveCamera(FOV, 1, 1, 2000);
    var descartar = [], texCache = new Map(), artesPend = [];
    var vTmp = new T.Vector3();
    var Wpx = 1, Hpx = 1, camBase = new T.Vector3(), alvo = new T.Vector3();

    function guarda(o) { descartar.push(o); return o; }
    function tex(fonte, rx, ry) {
      var t = guarda(new T.CanvasTexture(fonte));
      t.colorSpace = T.SRGBColorSpace;
      if (rx || ry) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx || 1, ry || 1); }
      return t;
    }
    function texDe(fonte) {                            // cache por canvas (quadros da coruja)
      var t = texCache.get(fonte);
      if (!t) { t = tex(fonte); texCache.set(fonte, t); }
      return t;
    }
    // Troca a textura quando a arte do Gemini terminar de carregar.
    function comArte(chave, aplicar) {
      var img = cfg.arte(chave);
      if (img) aplicar(img); else artesPend.push([chave, aplicar]);
    }
    function mat(classe, o) { return guarda(new T[classe](o)); }
    function geo(classe, a, b, c, d) { return guarda(new T[classe](a, b, c, d)); }
    function malha(g, m, x, y, z, pai) {
      var o = new T.Mesh(g, m);
      o.position.set(x || 0, y || 0, z || 0);
      (pai || cena).add(o);
      return o;
    }
    function caixa(w, h, d, m, x, y, z, pai) { var o = malha(geo('BoxGeometry', w, h, d), m, x, y, z, pai); o.castShadow = o.receiveShadow = true; return o; }
    function X(x) { return x - W / 2; }
    function Z(y) { return y - H / 2; }

    /* — luzes — */
    cena.add(new T.HemisphereLight(0xc4d2e4, 0x3a2620, 1.65));
    var sol = new T.DirectionalLight(0xfff0dc, 1.7);
    sol.position.set(-45, 130, 40);
    sol.castShadow = true;
    sol.shadow.mapSize.set(1024, 1024);
    var sc = sol.shadow.camera;
    sc.left = -70; sc.right = 70; sc.top = 100; sc.bottom = -100; sc.near = 20; sc.far = 300;
    sol.shadow.bias = -0.002;
    cena.add(sol);

    /* — piscinas de objetos reaproveitados a cada quadro — */
    function piscina(fazer) {
      var lista = [], n = 0;
      return {
        zera: function () { n = 0; },
        pega: function () { if (n >= lista.length) { var o = fazer(); lista.push(o); cena.add(o.raiz || o); } var r = lista[n++]; (r.raiz || r).visible = true; return r; },
        sobra: function () { for (var i = n; i < lista.length; i++) (lista[i].raiz || lista[i]).visible = false; }
      };
    }

    var texSombra = tex(_bolha('rgba(0,0,0,.62)', 'rgba(0,0,0,0)'));
    var geoChao = geo('PlaneGeometry', 1, 1);
    var sombras = piscina(function () {
      var m = new T.Mesh(geoChao, mat('MeshBasicMaterial', { map: texSombra, transparent: true, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; return m;
    });
    var geoAnel = geo('TorusGeometry', 1, 0.085, 6, 36);
    var aneis = piscina(function () {
      var m = new T.Mesh(geoAnel, mat('MeshBasicMaterial', { transparent: true, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; return m;
    });
    function anel(x, y, r, cor, alpha) {
      var a = aneis.pega();
      a.position.set(X(x), 0.3, Z(y)); a.scale.set(r, r, 1);
      a.material.color.set(cor); a.material.opacity = alpha == null ? 0.9 : alpha;
    }

    var corujas = piscina(function () {
      return new T.Sprite(mat('SpriteMaterial', { transparent: true, alphaTest: 0.08 }));
    });
    // img: canvas do quadro (já com cor/skin). o: mesmas opções do _coruja 2D, mais alt (altura).
    function coruja(img, x, y, r, o) {
      // um pouco maior que no 2D: a câmera inclinada afasta a arena
      var s = corujas.pega(), m = s.material, t = texDe(img), lado = r * 3.1 * 1.4, alt = o.alt || 0;
      if (m.map !== t) { if (!m.map) m.needsUpdate = true; m.map = t; }
      m.opacity = o.alpha == null ? 1 : o.alpha;
      m.rotation = -(o.rot || 0);
      s.center.set(0.5, 0.12);
      s.position.set(X(x), alt, Z(y));
      s.scale.set(lado * (o.sx || 1), lado * (o.sy || 1), 1);
      if (!o.semSombra && !alt) {
        var so = sombras.pega();
        so.position.set(X(x), 0.15, Z(y)); so.scale.set(r * 2.5, r * 1.9, 1);
      }
    }

    // Moedas: disco dourado em pé, girando.
    var geoMoeda = geo('CylinderGeometry', 1, 1, 0.34, 24);
    var matOuro = mat('MeshStandardMaterial', { color: 0xf5b301, metalness: 0.35, roughness: 0.35, emissive: 0x6b4300 });
    var matFace = mat('MeshBasicMaterial', { color: 0xffc933 });
    comArte('moeda', function (img) { matFace.map = tex(img); matFace.color.set(0xffffff); matFace.needsUpdate = true; });
    var moedas = piscina(function () {
      var g = new T.Group(), c = new T.Mesh(geoMoeda, [matOuro, matFace, matFace]);
      c.rotation.x = Math.PI / 2; c.castShadow = true; g.add(c); return g;
    });
    function moeda(x, y, r, giro) {
      var m = moedas.pega();
      m.position.set(X(x), r + 1.4 + Math.sin(giro * 5) * 0.8, Z(y));
      m.rotation.y = giro * 3; m.scale.set(r, r, r);
      var so = sombras.pega(); so.position.set(X(x), 0.15, Z(y)); so.scale.set(r * 2, r * 1.4, 1);
    }

    /* ═══ cenários ═══ */
    var api = { coruja: coruja, moeda: moeda, anel: anel };
    var limites;                                        // [x0, x1, y0, y1, alturaMax, elevação°]
    var texPerigo = _faixaPerigo();

    if (cfg.tipo === 'laminas') {
      var P = 4.5;
      limites = [1, 89, 1, 159, 9, 63];
      var piso = mat('MeshLambertMaterial', { map: tex(_chapaAco('#343a42', '#14161a'), 4, 7) });
      var chao = malha(geo('PlaneGeometry', W - 2 * P, H - 2 * P), piso);
      chao.rotation.x = -Math.PI / 2; chao.receiveShadow = true;
      comArte('chao', function (img) { piso.map = tex(img, 1, 2); piso.color.set(0xb4bac4); piso.needsUpdate = true; });
      // lá fora (embaixo da sala)
      var fora = malha(geo('PlaneGeometry', 600, 600), mat('MeshBasicMaterial', { color: 0x0b0c0f }), 0, -1, 0);
      fora.rotation.x = -Math.PI / 2;
      var matParede = mat('MeshLambertMaterial', { map: tex(_chapaAco('#4a505a', '#1c1f24'), 3, 1) });
      var topoL = mat('MeshLambertMaterial', { map: tex(texPerigo, 1, 24) });
      var topoF = mat('MeshLambertMaterial', { map: tex(texPerigo, 14, 1) });
      var zF = -H / 2 + P / 2;
      caixa(W, 17, P, matParede, 0, 8.5, zF);            // fundo (alto)
      caixa(W, 1.2, P + 0.6, topoF, 0, 17.4, zF);
      caixa(W, 3, P, matParede, 0, 1.5, H / 2 - P / 2);  // frente (baixa, pra não tapar)
      caixa(W, 0.8, P + 0.2, topoF, 0, 3.3, H / 2 - P / 2);
      [-1, 1].forEach(function (l) {
        var x = l * (W / 2 - P / 2);
        caixa(P, 7, H - 2 * P, matParede, x, 3.5, 0);
        caixa(P + 0.2, 0.8, H - 2 * P, topoL, x, 7.3, 0);
        for (var k = 0; k < 4; k++) caixa(P + 1.2, 10, 4, matParede, x, 5, -H / 2 + 28 + k * 36);
      });
      // cano no fundo
      var cano = malha(geo('CylinderGeometry', 1.3, 1.3, W - 2 * P, 10), mat('MeshStandardMaterial', { color: 0x7a4a2c, metalness: 0.4, roughness: 0.55 }), 0, 13.5, zF + P / 2 + 1.2);
      cano.rotation.z = Math.PI / 2;
      // dutos com lâmpada de alerta
      var matBoca = mat('MeshBasicMaterial', { color: 0x050506 });
      var matAro = mat('MeshStandardMaterial', { color: 0x707985, metalness: 0.5, roughness: 0.45 });
      var lampadas = [18, 45, 72].map(function (dx) {
        var z = -H / 2 + P;
        caixa(19, 9.5, 0.8, matAro, X(dx), 4.75, z + 0.2);
        malha(geo('PlaneGeometry', 16, 7), matBoca, X(dx), 3.8, z + 0.75);
        var m = mat('MeshBasicMaterial', { color: 0x5a0d18 });
        malha(geo('SphereGeometry', 1.5, 10, 8), m, X(dx), 11.3, z + 0.9);
        var luz = new T.PointLight(0xff2038, 0, 55, 1.2); luz.position.set(X(dx), 9, z + 6); cena.add(luz);
        return { m: m, luz: luz, on: false };
      });
      api.alerta = function (duto, on) { lampadas[duto].on = on; };
      // ralo
      var ralo = malha(geo('CylinderGeometry', 6, 6, 0.2, 24), mat('MeshLambertMaterial', { color: 0x111316 }), X(45), 0.05, Z(82));
      ralo.receiveShadow = true;
      for (var gr = -4; gr <= 4; gr += 2) caixa(0.7, 0.3, 9, matAro, X(45) + gr, 0.2, Z(82));

      var gs = _geoSerra(); guarda(gs.topo); guarda(gs.lado);
      var matLamina = mat('MeshStandardMaterial', { color: 0xc9d1da, metalness: 0.45, roughness: 0.35, side: T.DoubleSide });
      var matTopo = mat('MeshStandardMaterial', { color: 0xdfe5ec, metalness: 0.3, roughness: 0.4, side: T.DoubleSide });
      comArte('serra', function (img) { matTopo.map = tex(img); matTopo.color.set(0xffffff); matTopo.alphaTest = 0.4; matTopo.needsUpdate = true; });
      var geoEixo = geo('CylinderGeometry', 0.2, 0.2, 0.55, 10);
      var matEixo = mat('MeshBasicMaterial', { color: 0xe11d48 });
      var serras = piscina(function () {
        var g = new T.Group(), a = new T.Mesh(gs.topo, matTopo), b = new T.Mesh(gs.lado, matLamina);
        a.castShadow = b.castShadow = true;
        g.add(a); g.add(b); g.add(new T.Mesh(geoEixo, matEixo));
        return g;
      });
      api.serra = function (x, y, r, rot) {
        var s = serras.pega();
        s.position.set(X(x), 3, Z(y)); s.scale.set(r, r * 1.7, r); s.rotation.y = -rot;
      };
      api._piscinas = [serras];
      api._tick = function (t) {
        lampadas.forEach(function (l) {
          l.m.color.set(l.on ? 0xff3048 : 0x5a0d18); l.luz.intensity = l.on ? 420 : 0; l.on = false;
        });
      };
    } else {
      // Empurra-Empurra: disco de aço sobre o poço
      var CY = 88, R0 = 38;
      limites = [45 - R0 - 1, 45 + R0 + 1, CY - R0 - 6, CY + R0 + 3, 9, 46];
      var cz = Z(CY);
      var matLado = mat('MeshLambertMaterial', { map: tex(texPerigo, 40, 1) });
      var matTampa = mat('MeshLambertMaterial', { map: tex(_chapaAco('#555e69', '#23272d'), 4, 4) });
      var matBase = mat('MeshLambertMaterial', { color: 0x1a1d22 });
      comArte('plataforma', function (img) { matTampa.map = tex(img); matTampa.needsUpdate = true; });
      var disco = malha(geo('CylinderGeometry', 1, 0.94, 1, 64), [matLado, matTampa, matBase], 0, -2.5, cz);
      disco.receiveShadow = true;
      var matAviso = mat('MeshBasicMaterial', { color: 0xff2d55, transparent: true });
      var borda = malha(geo('TorusGeometry', 1, 0.014, 6, 72), matAviso, 0, 0.1, cz);
      borda.rotation.x = -Math.PI / 2;
      var matFerro = mat('MeshStandardMaterial', { color: 0x59626d, metalness: 0.5, roughness: 0.5 });
      // coluna que segura o disco
      var coluna = malha(geo('CylinderGeometry', 7, 9, 90, 16), matFerro, 0, -50, cz);
      coluna.receiveShadow = true;
      for (var k = 0; k < 4; k++) malha(geo('CylinderGeometry', 9.5, 9.5, 2.5, 16), matBase, 0, -14 - k * 18, cz);
      // paredes do poço e brilho vermelho lá no fundo
      var poco = malha(geo('CylinderGeometry', 70, 70, 190, 24), mat('MeshLambertMaterial', { map: tex(_chapaAco('#23262c', '#090a0c'), 14, 7), side: T.BackSide }), 0, -71, cz);
      poco.receiveShadow = false;
      var lava = malha(geo('PlaneGeometry', 140, 140), mat('MeshBasicMaterial', { map: tex(_bolha('#ff5a2a', '#1a0406')) }), 0, -95, cz);
      lava.rotation.x = -Math.PI / 2;
      var brasa = new T.PointLight(0xff3a20, 900, 140, 1.1); brasa.position.set(0, -42, cz + 12); cena.add(brasa);
      // canos em volta
      var matCano = mat('MeshStandardMaterial', { color: 0x7a4a2c, metalness: 0.4, roughness: 0.55 });
      [[-48, -20], [49, -6], [-50, 34], [47, 40]].forEach(function (p) {
        malha(geo('CylinderGeometry', 2.6, 2.6, 130, 10), matCano, p[0], -45, cz + p[1]);
        malha(geo('CylinderGeometry', 3.6, 3.6, 2.4, 10), matFerro, p[0], -4, cz + p[1]);
      });
      // a Máquina assistindo lá atrás
      var matMaq = mat('SpriteMaterial', { transparent: true, opacity: 0, fog: false });
      var maq = new T.Sprite(matMaq); maq.position.set(0, 3, cz - R0 - 20); maq.scale.set(36, 33, 1); cena.add(maq);
      comArte('maquina', function (img) { matMaq.map = tex(img); matMaq.opacity = 0.92; matMaq.color.set(0xb9a9a9); matMaq.needsUpdate = true; });
      var olho = new T.PointLight(0xff2038, 260, 70, 1.2); olho.position.set(0, 14, cz - R0 - 8); cena.add(olho);

      // braço giratório
      var braco = new T.Group(); braco.position.set(0, 0, cz); cena.add(braco);
      var matViga = mat('MeshStandardMaterial', { color: 0x8b949f, metalness: 0.45, roughness: 0.45, transparent: true });
      var viga = caixa(1, 2.2, 3, matViga, 0.5, 3, 0, braco);
      var matTira = mat('MeshLambertMaterial', { map: tex(texPerigo, 8, 1), transparent: true });
      var tira = caixa(1, 0.4, 3.2, matTira, 0.5, 4.3, 0, braco);
      var matArte = mat('MeshLambertMaterial', { transparent: true, alphaTest: 0.2 });
      var capa = malha(geo('PlaneGeometry', 1, 1), matArte, 0, 4.6, 0, braco);
      capa.rotation.x = -Math.PI / 2; capa.visible = false;
      comArte('braco', function (img) { matArte.map = tex(img); matArte.needsUpdate = true; capa.visible = true; tira.visible = false; });
      var eixo = caixa(5, 5, 5, matViga, 0, 2.5, 0, braco); eixo.rotation.y = 0.78;
      var matPonta = mat('MeshBasicMaterial', { color: 0x7a1022 });
      var ponta = malha(geo('SphereGeometry', 1.7, 12, 10), matPonta, 0, 4.4, 0, braco);
      braco.visible = false;

      var raio = R0, piscar = false, bAlpha = 0;
      api.plataforma = function (r, avisar) { raio = r; piscar = avisar; };
      api.braco = function (a, comprimento, alpha, alerta) {
        braco.visible = true; braco.rotation.y = -a; bAlpha = alpha;
        matViga.opacity = matTira.opacity = matArte.opacity = alpha;
        viga.scale.x = tira.scale.x = comprimento; viga.position.x = tira.position.x = comprimento / 2;
        capa.scale.set(comprimento + 3, 6, 1); capa.position.x = (comprimento - 3) / 2 + 0.001;
        ponta.position.x = comprimento - 1.5;
        matPonta.color.set(alerta ? 0xff2d55 : 0x7a1022);
      };
      api._piscinas = [];
      api._tick = function (t) {
        disco.scale.set(raio, 5, raio);
        borda.scale.set(raio, raio, 4);
        matAviso.opacity = piscar && Math.floor(t * 4) % 2 ? 0.95 : 0.22;
        brasa.intensity = 800 + 160 * Math.sin(t * 3);
      };
    }

    /* — câmera: aproxima até a arena caber no palco — */
    function enquadrar() {
      var l = limites, el = l[5] * Math.PI / 180;
      var dir = new T.Vector3(0, Math.sin(el), Math.cos(el));
      alvo.set(X((l[0] + l[1]) / 2), 0, Z((l[2] + l[3]) / 2));
      var cantos = [];
      [l[0], l[1]].forEach(function (x) { [l[2], l[3]].forEach(function (y) { [0, l[4]].forEach(function (h) { cantos.push([X(x), h, Z(y)]); }); }); });
      var dist = 300;
      function medir(d) {
        cam.position.copy(dir).multiplyScalar(d).add(alvo);
        cam.lookAt(alvo); cam.updateMatrixWorld();
        var mx = 0, y0 = 9, y1 = -9;
        cantos.forEach(function (c) {
          vTmp.set(c[0], c[1], c[2]).project(cam);
          mx = Math.max(mx, Math.abs(vTmp.x)); y0 = Math.min(y0, vTmp.y); y1 = Math.max(y1, vTmp.y);
        });
        return { mx: mx, y0: y0, y1: y1 };
      }
      for (var volta = 0; volta < 3; volta++) {
        var a = 60, b = 1500;
        for (var i = 0; i < 24; i++) {
          dist = (a + b) / 2;
          var m = medir(dist);
          if (m.mx > 1 || (m.y1 - m.y0) > 1.94) a = dist; else b = dist;
        }
        var f = medir(dist);
        // centraliza na vertical movendo o alvo na profundidade
        alvo.z -= (f.y0 + f.y1) / 2 * dist * Math.tan(FOV * Math.PI / 360) / Math.sin(el);
      }
      medir(dist);
      camBase.copy(cam.position);
      cena.fog = new T.FogExp2(0x0b0c0f, 0.0001);
      cena.fog.density = 0.42 / dist;
    }

    api.tamanho = function (w, h, dpr, leve) {
      Wpx = w; Hpx = h;
      sol.castShadow = !leve;
      renderer.setPixelRatio(Math.min(dpr, leve ? 0.85 : 1.35));
      renderer.setSize(w, h, false);
      cam.aspect = w / h; cam.updateProjectionMatrix();
      enquadrar();
    };
    api.inicio = function () {
      corujas.zera(); sombras.zera(); aneis.zera(); moedas.zera();
      api._piscinas.forEach(function (p) { p.zera(); });
    };
    api.render = function (t, tx, ty) {
      for (var i = artesPend.length - 1; i >= 0; i--) {
        var img = cfg.arte(artesPend[i][0]);
        if (img) { artesPend[i][1](img); artesPend.splice(i, 1); }
      }
      corujas.sobra(); sombras.sobra(); aneis.sobra(); moedas.sobra();
      api._piscinas.forEach(function (p) { p.sobra(); });
      api._tick(t);
      cam.position.set(camBase.x + (tx || 0), camBase.y + (ty || 0), camBase.z);
      renderer.render(cena, cam);
    };
    // Ponto do jogo (x, y, altura) → unidades do canvas 2D (com s, ox, oy do motor).
    api.ponto = function (x, y, h, s, ox, oy) {
      vTmp.set(X(x), h || 0, Z(y));
      var d = vTmp.distanceTo(cam.position);
      vTmp.project(cam);
      return {
        x: ((vTmp.x + 1) / 2 * Wpx - ox) / s,
        y: ((1 - vTmp.y) / 2 * Hpx - oy) / s,
        k: Hpx / 2 / Math.tan(FOV * Math.PI / 360) / d / s
      };
    };
    api.destruir = function () {
      descartar.forEach(function (o) { try { o.dispose(); } catch (e) {} });
      texCache.clear();
      try { sol.shadow.dispose(); renderer.renderLists.dispose(); } catch (e) {}
      if (tela.parentNode) tela.parentNode.removeChild(tela);
    };

    cfg.palco.insertBefore(tela, cfg.palco.firstChild);
    return api;
  }

  window.Maquina3D = { criar: criar };
})();
