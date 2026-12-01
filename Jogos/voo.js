/* ═══════════════════════════════════════════════════════════════
   VOO DA CORUJA — módulo de jogo (lazy-loaded)
   Carregado sob demanda por /jogos/ quando o usuário abre o jogo.
   Comunica-se com o app APENAS via window.AngatubaGames (a ponte).
   Expõe window.VooGame = { preparar, comecar, parar } e mantém
   window._vooComecar pro onclick inline do botão no HTML.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ══════════════════════════════════════════════════════════════
     VOO DA CORUJA — mini game estilo Doodle Jump (canvas)
     — A coruja pula sozinha ao bater nas plataformas; o jogador
       arrasta o dedo pra mover na horizontal (controle relativo).
     — Pontuação = altura subida (independente de resolução: tudo
       normalizado por H, a altura lógica do canvas).
     — Moedas: coletáveis no caminho, sem teto por partida (ver
       _vooGerarMoedas / _vooColetarMoedas).
     — Integra no hub como os outros: _vooPreparar (ao abrir a tela),
       _vooComecar (botão), _vooParar (ao sair). Rank via
       rankSubmeter('voo', score) + rankFimDeJogo no fim.
  ══════════════════════════════════════════════════════════════ */
  var _VOO_OWL_SRC = '/webp/owl-flying.webp';
  var _vooImg = null, _vooImgOk = false, _vooImgRatio = 1;   // ratio = h/w
  // Proporção (h/w) da caixa de colisão da coruja. Era lida da própria
  // owl-flying.webp (367×400); a arte nova tem asas abertas e é bem mais
  // larga, então a caixa ficou fixa no valor antigo — física e colisão
  // continuam idênticas. _vooImgRatio segue sendo a proporção real da
  // imagem, usada só pra desenhá-la sem distorcer (_vooImgRect).
  var _VOO_OWL_RATIO = 400 / 367;
  // owl-flying.webp: fração da altura da imagem ocupada pelo corpo
  // (orelhas→pés) e posição da linha dos pés (o resto é asa acima da cabeça).
  var _VOO_IMG_CORPO = 0.9312, _VOO_IMG_PES = 0.9872;

  // P1-4: Safari/iOS em muitas versões aceita a atribuição a ctx.filter
  // (não lança erro, o valor fica lá) mas não aplica o efeito no
  // desenho — resultado: compra a skin Dourada/Neon e joga com a
  // clássica. Teste real (não só "typeof"): pinta preto, aplica
  // invert(1), redesenha e confere se o pixel virou branco de verdade.
  var _vooFilterSuportado = (function () {
    try {
      var c = document.createElement('canvas');
      c.width = 2; c.height = 2;
      var cx = c.getContext('2d');
      if (!cx || typeof cx.filter !== 'string') return false;
      cx.fillStyle = '#000';
      cx.fillRect(0, 0, 2, 2);
      cx.filter = 'invert(1)';
      cx.fillRect(0, 0, 2, 2);
      var d = cx.getImageData(0, 0, 1, 1).data;
      return d[0] > 200 && d[1] > 200 && d[2] > 200;
    } catch (e) { return false; }
  })();

  /* ══════════════════════════════════════════════════════════════
     SISTEMA DE ASSETS (plataformas + decoração de fundo)
     — Cada asset é OPCIONAL: se o arquivo não existe/falha, o jogo
       degrada pro desenho vetorial (fallback). Assim dá pra ir
       criando as imagens aos poucos e elas "acendem" sozinhas.
     — Base dos assets: /Jogos/assets/voo/ (pasta com J maiúsculo; o
       GitHub Pages é case-sensitive). O SW faz cache-first de
       imagens do próprio domínio, então cada asset é cacheado no
       1º fetch sem precisar listar no precache.
     — Plataformas: matriz TIPO × FAIXA de altitude. Faixas:
       'ceu' (baixo), 'atm' (atmosfera/meio), 'esp' (espaço).
       Tipos: 'normal' | 'move' | 'break'. (Trampolim é a mola,
       desenhada por cima em vetor — continua vetorial.)
     — Decoração: elementos que cruzam o fundo em parallax, cada um
       restrito à(s) faixa(s) de altitude onde faz sentido.
  ══════════════════════════════════════════════════════════════ */
  var _VOO_ASSET_BASE = '/Jogos/assets/voo/';

  // Cache de imagens já pedidas: nome -> { img, ok }. 'ok' vira true no
  // onload; se falhar, fica false pra sempre (usa fallback vetorial).
  var _vooAssets = {};

  // Pede um asset pelo nome de arquivo (idempotente). Não bloqueia nada:
  // devolve o registro na hora; o desenho checa .ok antes de usar.
  function _vooAsset(nome) {
    if (_vooAssets[nome]) return _vooAssets[nome];
    var reg = { img: null, ok: false, w: 0, h: 0 };
    _vooAssets[nome] = reg;
    try {
      var im = new Image();
      im.onload = function () {
        reg.ok = true;
        reg.w = im.naturalWidth || 0;
        reg.h = im.naturalHeight || 0;
      };
      im.onerror = function () { reg.ok = false; };
      im.src = _VOO_ASSET_BASE + nome;
      reg.img = im;
    } catch (e) { reg.ok = false; }
    return reg;
  }

  /* ── Animação de voo da Corujinha ────────────────────────────────
     Spritesheet em grade 3×3 com 9 frames (coruja_voo_sheet_v2.webp,
     lidos da esquerda pra direita, de cima pra baixo), células 342×292;
     âncora de cada célula: x=171 (centro da cabeça) e y=286 (linha dos
     pés). Nos frames no chão (1, 2, 3, 8, 9) os pés ficam na linha; nos
     de voo (4–7) a cabeça fica na mesma altura do frame "em pé", pro
     corpo não sacudir durante o bater de asas. Frames: 1 em pé ·
     2 agachar · 3 pulo (asas fechadas) · 4 asas abrindo · 5 asas abertas ·
     6 meio do bater · 7 asas fechando · 8 pouso · 9 em pé. Nome novo
     (_v2) de propósito: /Jogos/assets/ é cache-first no CACHE_JOGOS, que
     nunca é apagado — com o nome antigo quem já jogou veria o sheet velho.
     Opcional como os demais assets: se não carregar (ou skin tingida sem
     ctx.filter), desenha a imagem única (owl-flying.webp) — física e
     colisão não dependem dele. ── */
  var _VOO_SHEET = 'coruja_voo_sheet_v2.webp';
  var _VOO_SH_CW = 342, _VOO_SH_CH = 292, _VOO_SH_AX = 171, _VOO_SH_AY = 286;
  var _VOO_SH_CORPOH = 269;      // altura pés→topo do frame "em pé" (escala = _vooOwlH / isto)
  var _VOO_ANIM_MS = [100, 60, 80, 60, 110, 80, 80, 100, 160];   // ms de cada frame
  var _VOO_ANIM_SEQ = {
    parado:  { f: [0],          loop: true },                    // em pé
    impulso: { f: [1, 2],       prox: 'voo' },                   // agachar → pulo
    voo:     { f: [3, 4, 5, 6], loop: true },                    // abrindo → abertas → meio → fechando
    pouso:   { f: [7, 8],       prox: 'parado' }                 // pouso → em pé
  };
  var _vooAnimSeq = 'parado', _vooAnimK = 0, _vooAnimT = 0;

  function _vooAnimTocar(nome) { _vooAnimSeq = nome; _vooAnimK = 0; _vooAnimT = 0; }
  function _vooAnimFrame() { return _VOO_ANIM_SEQ[_vooAnimSeq].f[_vooAnimK]; }
  function _vooAnimAvancar(dt) {                 // dt em segundos
    _vooAnimT += Math.min(dt, 0.1) * 1000;
    for (;;) {
      var sq = _VOO_ANIM_SEQ[_vooAnimSeq];
      if (sq.f.length === 1) { _vooAnimT = 0; return; }
      var dur = _VOO_ANIM_MS[sq.f[_vooAnimK]];
      if (_vooAnimT < dur) return;
      _vooAnimT -= dur;
      if (++_vooAnimK >= sq.f.length) {
        if (sq.loop) _vooAnimK = 0;
        else { _vooAnimSeq = sq.prox; _vooAnimK = 0; }
      }
    }
  }

  // Desenha a coruja (já transladada pro centro, com rotação/squash/espelho
  // aplicados pelo chamador): frame atual do spritesheet com os PÉS na
  // base da caixa de colisão (+oh/2); sem sheet, a imagem única.
  function _vooDrawOwl(ctx, ow, oh) {
    // Skin de arte: o sheet dela (mesma geometria); enquanto não carrega,
    // o clássico.
    var reg = _vooSkinSheet ? _vooAsset(_vooSkinSheet) : null;
    if (!reg || !(reg.ok && reg.w >= _VOO_SH_CW * 3 && reg.h >= _VOO_SH_CH * 3)) reg = _vooAsset(_VOO_SHEET);
    if (reg.ok && reg.w >= _VOO_SH_CW * 3 && reg.h >= _VOO_SH_CH * 3) {
      var e = oh / _VOO_SH_CORPOH, f = _vooAnimFrame();
      ctx.drawImage(reg.img, (f % 3) * _VOO_SH_CW, Math.floor(f / 3) * _VOO_SH_CH, _VOO_SH_CW, _VOO_SH_CH,
        -_VOO_SH_AX * e, oh / 2 - _VOO_SH_AY * e, _VOO_SH_CW * e, _VOO_SH_CH * e);
    } else {
      var r = _vooImgRect(oh);
      ctx.drawImage(_vooImg, r.x, r.y, r.w, r.h);
    }
  }

  // Retângulo da imagem única (owl-flying.webp) mantendo a proporção dela:
  // corpo (orelhas→pés) com a altura da caixa e pés na base (+oh/2), como
  // no sheet; as asas abertas passam da largura da caixa, só no visual.
  function _vooImgRect(oh) {
    var h = oh / _VOO_IMG_CORPO, w = h / _vooImgRatio;
    return { x: -w / 2, y: oh / 2 - _VOO_IMG_PES * h, w: w, h: h };
  }

  // Sprites do burst de partículas do efeitos.js (faíscas no trampolim,
  // confete de recorde) — mesmo pool usado em Blocos/Doces/Corrida.
  // Carregados uma vez em _vooPreparar via efeitos.carregarSprites (pela
  // ponte AngatubaGames, não o efeitos.js direto). Enquanto não carregam
  // (ou se falharem), os call-sites de estrelas()/confete() já existentes
  // caem sozinhos pro círculo colorido padrão — retrocompatível, nenhum
  // deles muda de posição.
  var _VOO_SPRITES_FX_URLS = [
    '/Jogos/assets/particulas/brilho/circle_01.webp',
    '/Jogos/assets/particulas/brilho/circle_02.webp',
    '/Jogos/assets/particulas/brilho/flare_01.webp',
    '/Jogos/assets/particulas/brilho/magic_01.webp',
    '/Jogos/assets/particulas/brilho/magic_04.webp',
    '/Jogos/assets/particulas/brilho/muzzle_01.webp',
    '/Jogos/assets/particulas/brilho/muzzle_03.webp',
    '/Jogos/assets/particulas/brilho/spark_01.webp',
    '/Jogos/assets/particulas/brilho/spark_02.webp',
    '/Jogos/assets/particulas/brilho/spark_03.webp',
    '/Jogos/assets/particulas/brilho/star_01.webp',
    '/Jogos/assets/particulas/brilho/star_04.webp',
    '/Jogos/assets/particulas/fumaca/whitePuff00.webp',
    '/Jogos/assets/particulas/fumaca/whitePuff01.webp',
    '/Jogos/assets/particulas/fumaca/whitePuff02.webp',
    '/Jogos/assets/particulas/fumaca/whitePuff03.webp',
    '/Jogos/assets/particulas/fumaca/whitePuff04.webp',
    '/Jogos/assets/particulas/fumaca/whitePuff05.webp'
  ];
  var _vooSpritesFx = null;
  function _vooCarregarSpritesFx() {
    var fx = window.AngatubaGames && window.AngatubaGames.efeitos;
    if (!fx || !fx.carregarSprites || _vooSpritesFx) return;
    fx.carregarSprites(_VOO_SPRITES_FX_URLS).then(function (imgs) {
      _vooSpritesFx = imgs;
    }).catch(function () {});
  }
  function _vooOpcoesFx() {
    return _vooSpritesFx ? { sprites: _vooSpritesFx } : undefined;
  }

  // Nome do arquivo de plataforma pra (tipo, faixa). Convenção:
  //   plat-<tipo>-<faixa>.webp   ex.: plat-normal-ceu.webp
  // Faixa por altitude: <0.55 = ceu, <0.82 = atm, senão = esp.
  // Céu e atmosfera ficam LONGOS de propósito (a subida real leva minutos
  // pra sair deles); o espaço é o "prêmio" bem lá no alto.
  function _vooFaixa(alt) {
    if (alt < 0.55) return 'ceu';
    if (alt < 0.82) return 'atm';
    return 'esp';
  }
  function _vooPlatAssetNome(tipo, faixa) {
    var t = (tipo === 'move' || tipo === 'break') ? tipo : 'normal';
    return 'plat-' + t + '-' + faixa + '.webp';
  }

  // ── Registro de DECORAÇÃO de fundo ──────────────────────────
  // Cada entrada: nome do arquivo, faixa(s) de altitude onde surge
  // (min/max em 0..1), tamanho relativo à largura (frac de _vooW),
  // faixa de velocidade horizontal (em frac de _vooW por segundo),
  // camada de parallax (0 = colado no fundo/lento; 1 = perto/rápido),
  // e se cruza a tela na horizontal ('cruza') ou paira/gira no lugar
  // ('flutua', ex.: buraco negro). Tudo puramente decorativo.
  // IMPORTANTE: [min,max] é a faixa de altitude onde o objeto pode
  // SURGIR *e* permanecer. Quando a coruja sobe além de 'max' (com uma
  // folga), o objeto é descartado — é o que impede o balão de continuar
  // aparecendo lá no espaço. Faixas casadas com _vooFaixa():
  //   céu <0.55 · atmosfera <0.82 · espaço >=0.82.
  // 'maxN' = quantos objetos DESTE tipo podem estar em cena ao mesmo tempo.
  // O buraco negro é evento raro: 1 por vez e com cooldown longo entre
  // aparições (_VOO_BURACO_CD) — antes ele dividia o sorteio do espaço
  // meio a meio com o OVNI e dava pra ter três na tela de uma vez.
  // 'nomes' (opcional): variações do mesmo tipo — cada aparição sorteia
  // uma (arte em /Jogos/assets/voo/d-*.webp). Sem 'nomes', usa 'nome'.
  var _VOO_DECOR = [
    // Céu (baixa/média-baixa): pássaros, balões, pipa e companhia.
    // 'quadros': tira horizontal de N quadros (asas batendo), 'fps' = velocidade.
    { nome: 'passaro-sheet.webp', kind: 'passaro', min: 0.00, max: 0.50, tam: 0.11, vmin: 0.10, vmax: 0.22, camada: 0.55, modo: 'cruza', maxN: 2, quadros: 9, usar: 8, fps: 14 },
    { nome: 'balao.webp',      kind: 'balao',   min: 0.00, max: 0.45, tam: 0.15, vmin: 0.02, vmax: 0.06, camada: 0.35, modo: 'sobe' , maxN: 2,
      nomes: ['balao.webp', 'd-balao-listras.webp', 'd-balao-estrelas.webp', 'd-balao-retalhos.webp', 'd-balao-coruja.webp'] },
    { nome: 'd-pipa.webp',        kind: 'pipa',      min: 0.00, max: 0.40, tam: 0.16, vmin: 0.05, vmax: 0.10, camada: 0.45, modo: 'cruza', maxN: 1 },
    { nome: 'd-aviao-papel.webp', kind: 'papel',     min: 0.05, max: 0.45, tam: 0.11, vmin: 0.14, vmax: 0.24, camada: 0.60, modo: 'cruza', maxN: 1 },
    { nome: 'd-drone.webp',       kind: 'drone',     min: 0.10, max: 0.50, tam: 0.13, vmin: 0.08, vmax: 0.16, camada: 0.55, modo: 'cruza', maxN: 1 },
    { nome: 'd-dirigivel.webp',   kind: 'dirigivel', min: 0.25, max: 0.62, tam: 0.24, vmin: 0.03, vmax: 0.06, camada: 0.30, modo: 'cruza', maxN: 1 },
    // Atmosfera (meio): aviões cruzam o céu mais alto.
    { nome: 'aviao.webp',      kind: 'aviao',   min: 0.40, max: 0.78, tam: 0.22, vmin: 0.16, vmax: 0.30, camada: 0.70, modo: 'cruza', maxN: 2,
      nomes: ['aviao.webp', 'd-aviao-vermelho.webp', 'd-aviao-jato.webp', 'd-aviao-biplano.webp', 'd-aviao-hidro.webp'] },
    // Transição atmosfera→espaço: foguetes sobem.
    { nome: 'foguete.webp',    kind: 'foguete', min: 0.68, max: 0.92, tam: 0.13, vmin: 0.20, vmax: 0.36, camada: 0.80, modo: 'sobe' , maxN: 2,
      nomes: ['foguete.webp', 'd-foguete-classico.webp', 'd-foguete-azul.webp', 'd-foguete-onibus.webp', 'd-foguete-verde.webp'] },
    // Espaço (alto): OVNIs, buracos negros e coisas que flutuam devagar.
    { nome: 'ovni.webp',       kind: 'ovni',    min: 0.84, max: 1.01, tam: 0.18, vmin: 0.10, vmax: 0.26, camada: 0.60, modo: 'cruza', maxN: 2,
      nomes: ['ovni.webp', 'd-ovni-prata.webp', 'd-ovni-et.webp', 'd-ovni-ouro.webp', 'd-ovni-coruja.webp'] },
    { nome: 'buraconegro-v2.webp', kind: 'buraco', min: 0.88, max: 1.01, tam: 0.34, vmin: 0.00, vmax: 0.00, camada: 0.25, modo: 'flutua', maxN: 1 },
    { nome: 'd-satelite.webp', kind: 'espaco',  min: 0.80, max: 1.01, tam: 0.16, vmin: 0.03, vmax: 0.08, camada: 0.40, modo: 'cruza', maxN: 1,
      nomes: ['d-satelite.webp', 'd-planeta.webp', 'd-meteoro.webp', 'd-astronauta.webp', 'd-estacao.webp', 'd-lua.webp', 'd-capacete.webp'] },
    { nome: 'd-cometa.webp',   kind: 'cometa',  min: 0.82, max: 1.01, tam: 0.18, vmin: 0.22, vmax: 0.36, camada: 0.70, modo: 'cruza', maxN: 1,
      nomes: ['d-cometa.webp', 'd-estrela-cadente.webp'] }
  ];

  // Espera (s) antes do PRIMEIRO buraco negro depois de entrar no espaço e
  // entre um e outro. Ele dura ~9s em cena, então isso deixa a aparição
  // rara de verdade em vez de constante.
  var _VOO_BURACO_CD_INI = 18;
  function _vooBuracoCdNovo() { return 55 + Math.random() * 35; }
  var _vooCanvas = null, _vooCtx = null;
  var _vooW = 0, _vooH = 0, _vooDpr = 1;
  var _vooRAF = 0, _vooLast = 0, _vooEstado = 'inicio';       // 'inicio'|'jogando'|'fim'
  var _vooPausado = false;   // menu unificado do hub (ver _vooRegistrarMenu)
  var _vooListenersOn = false, _vooResizeOn = false;
  var _vooTempoJogado = 0;   // segundos jogados na partida atual (soma o dt do loop; zera ao começar)

  // Skin equipada (loja da Coruja — Camada 1). Lida uma vez ao preparar
  // e ao começar, não em todo frame. filtroCss vem do próprio catálogo
  // (ver LOJA_CATALOGO em hub.js) — sem asset novo, só diferenciação
  // visual via CSS filter aplicado no canvas. Vazio/null = clássica.
  var _vooSkinId = '';       // id da skin equipada (catálogo) — usado só no fallback sem ctx.filter
  var _vooSkinFiltro = '';
  var _vooSkinPixelado = false;
  var _vooSkinAnimado = false;   // 'arcoiris': gira o hue-rotate(0deg) do filtro a cada frame
  // Skin com arte própria (catálogo: 'sheet' + 'preview'): sheet de voo
  // inteiro na mesma geometria do clássico (_VOO_SH_*), sem filtro nenhum —
  // funciona igual no Safari sem ctx.filter. preview = coruja parada das
  // telas de início/fim.
  var _vooSkinSheet = '', _vooSkinPreview = '';
  function _vooAtualizarSkin() {
    _vooSkinId = '';
    _vooSkinFiltro = '';
    _vooSkinPixelado = false;
    _vooSkinAnimado = false;
    _vooSkinSheet = '';
    _vooSkinPreview = '';
    var G = window.AngatubaGames;
    if (G && typeof G.equipado === 'function' && typeof G.lojaCatalogo === 'function') {
      try {
        var equipadaId = G.equipado('voo_owl');
        if (equipadaId && equipadaId !== 'voo_skin_classica') {
          var catalogo = G.lojaCatalogo() || [];
          for (var i = 0; i < catalogo.length; i++) {
            if (catalogo[i].id === equipadaId) {
              _vooSkinId = equipadaId;
              _vooSkinFiltro = catalogo[i].filtroCss || '';
              _vooSkinPixelado = !!catalogo[i].pixelado;
              _vooSkinAnimado = (catalogo[i].animado === 'arcoiris');
              if (catalogo[i].sheet) {
                _vooSkinSheet = catalogo[i].sheet;
                _vooSkinPreview = catalogo[i].preview || '';
                _vooAsset(_vooSkinSheet);   // já começa a baixar
              }
              break;
            }
          }
        }
      } catch (e) {}
    }
    _vooSkinNasTelas();
  }
  // Mesma skin nas corujas das telas de início/fim (é o que se vê com o
  // jogo parado — sem isso, equipar pela loja in-game não mudava nada na tela).
  function _vooSkinNasTelas() {
    var imgs = document.querySelectorAll('#jogo-voo .vo-overlay-owl, #vo-fim-owl');
    for (var i = 0; i < imgs.length; i++) {
      var im = imgs[i];
      // Tela de início: com skin de arte, troca a imagem (guarda a original
      // pra voltar ao desequipar). A de fim é trocada em _vooFim.
      if (im.id !== 'vo-fim-owl') {
        if (im.dataset.srcBase == null) im.dataset.srcBase = im.getAttribute('src') || '';
        var alvo = _vooSkinPreview || im.dataset.srcBase;
        if (alvo && im.getAttribute('src') !== alvo) im.src = alvo;
      }
      im.style.filter = _vooSkinFiltro ? _vooSkinFiltro + ' drop-shadow(0 6px 18px rgba(0,0,0,.5))' : '';
      im.style.imageRendering = _vooSkinPixelado ? 'pixelated' : '';
      if (_vooSkinAnimado) im.classList.add('skin-arcoiris-anim');
      else im.classList.remove('skin-arcoiris-anim');
    }
  }
  // Loja de skins in-game (hub.js → _equiparItem) avisa quando o equipado muda.
  window.addEventListener('angatuba:equipado', function (e) {
    if (e && e.detail && e.detail.slot === 'voo_owl') _vooAtualizarSkin();
  });

  // Estado da partida
  var _vooOwl = null, _vooPlats = [], _vooCamY = 0, _vooStartY = 0;
  var _vooMaxClimb = 0, _vooScore = 0, _vooScoreShown = -1;
  var _vooDragging = false, _vooLastPX = 0, _vooKeyDir = 0;
  var _vooNuvens = [];
  var _vooEstrelas = [];        // campo de estrelas (parallax lento, surge na subida)
  var _vooTrail = [];           // rastro da coruja (buffer circular, sem alocar por frame)
  var _VOO_TRAIL_N = 14;        // tamanho do rastro
  var _vooTrailI = 0;           // próxima posição a escrever no buffer
  var _vooTrailLen = 0;         // quantos pontos válidos há no buffer
  var _vooSquash = 0;           // 0 = neutro; >0 estica (pulo), <0 achata (impacto)
  var _vooTempo = 0;            // relógio do jogo (s) p/ cintilar estrelas/asas
  var _vooAlt = 0;              // altitude normalizada 0→1 (0 = solo, 1 = espaço)
  // HUD (ver _vooHudReset): recorde lido 1x por partida (o localStorage não
  // é lido a cada frame), se já passou dele, último céu anunciado, pulos e
  // a última posição escrita no altímetro (só reescreve quando muda).
  var _vooRecIni = 0, _vooBateuRec = false, _vooCeuVisto = 0, _vooPulos = 0, _vooAltHud = -1;
  // Sons gravados (ElevenLabs — ver _ARQ em Jogos/assets/som.js). pulo e
  // mola já saem gravados pelo próprio som.pulo()/som.mola().
  var _VOO_SONS = ['voo-pulo', 'voo-mola', 'pega-combo', 'voo-quebra', 'voo-foguete', 'voo-queda', 'decolar', 'voo-tema'];
  var _vooMusica = null;        // loop da música tema ({parar, volume}) durante o voo
  var _vooSomEspaco = false;    // já tocou o "foguete" ao entrar no espaço nesta partida
  function _vooSom() { var G = window.AngatubaGames; return (G && G.som) || null; }
  function _vooMusicaParar() { if (_vooMusica) { _vooMusica.parar(); _vooMusica = null; } }
  function _vooMusicaTocar() {
    _vooMusicaParar();
    var S = _vooSom();
    if (S && S.loop) _vooMusica = S.loop('voo-tema', 0.32);
  }
  var _vooDecor = [];          // objetos decorativos ativos cruzando o fundo
  var _vooDecorTimer = 0;      // tempo até tentar spawnar o próximo decor (s)
  var _vooBuracoCd = 0;        // cooldown (s) até um buraco negro poder surgir

  /* ── Moedas no céu (estilo Sky Jump do Pou) ─────────────────────
     Em vez de pagar por pontuação no fim (com teto de 25 por partida,
     que batia antes do espaço), as moedas ficam espalhadas no caminho e
     cada uma pega vale 1 — sem teto: quem sobe mais pega mais. Nascem
     junto com as plataformas (ver _vooGerarMoedas) e ficam presas a
     elas (acompanham as móveis). Creditadas de uma vez no fim (ou ao
     sair no meio), pra não gravar no localStorage a cada moeda. ── */
  var _VOO_MOEDA_IMG = '../corujinha/sim-moeda-v2.webp';   // mesma arte da Corujinha
  var _vooMoedas = [];         // { p: plataforma-âncora, dx, x, y, fase }
  var _vooMoedasRun = 0;       // moedas pegas na partida atual
  var _vooMoedaFx = [];        // brilho de coleta: { x, y (mundo), t }
  var _vooMoedaStreak = 0, _vooMoedaStreakT = 0;   // sequência rápida → som sobe de tom

  /* ── Caches de desenho (performance) ────────────────────────────
     O gargalo do jogo era redesenhar TUDO do zero a cada frame: cada
     plataforma criava um gradiente novo e passava por um ctx.shadowBlur
     (a operação mais cara do canvas 2D), com o raio do blur crescendo
     junto com a altitude — por isso engasgava mais no espaço. Agora cada
     combinação (tipo × faixa × trampolim) é desenhada UMA vez num canvas
     offscreen e o loop só faz drawImage. Mesma aparência, uma fração do
     custo. O cache é jogado fora quando o canvas muda de tamanho. ── */
  var _vooSprites = {};        // chave -> { cv, padX, padTop, w, h }

  // P1-4 (fallback sem ctx.filter): em vez de tentar reproduzir o
  // filtro CSS por trás (hue-rotate etc. não dá pra "ler" de volta),
  // cada skin tem sua própria receita de tingimento — cor sólida
  // aplicada com globalCompositeOperation e recortada pelo alfa do
  // próprio sprite (source-atop), pré-renderizada uma vez por
  // skin+tamanho num canvas offscreen e cacheada (mesmo esquema das
  // plataformas acima). 'pixel' não muda de cor — só desliga o
  // suavizado — então não precisa de receita aqui.
  var VOO_SKIN_TINTURA = {
    voo_skin_neon:     'rgba(34,227,255,0.55)',
    voo_skin_dourada:  'rgba(255,196,60,0.55)',
    voo_skin_rosa:     'rgba(255,70,190,0.5)',
    voo_skin_floresta: 'rgba(40,160,70,0.5)',
    voo_skin_sombra:   'rgba(20,12,40,0.72)',
    voo_skin_gelo:     'rgba(160,225,255,0.55)',
    voo_skin_fogo:     'rgba(255,90,20,0.55)',
    voo_skin_arcoiris: 'rgba(200,80,255,0.5)'
  };
  var _vooOwlSprites = {};     // chave -> { cv }

  // Monta (ou reaproveita) o sprite da coruja pré-tingido pra uma skin.
  // Usado só quando _vooFilterSuportado é false (Safari/iOS que não
  // aplica ctx.filter de verdade).
  function _vooOwlSpriteColorido(skinId, pixelado, ow, oh) {
    if (!_vooImgOk || !_vooImg || !(ow > 0) || !(oh > 0)) return null;
    var chave = skinId + '|' + (pixelado ? 'P' : '-') + '|' + Math.round(ow) + 'x' + Math.round(oh) + '|' + _vooDpr;
    var sp = _vooOwlSprites[chave];
    if (sp) return sp;
    var cv, c, r = _vooImgRect(oh);
    try {
      cv = document.createElement('canvas');
      cv.width  = Math.max(1, Math.round(r.w * _vooDpr));
      cv.height = Math.max(1, Math.round(r.h * _vooDpr));
      c = cv.getContext('2d');
      if (!c) return null;
    } catch (e) { return null; }
    c.scale(_vooDpr, _vooDpr);
    if (pixelado) c.imageSmoothingEnabled = false;
    try { c.drawImage(_vooImg, 0, 0, r.w, r.h); } catch (e) { return null; }
    var cor = VOO_SKIN_TINTURA[skinId];
    if (cor) {
      c.globalCompositeOperation = 'source-atop';
      c.fillStyle = cor;
      c.fillRect(0, 0, r.w, r.h);
      c.globalCompositeOperation = 'source-over';
    }
    sp = { cv: cv };
    _vooOwlSprites[chave] = sp;
    return sp;
  }

  var _vooCeuGrad = null;      // gradiente do céu reaproveitado entre frames
  var _vooCeuGradAlt = -1;     // altitude com que _vooCeuGrad foi montado
  var _vooCeuGradH = -1;       // altura com que _vooCeuGrad foi montado
  var _vooAstroGrad = null;    // halo do sol/lua, também reaproveitado
  var _vooAstroFill = '';      // cor do disco do sol/lua
  var _vooAstroY = 0, _vooAstroAlt = -1, _vooAstroH = -1;
  var _vooRect = null;         // getBoundingClientRect do canvas (cacheado)
  var _vooFaiscaCd = 0;        // throttle do burst de estrelinhas do trampolim

  // Paleta pré-montada das estrelas: evita criar uma string 'rgba(...)'
  // por estrela por frame (eram ~4 mil strings/s só pra cintilar).
  var _VOO_EST_PAL = (function () {
    var p = [];
    for (var i = 0; i < 24; i++) p.push('rgba(255,255,255,' + ((i + 1) / 24).toFixed(3) + ')');
    return p;
  })();

  function _vooSpriteInvalidar() {
    _vooSprites = {};
    _vooOwlSprites = {};
    _vooCeuGrad = null; _vooCeuGradAlt = -1; _vooCeuGradH = -1;
    _vooAstroGrad = null; _vooAstroAlt = -1; _vooAstroH = -1;
  }

  // Intensidade do glow por faixa da plataforma. Antes era
  // ph * (1.2 + _vooAlt * 2.2), recalculado a cada frame; como agora o
  // sprite é fixo, o glow acompanha a FAIXA da plataforma (que já é fixa
  // desde o nascimento dela). Os valores são a média de cada faixa, então
  // o resultado visual é praticamente o mesmo.
  function _vooGlowFaixa(faixa) {
    if (faixa === 'esp') return 3.2;
    if (faixa === 'atm') return 2.7;
    return 1.8;
  }

  // Altitude de "climb" (px) que corresponde a alt=1 (espaço pleno).
  // A altitude NÃO é linear no climb: passa por uma curva côncava
  // (_vooCurvaAlt) que faz as faixas iniciais (céu/atmosfera) durarem
  // MUITO mais tempo antes de o espaço aparecer. Com estes valores:
  //   • céu       (alt<0.55): dura até ~score 2300
  //   • atmosfera (alt<0.82): dura até ~score 4650
  //   • espaço    (alt>=0.82): só a partir de ~score 4650
  // Áreas iniciais LONGAS: a pessoa passa a maior parte da partida no
  // céu/atmosfera; o espaço é conquista de jogo muito bom (pleno ~6600).
  // Ajuste este multiplicador + o expoente da curva pra mudar o ritmo.
  function _vooAltMax() { return 66 * _vooH; }

  // Curva de altitude: recebe a fração linear (climb/altMax, 0..1) e
  // devolve a altitude PERCEBIDA (0..1). Expoente <1 = côncava: sobe
  // rápido no comecinho e depois "segura", esticando as faixas de baixo.
  function _vooCurvaAlt(fr) {
    if (fr <= 0) return 0;
    if (fr >= 1) return 1;
    return Math.pow(fr, 0.57);
  }
  // Altura do placar (metros) → altitude 0..1 e o inverso. 6600 m é o
  // topo da curva: _vooAltMax() (66 telas) × 100 pontos por tela.
  function _vooAltDeMetros(m) { return _vooCurvaAlt(m / 6600); }
  function _vooMetrosDeAlt(a) { return Math.ceil(6600 * Math.pow(a, 1 / 0.57)); }
  // 1240 → "1.240"
  function _vooNum(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

  // Paleta do céu por altitude: amanhecer → dia → crepúsculo → espaço.
  // Cada parada tem cor de topo e de base do gradiente vertical.
  var _VOO_CEU = [
    { a: 0.00, topo: [255, 176, 122], base: [255, 214, 170] }, // amanhecer quente
    { a: 0.22, topo: [122, 178, 240], base: [196, 224, 255] }, // dia claro
    { a: 0.52, topo: [ 74,  96, 176], base: [138, 120, 210] }, // fim de tarde / roxo
    { a: 0.78, topo: [ 26,  30,  68], base: [ 58,  40, 104] }, // crepúsculo profundo
    { a: 1.00, topo: [  5,   7,  18], base: [ 14,  18,  40] }  // espaço
  ];

  // Interpola a paleta do céu para uma altitude 'a' (0→1), devolvendo
  // [topoRGB, baseRGB]. Clampa nas pontas.
  function _vooCorCeu(a) {
    if (a <= _VOO_CEU[0].a) return [_VOO_CEU[0].topo, _VOO_CEU[0].base];
    var n = _VOO_CEU.length;
    if (a >= _VOO_CEU[n - 1].a) return [_VOO_CEU[n - 1].topo, _VOO_CEU[n - 1].base];
    for (var i = 0; i < n - 1; i++) {
      var p0 = _VOO_CEU[i], p1 = _VOO_CEU[i + 1];
      if (a >= p0.a && a <= p1.a) {
        var t = (a - p0.a) / (p1.a - p0.a);
        return [_vooMix(p0.topo, p1.topo, t), _vooMix(p0.base, p1.base, t)];
      }
    }
    return [_VOO_CEU[0].topo, _VOO_CEU[0].base];
  }
  function _vooMix(c0, c1, t) {
    return [
      Math.round(c0[0] + (c1[0] - c0[0]) * t),
      Math.round(c0[1] + (c1[1] - c0[1]) * t),
      Math.round(c0[2] + (c1[2] - c0[2]) * t)
    ];
  }
  function _vooRgb(c)      { return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; }
  function _vooRgba(c, a)  { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }

  function _vooRec() {
    try { return Number(localStorage.getItem('angatuba_voo_rec')) || 0; } catch (e) { return 0; }
  }
  function _vooRecSet(v) {
    try { localStorage.setItem('angatuba_voo_rec', String(v)); } catch (e) {}
  }

  // Carrega a imagem da coruja uma vez (degrada pra bolinha se falhar).
  function _vooCarregarImg() {
    if (_vooImg) return;
    try {
      _vooImg = new Image();
      _vooImg.onload = function () {
        _vooImgOk = true;
        var w = _vooImg.naturalWidth || 0, h = _vooImg.naturalHeight || 0;
        _vooImgRatio = (w > 0 && h > 0) ? (h / w) : 1;
      };
      _vooImg.onerror = function () { _vooImgOk = false; };
      _vooImg.src = _VOO_OWL_SRC;
      _vooAsset(_VOO_SHEET);
    } catch (e) { _vooImg = null; _vooImgOk = false; }
  }

  // (Re)dimensiona o canvas pro tamanho do container, com DPR.
  function _vooDimensionar() {
    if (!_vooCanvas) return;
    var rect = _vooCanvas.getBoundingClientRect();
    _vooRect = rect;                               // cacheado p/ não medir no loop
    var cssW = Math.max(1, Math.round(rect.width));
    var cssH = Math.max(1, Math.round(rect.height));
    var mudou = (cssW !== _vooW || cssH !== _vooH);
    _vooDpr = Math.min(2, (window.devicePixelRatio || 1));
    _vooCanvas.width = Math.round(cssW * _vooDpr);
    _vooCanvas.height = Math.round(cssH * _vooDpr);
    _vooW = cssW; _vooH = cssH;
    if (_vooCtx) _vooCtx.setTransform(_vooDpr, 0, 0, _vooDpr, 0, 0);
    if (mudou) _vooSpriteInvalidar();              // sprites dependem do tamanho
  }

  // Constantes de física em função de H (mesma sensação em qualquer tela).
  // Gravidade um pouco maior + impulso um pouco menor → menos tempo no ar,
  // pressão real de climber em vez de "flutuar" entre plataformas.
  // Unidade de TAMANHO (coruja, plataformas, nuvens, enfeites, sol).
  // Em celular em pé é a própria largura (nada muda). Em tela larga (PC,
  // celular deitado) a largura não cresce o tamanho das coisas além de 3/4
  // da altura — antes a coruja e as nuvens-plataforma ficavam gigantes,
  // esticadas pela largura da tela. Posições, velocidades horizontais e
  // vento continuam em _vooW (a arena inteira é jogável).
  function _vooU()     { return Math.min(_vooW, 0.75 * _vooH); }
  function _vooGrav()  { return 2.55 * _vooH; }    // px/s² (era 2.3)
  function _vooJump()  { return -0.93 * _vooH; }   // px/s (era -1.0)
  // Plataformas encolhem com a altura: 28% da tela no chão → 17% no alto
  // (curva t², mesma escala de dificuldade que o gap, score/3200).
  function _vooPlatW() {
    var t = Math.min(1, _vooScore / 3200); t = t * t;
    return (0.28 - 0.11 * t) * _vooU();
  }
  function _vooPlatH() { return Math.max(8, 0.028 * _vooH); }
  function _vooOwlW()  { return 0.15 * _vooU(); }
  function _vooOwlH()  { return _vooOwlW() * (_vooImgOk ? _VOO_OWL_RATIO : 1); }

  // Gap vertical entre plataformas, cresce com a pontuação (mais difícil).
  // Alcance seguro de um pulo (altura máxima), em px, com margem.
  // hMax = v^2 / (2g). Usamos 82% dele como teto de gap pra sempre
  // sobrar folga de controle horizontal.
  function _vooAlcance() {
    var v = Math.abs(_vooJump());
    var g = _vooGrav();
    return (v * v) / (2 * g);
  }

  // Gap efetivo entre plataformas ALCANÇÁVEIS (normais/móveis), sempre
  // <= teto seguro. Cresce com o score pra dificultar de forma GRADUAL:
  // no começo (céu) fica folgado e casual; lá no alto aperta de verdade,
  // quase no limite do pulo. Escala até score ~3200 (era ~6000) — a
  // dificuldade real chega bem mais cedo.
  function _vooGap() {
    var teto = _vooAlcance() * 0.88;               // era 0.82
    // Arranque suave (t²): gaps folgados no comecinho, apertando de verdade
    // só conforme a altura sobe. Escala até score ~3200.
    var tl = Math.min(1, _vooScore / 3200);
    var t = tl * tl;
    // min: 58% → 86% do teto | max: 78% → 99% do teto (quase no limite).
    var min = teto * (0.58 + 0.28 * t);
    var max = teto * (0.78 + 0.21 * t);
    if (max > teto) max = teto;
    if (min > max) min = max;
    return min + Math.random() * (max - min);
  }

  // Cria UMA plataforma num y dado. 'forcarNormal' garante que ela seja
  // pisável (usado logo acima de uma quebrável, pra nunca formar beco).
  function _vooNovaPlat(y, forcarNormal) {
    var w = _vooPlatW();
    var x = Math.random() * (_vooW - w);
    var tipo = 'normal';
    if (!forcarNormal) {
      // Dificuldade progressiva: quanto mais alto, mais plataformas móveis
      // e quebráveis. Escala até score ~3200 (era ~6000) pra a dificuldade
      // real chegar bem mais cedo. Curva ARRANCA suave (quase tudo normal
      // no comecinho do céu) e sobe de verdade conforme ganha altura —
      // 't' ao quadrado deixa o início leve e o topo pesado.
      var tl = Math.min(1, _vooScore / 3200);
      var t = tl * tl;                                // arranque suave
      var chanceBreak = 0.05 + 0.32 * t;             // ~5% → 37%
      var chanceMove  = chanceBreak + 0.14 + 0.40 * t; // móvel sobe junto
      var r = Math.random();
      if (r < chanceBreak)      tipo = 'break';
      else if (r < chanceMove)  tipo = 'move';
    }
    // Trampolim mais raro (era 7%).
    var boost = (tipo === 'normal' && Math.random() < 0.045);
    var vx = 0;
    if (tipo === 'move') {
      // Móveis ficam mais rápidas com o score (0.14 → 0.42 · W/s no alto).
      var spd = (0.14 + 0.28 * Math.min(1, _vooScore / 3200)) * _vooW;
      vx = (Math.random() < 0.5 ? -1 : 1) * spd;
    }
    // FAIXA FIXA da plataforma: definida pela altitude DELA (onde ela
    // está), não pela altitude atual da coruja. Assim uma plataforma que
    // nasceu no céu continua sendo céu pra sempre, mesmo depois que a
    // coruja subiu pro espaço — a transição de paisagem vira gradual (você
    // encontra plataformas da área nova conforme sobe) em vez de todas
    // trocarem de textura de uma vez.
    var faixa = _vooFaixaDeY(y);
    return { x: x, y: y, w: w, tipo: tipo, boost: boost, vx: vx, usada: false, faixa: faixa };
  }

  // Altitude normalizada (0..1) de um ponto y no mundo, usando a MESMA
  // curva do progresso da coruja. Serve pra decidir a faixa de cada
  // plataforma pela posição dela.
  function _vooAltDeY(y) {
    var climb = _vooStartY - y;
    if (climb < 0) climb = 0;
    return _vooCurvaAlt(Math.min(1, climb / _vooAltMax()));
  }
  function _vooFaixaDeY(y) {
    return _vooFaixa(_vooAltDeY(y));
  }

  // Garante plataformas preenchidas acima da câmera, SEMPRE com caminho
  // alcançável: cada passo sobe no máximo _vooGap() (<= alcance do pulo),
  // e nunca gera não-normal imediatamente acima de uma quebrável.
  function _vooGerarAcima() {
    var topo = _vooCamY - 0.2 * _vooH;
    var maisAlta = _vooPlats.length ? _vooPlats[_vooPlats.length - 1] : null;
    var yAtual = maisAlta ? maisAlta.y : _vooStartY;
    var tipoAnterior = maisAlta ? maisAlta.tipo : 'normal';
    while (yAtual > topo) {
      // Regra de jogabilidade: nunca duas plataformas NÃO-NORMAIS seguidas.
      // Uma não-normal (quebrável some após o pulo; móvel pode estar longe
      // no eixo X) não é apoio confiável pra um segundo salto. Forçando uma
      // NORMAL logo acima de qualquer não-normal, garantimos que entre dois
      // apoios confiáveis (normais) há no máximo uma não-normal.
      var anteriorRuim = (tipoAnterior !== 'normal');
      // Quando a anterior é não-normal, encurtamos ESTE gap: assim o salto
      // que possivelmente ignora a não-normal (normal->normal) ainda cabe
      // dentro de um único pulo. gap normal->normal <= gap1*0.6 + gap2 onde
      // gap2 (este) é reduzido a 55%.
      var g = _vooGap();
      if (anteriorRuim) g *= 0.35;
      yAtual -= g;
      var nova = _vooNovaPlat(yAtual, anteriorRuim);   // força normal se anterior ruim
      _vooPlats.push(nova);
      _vooGerarMoedas(nova);
      tipoAnterior = nova.tipo;
    }
  }

  // Raio da moeda (unidade de tamanho, igual à coruja).
  function _vooMoedaR() { return 0.042 * _vooU(); }

  // Sorteia moedas acima de uma plataforma recém-criada. Ficam logo
  // acima da cabeça da coruja pousada, então quem pula no MEIO da
  // plataforma pega; quem pula na ponta passa raspando. Trampolim sempre
  // traz uma coluna alta (o pulo dele vai longe). Um pouco mais de moedas
  // conforme sobe (mesma escala de dificuldade, score/3200). A coluna
  // comum cabe inteira na altura de um pulo normal.
  function _vooGerarMoedas(pl) {
    var t = Math.min(1, _vooScore / 3200);
    var n = 0, passo = 0.045 * _vooH;
    if (pl.boost) { n = 4; passo = 0.08 * _vooH; }
    else {
      var r = Math.random();
      if (r < 0.03 + 0.02 * t) n = 3 + ((Math.random() * 2) | 0);    // coluna de 3 ou 4
      else if (r < 0.16 + 0.07 * t) n = 1;
    }
    if (!n) return;
    var dx = pl.w / 2;
    var base = pl.y - _vooOwlH() * 0.5 - 0.035 * _vooH;
    for (var i = 0; i < n; i++) {
      _vooMoedas.push({ p: pl, dx: dx, x: pl.x + dx, y: base - i * passo, fase: Math.random() * 6.283 });
    }
  }

  // Move as moedas junto da plataforma, coleta as que encostam na coruja
  // e descarta as que ficaram pra baixo da tela (compacta no lugar).
  function _vooColetarMoedas(dt) {
    var o = _vooOwl;
    var hw = _vooOwlW() * 0.42, hh = _vooOwlH() * 0.5, r = _vooMoedaR();
    var limiteBaixo = _vooCamY + _vooH * 1.3;
    if (_vooMoedaStreakT > 0) { _vooMoedaStreakT -= dt; if (_vooMoedaStreakT <= 0) _vooMoedaStreak = 0; }
    var k = 0, pegou = 0;
    for (var i = 0; i < _vooMoedas.length; i++) {
      var m = _vooMoedas[i];
      if (m.p) m.x = m.p.x + m.dx;
      if (m.y > limiteBaixo) continue;
      if (Math.abs(m.x - o.x) < hw + r && Math.abs(m.y - o.y) < hh + r) {
        pegou++;
        if (_vooMoedaFx.length >= 10) _vooMoedaFx.shift();
        _vooMoedaFx.push({ x: m.x, y: m.y, t: 0 });
        continue;
      }
      _vooMoedas[k++] = m;
    }
    _vooMoedas.length = k;

    // Brilho de coleta: envelhece e some em ~0.5s.
    var kf = 0;
    for (var f = 0; f < _vooMoedaFx.length; f++) {
      var fx = _vooMoedaFx[f];
      fx.t += dt;
      if (fx.t < 0.5) _vooMoedaFx[kf++] = fx;
    }
    _vooMoedaFx.length = kf;

    if (pegou) {
      _vooMoedasRun += pegou;
      var el = document.getElementById('vo-moedas');
      if (el) { el.textContent = _vooMoedasRun; _vooPulinho(el.parentNode); }
      _vooMoedaStreak += pegou;
      _vooMoedaStreakT = 0.7;
      if (window.AngatubaGames && window.AngatubaGames.som) window.AngatubaGames.som.combo(Math.min(8, _vooMoedaStreak));
    }
  }

  // Credita as moedas da partida na carteira (uma vez só) e devolve quantas.
  function _vooCreditarMoedas() {
    var n = _vooMoedasRun;
    _vooMoedasRun = 0;
    var G = window.AngatubaGames;
    if (n > 0 && G && typeof G.moedasAdd === 'function') G.moedasAdd(n, 'voo');
    return n;
  }

  function _vooReset() {
    _vooDimensionar();
    _vooPlats = [];
    _vooMoedas = []; _vooMoedaFx = []; _vooMoedasRun = 0;
    _vooMoedaStreak = 0; _vooMoedaStreakT = 0;
    _vooHudReset();
    _vooAsset(_VOO_MOEDA_IMG);
    _vooStartY = 0;
    _vooCamY = _vooStartY - 0.7 * _vooH;     // coruja começa no terço de baixo
    _vooMaxClimb = 0; _vooScore = 0; _vooScoreShown = -1;
    _vooKeyDir = 0; _vooDragging = false;

    // Plataforma-base logo abaixo da coruja (primeiro pulo garantido).
    var baseY = _vooStartY + 0.12 * _vooH;
    var pw = _vooPlatW();
    _vooPlats.push({ x: (_vooW - pw) / 2, y: baseY, w: pw, tipo: 'normal', boost: false, vx: 0, usada: false });

    _vooOwl = {
      x: _vooW / 2, y: _vooStartY,
      vx: 0, vy: _vooJump() * 0.6,   // já sobe um pouquinho no começo
      dir: 1                          // 1 direita, -1 esquerda (p/ espelhar)
    };
    _vooAnimTocar('impulso');

    // Sobe as plataformas iniciais (mesma proteção do _vooGerarAcima:
    // nunca duas não-normais seguidas; encurta gap após não-normal).
    var y = baseY;
    var tAnt = 'normal';
    while (y > _vooCamY - 0.2 * _vooH) {
      var ruim = (tAnt !== 'normal');
      var gg = _vooGap(); if (ruim) gg *= 0.35;
      y -= gg;
      var np = _vooNovaPlat(y, ruim);
      _vooPlats.push(np);
      _vooGerarMoedas(np);
      tAnt = np.tipo;
    }

    // Nuvens de parallax (decorativas). Guardam uma "faixa" de altitude
    // própria pra recliclar dentro das camadas baixas do céu.
    _vooNuvens = [];
    for (var i = 0; i < 6; i++) {
      _vooNuvens.push({
        x: Math.random() * _vooW,
        y: _vooStartY - Math.random() * 3 * _vooH,
        r: (0.14 + Math.random() * 0.16) * _vooU(),
        op: 0.5 + Math.random() * 0.5
      });
    }

    // Campo de estrelas: coordenadas em espaço de tela (recicladas no
    // parallax). Só ficam visíveis conforme a altitude sobe. Guardamos
    // fase de cintilação individual.
    _vooEstrelas = [];
    var nEst = 70;
    for (var s = 0; s < nEst; s++) {
      _vooEstrelas.push({
        x: Math.random() * _vooW,
        y: Math.random() * _vooH,
        r: 0.5 + Math.random() * 1.6,
        f: Math.random() * Math.PI * 2,        // fase da cintilação
        v: 0.15 + Math.random() * 0.5          // camada de parallax (0..~0.65)
      });
    }

    // Rastro em buffer circular: os 14 pontos são criados uma vez e
    // reescritos no lugar, em vez de alocar/descartar um objeto por frame
    // (isso alimentava o coletor de lixo e causava engasgo periódico).
    _vooTrail = [];
    for (var tI = 0; tI < _VOO_TRAIL_N; tI++) _vooTrail.push({ x: 0, y: 0 });
    _vooTrailI = 0; _vooTrailLen = 0;

    _vooSquash = 0;
    _vooTempo = 0;
    _vooAlt = 0;
    _vooSomEspaco = false;
    _vooDecor = [];
    _vooDecorTimer = 1.2;      // primeiro decor aparece logo no começo
    _vooBuracoCd = _VOO_BURACO_CD_INI;
    _vooFaiscaCd = 0;

    // Pré-carrega (best-effort) os assets de plataforma da faixa baixa e
    // as decorações de céu — os que aparecem primeiro. Os demais são
    // pedidos sob demanda; o SW cacheia no 1º fetch. Se não existirem,
    // ficam .ok=false e o jogo usa o fallback vetorial sem travar.
    _vooAsset(_vooPlatAssetNome('normal', 'ceu'));
    _vooAsset(_vooPlatAssetNome('move', 'ceu'));
    _vooAsset(_vooPlatAssetNome('break', 'ceu'));
    // Céus pintados: o 1º já entra pronto; os outros chegam bem antes de
    // a altitude pedir (o fade começa em 0.30).
    for (var ci = 0; ci < _VOO_CEU_IMG.length; ci++) _vooAsset(_VOO_CEU_IMG[ci].nome);
  }

  // Atualiza a decoração de fundo: move os objetos ativos e, de tempos
  // em tempos, tenta spawnar um novo compatível com a altitude atual.
  // Objetos que saem de cena são descartados. Nada aqui colide com a
  // coruja — é puramente visual.
  function _vooAtualizarDecor(dt) {
    // Move / envelhece os ativos.
    for (var i = _vooDecor.length - 1; i >= 0; i--) {
      var d = _vooDecor[i];
      d.idade += dt;
      if (d.modo === 'cruza') {
        d.x += d.vx * dt;                       // atravessa horizontalmente
      } else if (d.modo === 'sobe') {
        d.y -= d.vsobe * dt;                    // sobe (foguete/balão)
        d.x += d.vx * dt;                       // leve deriva lateral
      } else if (d.modo === 'flutua') {
        d.giro += dt * 0.4;                     // buraco negro: gira devagar
      }
      // Descarte quando sai bem fora da tela (com folga).
      var margem = d.tam * _vooU();
      var foraX = (d.x < -margem * 1.5) || (d.x > _vooW + margem * 1.5);
      var foraY = (d.y < -margem * 1.5) || (d.y > _vooH + margem * 1.5);
      var venceuFlutua = (d.modo === 'flutua' && d.idade > 9);   // some após um tempo
      // Descarte por ALTITUDE: se a coruja já subiu bem acima da faixa
      // deste objeto, ele não pertence mais ao cenário atual (era o bug do
      // balão aparecendo no espaço). Damos uma folga de 0.08 pra não sumir
      // bruscamente na borda da faixa.
      var d0 = d.def || {};
      var foraFaixa = (typeof d0.max === 'number') && (_vooAlt > d0.max + 0.08);
      if (foraX || foraY || venceuFlutua || foraFaixa) _vooDecor.splice(i, 1);
    }

    // Cooldown do buraco negro corre sempre (inclusive enquanto um está
    // em cena), pra ele voltar a ser possível só bem depois.
    if (_vooBuracoCd > 0) _vooBuracoCd -= dt;

    // Spawn temporizado. Ritmo depende de quantos já estão em cena
    // (limita a poluição visual) e um pouco da altitude.
    _vooDecorTimer -= dt;
    if (_vooDecorTimer <= 0 && _vooDecor.length < 3) {
      _vooDecorTimer = 2.4 + Math.random() * 3.2;   // próximo em ~2.4–5.6s
      _vooSpawnDecor();
    }
  }

  // Quantos objetos de um dado tipo estão em cena agora.
  function _vooContaKind(kind) {
    var n = 0;
    for (var i = 0; i < _vooDecor.length; i++) if (_vooDecor[i].kind === kind) n++;
    return n;
  }

  // Cria um objeto decorativo elegível pra altitude atual. Escolhe entre
  // os candidatos do registro cuja faixa [min,max] contém _vooAlt. Se não
  // houver candidato (ou o sorteio falhar), simplesmente não faz nada.
  function _vooSpawnDecor() {
    var alt = _vooAlt;
    var cands = [];
    for (var i = 0; i < _VOO_DECOR.length; i++) {
      var c = _VOO_DECOR[i];
      if (alt < c.min || alt > c.max) continue;
      // Teto por tipo: nunca repete demais o mesmo objeto na tela.
      if (_vooContaKind(c.kind) >= (c.maxN || 2)) continue;
      // Buraco negro só depois do cooldown (evento raro).
      if (c.kind === 'buraco' && _vooBuracoCd > 0) continue;
      cands.push(c);
    }
    if (!cands.length) return;
    var def = cands[(Math.random() * cands.length) | 0];
    if (def.kind === 'buraco') _vooBuracoCd = _vooBuracoCdNovo();

    // Variação sorteada (balões, aviões, foguetes, OVNIs, espaço).
    var nome = (def.nomes && def.nomes.length) ? def.nomes[(Math.random() * def.nomes.length) | 0] : def.nome;
    // Pede o asset (idempotente). Mesmo sem ele, criamos o objeto: o
    // desenho tem fallback vetorial por 'kind'.
    _vooAsset(nome);

    var tam = def.tam;
    var vel = (def.vmin + Math.random() * (def.vmax - def.vmin)) * _vooW;
    var d = {
      def: def, kind: def.kind, nome: nome,
      tam: tam, camada: def.camada, modo: def.modo,
      idade: 0, giro: 0, fase: Math.random(),
      x: 0, y: 0, vx: 0, vsobe: 0, dir: 1
    };

    if (def.modo === 'cruza') {
      // Entra por um lado, sai pelo outro; y numa faixa média da tela.
      var daEsq = Math.random() < 0.5;
      d.dir = daEsq ? 1 : -1;
      d.vx = vel * d.dir;
      d.x = daEsq ? -tam * _vooU() : _vooW + tam * _vooU();
      d.y = (0.12 + Math.random() * 0.5) * _vooH;
    } else if (def.modo === 'sobe') {
      // Sobe de baixo pra cima; leve deriva.
      d.x = (0.1 + Math.random() * 0.8) * _vooW;
      d.y = _vooH + tam * _vooU();
      d.vsobe = vel;
      d.vx = (Math.random() - 0.5) * 0.04 * _vooW;
    } else { // flutua (buraco negro)
      d.x = (0.2 + Math.random() * 0.6) * _vooW;
      d.y = (0.15 + Math.random() * 0.45) * _vooH;
    }
    _vooDecor.push(d);
  }

  function _vooAtualizarScore() {
    var climb = _vooStartY - _vooOwl.y;
    if (climb > _vooMaxClimb) _vooMaxClimb = climb;
    _vooScore = Math.max(0, Math.floor((_vooMaxClimb / _vooH) * 100));
    if (_vooScore !== _vooScoreShown) {
      _vooScoreShown = _vooScore;
      var el = document.getElementById('vo-pontos');
      if (el) el.textContent = _vooNum(_vooScore);
      // Passou do recorde no meio do voo: número dourado e um "plim".
      if (!_vooBateuRec && _vooRecIni > 0 && _vooScore > _vooRecIni) {
        _vooBateuRec = true;
        var hud = document.querySelector('#vo-arena .vo-hud');
        if (hud) hud.classList.add('vo-batido');
        if (el) _vooPulinho(el.parentNode);
        var Sr = _vooSom(); if (Sr && Sr.tocar) Sr.tocar('pega-combo', null, 0.7);
      }
    }
  }

  /* ── HUD ─────────────────────────────────────────────────────── */
  function _vooPulinho(el) {
    if (!el) return;
    el.classList.remove('vo-pulo'); void el.offsetWidth; el.classList.add('vo-pulo');
  }
  // Começo da partida: zera números, tira o dourado e põe o risco do
  // recorde no altímetro.
  function _vooHudReset() {
    _vooRecIni = _vooRec(); _vooBateuRec = false; _vooCeuVisto = 0; _vooPulos = 0; _vooAltHud = -1;
    var elM = document.getElementById('vo-moedas'); if (elM) elM.textContent = 0;
    var elP = document.getElementById('vo-pontos'); if (elP) elP.textContent = 0;
    var hud = document.querySelector('#vo-arena .vo-hud'); if (hud) hud.classList.remove('vo-batido');
    var av = document.getElementById('vo-aviso'); if (av) av.classList.remove('vo-mostra');
    var rt = document.getElementById('vo-alt-rec');
    if (rt) {
      rt.style.display = _vooRecIni > 0 ? 'block' : '';
      rt.style.bottom = (_vooAltDeMetros(_vooRecIni) * 100).toFixed(2) + '%';
    }
    var c = document.getElementById('vo-alt-coruja'); if (c) c.style.bottom = '0%';
  }
  // Bolinha do altímetro (só escreve no DOM quando anda ~0,2%) e o aviso
  // de céu novo ("Pôr do sol", "Noite", "Espaço!").
  function _vooHudAltimetro() {
    if (Math.abs(_vooAlt - _vooAltHud) > 0.002) {
      _vooAltHud = _vooAlt;
      var c = document.getElementById('vo-alt-coruja');
      if (c) c.style.bottom = (_vooAlt * 100).toFixed(2) + '%';
    }
    var ci = _vooCeuIdx(_vooAlt);
    if (ci > _vooCeuVisto) {
      _vooCeuVisto = ci;
      var av = document.getElementById('vo-aviso');
      if (av) {
        av.innerHTML = _VOO_CEU_IMG[ci].rotulo + (ci === _VOO_CEU_IMG.length - 1 ? '!' : '') + '<small>' + _vooNum(_vooScore) + ' m</small>';
        av.classList.remove('vo-mostra'); void av.offsetWidth; av.classList.add('vo-mostra');
      }
    }
  }
  // Linha do recorde desenhada no próprio céu: tracejada, com a etiqueta
  // à esquerda. Depois que a coruja passa, fica dourada ("Novo recorde!")
  // até sumir por baixo da tela.
  function _vooDesenharLinhaRec(ctx, W, H) {
    if (_vooRecIni <= 0) return;
    var y = _vooStartY - (_vooRecIni / 100) * _vooH - _vooCamY;
    var u = _vooU(), px = Math.round(Math.max(12, u * 0.04)), ph = px * 1.7;
    if (y < -8 || y > H + ph + 8) return;
    var bateu = _vooBateuRec;
    ctx.save();
    ctx.lineWidth = Math.max(2, u * 0.008);
    ctx.setLineDash([u * 0.03, u * 0.022]);
    ctx.strokeStyle = bateu ? 'rgba(255,215,64,.95)' : 'rgba(255,255,255,.9)';
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '900 ' + px + 'px Nunito, "DM Sans", sans-serif';
    var txt = bateu ? 'Novo recorde!' : 'Recorde ' + _vooNum(_vooRecIni) + ' m';
    var pw = ctx.measureText(txt).width + px * 1.3, x0 = u * 0.035;
    ctx.fillStyle = bateu ? '#ffd740' : 'rgba(20,34,66,.8)';
    _vooRoundRect(ctx, x0, y - ph / 2, pw, ph, ph / 2); ctx.fill();
    ctx.fillStyle = bateu ? '#3d2a00' : '#fff';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, x0 + px * 0.65, y + px * 0.04);
    ctx.restore();
  }

  function _vooStep(dt) {
    var o = _vooOwl;
    var g = _vooGrav();

    _vooTempo += dt;
    if (_vooFaiscaCd > 0) _vooFaiscaCd -= dt;

    // Movimento horizontal por teclado (desktop); o arraste mexe direto em o.x.
    if (_vooKeyDir !== 0) { o.x += _vooKeyDir * 0.9 * _vooW * dt; }

    // Vento lateral: cresce com o score (fraco no céu, insistente no alto).
    // Diferencia do Doodle Jump — força correção horizontal constante em
    // vez de só reagir ao pulo. Escala junto com gap/plataformas (~3200).
    var ventoT = Math.min(1, _vooScore / 3200);
    var ventoAmp = (0.015 + 0.16 * ventoT) * _vooW;
    o.x += Math.sin(_vooTempo * 0.55) * ventoAmp * dt;

    // Física vertical
    o.vy += g * dt;
    o.y += o.vy * dt;

    // Squash & stretch relaxa suavemente de volta ao neutro (~8/s).
    if (_vooSquash !== 0) {
      var relax = _vooSquash * Math.min(1, dt * 8);
      _vooSquash -= relax;
      if (Math.abs(_vooSquash) < 0.004) _vooSquash = 0;
    }

    // Wrap horizontal (sai de um lado, entra no outro)
    var hw = _vooOwlW() / 2;
    if (o.x < -hw) o.x = _vooW + hw;
    else if (o.x > _vooW + hw) o.x = -hw;

    // Move plataformas móveis
    for (var i = 0; i < _vooPlats.length; i++) {
      var p = _vooPlats[i];
      if (p.tipo === 'move' && p.vx) {
        p.x += p.vx * dt;
        if (p.x < 0) { p.x = 0; p.vx = -p.vx; }
        else if (p.x + p.w > _vooW) { p.x = _vooW - p.w; p.vx = -p.vx; }
      }
    }

    // Colisão: só quando caindo (vy > 0) e os pés cruzam o topo da plataforma
    if (o.vy > 0) {
      var owlH = _vooOwlH();
      var feet = o.y + owlH / 2;
      var ph = _vooPlatH();
      for (var j = 0; j < _vooPlats.length; j++) {
        var pl = _vooPlats[j];
        if (pl.usada) continue;
        var dentroX = (o.x > pl.x - hw * 0.4) && (o.x < pl.x + pl.w + hw * 0.4);
        var cruzou = (feet >= pl.y) && (feet <= pl.y + ph + Math.abs(o.vy) * dt);
        if (dentroX && cruzou) {
          // Impulsiona SEMPRE (inclusive quebrável) — assim nenhuma
          // plataforma vira beco sem saída. A quebrável dá o pulo e
          // só então some (nega a 2ª vez naquele ponto, como no
          // Doodle Jump clássico).
          o.vy = _vooJump() * (pl.boost ? 1.7 : 1);
          _vooPulos++;
          o.y = pl.y - owlH / 2;           // encosta em cima
          // Feedback: achata no impacto e dispara som (mola no trampolim).
          _vooSquash = pl.boost ? -0.42 : -0.26;
          _vooAnimTocar('impulso');
          if (window.AngatubaGames && window.AngatubaGames.som) {
            if (pl.boost) window.AngatubaGames.som.mola();
            else          window.AngatubaGames.som.pulo();
          }
          // Faíscas no ponto de contato (só no trampolim). Duas travas:
          //  • usa o rect CACHEADO do canvas — medir aqui dentro forçava
          //    o navegador a recalcular layout no meio do frame;
          //  • throttle de 0.9s — cada burst cria um canvas do tamanho da
          //    tela com loop próprio, e trampolins em sequência empilhavam
          //    vários ao mesmo tempo.
          if (pl.boost && _vooFaiscaCd <= 0 && _vooRect &&
              window.AngatubaGames && window.AngatubaGames.efeitos) {
            _vooFaiscaCd = 0.9;
            var rC = _vooRect;
            window.AngatubaGames.efeitos.estrelas(
              rC.left + (o.x / _vooW) * rC.width,
              rC.top + ((pl.y - _vooCamY) / _vooH) * rC.height,
              10,
              _vooOpcoesFx()
            );
          }
          if (pl.tipo === 'break') {
            pl.usada = true;  // quebra após impulsionar
            var Sq = _vooSom(); if (Sq && Sq.tocar) Sq.tocar('voo-quebra', null, 0.6);
          }
          break;
        }
      }
    }

    // Animação da coruja: avança o relógio e decide o próximo trecho pela
    // velocidade vertical. Caindo (vy entre 20% e 90% do pulo) → pouso
    // (8→9) chega em pé no contato — espera o bater de asas chegar nos
    // frames 6/7 (asas pra baixo) pra não "piscar" asas abertas antes de
    // pousar; queda longa (≥90%) → volta a bater asa.
    _vooAnimAvancar(dt);
    var _vj = -_vooJump();
    if (_vooAnimSeq === 'voo' && o.vy > 0.2 * _vj && o.vy < 0.9 * _vj && (_vooAnimK >= 2 || o.vy > 0.5 * _vj)) _vooAnimTocar('pouso');
    else if (_vooAnimSeq === 'parado' && o.vy >= 0.9 * _vj) _vooAnimTocar('voo');

    // Direção pra espelhar sprite
    if (o.vx > 2) o.dir = 1; else if (o.vx < -2) o.dir = -1;

    // Câmera sobe com a coruja (nunca desce)
    var alvoCam = o.y - 0.45 * _vooH;
    if (alvoCam < _vooCamY) _vooCamY = alvoCam;

    // Gera acima e descarta plataformas bem abaixo
    _vooGerarAcima();
    // Compacta no lugar em vez de filter(): o filter criava um array novo
    // (e uma closure) a cada frame, só pra alimentar o coletor de lixo.
    var limiteBaixo = _vooCamY + _vooH + 0.3 * _vooH;
    var k = 0;
    for (var fi = 0; fi < _vooPlats.length; fi++) {
      var pf = _vooPlats[fi];
      if (pf.y < limiteBaixo) _vooPlats[k++] = pf;
    }
    _vooPlats.length = k;

    _vooAtualizarScore();
    _vooColetarMoedas(dt);

    // Altitude normalizada (0 solo → 1 espaço), suavizada pra transição
    // de céu não "pinotear" quando a coruja oscila. A fração linear passa
    // pela curva côncava pra esticar as faixas iniciais (ver _vooCurvaAlt).
    var frac = Math.max(0, Math.min(1, _vooMaxClimb / _vooAltMax()));
    var altAlvo = _vooCurvaAlt(frac);
    _vooAlt += (altAlvo - _vooAlt) * Math.min(1, dt * 3);
    _vooHudAltimetro();
    // Chegou no espaço (faixa >= 0.82): foguete subindo, 1x por partida.
    if (!_vooSomEspaco && _vooAlt >= 0.82) {
      _vooSomEspaco = true;
      var Se = _vooSom(); if (Se && Se.tocar) Se.tocar('voo-foguete', null, 0.7);
    }

    // Decoração de fundo (spawn + movimento), depende da altitude atual.
    _vooAtualizarDecor(dt);

    // Rastro: registra a posição em coord. de MUNDO (y absoluto), pra
    // desenhar já compensando a câmera. Limita o comprimento.
    if (_vooTrail.length === _VOO_TRAIL_N) {
      var tp = _vooTrail[_vooTrailI];
      tp.x = o.x; tp.y = o.y;
      _vooTrailI = (_vooTrailI + 1) % _VOO_TRAIL_N;
      if (_vooTrailLen < _VOO_TRAIL_N) _vooTrailLen++;
    }

    // Morte: caiu abaixo da tela
    if (o.y - _vooCamY > _vooH + _vooOwlH()) { _vooFim(); return false; }
    return true;
  }

  function _vooDraw() {
    var ctx = _vooCtx;
    if (!ctx) return;
    var W = _vooW, H = _vooH;

    _vooDesenharCeu(ctx, W, H, _vooAlt);

    // Decoração de fundo (atrás das plataformas e da coruja).
    _vooDesenharDecor(ctx);

    // Coruja por último (sobre tudo).
    var o = _vooOwl;
    _vooDesenharRastro(ctx);
    _vooDesenharPlataformas(ctx, W, H);
    _vooDesenharMoedas(ctx, H);
    _vooDesenharLinhaRec(ctx, W, H);   // por cima das nuvens: a etiqueta não some atrás delas
    _vooDesenharCoruja(ctx, o);
  }

  // ── Moedas: sprite pré-renderizado (arte da moeda-coruja com halo
  //    dourado; sem a arte, disco vetorial) girando no eixo vertical,
  //    mais o brilho "+1" de coleta. ──
  function _vooDesenharMoedas(ctx, H) {
    if (!_vooMoedas.length && !_vooMoedaFx.length) return;
    var r = _vooMoedaR();
    var sp = _vooMoedaSprite(r);
    if (sp) {
      var R = sp.R;
      for (var i = 0; i < _vooMoedas.length; i++) {
        var m = _vooMoedas[i];
        var y = m.y - _vooCamY;
        if (y < -R || y > H + R) continue;
        var esc = 0.3 + 0.7 * Math.abs(Math.cos(_vooTempo * 2.6 + m.fase));
        ctx.drawImage(sp.cv, m.x - R * esc, y - R, 2 * R * esc, 2 * R);
      }
    }
    for (var f = 0; f < _vooMoedaFx.length; f++) {
      var fx = _vooMoedaFx[f];
      var k = fx.t / 0.5;
      var fy = fx.y - _vooCamY;
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = '#ffd740';
      ctx.lineWidth = Math.max(1.5, r * 0.18);
      ctx.beginPath(); ctx.arc(fx.x, fy, r * (1 + 1.4 * k), 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ffe680';
      ctx.font = '800 ' + Math.round(r * 1.1) + 'px Syne, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('+1', fx.x, fy - r * (1.2 + 2 * k));
    }
    ctx.globalAlpha = 1;
  }

  function _vooMoedaSprite(r) {
    if (!(r > 0)) return null;
    var reg = _vooAsset(_VOO_MOEDA_IMG);
    var temImg = !!(reg && reg.ok && reg.img);
    var chave = 'moeda|' + (temImg ? 'I' : 'V') + '|' + Math.round(r * 10);
    var sp = _vooSprites[chave];
    if (sp) return sp;
    var R = r * 1.35;                                  // folga pro halo
    var cv, c;
    try {
      cv = document.createElement('canvas');
      cv.width = cv.height = Math.max(1, Math.round(2 * R * _vooDpr));
      c = cv.getContext('2d');
      if (!c) return null;
    } catch (e) { return null; }
    c.setTransform(_vooDpr, 0, 0, _vooDpr, 0, 0);
    c.translate(R, R);
    c.shadowColor = 'rgba(255,205,70,0.75)';
    c.shadowBlur = r * 0.6;
    var desenhou = false;
    if (temImg) {
      try { c.drawImage(reg.img, -r * 1.12, -r * 1.12, r * 2.24, r * 2.24); desenhou = true; } catch (e) {}
    }
    if (!desenhou) {
      var g = c.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
      g.addColorStop(0, '#fff3b0'); g.addColorStop(0.55, '#ffc928'); g.addColorStop(1, '#d48a00');
      c.fillStyle = g;
      c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
      c.shadowBlur = 0;
      c.strokeStyle = 'rgba(150,90,0,0.7)';
      c.lineWidth = Math.max(1, r * 0.14);
      c.beginPath(); c.arc(0, 0, r * 0.68, 0, Math.PI * 2); c.stroke();
    }
    sp = { cv: cv, R: R };
    _vooSprites[chave] = sp;
    return sp;
  }

  // ── Camada 1: céu (gradiente por altitude) + astro + estrelas + nuvens ──
  // Céus pintados (Jogos/assets/voo/ceu-*.webp, 9:16) por cima do
  // gradiente: dia → pôr do sol → noite → espaço. Cada faixa entra com
  // fade de _VOO_CEU_FADE de altitude antes do seu 'a' e cobre a de
  // baixo; a de baixo deixa de ser desenhada quando a de cima já está
  // 100%. Sem a imagem (falhou/carregando), fica o gradiente de sempre.
  var _VOO_CEU_IMG = [
    { nome: 'ceu-1-dia.webp',        a: 0.00, rotulo: 'Dia',        no: 'no dia',        art: 'O' },
    { nome: 'ceu-2-por-do-sol.webp', a: 0.40, rotulo: 'Pôr do sol', no: 'no pôr do sol', art: 'O' },
    { nome: 'ceu-3-noite.webp',      a: 0.66, rotulo: 'Noite',      no: 'na noite',      art: 'A' },
    { nome: 'ceu-4-espaco.webp',     a: 0.88, rotulo: 'Espaço',     no: 'no espaço',     art: 'O' }
  ];
  // Em que céu está uma altitude (0→1): índice em _VOO_CEU_IMG.
  function _vooCeuIdx(alt) {
    var i = _VOO_CEU_IMG.length - 1;
    while (i > 0 && alt < _VOO_CEU_IMG[i].a) i--;
    return i;
  }
  var _VOO_CEU_FADE = 0.10;
  function _vooDesenharCeuImg(ctx, W, H, alt) {
    var n = _VOO_CEU_IMG.length;
    for (var i = 0; i < n; i++) {
      var c = _VOO_CEU_IMG[i];
      var op = (i === 0) ? 1 : Math.max(0, Math.min(1, (alt - (c.a - _VOO_CEU_FADE)) / _VOO_CEU_FADE));
      if (op <= 0) break;
      var prox = _VOO_CEU_IMG[i + 1];
      if (prox && alt >= prox.a) continue;          // a de cima já cobre tudo
      var reg = _vooAsset(c.nome);
      if (!reg.ok || !reg.w || !reg.h) continue;
      var esc = Math.max(W / reg.w, H / reg.h);     // "cover"
      var dw = reg.w * esc, dh = reg.h * esc;
      ctx.globalAlpha = op;
      ctx.drawImage(reg.img, (W - dw) / 2, (H - dh) / 2, dw, dh);
    }
    ctx.globalAlpha = 1;
  }

  function _vooDesenharCeu(ctx, W, H, alt) {
    // Gradiente do céu reaproveitado: a altitude muda devagar, então não
    // faz sentido montar um gradiente novo (com interpolação de paleta)
    // a cada frame. Refaz só quando a cor realmente mudaria.
    if (!_vooCeuGrad || _vooCeuGradH !== H || Math.abs(alt - _vooCeuGradAlt) > 0.004) {
      var par = _vooCorCeu(alt);
      _vooCeuGrad = ctx.createLinearGradient(0, 0, 0, H);
      _vooCeuGrad.addColorStop(0, _vooRgb(par[0]));
      _vooCeuGrad.addColorStop(1, _vooRgb(par[1]));
      _vooCeuGradAlt = alt;
      _vooCeuGradH = H;
    }
    ctx.fillStyle = _vooCeuGrad;
    ctx.fillRect(0, 0, W, H);
    _vooDesenharCeuImg(ctx, W, H, alt);

    // Sol/lua: um disco que sobe pra fora de cena e esfria de cor
    // conforme ganhamos altitude (some no espaço). Parallax bem lento.
    var astroOp = Math.max(0, 1 - alt * 1.7);
    if (astroOp > 0.02) {
      var ax = W * 0.74;
      var ar = _vooU() * 0.14;
      // Mesma ideia do gradiente do céu: o halo do sol/lua só muda quando
      // a altitude muda de verdade, então guardamos ele entre frames.
      if (!_vooAstroGrad || _vooAstroH !== H || Math.abs(alt - _vooAstroAlt) > 0.004) {
        var ayN = H * (0.16 + alt * 0.9);          // desce na tela = sobe no mundo
        var qCor = alt < 0.35
          ? [255, 236, 180]                        // sol quente (manhã)
          : _vooMix([255, 236, 180], [214, 224, 255], Math.min(1, (alt - 0.35) / 0.4)); // esfria p/ lua
        _vooAstroGrad = ctx.createRadialGradient(ax, ayN, ar * 0.2, ax, ayN, ar * 2.4);
        _vooAstroGrad.addColorStop(0, _vooRgba(qCor, 0.9 * astroOp));
        _vooAstroGrad.addColorStop(0.4, _vooRgba(qCor, 0.35 * astroOp));
        _vooAstroGrad.addColorStop(1, _vooRgba(qCor, 0));
        _vooAstroFill = _vooRgba(qCor, astroOp);
        _vooAstroY = ayN;
        _vooAstroAlt = alt;
        _vooAstroH = H;
      }
      var ay = _vooAstroY;
      ctx.fillStyle = _vooAstroGrad;
      ctx.beginPath(); ctx.arc(ax, ay, ar * 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = _vooAstroFill;
      ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2); ctx.fill();
    }

    // Estrelas: aparecem gradualmente (fade-in a partir de ~alt 0.3) com
    // parallax individual e cintilação suave. Recicladas verticalmente.
    var estOp = Math.max(0, (alt - 0.28) / 0.55);
    if (estOp > 0.02) {
      if (estOp > 1) estOp = 1;
      // Pontinhos com fillRect + paleta pré-montada: com 70 estrelas, o
      // arc()+fill() e a string 'rgba(...)' por estrela por frame somavam
      // ~4 mil alocações por segundo. Nesse tamanho (1–4px) o quadradinho
      // é visualmente idêntico ao círculo.
      for (var s = 0; s < _vooEstrelas.length; s++) {
        var st = _vooEstrelas[s];
        var sy = ((st.y - _vooCamY * st.v) % H + H) % H;   // wrap suave
        var tw = 0.55 + 0.45 * Math.sin(_vooTempo * 2.2 + st.f); // cintila
        var iP = (estOp * tw * 24) | 0;
        if (iP > 23) iP = 23; else if (iP < 0) iP = 0;
        ctx.fillStyle = _VOO_EST_PAL[iP];
        // Lado 1.8·r ≈ mesma área do círculo de raio r, pra estrela não
        // ficar mais "gorda" que no desenho anterior.
        ctx.fillRect(st.x - st.r * 0.9, sy - st.r * 0.9, st.r * 1.8, st.r * 1.8);
      }
    }

    // Nuvens: densas embaixo, somem conforme sobe (opacidade cai com alt).
    var nuvOp = Math.max(0, 1 - alt * 1.5);
    if (nuvOp > 0.02) {
      for (var n = 0; n < _vooNuvens.length; n++) {
        var c = _vooNuvens[n];
        var cy = (c.y - _vooCamY * 0.5);                  // metade da velocidade
        if (cy > H + c.r) { c.y = _vooCamY * 0.5 - c.r - Math.random() * H; c.x = Math.random() * W; }
        ctx.globalAlpha = 0.16 * c.op * nuvOp;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(c.x, cy, c.r, 0, Math.PI * 2);
        ctx.arc(c.x + c.r * 0.7, cy + c.r * 0.15, c.r * 0.72, 0, Math.PI * 2);
        ctx.arc(c.x - c.r * 0.7, cy + c.r * 0.18, c.r * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  // ── Camada 1.5: decoração de fundo (asset se houver; senão vetor) ──
  function _vooDesenharDecor(ctx) {
    for (var i = 0; i < _vooDecor.length; i++) {
      var d = _vooDecor[i];
      var w = d.tam * _vooU();
      var reg = _vooAssets[d.nome];
      // Fade suave na entrada/saída pra não "piscar" na borda.
      var op = 1;
      if (d.idade < 0.6) op = d.idade / 0.6;
      if (d.modo === 'flutua') {
        // buraco negro: aparece, fica, some (janela de 9s).
        var vida = d.idade;
        op = Math.min(1, vida / 0.8) * Math.min(1, Math.max(0, (9 - vida) / 1.2));
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, op)) * (0.55 + 0.45 * d.camada);
      ctx.translate(d.x, d.y);
      if (reg && reg.ok && reg.img) {
        // Proporção real do asset; espelha se estiver indo pra esquerda.
        var q = (d.def && d.def.quadros) || 1;
        var qw = reg.w / q;
        var ratio = (qw > 0 && reg.h > 0) ? reg.h / qw : 1;
        var h = w * ratio;
        if (d.modo === 'cruza' && d.dir < 0) ctx.scale(-1, 1);
        if (d.modo === 'flutua') ctx.rotate(d.giro);
        try {
          if (q > 1) {
            // Sprite animado: quadro pela idade (cada bicho com fase própria).
            var qi = Math.floor((d.idade + (d.fase || 0)) * (d.def.fps || 12)) % (d.def.usar || q);
            ctx.drawImage(reg.img, qi * qw, 0, qw, reg.h, -w / 2, -h / 2, w, h);
          } else {
            ctx.drawImage(reg.img, -w / 2, -h / 2, w, h);
          }
        }
        catch (e) { _vooDecorFallback(ctx, d, w); }
      } else {
        if (d.modo === 'cruza' && d.dir < 0) ctx.scale(-1, 1);
        _vooDecorFallback(ctx, d, w);
      }
      ctx.restore();
    }
  }

  // Fallback vetorial por tipo de decoração (silhuetas reconhecíveis).
  // Centrado em (0,0); o caller já aplicou translate/scale/alpha.
  function _vooDecorFallback(ctx, d, w) {
    var k = d.kind, h = w;
    switch (k) {
      case 'passaro': {
        // "M" de gaivota (duas curvas).
        ctx.strokeStyle = 'rgba(40,50,70,0.75)';
        ctx.lineWidth = Math.max(2, w * 0.06);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-w * 0.5, 0);
        ctx.quadraticCurveTo(-w * 0.25, -w * 0.28, 0, 0);
        ctx.quadraticCurveTo(w * 0.25, -w * 0.28, w * 0.5, 0);
        ctx.stroke();
        break;
      }
      case 'balao': {
        // Balão (círculo) + cestinha.
        var r = w * 0.42;
        var g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.2, 0, 0, r);
        g.addColorStop(0, '#ff8fa3'); g.addColorStop(1, '#e23e5c');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(0, -r * 0.2, r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = Math.max(1, w * 0.02);
        ctx.beginPath(); ctx.moveTo(0, -r * 0.2 + r); ctx.lineTo(0, r * 0.55); ctx.stroke();
        ctx.fillStyle = '#8a5a2b';
        _vooRoundRect(ctx, -r * 0.22, r * 0.55, r * 0.44, r * 0.3, r * 0.08); ctx.fill();
        break;
      }
      case 'aviao': {
        // Fuselagem + asas + cauda (silhueta lateral).
        ctx.fillStyle = 'rgba(214,224,240,0.92)';
        _vooRoundRect(ctx, -w * 0.5, -h * 0.09, w, h * 0.18, h * 0.09); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-w * 0.05, 0); ctx.lineTo(w * 0.12, -h * 0.32);
        ctx.lineTo(w * 0.22, -h * 0.30); ctx.lineTo(w * 0.1, 0); ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-w * 0.42, 0); ctx.lineTo(-w * 0.52, -h * 0.24);
        ctx.lineTo(-w * 0.44, -h * 0.24); ctx.lineTo(-w * 0.34, 0); ctx.closePath();
        ctx.fill();
        break;
      }
      case 'foguete': {
        // Corpo + bico + aletas + chama.
        ctx.fillStyle = '#eef2f8';
        _vooRoundRect(ctx, -w * 0.16, -h * 0.42, w * 0.32, h * 0.7, w * 0.14); ctx.fill();
        ctx.fillStyle = '#ff5a77';
        ctx.beginPath();
        ctx.moveTo(-w * 0.16, -h * 0.32); ctx.lineTo(0, -h * 0.62);
        ctx.lineTo(w * 0.16, -h * 0.32); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ff9d33';
        ctx.beginPath();
        ctx.moveTo(-w * 0.12, h * 0.28); ctx.lineTo(0, h * 0.55);
        ctx.lineTo(w * 0.12, h * 0.28); ctx.closePath(); ctx.fill();
        break;
      }
      case 'ovni': {
        // Cúpula + disco + luzes.
        ctx.fillStyle = 'rgba(120,240,200,0.5)';
        ctx.beginPath(); ctx.ellipse(0, 0, w * 0.5, h * 0.16, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#b8c4d8';
        ctx.beginPath(); ctx.ellipse(0, 0, w * 0.4, h * 0.13, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(180,230,255,0.9)';
        ctx.beginPath(); ctx.arc(0, -h * 0.06, w * 0.18, Math.PI, 0); ctx.fill();
        ctx.fillStyle = '#7CF0C8';
        for (var li = -2; li <= 2; li++) {
          ctx.beginPath(); ctx.arc(li * w * 0.14, h * 0.02, w * 0.03, 0, Math.PI * 2); ctx.fill();
        }
        break;
      }
      case 'buraco': {
        // Disco de acreção: anéis concêntricos + centro preto.
        var R = w * 0.5;
        var g2 = ctx.createRadialGradient(0, 0, R * 0.28, 0, 0, R);
        g2.addColorStop(0, 'rgba(0,0,0,1)');
        g2.addColorStop(0.42, 'rgba(0,0,0,1)');
        g2.addColorStop(0.5, 'rgba(150,90,255,0.85)');
        g2.addColorStop(0.62, 'rgba(90,140,255,0.55)');
        g2.addColorStop(1, 'rgba(90,140,255,0)');
        ctx.fillStyle = g2;
        ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
        break;
      }
      default: {
        ctx.fillStyle = 'rgba(200,200,220,0.4)';
        ctx.beginPath(); ctx.arc(0, 0, w * 0.4, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  // ── Rastro da coruja: bolinhas que somem (mais recente = maior/opaco) ──
  function _vooDesenharRastro(ctx) {
    var m = _vooTrailLen;
    if (m < 2) return;
    var ow = _vooOwlW();
    var base = (_vooTrailI - m + _VOO_TRAIL_N) % _VOO_TRAIL_N;   // ponto mais antigo
    for (var i = 0; i < m; i++) {
      var t = _vooTrail[(base + i) % _VOO_TRAIL_N];
      var f = (i + 1) / m;                     // 0→1 (fim = coruja atual)
      var rr = ow * 0.30 * f;
      ctx.globalAlpha = 0.30 * f * f;
      ctx.fillStyle = '#ff3355';
      ctx.beginPath();
      ctx.arc(t.x, t.y - _vooCamY, rr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ── Plataformas: cada combinação (tipo × faixa × trampolim) vira um
  //    sprite pré-renderizado uma única vez; o loop só faz drawImage.
  //    Antes, cada plataforma refazia sombra + gradiente + shadowBlur a
  //    cada frame — com ~14 plataformas na tela isso era o principal
  //    motivo de o jogo engasgar quanto mais alto a coruja subia. ──
  function _vooDesenharPlataformas(ctx, W, H) {
    for (var i = 0; i < _vooPlats.length; i++) {
      var p = _vooPlats[i];
      if (p.usada) continue;
      var y = p.y - _vooCamY;
      if (y < -H * 0.5 || y > H * 1.5) continue;     // bem fora da tela

      // Faixa FIXA da própria plataforma (definida no nascimento pela
      // altitude dela). Fallback pra faixa da coruja se por acaso faltar
      // (plataformas antigas de antes desta mudança).
      var faixa = p.faixa || _vooFaixaDeY(p.y);
      var sp = _vooPlatSprite(p.tipo, faixa, !!p.boost, p.w);
      if (!sp) continue;
      ctx.drawImage(sp.cv, p.x - sp.padX, y - sp.padTop, sp.w, sp.h);
    }
  }

  // Monta (ou reaproveita) o sprite de uma plataforma. A origem interna
  // do sprite é o canto superior esquerdo da SUPERFÍCIE de colisão, e
  // padX/padTop dizem quanta folga foi reservada em volta pro glow, pra
  // sombra projetada e pra mola do trampolim. Assim a física continua
  // exatamente onde estava — só o desenho mudou de lugar.
  function _vooPlatSprite(tipo, faixa, boost, largura) {
    var w = largura || _vooPlatW(), ph = _vooPlatH();
    if (!(w > 0) || !(ph > 0)) return null;
    var reg = _vooAsset(_vooPlatAssetNome(tipo, faixa));
    var temImg = !!(reg && reg.ok && reg.img);
    var chave = tipo + '|' + faixa + '|' + (boost ? 'B' : '-') + (temImg ? 'I' : 'V') +
                '|' + Math.round(w) + 'x' + Math.round(ph);
    var sp = _vooSprites[chave];
    if (sp) return sp;

    var blur = ph * _vooGlowFaixa(faixa);
    var ratio = (temImg && reg.w > 0 && reg.h > 0) ? (reg.h / reg.w) : 0.4;
    var iw = w * 1.18, ih = iw * ratio;             // arte com leve sangria lateral

    var padX   = blur + w * 0.10 + 2;
    var padTop = Math.max(blur, boost ? ph * 3.5 : 0) + 2;
    var padBot = Math.max(blur + ph * 1.5, temImg ? (ih * 0.9 + blur) : 0) + 2;
    var sw = Math.ceil(w + padX * 2);
    var sh = Math.ceil(padTop + ph + padBot);

    var cv, c;
    try {
      cv = document.createElement('canvas');
      cv.width  = Math.max(1, Math.round(sw * _vooDpr));
      cv.height = Math.max(1, Math.round(sh * _vooDpr));
      c = cv.getContext('2d');
      if (!c) return null;
    } catch (e) { return null; }
    c.setTransform(_vooDpr, 0, 0, _vooDpr, 0, 0);
    c.translate(padX, padTop);

    var desenhou = false;
    if (temImg) {
      // Glow sutil por trás só da atmosfera pra cima (destaca a arte no
      // fundo escuro); no céu claro a imagem vai limpa, como antes.
      c.save();
      if (faixa !== 'ceu') {
        c.shadowColor = 'rgba(120,160,255,0.35)';
        c.shadowBlur = blur;
      }
      try { c.drawImage(reg.img, -(iw - w) / 2, -ih * 0.12, iw, ih); desenhou = true; }
      catch (e) {}
      c.restore();
    }
    if (!desenhou) _vooPlatVetor(c, tipo, w, ph, blur);
    if (boost) _vooDesenharMola(c, w, ph);

    sp = { cv: cv, padX: padX, padTop: padTop, w: sw, h: sh };
    _vooSprites[chave] = sp;
    return sp;
  }

  // Desenho vetorial da plataforma (fallback / faixas sem asset).
  // Coordenadas locais do sprite: (0,0) = canto sup. esq. da superfície.
  function _vooPlatVetor(ctx, tipo, w, ph, blur) {
    var corBase, corTopo, corGlow;
    if (tipo === 'move')       { corBase = '#2b7fd6'; corTopo = '#6fc0ff'; corGlow = 'rgba(73,167,255,0.55)'; }
    else if (tipo === 'break') { corBase = '#c46a24'; corTopo = '#ffb066'; corGlow = 'rgba(240,145,62,0.5)'; }
    else                       { corBase = '#1f9e68'; corTopo = '#54e6a2'; corGlow = 'rgba(47,212,138,0.5)'; }

    // Sombra projetada (deslocada pra baixo/direita).
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    _vooRoundRect(ctx, ph * 0.18, ph * 0.5, w, ph, ph / 2);
    ctx.fill();

    // Glow neon por trás (mais forte nas faixas altas, de fundo escuro).
    ctx.save();
    ctx.shadowColor = corGlow;
    ctx.shadowBlur = blur;
    // Corpo (gradiente vertical: topo claro → base).
    var gP = ctx.createLinearGradient(0, 0, 0, ph);
    gP.addColorStop(0, corTopo);
    gP.addColorStop(1, corBase);
    _vooRoundRect(ctx, 0, 0, w, ph, ph / 2);
    ctx.fillStyle = gP;
    ctx.fill();
    ctx.restore();

    // Faixa de brilho no topo (highlight fininho).
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    _vooRoundRect(ctx, ph * 0.3, ph * 0.16, w - ph * 0.6, ph * 0.24, ph * 0.12);
    ctx.fill();
  }

  // Mola do trampolim (vetorial, neon vermelho), em coordenadas locais.
  function _vooDesenharMola(ctx, w, ph) {
    var bw = w * 0.30;
    var bx = (w - bw) / 2;
    var topY = -ph * 1.6;
    ctx.save();
    ctx.strokeStyle = '#ff3355';
    ctx.lineWidth = Math.max(2, ph * 0.28);
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(255,51,85,0.7)';
    ctx.shadowBlur = ph * 1.4;
    ctx.beginPath();
    ctx.moveTo(bx, 0);
    ctx.lineTo(bx + bw, topY + ph * 1.1);
    ctx.lineTo(bx, topY + ph * 0.55);
    ctx.lineTo(bx + bw, topY);
    ctx.stroke();
    // Plaquinha no topo da mola.
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ff5a77';
    _vooRoundRect(ctx, bx - ph * 0.15, topY - ph * 0.5, bw + ph * 0.3, ph * 0.5, ph * 0.2);
    ctx.fill();
    ctx.restore();
  }

  // ── Coruja: rotação pela velocidade + squash & stretch + espelho ──
  function _vooDesenharCoruja(ctx, o) {
    var ow = _vooOwlW(), oh = _vooOwlH();

    // Inclinação: sobe → nariz p/ cima; cai → mergulha. Mapeia vy.
    var vNorm = Math.max(-1, Math.min(1, o.vy / (Math.abs(_vooJump()) * 1.1)));
    var ang = vNorm * 0.28;                 // rad (~16°)

    // Squash: _vooSquash<0 achata (impacto), tende a 0. Converte em escalas
    // que preservam volume aproximado.
    var sq = _vooSquash;
    var sx = 1 - sq * 0.5;                   // impacto (sq<0) → mais largo
    var sy = 1 + sq * 0.5;                   // impacto (sq<0) → mais baixo

    ctx.save();
    ctx.translate(o.x, (o.y - _vooCamY));
    if (o.dir < 0) ctx.scale(-1, 1);
    ctx.rotate(o.dir < 0 ? -ang : ang);
    ctx.scale(sx, sy);
    if (_vooImgOk && _vooImg) {
      // Skin equipada (Loja da Coruja): normalmente aplica ctx.filter só
      // no draw da coruja, sem mexer no resto da cena. Safari/iOS em
      // muitas versões aceita a atribuição mas não aplica o filtro de
      // verdade (_vooFilterSuportado detecta isso uma vez, no carregar) —
      // nesse caso usa um sprite pré-tingido em canvas offscreen
      // (cacheado por skin+tamanho) em vez de confiar no filter.
      // 'pixelado' (desligar suavizado) funciona nos dois caminhos.
      if (_vooSkinId && !_vooSkinSheet && !_vooFilterSuportado) {
        var _spOwl = _vooOwlSpriteColorido(_vooSkinId, _vooSkinPixelado, ow, oh);
        var suavAntesP = ctx.imageSmoothingEnabled;
        if (_vooSkinPixelado) ctx.imageSmoothingEnabled = false;
        try {
          var _rOwl = _vooImgRect(oh);
          if (_spOwl) ctx.drawImage(_spOwl.cv, _rOwl.x, _rOwl.y, _rOwl.w, _rOwl.h);
          else ctx.drawImage(_vooImg, _rOwl.x, _rOwl.y, _rOwl.w, _rOwl.h);
        } catch (e) { _vooDrawFallback(ctx, ow); }
        if (_vooSkinPixelado) ctx.imageSmoothingEnabled = suavAntesP;
      } else {
        var filtroAntes = ctx.filter, suavAntes = ctx.imageSmoothingEnabled;
        if (_vooSkinFiltro) {
          ctx.filter = _vooSkinAnimado
            ? _vooSkinFiltro.replace('hue-rotate(0deg)', 'hue-rotate(' + Math.round((_vooTempo * 160) % 360) + 'deg)')
            : _vooSkinFiltro;
        }
        if (_vooSkinPixelado) ctx.imageSmoothingEnabled = false;
        try { _vooDrawOwl(ctx, ow, oh); }
        catch (e) { _vooDrawFallback(ctx, ow); }
        if (_vooSkinFiltro) ctx.filter = filtroAntes;
        if (_vooSkinPixelado) ctx.imageSmoothingEnabled = suavAntes;
      }
    } else {
      _vooDrawFallback(ctx, ow);
    }
    ctx.restore();
  }

  function _vooDrawFallback(ctx, ow) {
    ctx.fillStyle = '#8aa0c6';
    ctx.beginPath();
    ctx.arc(0, 0, ow / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffcc44';
    ctx.beginPath(); ctx.arc(-ow * 0.15, -ow * 0.1, ow * 0.09, 0, Math.PI * 2);
    ctx.arc(ow * 0.15, -ow * 0.1, ow * 0.09, 0, Math.PI * 2); ctx.fill();
  }

  function _vooRoundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function _vooLoop(ts) {
    if (_vooEstado !== 'jogando') return;
    if (!_vooLast) _vooLast = ts;
    var dt = (ts - _vooLast) / 1000;
    _vooLast = ts;
    if (dt > 1 / 30) dt = 1 / 30;                    // clamp anti-tunneling
    _vooTempoJogado += dt;
    var vivo = _vooStep(dt);
    if (!vivo) return;
    _vooDraw();
    _vooRAF = requestAnimationFrame(_vooLoop);
  }

  /* ── Controles ─────────────────────────────────────────────── */
  function _vooPX(e) {
    var rect = _vooCanvas.getBoundingClientRect();
    var cx = (e.touches && e.touches[0]) ? e.touches[0].clientX : e.clientX;
    return cx - rect.left;
  }
  function _vooPointerDown(e) {
    if (_vooEstado !== 'jogando') return;
    _vooDragging = true; _vooLastPX = _vooPX(e);
    if (e.cancelable) e.preventDefault();
  }
  function _vooPointerMove(e) {
    if (!_vooDragging || _vooEstado !== 'jogando') return;
    var px = _vooPX(e);
    var dx = px - _vooLastPX;
    _vooLastPX = px;
    _vooOwl.x += dx * 1.5;                            // sensibilidade do arraste
    _vooOwl.vx = dx;                                  // p/ decidir espelhamento
    if (e.cancelable) e.preventDefault();
  }
  function _vooPointerUp() { _vooDragging = false; if (_vooOwl) _vooOwl.vx = 0; }   // mouseup é no window: antes da 1ª partida _vooOwl ainda é null
  function _vooKey(down, e) {
    // Os listeners de keydown/keyup ficam presos em window pra sempre (ver
    // _vooLigarControles): sem essa guarda, as setas continuam mexendo em
    // _vooKeyDir (e no dir da coruja) mesmo com o jogo fechado ou fora da
    // tela do Voo — mesma correção do A2.1 na Corrida.
    if (_vooEstado !== 'jogando' || _vooPausado) return;
    if (e.key === 'ArrowLeft')  { _vooKeyDir = down ? -1 : 0; _vooOwl.dir = -1; }
    else if (e.key === 'ArrowRight') { _vooKeyDir = down ? 1 : 0; _vooOwl.dir = 1; }
  }
  function _vooLigarControles() {
    if (_vooListenersOn || !_vooCanvas) return;
    _vooCanvas.addEventListener('touchstart', _vooPointerDown, { passive: false });
    _vooCanvas.addEventListener('touchmove',  _vooPointerMove, { passive: false });
    _vooCanvas.addEventListener('touchend',   _vooPointerUp);
    _vooCanvas.addEventListener('touchcancel',_vooPointerUp);
    _vooCanvas.addEventListener('mousedown',  _vooPointerDown);
    window.addEventListener('mousemove',      _vooPointerMove);
    window.addEventListener('mouseup',        _vooPointerUp);
    _vooCanvas.__voKD = function (e) { _vooKey(true, e); };
    _vooCanvas.__voKU = function (e) { _vooKey(false, e); };
    window.addEventListener('keydown', _vooCanvas.__voKD);
    window.addEventListener('keyup',   _vooCanvas.__voKU);
    _vooListenersOn = true;
  }

  /* ── Ciclo de vida integrado ao hub ────────────────────────── */
  function _vooPreparar() {
    _vooCanvas = document.getElementById('vo-canvas');
    if (!_vooCanvas) return;
    _vooCtx = _vooCanvas.getContext('2d');
    _vooCarregarImg();
    _vooCarregarSpritesFx();
    _vooAtualizarSkin();
    _vooLigarControles();
    if (!_vooResizeOn) {
      window.addEventListener('resize', function () {
        if (window._gamesHubAberto && window._gamesHubAberto()) { _vooDimensionar(); if (_vooEstado !== 'jogando') _vooDrawIdle(); }
      });
      _vooResizeOn = true;
    }
    _vooEstado = 'inicio';
    _vooRegistrarMenu();
    var Sp = _vooSom(); if (Sp && Sp.precarregar) Sp.precarregar(_VOO_SONS);
    _vooMenuPartida(false);
    // Recorde na tela inicial: "Seu recorde: 1.240 m, no pôr do sol".
    var rec = _vooRec(), ir = document.getElementById('vo-ini-rec');
    if (ir) {
      ir.style.display = rec > 0 ? '' : 'none';
      if (rec > 0) ir.innerHTML = 'Seu recorde: <b>' + _vooNum(rec) + ' m</b>, ' + _VOO_CEU_IMG[_vooCeuIdx(_vooAltDeMetros(rec))].no;
    }
    // A linha do recorde é escrita no canvas em Nunito: garante a fonte.
    if (document.fonts && document.fonts.load) document.fonts.load('900 20px Nunito').catch(function () {});
    _vooMostrarOverlay('inicio');
    _vooDimensionar();
    _vooDrawIdle();
    // Blindagem de timing: em tela cheia o layout pode ainda nao ter
    // assentado quando medimos acima (arena 0px = tela preta). Remede no
    // proximo frame, quando o CSS de tela cheia ja aplicou a altura real.
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(function () {
        _vooDimensionar();
        if (_vooEstado !== 'jogando') _vooDrawIdle();
      });
    }
  }

  // Desenha um quadro parado (céu de amanhecer) atrás do overlay.
  function _vooDrawIdle() {
    if (!_vooCtx) return;
    _vooDimensionar();
    var ctx = _vooCtx, W = _vooW, H = _vooH;
    var par = _vooCorCeu(0);
    var grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, _vooRgb(par[0]));
    grad.addColorStop(1, _vooRgb(par[1]));
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    // Sol quente da manhã, canto superior.
    var ax = W * 0.74, ay = H * 0.2, ar = _vooU() * 0.14, q = [255, 236, 180];
    var gA = ctx.createRadialGradient(ax, ay, ar * 0.2, ax, ay, ar * 2.4);
    gA.addColorStop(0, _vooRgba(q, 0.9)); gA.addColorStop(0.4, _vooRgba(q, 0.35)); gA.addColorStop(1, _vooRgba(q, 0));
    ctx.fillStyle = gA; ctx.beginPath(); ctx.arc(ax, ay, ar * 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = _vooRgba(q, 1); ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2); ctx.fill();
  }

  function _vooComecar() {
    _vooCanvas = document.getElementById('vo-canvas');
    if (!_vooCanvas) return;
    if (!_vooCtx) _vooCtx = _vooCanvas.getContext('2d');
    _vooLigarControles();
    _vooAtualizarSkin();
    _vooMostrarOverlay(null);
    _vooReset();
    _vooEstado = 'jogando';
    _vooLast = 0;
    _vooTempoJogado = 0;
    _vooMenuPartida(true);
    var Sd = _vooSom(); if (Sd && Sd.tocar) Sd.tocar('decolar', null, 0.7);
    _vooMusicaTocar();
    if (_vooRAF) cancelAnimationFrame(_vooRAF);
    _vooRAF = requestAnimationFrame(_vooLoop);
  }

  function _vooParar() {
    if (_vooRAF) { cancelAnimationFrame(_vooRAF); _vooRAF = 0; }
    // Saiu no meio do voo: as moedas já pegas não se perdem.
    if (_vooEstado === 'jogando') { _vooCreditarMoedas(); _vooEstado = 'inicio'; }
    _vooMusicaParar();
    _vooDragging = false; _vooKeyDir = 0;
    _vooMenuPartida(false);
  }

  /* ── Menu unificado (hub.js → AngatubaGames.menu) ──────────────
     ⏸ no canto durante o voo: para o loop e solta dedo/teclas; ao
     continuar o relógio recomeça do zero (sem "pulo" de dt). */
  function _vooMenu() {
    var G = window.AngatubaGames;
    return (G && G.menu) || null;
  }
  function _vooMenuPartida(ativa) {
    _vooPausado = false;
    var M = _vooMenu();
    if (M) M.partida('jogo-voo', ativa);
  }
  function _vooRegistrarMenu() {
    var M = _vooMenu();
    if (!M) return;
    M.registrar('jogo-voo', {
      pausar: function () {
        _vooPausado = true;
        if (_vooRAF) { cancelAnimationFrame(_vooRAF); _vooRAF = 0; }
        _vooDragging = false; _vooKeyDir = 0;
        if (_vooMusica) _vooMusica.volume(0.08); // música baixinha no menu de pausa
      },
      continuar: function () {
        if (!_vooPausado) return;
        _vooPausado = false;
        if (_vooMusica) _vooMusica.volume(0.32);
        if (_vooEstado === 'jogando' && !_vooRAF) {
          _vooLast = 0;
          _vooRAF = requestAnimationFrame(_vooLoop);
        }
      }
    });
  }

  function _vooFim() {
    if (_vooRAF) { cancelAnimationFrame(_vooRAF); _vooRAF = 0; }
    _vooEstado = 'fim';
    _vooMenuPartida(false);
    var score = _vooScore;
    var rec = _vooRec();
    var recorde = score > rec;
    if (recorde) _vooRecSet(score);

    // Som de fim: assobio da queda, depois vitória/recorde (com a voz
    // "Novo recorde!") ou o "wah-wah" de fim de jogo.
    _vooMusicaParar();
    var Sf = _vooSom();
    if (Sf) {
      if (Sf.tocar) Sf.tocar('voo-queda', null, 0.6);
      setTimeout(function () {
        if (recorde && Sf.tocar && Sf.tocar('recorde', null, 0.8)) setTimeout(function () { Sf.voz('recorde'); }, 900);
        else Sf.fim(recorde);
      }, 650);
    }

    // Rank (silencioso se deslogado; o Firestore aplica recorde/teto)
    if (window.AngatubaGames) window.AngatubaGames.rankSubmeter('voo', score);

    // Moedas da Loja da Coruja: as que a coruja pegou no caminho, sem
    // teto por partida + stats locais (partidas/segundos/recorde), já no
    // formato que o perfil vai usar.
    var moedasGanhas = 0;
    if (window.AngatubaGames) {
      moedasGanhas = _vooCreditarMoedas();
      if (typeof window.AngatubaGames.statsRegistrarPartida === 'function') {
        window.AngatubaGames.statsRegistrarPartida('voo', { segundos: _vooTempoJogado, score: score });
      }
    }

    // Tela de fim: a torre dos 4 céus (coruja na altura que chegou e a
    // linha do recorde), a altura grande e a próxima meta.
    var alt = _vooAltDeMetros(score), ci = _vooCeuIdx(alt);
    var fimEl = document.getElementById('vo-fim');
    var owlEl = document.getElementById('vo-fim-owl');
    var titEl = document.getElementById('vo-fim-titulo');
    var numEl = document.getElementById('vo-fim-pontos');
    var msgEl = document.getElementById('vo-fim-msg');
    var stEl  = document.getElementById('vo-fim-moedas');
    var recEl = document.getElementById('vo-torre-rec');
    if (fimEl) fimEl.classList.toggle('vo-recorde', recorde);
    if (owlEl) {
      owlEl.src = _vooSkinPreview || (recorde ? '/webp/owl-celebrate-flying.webp' : '/webp/owl-flying.webp');
      owlEl.style.display = '';
      owlEl.style.bottom = (Math.min(0.95, Math.max(0.05, alt)) * 100).toFixed(2) + '%';
    }
    if (recEl) {
      recEl.style.display = (!recorde && rec > 0) ? '' : 'none';
      recEl.style.bottom = (_vooAltDeMetros(rec) * 100).toFixed(2) + '%';
    }
    if (titEl) titEl.textContent = recorde ? 'Novo recorde!' : ['Ainda de dia', 'Chegou ao pôr do sol', 'Chegou à noite', 'Chegou ao espaço'][ci];
    if (numEl) numEl.innerHTML = _vooNum(score) + '<small>m</small>';
    if (msgEl) {
      var linhas = [];
      if (recorde) linhas.push(rec > 0 ? '<b>+' + _vooNum(score - rec) + ' m</b> acima do recorde' : 'Seu primeiro recorde');
      else if (rec > 0) linhas.push('Faltaram <b>' + _vooNum(rec - score) + ' m</b> pro recorde');
      var prox = _VOO_CEU_IMG[ci + 1];
      if (prox) linhas.push(prox.art + ' ' + prox.rotulo.toLowerCase() + ' começa em <b>' + _vooNum(_vooMetrosDeAlt(prox.a)) + ' m</b>');
      msgEl.innerHTML = linhas.join('<br>');
    }
    if (stEl) {
      var mm = Math.floor(_vooTempoJogado / 60), ss = Math.floor(_vooTempoJogado % 60);
      stEl.innerHTML = (moedasGanhas > 0 ? '<span class="vo-st-moedas"><b>+' + moedasGanhas + '</b>' + (moedasGanhas === 1 ? 'moeda' : 'moedas') + '</span>' : '') +
        '<span><b>' + _vooPulos + '</b>' + (_vooPulos === 1 ? 'pulo' : 'pulos') + '</span>' +
        '<span><b>' + mm + ':' + (ss < 10 ? '0' : '') + ss + '</b>de voo</span>';
    }
    _vooMostrarOverlay('fim');

    // Confete sobre a tela de fim quando bateu recorde.
    if (recorde && window.AngatubaGames && window.AngatubaGames.efeitos) {
      window.AngatubaGames.efeitos.confete('vo-fim', 90, _vooOpcoesFx());
    }

    if (window.AngatubaGames) window.AngatubaGames.rankFimDeJogo('voo', 'vo-rank-slot', score);
  }

  // Mostra o overlay pedido ('inicio' | 'fim' | null pra esconder ambos).
  function _vooMostrarOverlay(qual) {
    var ini = document.getElementById('vo-inicio');
    var fim = document.getElementById('vo-fim');
    if (ini) ini.style.display = (qual === 'inicio') ? '' : 'none';
    if (fim) fim.style.display = (qual === 'fim') ? '' : 'none';
    var ar = document.getElementById('vo-arena');
    if (ar) ar.classList.toggle('vo-jogando', !qual);   // o HUD só aparece voando
  }

  window._vooComecar = _vooComecar;

  // API pública consumida pelo loader do app (_jogoLoader).
  window.VooGame = {
    preparar: _vooPreparar,
    comecar:  _vooComecar,
    parar:    _vooParar
  };
  // Mantém o binding usado pelo onclick inline no HTML.
  window._vooComecar = _vooComecar;
})();