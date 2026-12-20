/* ═══════════════════════════════════════════════════════════════
   A MÁQUINA DA CORUJA — cenário 3D (Three.js)
   ------------------------------------------------------------
   Só DESENHA. A física, os robôs e a rede continuam no maquina.js,
   no mesmo mundo 2D de 90×160. Três jeitos de montar a cena (o
   minigame escolhe no campo "tres"):
   - próprio (tres: true): Lâminas e Empurra-Empurra têm cenário
     feito aqui peça por peça (serras, disco, braço);
   - 'chao': o desenho 2D do minigame vira a textura do chão de uma
     sala 3D (Piso, Esteira, Campo Minado, Túnel, Escada). A faixa de
     cima do mundo (y < corte) vira uma parede em pé no fundo;
   - 'palco': o minigame segue desenhado em 2D por cima, e a sala 3D
     fica atrás (Puff e Ervilhas, que já são vistos de frente).
   Nos dois primeiros, as corujas são os sprites de sempre (com cor e
   skin), em pé dentro do cenário. O canvas 2D fica por cima com
   nomes, textos e partículas.
   Texturas do Gemini (estilo Machine Party): 3d-tex-a/b (grades 2×2
   de texturas) e 3d-paineis (2×2 de frentes de máquina), na tabela
   ARTES do maquina.js. Sem elas, entram texturas feitas no código.
   Carregado sob demanda pelo maquina.js, depois do Three.js
   (/Jogos/vendor/three-naopare.min.js, o mesmo do Não Pare).
   Sem WebGL ou com erro, o minigame continua no 2D.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var W = 90, H = 160, FOV = 32;
  var T = null, renderer = null, tela = null;   // um só contexto WebGL pra todas as rodadas
  var _quadros = new Map();                     // recortes das grades 2×2 do Gemini

  /* ── Texturas feitas no código (reserva) ─────────────────────── */
  function _canvas(w, h, fn) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    fn(c.getContext('2d'), w, h);
    return c;
  }
  function _chapaAco(base, seam) {
    return _canvas(256, 256, function (g, w, h) {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 260; i++) {
        var x = Math.random() * w, y = Math.random() * h, r = 2 + Math.random() * 16;
        g.fillStyle = Math.random() < 0.7 ? 'rgba(0,0,0,.07)' : 'rgba(150,90,50,.07)';
        g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
      }
      g.strokeStyle = seam; g.lineWidth = 4; g.strokeRect(2, 2, w - 4, h - 4);
      g.fillStyle = 'rgba(190,200,210,.45)';
      [[18, 18], [w - 18, 18], [18, h - 18], [w - 18, h - 18]].forEach(function (p) {
        g.beginPath(); g.arc(p[0], p[1], 5, 0, 6.283); g.fill();
      });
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
  // Lateral de tambor de óleo (vermelho enferrujado, dois aros e faixa de perigo).
  function _barril() {
    return _canvas(256, 128, function (g, w, h) {
      g.fillStyle = '#7c2416'; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 160; i++) {
        g.fillStyle = Math.random() < 0.6 ? 'rgba(30,10,0,.12)' : 'rgba(190,110,50,.12)';
        g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 2 + Math.random() * 10, 0, 6.283); g.fill();
      }
      g.fillStyle = 'rgba(0,0,0,.35)'; [h * 0.3, h * 0.66].forEach(function (y) { g.fillRect(0, y, w, 6); });
      g.fillStyle = 'rgba(255,190,140,.25)'; [h * 0.3, h * 0.66].forEach(function (y) { g.fillRect(0, y - 2, w, 2); });
      g.fillStyle = '#d9a90f'; g.fillRect(0, h * 0.42, w, h * 0.14);
      g.fillStyle = '#17171b';
      for (var x = -20; x < w + 20; x += 20) { g.beginPath(); g.moveTo(x, h * 0.42); g.lineTo(x + 9, h * 0.42); g.lineTo(x + 18, h * 0.56); g.lineTo(x + 9, h * 0.56); g.closePath(); g.fill(); }
    });
  }
  function _bolha(centro, borda) {
    return _canvas(64, 64, function (g) {
      var r = g.createRadialGradient(32, 32, 2, 32, 32, 31);
      r.addColorStop(0, centro); r.addColorStop(1, borda);
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    });
  }
  // Uma célula de uma grade 2×2 (i: 0 ↖, 1 ↗, 2 ↙, 3 ↘), sem a borda.
  function _quadro(img, i) {
    var k = (img.src || '') + '#' + i, c = _quadros.get(k);
    if (c) return c;
    var cw = img.width / 2, ch = img.height / 2, m = 0.025;
    c = _canvas(512, 512, function (g) {
      g.drawImage(img, (i % 2) * cw + cw * m, Math.floor(i / 2) * ch + ch * m, cw * (1 - 2 * m), ch * (1 - 2 * m), 0, 0, 512, 512);
    });
    _quadros.set(k, c);
    return c;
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
  // cfg: { tipo (chave do minigame), modo: 'proprio'|'chao'|'palco', op (o
  //        objeto "tres" do minigame), palco (div), arte(chave), chao (canvas),
  //        paraTela(y do mundo) → px do palco (só no palco) }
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
    var op = cfg.op && typeof cfg.op === 'object' ? cfg.op : {};
    var modo = cfg.modo, palcoM = modo === 'palco';
    var corte = op.corte || 0, yc = (corte + H) / 2;
    // primeira pessoa (igual ao Machine Party): a câmera fica nos olhos da
    // coruja do jogador (api.olho a cada quadro) em vez de enquadrar a arena
    var fp = !!op.fp;

    var cena = new T.Scene();
    cena.background = new T.Color(0x0b0c0f);
    var cam = new T.PerspectiveCamera(fp ? (op.fov || 74) : FOV, 1, fp ? 0.4 : 1, 3000);
    var olhoPos = new T.Vector3(), olhoDir = new T.Vector3(0, 0, -1);
    var descartar = [], texCache = new Map(), artesPend = [];
    var vTmp = new T.Vector3(), vTmp2 = new T.Vector3();
    var Wpx = 1, Hpx = 1, camBase = new T.Vector3(), alvo = new T.Vector3();

    function guarda(o) { descartar.push(o); return o; }
    function tex(fonte, rx, ry) {
      var t = guarda(new T.CanvasTexture(fonte));
      t.colorSpace = T.SRGBColorSpace;
      t.anisotropy = 4;
      if (rx || ry) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx || 1, ry || 1); }
      return t;
    }
    function texDe(fonte) {                            // cache por canvas (quadros da coruja)
      var t = texCache.get(fonte);
      if (!t) { t = tex(fonte); texCache.set(fonte, t); }
      return t;
    }
    // Troca a textura quando a arte terminar de carregar.
    function comArte(chave, aplicar) {
      var img = cfg.arte(chave);
      if (img) aplicar(img); else artesPend.push([chave, aplicar]);
    }
    function mat(classe, o) { return guarda(new T[classe](o)); }
    // Material com textura de reserva, trocada pela célula i da grade do Gemini.
    function matQ(chave, i, reserva, rx, ry, extra) {
      var o = { map: tex(reserva, rx, ry) };
      for (var k in extra) o[k] = extra[k];
      var m = mat('MeshLambertMaterial', o);
      comArte(chave, function (img) { m.map = tex(_quadro(img, i), rx, ry); if (!extra || !extra.color) m.color.set(0xffffff); m.needsUpdate = true; });
      return m;
    }
    function geo(classe, a, b, c, d, e) { return guarda(new T[classe](a, b, c, d, e)); }
    function malha(g, m, x, y, z, pai) {
      var o = new T.Mesh(g, m);
      o.position.set(x || 0, y || 0, z || 0);
      (pai || cena).add(o);
      return o;
    }
    function caixa(w, h, d, m, x, y, z, pai) { var o = malha(geo('BoxGeometry', w, h, d), m, x, y, z, pai); o.castShadow = o.receiveShadow = true; return o; }
    function X(x) { return x - W / 2; }
    function Z(y) { return y - H / 2; }

    /* — o plano do mundo do jogo: deitado (inclinado na Escada) — */
    var incl = (op.incl || 0) * Math.PI / 180;
    var plano = new T.Group();
    plano.rotation.x = -Math.PI / 2 + incl;
    plano.position.y = incl ? (H - corte) / 2 * Math.sin(incl) + 0.4 : 0;   // a rampa começa no chão
    cena.add(plano);
    plano.updateMatrixWorld();
    var paredeY = new T.Vector3();                     // pé da parede do fundo (y = corte)
    plano.localToWorld(paredeY.set(0, yc - corte, 0));
    function P3(x, y, h, out) {
      out = out || vTmp;
      if (corte && y < corte) out.set(X(x), corte - y, 0).add(paredeY);
      else { out.set(X(x), yc - y, 0); plano.localToWorld(out); }
      out.y += h || 0;
      return out;
    }

    /* — luzes — */
    cena.add(new T.HemisphereLight(0xc4d2e4, 0x3a2620, palcoM ? 1.3 : 1.65));
    var sol = new T.DirectionalLight(0xfff0dc, 1.7);
    sol.position.set(-45, 130, 40);
    sol.castShadow = !palcoM;
    sol.shadow.mapSize.set(1024, 1024);
    var sc = sol.shadow.camera;
    sc.left = -80; sc.right = 80; sc.top = 110; sc.bottom = -110; sc.near = 20; sc.far = 320;
    sol.shadow.bias = -0.002;
    cena.add(sol);

    /* — piscinas de objetos reaproveitados a cada quadro — */
    function piscina(fazer, pai) {
      var lista = [], n = 0;
      return {
        zera: function () { n = 0; },
        pega: function () { if (n >= lista.length) { var o = fazer(); lista.push(o); (pai || cena).add(o); } var r = lista[n++]; r.visible = true; return r; },
        sobra: function () { for (var i = n; i < lista.length; i++) lista[i].visible = false; }
      };
    }

    var texPerigoC = _faixaPerigo();
    var texSombra = tex(_bolha('rgba(0,0,0,.62)', 'rgba(0,0,0,0)'));
    var geoChao = geo('PlaneGeometry', 1, 1);
    // sombras e anéis são filhos do plano: deitam junto (inclusive na rampa)
    var sombras = piscina(function () {
      return new T.Mesh(geoChao, mat('MeshBasicMaterial', { map: texSombra, transparent: true, depthWrite: false }));
    }, plano);
    var geoAnel = geo('TorusGeometry', 1, 0.085, 6, 36);
    var aneis = piscina(function () {
      return new T.Mesh(geoAnel, mat('MeshBasicMaterial', { transparent: true, depthWrite: false }));
    }, plano);
    function noPlano(o, x, y, z) { o.position.set(X(x), yc - y, z); }
    function anel(x, y, r, cor, alpha) {
      var a = aneis.pega();
      noPlano(a, x, y, 0.3); a.scale.set(r, r, 1);
      a.material.color.set(cor); a.material.opacity = alpha == null ? 0.9 : alpha;
    }

    /* Corujas e figuras: placas em pé que giram pra câmera (só no eixo
       vertical), com luz de verdade (Lambert), relevo tirado do contorno
       (bumpMap: a borda "afunda", o miolo fica estufado) e sombra projetada
       no chão. Assim as luzes coloridas e a névoa pegam nelas como no
       cenário, em vez de um recorte chapado por cima. */
    var geoCor = geo('PlaneGeometry', 1, 1); geoCor.translate(0, 0.38, 0);   // pé a 12% da base
    var geoFig = geo('PlaneGeometry', 1, 1); geoFig.translate(0, 0.5, 0);
    var relevoCache = new Map();
    function relevoDe(fonte) {
      var t = relevoCache.get(fonte);
      if (t) return t;
      var w = fonte.width, h = fonte.height, b = Math.max(2, Math.round(w / 22));
      // a silhueta borrada vira altura (preto fora, branco no miolo) e um
      // pouco do próprio desenho entra por cima, pra marcar as penas
      var sil = _canvas(w, h, function (g) { g.drawImage(fonte, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); });
      var c = _canvas(w, h, function (g) {
        g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
        g.filter = 'blur(' + b + 'px)'; g.drawImage(sil, 0, 0); g.filter = 'none';
        g.globalAlpha = 0.35; g.drawImage(fonte, 0, 0);
      });
      t = tex(c); t.colorSpace = T.NoColorSpace || '';
      relevoCache.set(fonte, t);
      return t;
    }
    var vCam = new T.Vector3();
    var corujas = piscina(function () {
      var m = new T.Mesh(geoCor, mat('MeshLambertMaterial', { transparent: true, alphaTest: 0.35, side: T.DoubleSide, bumpScale: 2.2, emissive: 0x262626 }));
      m.rotation.order = 'YXZ'; m.castShadow = true;
      return m;
    });
    function placa(img, geoP) {
      var s = corujas.pega(), m = s.material, t = texDe(img);
      if (m.map !== t) {
        if (!m.map) m.needsUpdate = true;
        m.map = t; m.emissiveMap = t; m.bumpMap = relevoDe(img);
      }
      s.geometry = geoP;
      return s;
    }
    // vira pra câmera (só em volta do eixo vertical) e inclina pelo "rot"
    function praCamera(s, rot) {
      vCam.copy(cam.position).sub(s.position);
      s.rotation.set(0, Math.atan2(vCam.x, vCam.z), -(rot || 0));
    }
    // Figura qualquer em pé (quadro já recortado): largura/altura no mundo,
    // h = altura do pé, espelhar = vira de lado.
    function figura(img, x, y, larg, alt, h, espelhar) {
      var s = placa(img, geoFig);
      s.material.opacity = 1; P3(x, y, h || 0, s.position);
      s.scale.set(larg * (espelhar ? -1 : 1), alt, 1); praCamera(s, 0);
    }
    // img: canvas do quadro (já com cor/skin). o: as opções do _coruja 2D, mais alt (altura).
    function coruja(img, x, y, r, o) {
      // um pouco maior que no 2D: a câmera inclinada afasta a arena
      var s = placa(img, geoCor), lado = r * 3.1 * 1.4, alt = o.alt || 0;
      s.material.opacity = o.alpha == null ? 1 : o.alpha;
      P3(x, y, alt, s.position);
      s.scale.set(lado * (o.sx || 1) * (o.espelho ? -1 : 1), lado * (o.sy || 1), 1);
      praCamera(s, o.rot);
      if (!o.semSombra && !alt && !(corte && y < corte)) {
        var so = sombras.pega();
        noPlano(so, x, y, 0.15); so.scale.set(r * 2.5, r * 1.9, 1);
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
      P3(x, y, r + 1.4 + Math.sin(giro * 5) * 0.8, m.position);
      m.rotation.y = giro * 3; m.scale.set(r, r, r);
      var so = sombras.pega(); noPlano(so, x, y, 0.15); so.scale.set(r * 2, r * 1.4, 1);
    }

    // Adereço: 0 colheitadeira e 1 trem são modelos 3D de verdade (montados
    // abaixo, com as texturas do Gemini); os outros (2 entulho, 3 pistão)
    // seguem como placa da grade props3d, de frente pra câmera.
    // larg/alt: tamanho no mundo; h: altura do pé; vira: 1 = frente pra y maior.
    var propTex = {}, modelos = {};
    var props = piscina(function () { return new T.Sprite(mat('SpriteMaterial', { transparent: true, alphaTest: 0.1 })); });
    function prop(i, x, y, larg, alt, h, vira) {
      if (i === 0 || i === 1) {
        var md = modelos[i] || (modelos[i] = i === 1 ? _trem() : _colheitadeira());
        md.visible = true; md.userData.usado = true;
        P3(x, y, h || 0, md.position);
        md.scale.set(larg / 60, alt / 50, larg / 60);
        var dirZ = (vira == null ? (i === 1 ? 1 : -1) : vira) > 0 ? 1 : -1;
        md.rotation.y = dirZ > 0 ? 0 : Math.PI;
        // o ponto (x, y) é a FRENTE do modelo (onde ficava a placa): o resto vai pra trás
        md.position.z -= md.userData.frente * md.scale.z * dirZ;
        if (md.userData.facho) md.userData.facho.visible = y > 4;   // o facho só depois de entrar no túnel
        if (md.userData.anima) md.userData.anima();
        return;
      }
      if (!propTex[i]) { var img = cfg.arte('props3d'); if (img) propTex[i] = tex(_quadro(img, i)); else return; }
      var sp = props.pega(), m = sp.material;
      if (m.map !== propTex[i]) { if (!m.map) m.needsUpdate = true; m.map = propTex[i]; }
      sp.center.set(0.5, 0.04); P3(x, y, h || 0, sp.position); sp.scale.set(larg, alt, 1);
    }
    function _cil(rt, rb, alt, lados, m, pai, x, y, z) {
      var o = malha(geo('CylinderGeometry', rt, rb, alt, lados), m, x, y, z, pai); o.castShadow = o.receiveShadow = true; return o;
    }
    // Trem a vapor (frente pra +z): ~60 de largura, 50 de altura, 110 de comprido.
    function _trem() {
      var g = new T.Group(); cena.add(g);
      var preto = mat('MeshStandardMaterial', { color: 0x1c1d21, metalness: 0.6, roughness: 0.45 });
      comArte('tex3dA', function (img) { preto.map = tex(_quadro(img, 0), 3, 1); preto.color.set(0x3a3a3e); preto.needsUpdate = true; });
      var verm = mat('MeshStandardMaterial', { color: 0x8e1d14, metalness: 0.4, roughness: 0.5 });
      var latao = mat('MeshStandardMaterial', { color: 0xb8892e, metalness: 0.8, roughness: 0.3 });
      // caldeira deitada + porta da fornalha na frente
      var cald = _cil(17, 17, 70, 20, preto, g, 0, 27, -25); cald.rotation.x = Math.PI / 2;
      // frente da locomotiva: placa com a pintura do Gemini (porta da fornalha,
      // farol, limpa-trilhos); o brilho do farol é um disco aditivo por cima
      var frente = mat('MeshLambertMaterial', { color: 0x2a2a2e });
      comArte('texMaq', function (img) { frente.map = tex(_quadro(img, 2)); frente.color.set(0xffffff); frente.needsUpdate = true; });
      var placaF = new T.Mesh(geo('BoxGeometry', 46, 50, 4), [preto, preto, preto, preto, frente, preto]);
      placaF.position.set(0, 25, 11); placaF.castShadow = true; g.add(placaF);
      [12, -8, -30, -52].forEach(function (z) { var an = _cil(17.6, 17.6, 1.6, 20, latao, g, 0, 27, z); an.rotation.x = Math.PI / 2; });
      var farol = malha(geo('PlaneGeometry', 24, 24), mat('MeshBasicMaterial', { map: tex(_bolha('rgba(255,244,190,.95)', 'rgba(255,200,80,0)')), transparent: true, opacity: 1, depthWrite: false, blending: T.AdditiveBlending }), 0, 31.5, 13.4, g);
      // facho do farol (cone aditivo; luz de verdade aqui mudaria a contagem
      // de luzes e recompilaria os shaders quando o trem aparece)
      var facho = malha(geo('ConeGeometry', 26, 120, 20, 1, true), mat('MeshBasicMaterial', { color: 0xffe49a, transparent: true, opacity: 0.045, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }), 0, 32, 73, g);
      facho.rotation.x = -Math.PI / 2; g.userData.facho = facho;
      // chaminé, domo e cabine
      _cil(5, 7, 18, 14, preto, g, 0, 50, -2); _cil(7.5, 5, 3, 14, preto, g, 0, 59.5, -2);
      malha(geo('SphereGeometry', 6, 12, 8), latao, 0, 44, -24, g);
      caixa(40, 34, 26, preto, 0, 34, -70, g); caixa(44, 3, 30, verm, 0, 52, -70, g);
      var janela = mat('MeshBasicMaterial', { color: 0xffb648 });
      [-12, 12].forEach(function (x) { malha(geo('PlaneGeometry', 9, 9), janela, x, 40, -56.9, g); });
      // chassi, rodas vermelhas e limpa-trilhos em cunha
      caixa(36, 6, 100, verm, 0, 8, -30, g);
      var rodas = [];
      [-1, 1].forEach(function (l) {
        [0, -24, -48].forEach(function (z) {
          var r = _cil(9, 9, 3, 16, verm, g, l * 19, 9, z); r.rotation.z = Math.PI / 2; rodas.push(r);
          var cubo = _cil(2.5, 2.5, 3.6, 8, latao, g, l * 19, 9, z); cubo.rotation.z = Math.PI / 2; rodas.push(cubo);
        });
      });
      var t0 = performance.now();
      g.userData.anima = function () {
        var t = (performance.now() - t0) / 1000;
        rodas.forEach(function (r) { r.rotation.x = -t * 9; });
        farol.material.opacity = 0.85 + Math.sin(t * 20) * 0.1;
      };
      g.userData.frente = 12; g.visible = false; return g;
    }
    // Colheitadeira (frente pra +z, girada quando avança pra y menor).
    function _colheitadeira() {
      var g = new T.Group(); cena.add(g);
      var verm = mat('MeshStandardMaterial', { color: 0x9c2618, metalness: 0.35, roughness: 0.6 });
      comArte('tex3dA', function (img) { verm.map = tex(_quadro(img, 1), 2, 1); verm.color.set(0xc23a24); verm.needsUpdate = true; });
      var ferro = mat('MeshStandardMaterial', { color: 0x3b3f45, metalness: 0.6, roughness: 0.5 });
      var amarelo = mat('MeshLambertMaterial', { color: 0xd8a514 });
      amarelo.map = tex(texPerigoC, 6, 1); amarelo.color.set(0xffffff);
      var gradeC = mat('MeshLambertMaterial', { color: 0x9c2618 });
      comArte('texMaq', function (img) { var t = tex(_quadro(img, 3)); t.repeat.set(1, 0.7); t.offset.set(0, 0.18); gradeC.map = t; gradeC.color.set(0xffffff); gradeC.needsUpdate = true; });
      var corpoC = new T.Mesh(geo('BoxGeometry', 46, 26, 50), [verm, verm, verm, verm, gradeC, verm]);   // corpo (frente com a grade pintada)
      corpoC.position.set(0, 24, -26); corpoC.castShadow = corpoC.receiveShadow = true; g.add(corpoC);
      caixa(26, 22, 22, verm, 0, 48, -16, g);                       // cabine
      var vidro = mat('MeshStandardMaterial', { color: 0x2a3b44, metalness: 0.9, roughness: 0.1, emissive: 0x0a1418 });
      malha(geo('PlaneGeometry', 22, 15), vidro, 0, 50, -4.9, g);
      // pneus grandes
      [-1, 1].forEach(function (l) {
        var p = _cil(13, 13, 9, 18, ferro, g, l * 25, 13, -14); p.rotation.z = Math.PI / 2;
        var p2 = _cil(8, 8, 7, 16, ferro, g, l * 22, 8, -44); p2.rotation.z = Math.PI / 2;
      });
      // plataforma de corte larga na frente, com o molinete girando
      caixa(70, 6, 16, ferro, 0, 5, 8, g);
      caixa(70, 3, 2, amarelo, 0, 9, 16.2, g);
      var dentes = new T.Group(); dentes.position.set(0, 3, 17); g.add(dentes);
      for (var i = -16; i <= 16; i++) caixa(1.2, 1.6, 5, ferro, i * 2.1, 0, 0, dentes);
      var molinete = new T.Group(); molinete.position.set(0, 15, 10); g.add(molinete);
      var eixo = _cil(1.2, 1.2, 68, 8, ferro, molinete, 0, 0, 0); eixo.rotation.z = Math.PI / 2;
      for (var k = 0; k < 6; k++) {
        var a = k / 6 * 6.283, barra = _cil(0.8, 0.8, 66, 6, amarelo, molinete, 0, Math.sin(a) * 8, Math.cos(a) * 8);
        barra.rotation.z = Math.PI / 2;
      }
      _cil(2, 2, 22, 8, ferro, g, 18, 46, -38).rotation.x = 0.5;     // bica de descarga
      var t0 = performance.now();
      g.userData.anima = function () { molinete.rotation.x = (performance.now() - t0) / 1000 * 4; };
      g.userData.frente = 19; g.visible = false; return g;
    }
    // Luzes coloridas fixas (criadas no começo: trocar a quantidade de luz
    // recompila os shaders e trava um quadro).
    var luzesJ = [];
    for (var li = 0; li < (op.luzes || 0); li++) { var lj = new T.PointLight(0xffffff, 0, 46, 1.3); cena.add(lj); luzesJ.push(lj); }
    function luz(k, x, y, h, cor, intens) {
      var l = luzesJ[k]; if (!l) return;
      l.color.set(cor); l.intensity = intens; P3(x, y, h, l.position);
    }
    // Entulho: caixa de madeira ou barril.
    var matMadeira = matQ('texMaq', 0, _chapaAco('#6b4524', '#2c1a0c'), 1, 1, { color: 0xc89a6a });
    var matBarril = mat('MeshStandardMaterial', { map: tex(_barril(), 1, 1), metalness: 0.45, roughness: 0.55 });
    comArte('texMaq', function (img) { matBarril.map = tex(_quadro(img, 1), 1, 1); matBarril.needsUpdate = true; });
    var geoCx = geo('BoxGeometry', 3.6, 3.6, 3.6), geoBr = geo('CylinderGeometry', 1.7, 1.7, 3.8, 10);
    var entulhos = piscina(function () {
      var g = new T.Group(), a = new T.Mesh(geoCx, matMadeira), b = new T.Mesh(geoBr, matBarril);
      a.castShadow = b.castShadow = true; g.add(a); g.add(b); return g;
    });
    function entulho(x, y, rot, barril, h) {
      var e = entulhos.pega();
      e.children[0].visible = !barril; e.children[1].visible = !!barril;
      P3(x, y, (h || 0) + 1.8, e.position); e.rotation.set(0, rot, 0);
    }
    var api = { coruja: coruja, figura: figura, moeda: moeda, anel: anel, prop: prop, luz: luz, entulho: entulho, palco: palcoM, chao: modo === 'chao' };
    var limites = null;
    var tick = function () {}, piscinasJogo = [];
    var texPerigo = texPerigoC;
    var resAco = _chapaAco('#4a505a', '#1c1f24'), resPiso = _chapaAco('#343a42', '#14161a');
    var resConc = _chapaAco('#55585c', '#3a3c40');
    var matFerro = mat('MeshStandardMaterial', { color: 0x59626d, metalness: 0.5, roughness: 0.5 });
    var matCano = mat('MeshStandardMaterial', { color: 0x7a4a2c, metalness: 0.4, roughness: 0.55 });
    var matPreto = mat('MeshBasicMaterial', { color: 0x050506 });
    // Painel de máquina (célula i do 3d-paineis) na frente de uma caixa em pé.
    function painel(i, w, h, d, x, y, z, emiss, pai) {
      var frente = mat('MeshLambertMaterial', { color: 0x30343a });
      comArte('tex3dP', function (img) {
        frente.map = tex(_quadro(img, i)); frente.color.set(0xffffff);
        if (emiss) { frente.emissiveMap = frente.map; frente.emissive = new T.Color(emiss); frente.emissiveIntensity = 0.55; }
        frente.needsUpdate = true;
      });
      var lado = matQ('tex3dA', 1, resAco, 1, 1);
      var o = new T.Mesh(geo('BoxGeometry', w, h, d), [lado, lado, lado, lado, frente, lado]);
      o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; (pai || cena).add(o);
      return o;
    }
    // Lâmpada de alerta que pisca (vermelha), com luz de verdade.
    function alarme(x, y, z, fase) {
      var m = mat('MeshBasicMaterial', { color: 0x5a0d18 });
      malha(geo('SphereGeometry', 1.6, 10, 8), m, x, y, z);
      var luz = new T.PointLight(0xff2038, 0, 70, 1.2); luz.position.set(x, y, z + 4); cena.add(luz);
      return function (t) { var on = Math.sin(t * 3 + fase) > 0.55; m.color.set(on ? 0xff3048 : 0x5a0d18); luz.intensity = on ? 380 : 0; };
    }

    // Primeira pessoa: fecha a sala (paredes altas, teto escuro com lâmpadas).
    function salaFP(x0, x1, z0, z1, alt, matPar) {
      var cx = (x0 + x1) / 2, cz2 = (z0 + z1) / 2, lw = x1 - x0, lz = z1 - z0;
      var mp = matPar || matQ('tex3dA', 1, resAco, 4, 1.6);
      caixa(lw + 8, alt, 4, mp, cx, alt / 2 - 2, z0 - 2);
      caixa(lw + 8, alt, 4, mp, cx, alt / 2 - 2, z1 + 2);
      caixa(4, alt, lz, mp, x0 - 2, alt / 2 - 2, cz2);
      caixa(4, alt, lz, mp, x1 + 2, alt / 2 - 2, cz2);
      var teto = malha(geo('PlaneGeometry', lw + 8, lz + 8), mat('MeshLambertMaterial', { color: 0x15171b }), cx, alt - 2, cz2);
      teto.rotation.x = Math.PI / 2;
      var tubo = mat('MeshBasicMaterial', { color: 0xe8f0ff });
      for (var i = 0; i < 3; i++) {
        var zl = z0 + lz * (i + 0.5) / 3;
        malha(geo('BoxGeometry', 22, 0.8, 1.6), tubo, cx, alt - 3, zl);
        var l = new T.PointLight(0xdfe8ff, 900, 120, 1.2); l.position.set(cx, alt - 6, zl); cena.add(l);
      }
    }

    /* ═══ cenários próprios ═══ */
    if (cfg.tipo === 'laminas' && modo === 'proprio') {
      var P = 4.5;
      limites = [1, 89, 1, 159, 9, 63];
      var piso = matQ('tex3dA', 0, resPiso, 4, 7);
      var chao = malha(geo('PlaneGeometry', W - 2 * P, H - 2 * P), piso);
      chao.rotation.x = -Math.PI / 2; chao.receiveShadow = true;
      var fora = malha(geo('PlaneGeometry', 600, 600), mat('MeshBasicMaterial', { color: 0x0b0c0f }), 0, -1, 0);
      fora.rotation.x = -Math.PI / 2;
      var matParede = matQ('tex3dA', 1, resAco, 3, 1);
      var topoL = mat('MeshLambertMaterial', { map: tex(texPerigo, 1, 24) });
      var topoF = mat('MeshLambertMaterial', { map: tex(texPerigo, 14, 1) });
      var zF = -H / 2 + P / 2;
      caixa(W, 17, P, matParede, 0, 8.5, zF);
      caixa(W, 1.2, P + 0.6, topoF, 0, 17.4, zF);
      caixa(W, 3, P, matParede, 0, 1.5, H / 2 - P / 2);
      caixa(W, 0.8, P + 0.2, topoF, 0, 3.3, H / 2 - P / 2);
      [-1, 1].forEach(function (l) {
        var x = l * (W / 2 - P / 2);
        caixa(P, 7, H - 2 * P, matParede, x, 3.5, 0);
        caixa(P + 0.2, 0.8, H - 2 * P, topoL, x, 7.3, 0);
        for (var k = 0; k < 4; k++) caixa(P + 1.2, 10, 4, matParede, x, 5, -H / 2 + 28 + k * 36);
      });
      if (fp) salaFP(-W / 2, W / 2, -H / 2, H / 2, 46, matParede);
      var cano = malha(geo('CylinderGeometry', 1.3, 1.3, W - 2 * P, 10), matCano, 0, 13.5, zF + P / 2 + 1.2);
      cano.rotation.z = Math.PI / 2;
      var matAro = mat('MeshStandardMaterial', { color: 0x707985, metalness: 0.5, roughness: 0.45 });
      var lampadas = [18, 45, 72].map(function (dx) {
        var z = -H / 2 + P;
        caixa(19, 9.5, 0.8, matAro, X(dx), 4.75, z + 0.2);
        malha(geo('PlaneGeometry', 16, 7), matPreto, X(dx), 3.8, z + 0.75);
        var m = mat('MeshBasicMaterial', { color: 0x5a0d18 });
        malha(geo('SphereGeometry', 1.5, 10, 8), m, X(dx), 11.3, z + 0.9);
        var luz = new T.PointLight(0xff2038, 0, 55, 1.2); luz.position.set(X(dx), 9, z + 6); cena.add(luz);
        return { m: m, luz: luz, on: false };
      });
      api.alerta = function (duto, on) { lampadas[duto].on = on; };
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
      piscinasJogo = [serras];
      tick = function () {
        lampadas.forEach(function (l) {
          l.m.color.set(l.on ? 0xff3048 : 0x5a0d18); l.luz.intensity = l.on ? 420 : 0; l.on = false;
        });
      };
    } else if (cfg.tipo === 'mesa' && modo === 'proprio') {
      // sala de jantar: mesa comprida, a Chefe na cabeceira, lustre de velas
      var matPapel = matQ('tex3dB', 3, resAco, 3, 1.2), matTab = matQ('tex3dB', 2, resPiso, 10, 10);
      var chM = malha(geo('PlaneGeometry', 300, 300), matTab, 0, 0, 0); chM.rotation.x = -Math.PI / 2; chM.receiveShadow = true;
      salaFP(-W / 2 - 25, W / 2 + 25, -H / 2 + 10, H / 2 + 5, 60, matPapel);
      var matToalha = mat('MeshLambertMaterial', { color: 0xf3efe4 }), matMad = mat('MeshLambertMaterial', { color: 0x4a2c16 });
      caixa(32, 1.2, 100, matToalha, X(45), 12, Z(96));
      caixa(30, 11, 98, matMad, X(45), 5.6, Z(96));
      caixa(4, 1.4, 100, mat('MeshLambertMaterial', { color: 0x7a1022 }), X(45), 12.7, Z(96));
      [[31, 110], [59, 110], [31, 80]].forEach(function (c2) { caixa(10, 8, 10, matMad, X(c2[0] + (c2[0] < 45 ? -4 : 4)), 4, Z(c2[1])); });
      caixa(14, 22, 6, matMad, X(45), 11, Z(36));                  // cadeira da Chefe
      // pratos (textura redesenhada quando muda o número de ervilhas)
      var pratos = [[45, 136], [38, 110], [52, 110], [38, 80]].map(function (pp) {
        var cv = document.createElement('canvas'); cv.width = cv.height = 128;
        var tx = tex(cv), m = malha(geo('PlaneGeometry', 10.8, 10.8), mat('MeshLambertMaterial', { map: tx, transparent: true, alphaTest: 0.05 }), X(pp[0]), 13.6, Z(pp[1]));
        m.rotation.x = -Math.PI / 2;
        return { cv: cv, tx: tx, rest: -1 };
      });
      api.prato = function (k, rest) {
        var pr = pratos[k]; if (!pr || pr.rest === rest) return;
        pr.rest = rest; var g = pr.cv.getContext('2d');
        g.clearRect(0, 0, 128, 128);
        g.fillStyle = '#f7f7f4'; g.beginPath(); g.arc(64, 64, 62, 0, 6.283); g.fill();
        g.strokeStyle = '#c9a24a'; g.lineWidth = 4; g.beginPath(); g.arc(64, 64, 54, 0, 6.283); g.stroke();
        for (var i = 0; i < rest; i++) {
          var a = i * 2.399, rr = Math.sqrt(i / 20) * 40;
          g.fillStyle = '#4f9a2f'; g.beginPath(); g.arc(64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr, 7, 0, 6.283); g.fill();
          g.fillStyle = '#8fd16a'; g.beginPath(); g.arc(62 + Math.cos(a) * rr, 62 + Math.sin(a) * rr, 2.5, 0, 6.283); g.fill();
        }
        pr.tx.needsUpdate = true;
      };
      var velaL = new T.PointLight(0xffc27a, 1500, 150, 1.3); velaL.position.set(X(45), 42, Z(90)); cena.add(velaL);
      var vMat = mat('MeshBasicMaterial', { color: 0xffd27a });
      for (var v2 = 0; v2 < 6; v2++) malha(geo('SphereGeometry', 0.9, 8, 6), vMat, X(45) + Math.cos(v2) * 5, 44, Z(90) + Math.sin(v2) * 5);
      malha(geo('CylinderGeometry', 0.6, 0.9, 4, 8), vMat, X(45), 15, Z(100));
      var olharL = new T.PointLight(0xff2030, 0, 120, 1.2); olharL.position.set(X(45), 26, Z(46)); cena.add(olharL);
      api.alerta = function (on) { olharL.intensity = on ? 900 : 0; };
      tick = function (t) { velaL.intensity = 1400 + 140 * Math.sin(t * 7) * Math.sin(t * 3.1); };
    } else if (cfg.tipo === 'puff' && modo === 'proprio') {
      // sala do intervalo: bancos em roda, armários, máquina de lanche
      var chP = malha(geo('PlaneGeometry', 300, 300), matQ('tex3dA', 2, resConc, 10, 10), 0, 0, 0); chP.rotation.x = -Math.PI / 2; chP.receiveShadow = true;
      salaFP(-55, 55, -55, 55, 52, null);
      painel(1, 40, 30, 6, -14, 15, -52);
      painel(2, 18, 30, 8, 34, 15, -51, 0xccbbaa);
      painel(1, 36, 30, 6, -52, 15, 10).rotation.y = Math.PI / 2;
      painel(0, 26, 22, 6, 52, 11, -10).rotation.y = -Math.PI / 2;
      var matBanco = mat('MeshLambertMaterial', { color: 0x7a4d12 });
      (op.lugares || []).forEach(function (lp) {
        var b = caixa(16, 1.5, 6, matBanco, X(lp[0]), 6, Z(lp[1]));
        b.rotation.y = Math.atan2(X(lp[0]), Z(lp[1]));
        var pe = caixa(14, 6, 1, matFerro, X(lp[0]), 3, Z(lp[1])); pe.rotation.y = b.rotation.y;
      });
    } else if (cfg.tipo === 'empurra' && modo === 'proprio' && op.plataformas) {
      // quatro discos sobre o poço, cada um com a sua prensa em cima
      var PLs = op.plataformas, RP = op.raio;
      var matTp = mat('MeshLambertMaterial', { map: tex(_chapaAco('#555e69', '#23272d'), 3, 3) });
      comArte('plataforma', function (img) { matTp.map = tex(img); matTp.needsUpdate = true; });
      var matLd = mat('MeshLambertMaterial', { map: tex(texPerigo, 30, 1) }), matBs = mat('MeshLambertMaterial', { color: 0x1a1d22 });
      var discos = PLs.map(function (pc, k) {
        var d = malha(geo('CylinderGeometry', RP, RP * 0.92, 4, 48), [matLd, matTp, matBs], X(pc[0]), -2, Z(pc[1]));
        d.receiveShadow = true;
        malha(geo('CylinderGeometry', 3, 4, 80, 10), matFerro, X(pc[0]), -44, Z(pc[1]));
        var mAnel = mat('MeshBasicMaterial', { color: 0x4ade80, transparent: true, opacity: 0.8 });
        var anelD = malha(geo('TorusGeometry', RP - 1, 0.35, 6, 48), mAnel, X(pc[0]), 0.25, Z(pc[1])); anelD.rotation.x = -Math.PI / 2;
        // prensa: haste + chapa listrada que desce conforme o entulho junta
        var pr = new T.Group(); pr.position.set(X(pc[0]), 40, Z(pc[1])); cena.add(pr);
        malha(geo('CylinderGeometry', 2.2, 2.2, 60, 10), matFerro, 0, 32, 0, pr);
        var chapa = malha(geo('CylinderGeometry', RP - 1.5, RP - 1.5, 3, 32), [matLd, mat('MeshLambertMaterial', { color: 0x3a3f46 }), matLd], 0, 0, 0, pr);
        chapa.castShadow = true;
        return { d: d, anel: anelD, m: mAnel, pr: pr, h: 40 };
      });
      malha(geo('PlaneGeometry', 400, 400), mat('MeshBasicMaterial', { map: tex(_bolha('#ff5a2a', '#120304')) }), 0, -70, 0).rotation.x = -Math.PI / 2;
      var brasaD = new T.PointLight(0xff3a20, 1100, 160, 1.1); brasaD.position.set(0, -40, 0); cena.add(brasaD);
      salaFP(-W / 2 - 30, W / 2 + 30, -H / 2 - 10, H / 2 + 10, 90, null);
      api.plataforma = function (k, cont, max, viva) {
        var o = discos[k]; if (!o) return;
        o.d.visible = o.anel.visible = viva;
        var alvoH = 40 - Math.min(1, cont / max) * 31;
        o.h += (alvoH - o.h) * 0.15; o.pr.position.y = viva ? o.h : 3;
        var perig = cont / max;
        o.m.color.setRGB(Math.min(1, perig * 2), Math.min(1, 2 - perig * 2) * 0.85, 0.2);
      };
      tick = function (t) { brasaD.intensity = 1000 + 160 * Math.sin(t * 3); };
    } else if (cfg.tipo === 'empurra' && modo === 'proprio') {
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
      var coluna = malha(geo('CylinderGeometry', 7, 9, 90, 16), matFerro, 0, -50, cz);
      coluna.receiveShadow = true;
      for (var k2 = 0; k2 < 4; k2++) malha(geo('CylinderGeometry', 9.5, 9.5, 2.5, 16), matBase, 0, -14 - k2 * 18, cz);
      malha(geo('CylinderGeometry', 70, 70, 190, 24), matQ('tex3dA', 2, _chapaAco('#23262c', '#090a0c'), 10, 5, { side: T.BackSide, color: 0x8a8a8a }), 0, -71, cz);
      var lava = malha(geo('PlaneGeometry', 140, 140), mat('MeshBasicMaterial', { map: tex(_bolha('#ff5a2a', '#1a0406')) }), 0, -95, cz);
      lava.rotation.x = -Math.PI / 2;
      var brasa = new T.PointLight(0xff3a20, 900, 140, 1.1); brasa.position.set(0, -42, cz + 12); cena.add(brasa);
      [[-48, -20], [49, -6], [-50, 34], [47, 40]].forEach(function (p) {
        malha(geo('CylinderGeometry', 2.6, 2.6, 130, 10), matCano, p[0], -45, cz + p[1]);
        malha(geo('CylinderGeometry', 3.6, 3.6, 2.4, 10), matFerro, p[0], -4, cz + p[1]);
      });
      var matMaq = mat('SpriteMaterial', { transparent: true, opacity: 0, fog: false });
      var maq = new T.Sprite(matMaq); maq.position.set(0, 3, cz - R0 - 20); maq.scale.set(36, 33, 1); cena.add(maq);
      comArte('maquina', function (img) { matMaq.map = tex(img); matMaq.opacity = 0.92; matMaq.color.set(0xb9a9a9); matMaq.needsUpdate = true; });
      var olho = new T.PointLight(0xff2038, 260, 70, 1.2); olho.position.set(0, 14, cz - R0 - 8); cena.add(olho);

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

      var raio = R0, piscar = false;
      api.plataforma = function (r, avisar) { raio = r; piscar = avisar; };
      api.braco = function (a, comprimento, alpha, alerta) {
        braco.visible = true; braco.rotation.y = -a;
        matViga.opacity = matTira.opacity = matArte.opacity = alpha;
        viga.scale.x = tira.scale.x = comprimento; viga.position.x = tira.position.x = comprimento / 2;
        capa.scale.set(comprimento + 3, 6, 1); capa.position.x = (comprimento - 3) / 2 + 0.001;
        ponta.position.x = comprimento - 1.5;
        matPonta.color.set(alerta ? 0xff2d55 : 0x7a1022);
      };
      tick = function (t) {
        disco.scale.set(raio, 5, raio);
        borda.scale.set(raio, raio, 4);
        matAviso.opacity = piscar && Math.floor(t * 4) % 2 ? 0.95 : 0.22;
        brasa.intensity = 800 + 160 * Math.sin(t * 3);
      };
    } else if (modo === 'chao') {
      /* ═══ chão: o desenho 2D do minigame vira textura ═══ */
      var texJogo = guarda(new T.CanvasTexture(cfg.chao));
      texJogo.colorSpace = T.SRGBColorSpace; texJogo.anisotropy = 4;
      var matJogo = mat('MeshLambertMaterial', { map: texJogo, emissive: 0xffffff, emissiveMap: texJogo, emissiveIntensity: 0.45 });
      // faixa de baixo (y ≥ corte) deitada no plano
      var gChao = geo('PlaneGeometry', W, H - corte);
      var uvC = gChao.attributes.uv;
      for (var u = 0; u < uvC.count; u++) uvC.setY(u, uvC.getY(u) * (H - corte) / H);
      var mChao = malha(gChao, matJogo, 0, 0, 0, plano); mChao.receiveShadow = true;
      // faixa de cima (y < corte) em pé, no fundo
      if (corte) {
        var gPar = geo('PlaneGeometry', W, corte);
        var uvP = gPar.attributes.uv;
        for (var u2 = 0; u2 < uvP.count; u2++) uvP.setY(u2, (H - corte) / H + uvP.getY(u2) * corte / H);
        var mPar = malha(gPar, matJogo, 0, corte / 2, 0.05);
        mPar.position.add(paredeY);
      }
      var ent = op.entorno || 'fabrica';
      var frente = P3(0, H, 0, new T.Vector3());
      var zFundo = paredeY.z, yFundo = paredeY.y, zFrente = frente.z, comp = zFrente - zFundo, zMeio = (zFundo + zFrente) / 2;
      // borda listrada em volta do plano (filhas do plano)
      var matFaixa = mat('MeshLambertMaterial', { map: tex(texPerigo, 1, 20) });
      var matFaixaH = mat('MeshLambertMaterial', { map: tex(texPerigo, 12, 1) });
      var altB = op.borda || 2.2;
      [-1, 1].forEach(function (l) { caixa(3, H - corte, altB, matFaixa, l * (W / 2 + 1.5), 0, altB / 2 - 0.3, plano); });
      caixa(W + 6, 3, altB, matFaixaH, 0, -(H - corte) / 2 - 1.5, altB / 2 - 0.3, plano);
      // parede do fundo (alta), com a frente da Máquina no meio
      var matParF = matQ('tex3dA', 1, resAco, 5, 1.4);
      var altPar = corte ? corte + 16 : 36;
      caixa(W + 140, altPar, 4, matParF, 0, yFundo + altPar / 2 - 2, zFundo - 2.2);
      if (!corte) painel(3, 34, 26, 3, 0, yFundo + 15, zFundo - 0.8, 0xffffff);
      var al1 = alarme(X(-8), yFundo + altPar - 6, zFundo, 0), al2 = alarme(X(98), yFundo + altPar - 6, zFundo, 2);
      // entorno
      if (ent === 'poco') {
        // poço escuro embaixo do piso, com a grade lá no fundo e brilho vermelho
        var grade = malha(geo('PlaneGeometry', 240, 320), matQ('tex3dB', 0, _chapaAco('#1a1c20', '#000'), 12, 16, { color: 0x6a6a6a }), 0, -46, zMeio);
        grade.rotation.x = -Math.PI / 2;
        var brasaP = new T.PointLight(0xff3a20, 700, 120, 1.1); brasaP.position.set(0, -30, zMeio); cena.add(brasaP);
        [-1, 1].forEach(function (l) {
          caixa(6, 60, comp + 30, matQ('tex3dA', 2, resConc, 6, 2, { color: 0x777777 }), l * (W / 2 + 22), -26, zMeio);
        });
        for (var vg = 0; vg < 4; vg++) caixa(4, 46, 4, matFerro, X(vg % 2 ? 84 : 6), -23.5, zFundo + 20 + vg * (comp - 30) / 3);
      } else {
        var matCh = matQ('tex3dA', ent === 'tunel' ? 2 : 0, ent === 'tunel' ? resConc : resPiso, 18, 18);
        var chaoF = malha(geo('PlaneGeometry', 420, 420), matCh, 0, -0.35, zMeio);
        chaoF.rotation.x = -Math.PI / 2; chaoF.receiveShadow = true;
        if (ent === 'tunel' && op.nichos) {
          // paredes do túnel com os nichos (vãos) onde dá pra se esconder do trem
          var matT = matQ('tex3dA', 2, resConc, 2, 2);
          [[12, -1], [78, 1]].forEach(function (lado) {
            var ys = op.nichos.filter(function (n) { return (n[0] < 45) === (lado[1] < 0); }).map(function (n) { return n[1]; }).sort(function (a, b) { return a - b; });
            var de = -10;
            ys.concat([H + 10]).forEach(function (yn) {
              var ate = yn - 8;
              if (ate > de) caixa(3, 40, ate - de, matT, X(lado[0]), 20, Z((de + ate) / 2));
              de = yn + 8;
            });
            caixa(4, 40, H + 20, matT, X(lado[1] < 0 ? -2 : 92), 20, 0);     // fundo dos nichos
            ys.forEach(function (yn) { caixa(10, 2, 16, matT, X(lado[1] < 0 ? 6 : 84), 26, Z(yn)); }); // teto do nicho
          });
          var teto = malha(geo('PlaneGeometry', W + 10, H + 20), mat('MeshLambertMaterial', { color: 0x101114 }), 0, 40, 0);
          teto.rotation.x = Math.PI / 2;
        } else if (ent === 'tunel') {
          // paredes altas de concreto e cano correndo do lado
          [-1, 1].forEach(function (l) {
            caixa(5, 34, comp + 40, matQ('tex3dA', 2, resConc, 8, 2), l * (W / 2 + 5.5), 17, zMeio);
            caixa(3.6, 3.6, comp + 40, matCano, l * (W / 2 + 2), 26, zMeio);
          });
        } else if (!op.corrimao) {
          // fábrica: máquinas encostadas dos lados
          painel(1, 24, 20, 8, X(-24), 10, zFundo + 30);
          painel(2, 16, 26, 10, X(116), 13, zFundo + 50, 0x998877);
          caixa(14, 18, 14, matQ('tex3dA', 1, resAco, 1, 1), X(-20), 9, zFundo + 80);
        }
      }
      if (fp && !op.corrimao && ent !== 'tunel') salaFP(-W / 2 - 34, W / 2 + 34, zFundo - 6, zFrente + 30, 60);
      if (fp && op.corrimao) salaFP(-W / 2 - 14, W / 2 + 14, zFundo - 30, zFrente + 20, 130);
      // Escada: corrimão de borracha dos dois lados da rampa e vão escuro embaixo
      if (op.corrimao) {
        var matRb = mat('MeshLambertMaterial', { color: 0x15171b });
        var matLat = matQ('tex3dA', 1, resAco, 1, 4);
        [-1, 1].forEach(function (l) {
          caixa(4, H - corte + 10, 9, matRb, l * (W / 2 + 6), 0, 4.5, plano);
          caixa(3, H - corte + 10, 40, matLat, l * (W / 2 + 6), 0, -20, plano);
        });
      }
      // Esteira: fornalha de verdade no fundo
      if (op.fornalha) {
        painel(0, 44, 30, 10, 0, yFundo + corte + 13, zFundo - 7, 0xffffff);
        var fogoL = new T.PointLight(0xff7a20, 600, 90, 1.2); fogoL.position.set(0, yFundo + corte + 6, zFundo + 6); cena.add(fogoL);
        api.fogo = function (k) { fogoL.intensity = 500 + 1400 * k; };
      }
      tick = function (t) {
        texJogo.needsUpdate = true;
        al1(t); al2(t);
        // luz do túnel falhando de vez em quando
        matJogo.emissiveIntensity = ent === 'tunel' && Math.sin(t * 0.7) > 0.85 && Math.sin(t * 31) > 0 ? 0.2 : 0.45;
      };
      limites = { cantos: [[0, corte], [W, corte], [0, H], [W, H]], h: op.hMax || 10, elev: op.elev || 58 };
    } else if (palcoM) {
      /* ═══ palco: sala 3D atrás do minigame 2D ═══ */
      var salaMesa = op.sala === 'mesa';
      var grupoFundo = new T.Group(); cena.add(grupoFundo);
      var matChaoS = salaMesa ? matQ('tex3dB', 2, resPiso, 14, 14) : matQ('tex3dA', 2, resConc, 14, 14);
      var matParS = salaMesa ? matQ('tex3dB', 3, resAco, 12, 3) : matQ('tex3dA', 1, resAco, 12, 3);
      var chaoS = malha(geo('PlaneGeometry', 700, 700), matChaoS, 0, 0, 350, grupoFundo); chaoS.rotation.x = -Math.PI / 2;
      chaoS.receiveShadow = true;
      malha(geo('PlaneGeometry', 700, 160), matParS, 0, 80, 0, grupoFundo);
      var luzes = [];
      if (salaMesa) {
        // rodapé, quadros na parede e lustre de velas
        caixa(700, 4, 1, mat('MeshLambertMaterial', { color: 0x2a1608 }), 0, 2, 0.5, grupoFundo);
        [-38, 38].forEach(function (x) {
          caixa(16, 20, 1, mat('MeshLambertMaterial', { color: 0x6b4a1c }), x, 30, 0.6, grupoFundo);
          malha(geo('PlaneGeometry', 12.5, 16.5), mat('MeshLambertMaterial', { color: 0x1d2a22 }), x, 30, 1.15, grupoFundo);
        });
        var lustre = new T.PointLight(0xffc27a, 1700, 170, 1.3); lustre.position.set(0, 52, 26); grupoFundo.add(lustre);
        var vela = mat('MeshBasicMaterial', { color: 0xffd27a });
        for (var vl = 0; vl < 5; vl++) malha(geo('SphereGeometry', 1, 8, 6), vela, Math.cos(vl / 5 * 6.283) * 6, 56, 26 + Math.sin(vl / 5 * 6.283) * 3, grupoFundo);
        malha(geo('CylinderGeometry', 0.3, 0.3, 40, 6), matFerro, 0, 76, 26, grupoFundo);
        luzes.push(function (t) { lustre.intensity = 1600 + 140 * Math.sin(t * 7) * Math.sin(t * 3.1); });
      } else {
        // sala do intervalo: armários, máquina de lanche, janelas e lâmpada fria
        painel(1, 40, 30, 6, -46, 15, 3, null, grupoFundo);
        painel(2, 20, 32, 8, 44, 16, 4, 0xccbbaa, grupoFundo);
        [-4, 18].forEach(function (x) {
          malha(geo('PlaneGeometry', 15, 11), mat('MeshBasicMaterial', { color: 0x1b3a5c }), x, 34, 0.2, grupoFundo);
        });
        var tubo = mat('MeshBasicMaterial', { color: 0xe8f4ff });
        malha(geo('BoxGeometry', 30, 1, 2), tubo, 0, 56, 14, grupoFundo);
        var fria = new T.PointLight(0xdcecff, 1500, 180, 1.2); fria.position.set(0, 50, 24); grupoFundo.add(fria);
        luzes.push(function (t) { var pisca = Math.sin(t * 23) > 0.97 ? 0.3 : 1; fria.intensity = 1500 * pisca; tubo.color.setScalar(pisca); });
      }
      tick = function (t) { luzes.forEach(function (f) { f(t); }); };
      api._fundo = grupoFundo;
    }

    /* — câmera — */
    function enquadrar() {
      if (palcoM) { enquadrarPalco(); return; }
      var el, cantos = [];
      if (Array.isArray(limites)) {
        var l = limites; el = l[5];
        [l[0], l[1]].forEach(function (x) { [l[2], l[3]].forEach(function (y) { [0, l[4]].forEach(function (h) { cantos.push(P3(x, y, h).clone()); }); }); });
      } else {
        el = limites.elev;
        limites.cantos.forEach(function (c) { [0, limites.h].forEach(function (h) { cantos.push(P3(c[0], c[1], h).clone()); }); });
        if (corte) [0, W].forEach(function (x) { cantos.push(P3(x, 0, 1).clone()); });
      }
      el *= Math.PI / 180;
      var dir = new T.Vector3(0, Math.sin(el), Math.cos(el));
      alvo.set(0, 0, 0);
      cantos.forEach(function (c) { alvo.add(c); }); alvo.multiplyScalar(1 / cantos.length);
      var dist = 300;
      function medir(d) {
        cam.position.copy(dir).multiplyScalar(d).add(alvo);
        cam.lookAt(alvo); cam.updateMatrixWorld();
        var mx = 0, y0 = 9, y1 = -9;
        cantos.forEach(function (c) {
          vTmp2.copy(c).project(cam);
          mx = Math.max(mx, Math.abs(vTmp2.x)); y0 = Math.min(y0, vTmp2.y); y1 = Math.max(y1, vTmp2.y);
        });
        return { mx: mx, y0: y0, y1: y1 };
      }
      var up = new T.Vector3();
      for (var volta = 0; volta < 4; volta++) {
        var a = 30, b = 2400;
        for (var i = 0; i < 26; i++) {
          dist = (a + b) / 2;
          var m = medir(dist);
          if (m.mx > 1 || (m.y1 - m.y0) > 1.94) a = dist; else b = dist;
        }
        var f = medir(dist);
        // centraliza na vertical subindo/descendo o alvo na tela
        up.set(0, 1, 0).applyQuaternion(cam.quaternion);
        alvo.addScaledVector(up, (f.y0 + f.y1) / 2 * dist * Math.tan(FOV * Math.PI / 360));
      }
      medir(dist);
      camBase.copy(cam.position);
      cena.fog = new T.FogExp2(0x0b0c0f, 0.4 / dist);
    }
    // Palco: a linha do chão com a parede cai em op.juncao e o horizonte em
    // op.horizonte (y do mundo 2D), batendo com o desenho do minigame.
    function enquadrarPalco() {
      var hc = 22, f = Hpx / 2 / Math.tan(FOV * Math.PI / 360);
      var yh = cfg.paraTela(op.horizonte), yj = cfg.paraTela(op.juncao);
      var p = Math.atan((Hpx / 2 - yh) / f);
      var ang = p + Math.atan((yj - Hpx / 2) / f);
      var D = hc / Math.tan(Math.max(0.02, ang));
      cam.position.set(0, hc, 0);
      cam.rotation.set(-p, 0, 0);
      cam.updateMatrixWorld();
      api._fundo.position.set(0, 0, -D);
      api._fundo.children[0].position.z = D;           // o chão vem até a câmera
      camBase.copy(cam.position);
      cena.fog = new T.FogExp2(0x0b0c0f, 0.3 / Math.max(60, D));
    }

    // Câmera em primeira pessoa: ponto do jogo (x, y), altura h, yaw (0 =
    // olhando pra y menor, positivo vira pra direita) e pitch (pra cima).
    api.olho = function (x, y, h, yaw, pitch) {
      P3(x, y, h, olhoPos);
      var cp = Math.cos(pitch || 0);
      olhoDir.set(Math.sin(yaw) * cp, Math.sin(pitch || 0), -Math.cos(yaw) * cp);
    };
    api.tamanho = function (w, h, dpr, leve) {
      Wpx = w; Hpx = h;
      sol.castShadow = !leve && !palcoM;
      // visual de PS1 (igual ao Machine Party): a cena 3D é desenhada em
      // ~400 linhas e ampliada sem suavizar; textos e HUD (canvas 2D por
      // cima) continuam nítidos. Isso também junta sprite e geometria num
      // só "grão", em vez de recorte liso por cima do cenário.
      var psx = !op.nitido;
      renderer.setPixelRatio(psx ? Math.min(dpr, Math.max(0.3, (leve ? 330 : 420) / Math.max(1, h))) : Math.min(dpr, leve ? 0.85 : 1.35));
      tela.style.imageRendering = psx ? 'pixelated' : 'auto';
      renderer.setSize(w, h, false);
      cam.aspect = w / h; cam.updateProjectionMatrix();
      if (fp) cena.fog = new T.FogExp2(0x0b0c0f, op.nevoa || 0.006);
      else enquadrar();
    };
    api.inicio = function () {
      for (var km in modelos) modelos[km].userData.usado = false;
      corujas.zera(); sombras.zera(); aneis.zera(); moedas.zera(); props.zera(); entulhos.zera();
      piscinasJogo.forEach(function (p) { p.zera(); });
    };
    api.render = function (t, tx, ty) {
      for (var i = artesPend.length - 1; i >= 0; i--) {
        var img = cfg.arte(artesPend[i][0]);
        if (img) { artesPend[i][1](img); artesPend.splice(i, 1); }
      }
      corujas.sobra(); sombras.sobra(); aneis.sobra(); moedas.sobra(); props.sobra(); entulhos.sobra();
      for (var km in modelos) modelos[km].visible = !!modelos[km].userData.usado;
      piscinasJogo.forEach(function (p) { p.sobra(); });
      tick(t);
      if (fp) {
        cam.position.copy(olhoPos); cam.position.x += (tx || 0) * 0.3; cam.position.y += (ty || 0) * 0.3;
        vTmp2.copy(cam.position).add(olhoDir); cam.lookAt(vTmp2);
      } else cam.position.set(camBase.x + (tx || 0), camBase.y + (ty || 0), camBase.z);
      renderer.render(cena, cam);
    };
    // Ponto do jogo (x, y, altura) → unidades do canvas 2D (com s, ox, oy do motor).
    api.ponto = function (x, y, h, s, ox, oy) {
      P3(x, y, h);
      var d = vTmp.distanceTo(cam.position);
      vTmp.project(cam);
      if (vTmp.z > 1) return { x: -9999, y: -9999, k: 0 };   // atrás da câmera
      return {
        x: ((vTmp.x + 1) / 2 * Wpx - ox) / s,
        y: ((1 - vTmp.y) / 2 * Hpx - oy) / s,
        k: Hpx / 2 / Math.tan(cam.fov * Math.PI / 360) / d / s
      };
    };
    // Toque na tela (px do palco) → ponto do mundo do jogo no plano deitado.
    var nPlano = new T.Vector3();
    api.toque = function (px, py) {
      vTmp.set(px / Wpx * 2 - 1, -(py / Hpx) * 2 + 1, 0.5).unproject(cam).sub(cam.position).normalize();
      nPlano.set(0, 0, 1).transformDirection(plano.matrixWorld);
      var den = nPlano.dot(vTmp);
      if (Math.abs(den) < 1e-5) return null;
      var tt = nPlano.dot(vTmp2.copy(plano.position).sub(cam.position)) / den;
      if (tt < 0) return null;
      vTmp2.copy(cam.position).addScaledVector(vTmp, tt);
      plano.worldToLocal(vTmp2);
      return { x: vTmp2.x + W / 2, y: yc - vTmp2.y };
    };
    api.destruir = function () {
      descartar.forEach(function (o) { try { o.dispose(); } catch (e) {} });
      texCache.clear(); relevoCache.clear();
      try { sol.shadow.dispose(); renderer.renderLists.dispose(); } catch (e) {}
      if (tela.parentNode) tela.parentNode.removeChild(tela);
    };

    // modelos grandes já montados no começo (não travar quando aparecem)
    if (cfg.tipo === 'tunel') modelos[1] = _trem();
    if (cfg.tipo === 'minado') modelos[0] = _colheitadeira();
    api._modelos = modelos;                            // (inspeção nos testes)
    cfg.palco.insertBefore(tela, cfg.palco.firstChild);
    return api;
  }

  window.Maquina3D = { criar: criar };
})();
