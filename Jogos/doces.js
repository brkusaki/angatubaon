/* ═══════════════════════════════════════════════════════════════
   DOCES DA CORUJA (match-3 estilo Candy Crush) — módulo de jogo
   (lazy-loaded). Carregado sob demanda por /Jogos/ quando o usuário
   abre o jogo. Comunica-se com o app APENAS via window.AngatubaGames
   (a ponte). Expõe window.DocesGame = { preparar, comecar, parar }.

   Mecânica: grade 8×8 de doces coloridos. Troca duas peças
   adjacentes (toque em duas, ou arraste/swipe) — se formar uma
   combinação de 3+ na horizontal/vertical, remove, cai e repõe em
   cascata; senão a troca desfaz sozinha (sem custar movimento).
   Cada fase tem um limite de movimentos e um objetivo (pontos,
   combinações de uma cor-alvo, ou derreter blocos de gelo), gerado
   por fórmula a partir do número da fase. O ranking usa a MAIOR
   FASE CONCLUÍDA (inteiro), guardada localmente em
   'angatuba_doces_fase' e reconciliada no Firestore via
   AngatubaGames.rankSubmeter/rankFimDeJogo.

   RENDER: tabuleiro desenhado num único <canvas> (não uma div por
   célula), com loop de animação via requestAnimationFrame — permite
   troca deslizando, queda com "bounce" ao pousar, explosão com
   partícula e gelo com opacidade variável, mais perto do Candy Crush
   do que CSS/DOM dava. A LÓGICA do jogo (tabuleiro, combinações,
   gravidade, objetivo, fases, ranking) é a mesma de antes — só a
   forma de desenhar e captar toque mudou.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  function _som() {
    return (window.AngatubaGames && window.AngatubaGames.som) || null;
  }
  // Atalho pra fachada de efeitos da ponte (no-op se não carregou ainda).
  function _efeitos() {
    return (window.AngatubaGames && window.AngatubaGames.efeitos) || null;
  }

  // Sprites do burst de match (mesmo pool usado no Blocos) — carregados
  // uma vez em _dcPrepararTela e cacheados aqui. Enquanto não carregam
  // (ou se falharem), o burst cai sozinho pro círculo colorido padrão
  // do efeitos.js (retrocompatível — ver opcoes.sprites em efeitos.estrelas).
  var _DC_SPRITES_MATCH_URLS = [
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
  var _dcSpritesMatch = null;
  function _dcCarregarSpritesMatch() {
    var fx = _efeitos();
    if (!fx || !fx.carregarSprites || _dcSpritesMatch) return;
    fx.carregarSprites(_DC_SPRITES_MATCH_URLS).then(function (imgs) {
      _dcSpritesMatch = imgs;
    }).catch(function () {}); // silencioso — sem sprites, o burst usa o fallback
  }

  var _DC_TAM = 8; // grade 8×8
  var _dcCores = ['#ef4444', '#a855f7', '#4ade80', '#fbbf24', '#38bdf8'];
  // Texturas opcionais (mesma ordem de _dcCores); se a imagem não
  // carregar, a cor sólida acima já é usada como fundo do doce.
  // -v2: arte nova em 192 px (as antigas tinham 96). Nome novo de
  // propósito: /Jogos/assets/ é cache-first no CACHE_JOGOS, que nunca é
  // apagado — com o mesmo nome, quem já jogou veria a arte antiga.
  var _dcTexturas = [
    '/Jogos/assets/doces/doce-vermelho-v2.webp',
    '/Jogos/assets/doces/doce-roxo-v2.webp',
    '/Jogos/assets/doces/doce-verde-v2.webp',
    '/Jogos/assets/doces/doce-amarelo-v2.webp',
    '/Jogos/assets/doces/doce-azul-v2.webp'
  ];
  var _DC_TEX_GELO = '/Jogos/assets/doces/gelo-v2.webp';
  var _DC_TEX_BOMBA = '/Jogos/assets/doces/bomba-v2.webp';   // trufa com granulado (bomba de cor)
  var _dcCoresNome = ['🔴 vermelho', '🟣 roxo', '🟢 verde', '🟡 amarelo', '🔵 azul'];

  // Skin (paleta dos doces) — loja dentro do jogo (hub.js). Tema com
  // 'paleta' (5 cores) troca _dcCores/_dcCoresNome e desenha cada doce
  // como um sprite gerado em canvas (1x por tema, cache) no lugar das
  // imagens de cor fixa — cada cor com um FORMATO próprio (bala, losango,
  // quadrado, estrela, hexágono) pra seguir fácil de distinguir.
  var _DC_CORES_CLASSICAS = _dcCores.slice(), _DC_NOMES_CLASSICOS = _dcCoresNome.slice();
  var _dcSkinSprites = null;
  function _dcAplicarSkin() {
    var G = window.AngatubaGames, it = null;
    try { it = (G && typeof G.skinEquipada === 'function') ? G.skinEquipada('dc_tema') : null; } catch (e) {}
    var n = _DC_CORES_CLASSICAS.length;
    var pal = (it && it.paleta && it.paleta.length >= n) ? it.paleta.slice(0, n) : null;
    var tex = (it && it.texturas && it.texturas.length >= n) ? it.texturas.slice(0, n) : null;
    if (tex) {
      // Tema com arte (frutas, joias): imagens no lugar das do clássico.
      // A paleta segue valendo pra cor de reserva e pros nomes do objetivo.
      _dcCores = pal || _DC_CORES_CLASSICAS.slice();
      _dcCoresNome = (it.nomes && it.nomes.length >= n) ? it.nomes.slice(0, n) : _DC_NOMES_CLASSICOS.slice();
      _dcSkinSprites = tex.map(function (src) {
        var im = new Image(); im.decoding = 'async'; im.src = src; return im;
      });
    } else if (!pal) {
      _dcCores = _DC_CORES_CLASSICAS.slice(); _dcCoresNome = _DC_NOMES_CLASSICOS.slice(); _dcSkinSprites = null;
    } else {
      _dcCores = pal;
      _dcCoresNome = (it.nomes && it.nomes.length >= n) ? it.nomes.slice(0, n) : _DC_NOMES_CLASSICOS.slice();
      _dcSkinSprites = pal.map(function (cor, i) { return _dcSpriteDoce(cor, i); });
    }
    if (_dcObjetivo) _dcObjetivoNoHud();
  }
  function _dcSpriteDoce(cor, forma) {
    var T = 128, cv, c;
    try { cv = document.createElement('canvas'); cv.width = T; cv.height = T; c = cv.getContext('2d'); } catch (e) { return null; }
    if (!c) return null;
    var n = parseInt(String(cor).slice(1), 16), rr = n >> 16 & 255, gg = n >> 8 & 255, bb = n & 255;
    var claro = 'rgb(' + Math.round(rr + (255 - rr) * 0.6) + ',' + Math.round(gg + (255 - gg) * 0.6) + ',' + Math.round(bb + (255 - bb) * 0.6) + ')';
    var escuro = 'rgb(' + Math.round(rr * 0.6) + ',' + Math.round(gg * 0.6) + ',' + Math.round(bb * 0.6) + ')';
    var m = T / 2, R = T * 0.42, k, ang, raio;
    c.beginPath();
    switch (forma % 5) {
      case 0: c.arc(m, m, R, 0, Math.PI * 2); break;                       // bala redonda
      case 1: c.moveTo(m, m - R * 1.05); c.lineTo(m + R * 0.9, m);         // losango
              c.lineTo(m, m + R * 1.05); c.lineTo(m - R * 0.9, m); c.closePath(); break;
      case 2: var q = R * 0.86, cr = R * 0.36;                             // quadrado arredondado
              c.moveTo(m - q + cr, m - q); c.arcTo(m + q, m - q, m + q, m + q, cr);
              c.arcTo(m + q, m + q, m - q, m + q, cr); c.arcTo(m - q, m + q, m - q, m - q, cr);
              c.arcTo(m - q, m - q, m + q, m - q, cr); c.closePath(); break;
      case 3: for (k = 0; k < 10; k++) {                                   // estrela
                ang = -Math.PI / 2 + k * Math.PI / 5; raio = (k % 2) ? R * 0.52 : R * 1.04;
                if (k) c.lineTo(m + Math.cos(ang) * raio, m + Math.sin(ang) * raio);
                else c.moveTo(m + Math.cos(ang) * raio, m + Math.sin(ang) * raio);
              } c.closePath(); break;
      default: for (k = 0; k < 6; k++) {                                   // hexágono
                ang = Math.PI / 6 + k * Math.PI / 3;
                if (k) c.lineTo(m + Math.cos(ang) * R, m + Math.sin(ang) * R);
                else c.moveTo(m + Math.cos(ang) * R, m + Math.sin(ang) * R);
              } c.closePath();
    }
    var g = c.createRadialGradient(m - R * 0.35, m - R * 0.4, R * 0.08, m, m, R * 1.15);
    g.addColorStop(0, claro); g.addColorStop(0.45, cor); g.addColorStop(1, escuro);
    c.fillStyle = g; c.fill();
    c.lineWidth = T * 0.035; c.strokeStyle = escuro; c.stroke();
    c.beginPath();
    c.ellipse(m - R * 0.3, m - R * 0.42, R * 0.3, R * 0.15, -0.5, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.fill();
    return cv;
  }
  window.addEventListener('angatuba:equipado', function (e) {
    if (e && e.detail && e.detail.slot === 'dc_tema') _dcAplicarSkin();
  });

  // Formatos de tabuleiro por fase — no Candy Crush de verdade cada fase
  // tem um layout diferente, não é sempre uma grade 8×8 cheia. Fase 1-2
  // ficam cheias (tutorial); da 3 em diante alterna entre os formatos
  // abaixo. Cada função recebe (r,c) 0..7 e diz se a célula é jogável
  // (célula fora do formato vira um "buraco": nunca tem doce/gelo).
  var _dcFormatosTabuleiro = [
    function cheio() { return true; },
    function diamante(r, c) { return Math.abs(r - 3.5) + Math.abs(c - 3.5) <= 5.5; },
    function cruz(r, c) { return (r >= 2 && r <= 5) || (c >= 2 && c <= 5); },
    function anel(r, c) { return !(r >= 3 && r <= 4 && c >= 3 && c <= 4); },
    function cantos(r, c) { return (r + c) >= 2 && (r + c) <= 12; }
  ];
  // Temas de fundo por fase (arena atrás do tabuleiro) — cicla junto
  // com os formatos pra cada fase parecer mais um "cenário" diferente,
  // igual ao Candy Crush (lá muda árvore/bolo/fábrica; aqui muda cor).
  var _dcTemasFundo = [
    { base1: '#3a1a2e', base2: '#1c0f1c', destaque: 'rgba(251,113,133,0.18)' }, // rosa-doce
    { base1: '#0f2e26', base2: '#0a1a16', destaque: 'rgba(74,222,128,0.16)' },  // menta
    { base1: '#2a1240', base2: '#160a24', destaque: 'rgba(168,85,247,0.18)' }, // uva
    { base1: '#3a2410', base2: '#1e1207', destaque: 'rgba(251,191,36,0.18)' }, // laranja
    { base1: '#0d2438', base2: '#071420', destaque: 'rgba(56,189,248,0.18)' }, // céu/gelo
    { base1: '#2b1810', base2: '#160c08', destaque: 'rgba(217,119,6,0.16)' }   // chocolate
  ];

  // Doces especiais (criados ao combinar 4+, ativados ao serem
  // combinados/trocados de novo) — igual ao Candy Crush: listrado limpa
  // linha/coluna, embrulhado explode uma área 3×3, bomba de cor limpa
  // toda uma cor do tabuleiro quando trocada com um doce normal.
  var _DC_TIPO_NORMAL = 0, _DC_TIPO_LISTRA_H = 1, _DC_TIPO_LISTRA_V = 2,
      _DC_TIPO_EMBRULHADO = 3, _DC_TIPO_BOMBA = 4;

  // ── Estado do jogo (igual a antes) ─────────────────────────
  var _dcCor = [];                // 64 posições: 1..5 = cor do doce
  var _dcGelo = [];               // 64 posições: 0 = normal, 1-2 = hits restantes
  var _dcTipo = [];               // 64 posições: 0 = normal, 1-4 = doce especial (ver _DC_TIPO_*)
  var _dcFormato = null;          // 64 posições: 1 = jogável, 0 = buraco (sem doce)
  var _dcFaseAtual = 1;
  var _dcObjetivo = null;         // { tipo:'pontos'|'cor'|'obstaculo', meta, corAlvo }
  var _dcMovimentosRestantes = 0;
  var _dcPontosFase = 0;
  var _dcMatchesCorFase = 0;
  var _dcObstaculosQuebrados = 0;
  var _dcRng = null;
  var _dcRodando = false;
  var _dcAnimando = false;
  var _dcUltimoResultado = null;  // 'venceu' | 'perdeu'
  var _dcSelecionado = null;      // { r, c } escolhida por toque
  var _dcArraste = null;
  var _dcInicioFaseMs = 0;        // Date.now() no início da fase (segundos reais — P1-2)
  // Sobe a cada fase iniciada. Os setTimeout da troca/cascata guardam o valor
  // e desistem se ele mudou: sem isso, sair no meio de uma cascata e começar
  // de novo deixava os timers antigos apagando doces do tabuleiro NOVO.
  var _dcGeracao = 0;

  // ── Estado só do RENDER em canvas ──────────────────────────
  var _dcCanvas = null, _dcCtx = null;
  var _dcTelaAberta = false;      // liga/desliga o loop de desenho
  var _dcImgs = {};               // corIdx(0..4) -> Image carregada; 'gelo' -> Image
  var _dcImgsPedidas = false;
  var _DC_PAD = 6, _DC_GAP = 3;   // mesmos valores que eram do CSS (.dc-grid)
  var _dcQuedaAnim = {};          // idx -> { t0, filas }
  var _dcPopAnim = {};            // idx -> { t0 }
  var _dcPousoAnim = {};          // idx -> { t0 } (squash ao pousar da queda)
  var _dcShakeAnim = {};          // idx -> { t0 } (troca inválida)
  var _dcTrocaAnim = null;        // { i1, i2, t0, duracao, reversa }
  var _DC_DUR_POP = 200, _DC_DUR_QUEDA = 220, _DC_DUR_POUSO = 150,
      _DC_DUR_SHAKE = 300, _DC_DUR_TROCA = 130, _DC_DUR_COMBO = 900;
  var _dcCorBorda = 'rgba(255,255,255,0.08)'; // fallback; lido de --border ao preparar a tela
  var _dcComboMsg = null;         // { texto, cor, t0, duracao } — aviso tipo "Delicioso!"

  // ── Visual v3 (nov/2026): tudo desenhado no mesmo canvas ────
  var _dcDpr = 1;                 // DPR em uso (teto 2 — acima disso custa caro e não se vê)
  var _dcAgora = 0;               // performance.now() do quadro atual (pros doces especiais animarem)
  var _dcFundoCache = null;       // { cv, w, h, dpr, v } painel + casas pré-desenhados
  var _dcFundoVersao = 0;         // sobe quando o formato do tabuleiro muda
  var _dcGlow = null;             // sprite de brilho (gradiente radial) reaproveitado
  var _dcParticulas = [];         // estilhaços do doce estourado { x, y, vx, vy, r, cor, t0, dur }
  var _dcPopups = [];             // "+30" subindo { x, y, texto, cor, t0 }
  var _dcFx = [];                 // efeitos dos especiais { tipo:'h'|'v'|'onda'|'raios'|'flash', ... }
  var _dcTremor = null;           // { t0, forca } tabuleiro treme em estouro grande
  var _dcBrilho = null, _dcProxBrilho = 0;   // reflexo que passeia pelos doces parados
  var _dcDica = null;             // { i1, i2, t0 } jogada sugerida depois de um tempo parado
  var _dcUltimaAcaoMs = 0;
  var _dcVitoriaT0 = 0;           // onda de comemoração antes da tela de fim
  var _DC_DUR_PART = 520, _DC_DUR_POPUP = 850, _DC_MS_DICA = 5000;
  function _dcMovReduzido() {
    var E = window.AngatubaGames && window.AngatubaGames.efeitos;
    if (E && E.leves) return E.leves();
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function _dcAplicarLeve() { var t = document.getElementById('jogo-doces'); if (t) t.classList.toggle('fx-leve', _dcMovReduzido()); }
  function _dcAcao() { _dcUltimaAcaoMs = performance.now(); _dcDica = null; }

  // ── localStorage: maior fase JÁ CONCLUÍDA ──────────────────
  function _dcRecordeGet() {
    try { return Math.max(0, Math.round(Number(localStorage.getItem('angatuba_doces_fase')) || 0)); }
    catch (e) { return 0; }
  }
  function _dcRecordeSet(v) {
    try { localStorage.setItem('angatuba_doces_fase', String(v)); } catch (e) {}
  }

  // ── PRNG determinístico (mulberry32) — mesma fase = mesmo
  // tabuleiro inicial, mesmo depois de um "retry". ────────────
  function _dcMulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function _dcNovaCor() { return 1 + Math.floor(_dcRng() * _dcCores.length); }

  // ── Configuração de fase por fórmula: alterna objetivo,
  // reduz movimentos e introduz gelo a partir da fase 4. ─────
  function _dcConfigFase(fase) {
    var haGelo = fase >= 4;
    var tipos = haGelo ? ['pontos', 'cor', 'obstaculo'] : ['pontos', 'cor'];
    var tipo = tipos[(fase - 1) % tipos.length];
    var movimentos = Math.max(12, 28 - Math.floor((fase - 1) / 2));
    var qtdGelo = haGelo ? Math.min(8, 2 + Math.floor((fase - 4) / 2)) : 0;
    var meta, corAlvo = null;
    if (tipo === 'pontos') meta = 400 + (fase - 1) * 180;
    else if (tipo === 'cor') { meta = 6 + Math.floor((fase - 1) / 3); corAlvo = ((fase - 1) % _dcCores.length) + 1; }
    else meta = Math.max(1, qtdGelo);
    return { tipo: tipo, meta: meta, movimentos: movimentos, corAlvo: corAlvo, qtdGelo: qtdGelo };
  }

  function _dcObjetivoTexto() {
    if (!_dcObjetivo) return '—';
    if (_dcObjetivo.tipo === 'pontos') return 'Alcance ' + _dcObjetivo.meta + ' pontos';
    if (_dcObjetivo.tipo === 'cor') return 'Faça ' + _dcObjetivo.meta + ' combinações ' + _dcCoresNome[_dcObjetivo.corAlvo - 1];
    return 'Derreta ' + _dcObjetivo.meta + (_dcObjetivo.meta === 1 ? ' bloco de gelo' : ' blocos de gelo');
  }
  function _dcObjetivoProgresso() {
    if (!_dcObjetivo) return '0/0';
    if (_dcObjetivo.tipo === 'pontos') return Math.min(_dcPontosFase, _dcObjetivo.meta) + '/' + _dcObjetivo.meta;
    if (_dcObjetivo.tipo === 'cor') return Math.min(_dcMatchesCorFase, _dcObjetivo.meta) + '/' + _dcObjetivo.meta;
    return Math.min(_dcObstaculosQuebrados, _dcObjetivo.meta) + '/' + _dcObjetivo.meta;
  }
  function _dcObjetivoAtingido() {
    if (!_dcObjetivo) return false;
    if (_dcObjetivo.tipo === 'pontos') return _dcPontosFase >= _dcObjetivo.meta;
    if (_dcObjetivo.tipo === 'cor') return _dcMatchesCorFase >= _dcObjetivo.meta;
    return _dcObstaculosQuebrados >= _dcObjetivo.meta;
  }

  // ── Formato do tabuleiro (buracos) ──────────────────────────
  function _dcCelulaAtiva(idx) { return !_dcFormato || _dcFormato[idx] === 1; }
  function _dcFormatoParaFase(fase) {
    if (fase <= 2) return _dcFormatosTabuleiro[0]; // fases 1-2: sempre cheio (tutorial)
    return _dcFormatosTabuleiro[1 + ((fase - 3) % (_dcFormatosTabuleiro.length - 1))];
  }
  function _dcGerarFormato(fase) {
    var fn = _dcFormatoParaFase(fase);
    var formato = new Array(_DC_TAM * _DC_TAM);
    for (var r = 0; r < _DC_TAM; r++) {
      for (var c = 0; c < _DC_TAM; c++) formato[r * _DC_TAM + c] = fn(r, c) ? 1 : 0;
    }
    return formato;
  }
  function _dcAplicarTemaFase(fase) {
    var arena = document.getElementById('dc-arena');
    if (!arena) return;
    var t = _dcTemasFundo[(fase - 1) % _dcTemasFundo.length];
    var forte = t.destaque.replace(/[\d.]+\)$/, '0.42)'), medio = t.destaque.replace(/[\d.]+\)$/, '0.26)');
    // Cenário pintado (nov/2026) por cima do gradiente, que fica de reserva
    // enquanto a imagem baixa; véu escuro no meio pros doces saltarem.
    var n = ((fase - 1) % _dcTemasFundo.length) + 1;
    var fundo =
      'radial-gradient(75% 50% at 50% 52%, rgba(8,4,12,0.5), rgba(8,4,12,0.12) 70%, transparent), ' +
      'url(/Jogos/assets/doces/cenario-' + n + '.webp) center / cover no-repeat, ' +
      'radial-gradient(120% 55% at 50% -8%, ' + forte + ', transparent 62%), ' +
      'radial-gradient(90% 45% at 50% 108%, ' + medio + ', transparent 65%), ' +
      'linear-gradient(165deg, ' + t.base1 + ', ' + t.base2 + ')';
    arena.style.background = fundo;
    // As telas de início/fim usam o mesmo cenário da fase.
    var card = document.getElementById('dc-card');
    if (card) card.style.setProperty('--dc-cenario', fundo);
  }

  // ── Tabuleiro ───────────────────────────────────────────────
  // Gera um tabuleiro sem combinações prontas (checa só pra trás,
  // já que as células seguintes ainda não foram preenchidas).
  function _dcCriaMatchEm(idx, cor) {
    var r = Math.floor(idx / _DC_TAM), c = idx % _DC_TAM;
    if (c >= 2 && _dcCor[idx - 1] === cor && _dcCor[idx - 2] === cor) return true;
    if (r >= 2 && _dcCor[idx - _DC_TAM] === cor && _dcCor[idx - 2 * _DC_TAM] === cor) return true;
    return false;
  }
  function _dcGerarTabuleiroInicial() {
    _dcCor = new Array(_DC_TAM * _DC_TAM);
    _dcTipo = new Array(_DC_TAM * _DC_TAM).fill(0); // tabuleiro novo: nenhum doce especial ainda
    for (var i = 0; i < _dcCor.length; i++) {
      if (!_dcCelulaAtiva(i)) { _dcCor[i] = 0; continue; } // buraco: nunca recebe doce
      var cor, tentativas = 0;
      do { cor = _dcNovaCor(); tentativas++; } while (_dcCriaMatchEm(i, cor) && tentativas < 30);
      _dcCor[i] = cor;
    }
  }
  function _dcColocarGelo(qtd) {
    _dcGelo = new Array(_DC_TAM * _DC_TAM).fill(0);
    var colocados = 0, tentativas = 0;
    while (colocados < qtd && tentativas < qtd * 40) {
      tentativas++;
      var idx = Math.floor(_dcRng() * _DC_TAM * _DC_TAM);
      if (!_dcCelulaAtiva(idx) || _dcGelo[idx] > 0) continue;
      _dcGelo[idx] = 2;
      colocados++;
    }
  }

  // Chave de comparação usada só pra achar combinações — não é a cor real.
  // Buraco e bomba de cor recebem um valor único por célula (nunca repete),
  // então nunca "combinam" à toa: buraco não tem doce, e bomba de cor só
  // ativa por troca direta (ver _dcAtivarEspeciaisSwap), nunca por engano
  // caindo numa combinação comum de mesma cor.
  function _dcChaveMatch(idx) {
    if (!_dcCelulaAtiva(idx)) return -1000 - idx;
    if (_dcTipo[idx] === _DC_TIPO_BOMBA) return -2000 - idx;
    return _dcCor[idx];
  }

  // Encontra todas as combinações de 3+ (linhas e colunas). Retorna
  // { marcado: bool[64], runs: [{cor, cells:[idx,...], dir:'h'|'v'}] }.
  function _dcEncontrarMatches() {
    var marcado = new Array(_DC_TAM * _DC_TAM).fill(false);
    var runs = [], r, c, i;
    for (r = 0; r < _DC_TAM; r++) {
      var run = 1;
      for (c = 1; c <= _DC_TAM; c++) {
        var atual = c < _DC_TAM ? _dcChaveMatch(r * _DC_TAM + c) : -1;
        var anterior = _dcChaveMatch(r * _DC_TAM + (c - 1));
        if (c < _DC_TAM && atual === anterior) { run++; }
        else {
          if (run >= 3) {
            var cells = [];
            for (i = c - run; i < c; i++) { cells.push(r * _DC_TAM + i); marcado[r * _DC_TAM + i] = true; }
            runs.push({ cor: _dcCor[r * _DC_TAM + (c - 1)], cells: cells, dir: 'h' });
          }
          run = 1;
        }
      }
    }
    for (c = 0; c < _DC_TAM; c++) {
      var runV = 1;
      for (r = 1; r <= _DC_TAM; r++) {
        var atualV = r < _DC_TAM ? _dcChaveMatch(r * _DC_TAM + c) : -1;
        var anteriorV = _dcChaveMatch((r - 1) * _DC_TAM + c);
        if (r < _DC_TAM && atualV === anteriorV) { runV++; }
        else {
          if (runV >= 3) {
            var cellsV = [];
            for (i = r - runV; i < r; i++) { cellsV.push(i * _DC_TAM + c); marcado[i * _DC_TAM + c] = true; }
            runs.push({ cor: _dcCor[(r - 1) * _DC_TAM + c], cells: cellsV, dir: 'v' });
          }
          runV = 1;
        }
      }
    }
    return { marcado: marcado, runs: runs };
  }

  // Troca cor E tipo juntos (usado na troca real do jogador) — sem isso
  // o doce especial "ficaria pra trás" quando o jogador arrasta ele pra
  // outra célula, e a cor normal herdaria o tipo especial por engano.
  function _dcTrocarCelulas(i1, i2) {
    var tc = _dcCor[i1]; _dcCor[i1] = _dcCor[i2]; _dcCor[i2] = tc;
    var tt = _dcTipo[i1]; _dcTipo[i1] = _dcTipo[i2]; _dcTipo[i2] = tt;
  }
  function _dcTrocaFormaMatch(i1, i2) {
    if (!_dcCelulaAtiva(i1) || !_dcCelulaAtiva(i2)) return false; // buraco: não tem doce pra trocar
    // O gelo NÃO trava a troca — trava só a peça de sumir do tabuleiro
    // (ver _dcProcessarMarcados). A cor por baixo do gelo troca normal,
    // igual ao Candy Crush: sem isso o gelo só quebrava por acaso, via
    // cascata vinda de outro match na mesma coluna — quase nunca acontecia.
    var tmp = _dcCor[i1]; _dcCor[i1] = _dcCor[i2]; _dcCor[i2] = tmp;
    var achou = _dcEncontrarMatches().marcado.indexOf(true) !== -1;
    tmp = _dcCor[i1]; _dcCor[i1] = _dcCor[i2]; _dcCor[i2] = tmp;
    return achou;
  }
  function _dcExisteMovimentoValido() {
    for (var r = 0; r < _DC_TAM; r++) {
      for (var c = 0; c < _DC_TAM; c++) {
        var idx = r * _DC_TAM + c;
        if (!_dcCelulaAtiva(idx)) continue;
        // Um doce especial SEMPRE tem uma troca válida (ativa o efeito na
        // hora, mesmo sem formar combinação de cor) — sem este check, o
        // embaralhamento automático podia apagar um especial que o
        // jogador tinha acabado de ganhar, achando que o tabuleiro
        // estava travado.
        if (_dcTipo[idx] > 0 && (
          (c + 1 < _DC_TAM && _dcCelulaAtiva(idx + 1)) ||
          (r + 1 < _DC_TAM && _dcCelulaAtiva(idx + _DC_TAM)) ||
          (c - 1 >= 0 && _dcCelulaAtiva(idx - 1)) ||
          (r - 1 >= 0 && _dcCelulaAtiva(idx - _DC_TAM))
        )) return true;
        if (c + 1 < _DC_TAM && _dcTrocaFormaMatch(idx, idx + 1)) return true;
        if (r + 1 < _DC_TAM && _dcTrocaFormaMatch(idx, idx + _DC_TAM)) return true;
      }
    }
    return false;
  }
  // Primeira jogada válida do tabuleiro ([i1, i2]) — usada pela dica.
  // Prefere combinação de cor; doce especial (sempre trocável) fica de reserva.
  function _dcAcharJogada() {
    var reserva = null;
    for (var r = 0; r < _DC_TAM; r++) {
      for (var c = 0; c < _DC_TAM; c++) {
        var idx = r * _DC_TAM + c;
        if (!_dcCelulaAtiva(idx)) continue;
        if (c + 1 < _DC_TAM && _dcTrocaFormaMatch(idx, idx + 1)) return [idx, idx + 1];
        if (r + 1 < _DC_TAM && _dcTrocaFormaMatch(idx, idx + _DC_TAM)) return [idx, idx + _DC_TAM];
        if (!reserva && _dcTipo[idx] > 0) {
          if (c + 1 < _DC_TAM && _dcCelulaAtiva(idx + 1)) reserva = [idx, idx + 1];
          else if (r + 1 < _DC_TAM && _dcCelulaAtiva(idx + _DC_TAM)) reserva = [idx, idx + _DC_TAM];
          else if (c - 1 >= 0 && _dcCelulaAtiva(idx - 1)) reserva = [idx, idx - 1];
          else if (r - 1 >= 0 && _dcCelulaAtiva(idx - _DC_TAM)) reserva = [idx, idx - _DC_TAM];
        }
      }
    }
    return reserva;
  }
  function _dcEmbaralhar() {
    var tentativas = 0;
    do { _dcGerarTabuleiroInicial(); tentativas++; } while (!_dcExisteMovimentoValido() && tentativas < 6);
  }

  // Aplica a gravidade (doces caem, vazios no topo viram doce novo) e
  // devolve quanto cada um "caiu" (em linhas), pra animar a queda em
  // vez de só trocar a cor instantaneamente. Doce novo entra vindo de
  // cima da grade.
  // Com tabuleiros de formato variado, um "buraco" no meio de uma coluna
  // (ex.: o formato "anel") separa a coluna em pedaços independentes —
  // doces de cima não atravessam o buraco, cada pedaço cai só dentro
  // dele mesmo, igual peça flutuando sobre um vão no Candy Crush.
  function _dcAplicarGravidadeComQuedas() {
    var quedas = []; // { idx: posição final, filas: distância caída }
    for (var c = 0; c < _DC_TAM; c++) {
      var r = 0;
      while (r < _DC_TAM) {
        if (!_dcCelulaAtiva(r * _DC_TAM + c)) { r++; continue; }
        var rIni = r;
        while (r < _DC_TAM && _dcCelulaAtiva(r * _DC_TAM + c)) r++;
        var rFim = r - 1; // pedaço contíguo jogável: [rIni..rFim]
        var tamPedaco = rFim - rIni + 1;
        var sobreviventes = []; // {origRow, cor, tipo}, do topo pra baixo, só deste pedaço
        for (var rr = rIni; rr <= rFim; rr++) {
          var idxRr = rr * _DC_TAM + c;
          if (_dcCor[idxRr] !== 0) sobreviventes.push({ origRow: rr, cor: _dcCor[idxRr], tipo: _dcTipo[idxRr] });
        }
        var novos = tamPedaco - sobreviventes.length;
        for (var i = 0; i < tamPedaco; i++) {
          var linhaAtual = rIni + i;
          var idx2 = linhaAtual * _DC_TAM + c;
          if (i < novos) {
            _dcCor[idx2] = _dcNovaCor();
            _dcTipo[idx2] = 0; // doce novo: nunca nasce especial
            quedas.push({ idx: idx2, filas: novos - i });
          } else {
            var sv = sobreviventes[i - novos];
            _dcCor[idx2] = sv.cor;
            _dcTipo[idx2] = sv.tipo;
            var filas = linhaAtual - sv.origRow;
            if (filas > 0) quedas.push({ idx: idx2, filas: filas });
          }
        }
      }
    }
    return quedas;
  }

  // Remove as peças marcadas (pontua, conta combinações da cor-alvo
  // e "craca" o gelo daquela posição), deixando 0 = vazio pra gravidade.
  // `criar` (opcional) é a lista de { idx, tipo, cor } de _dcAnalisarResultado:
  // em vez de esvaziar essas células, elas viram doces especiais.
  function _dcProcessarMarcados(resultado, criar) {
    var emRun = new Array(_dcCor.length).fill(false);
    resultado.runs.forEach(function (run) {
      _dcPontosFase += run.cells.length * 10;
      if (_dcObjetivo && _dcObjetivo.tipo === 'cor' && run.cor === _dcObjetivo.corAlvo) {
        _dcMatchesCorFase++;
      }
      run.cells.forEach(function (idx) { emRun[idx] = true; });
    });
    var criarPorIdx = {};
    (criar || []).forEach(function (cr) { criarPorIdx[cr.idx] = cr; });
    resultado.marcado.forEach(function (m, idx) {
      if (!m) return;
      // célula limpa só por efeito de um doce especial (nunca fez parte de
      // uma combinação normal) também pontua — senão o estouro de um
      // listrado/embrulhado/bomba não valeria nada.
      if (!emRun[idx] && !criarPorIdx[idx]) _dcPontosFase += 15;
      if (_dcGelo[idx] > 0) {
        _dcGelo[idx]--;
        if (_dcGelo[idx] === 0) _dcObstaculosQuebrados++;
      }
      var cr = criarPorIdx[idx];
      if (cr) {
        _dcCor[idx] = cr.cor;
        _dcTipo[idx] = cr.tipo;
        _dcPontosFase += 40; // bônus por criar um doce especial
      } else {
        _dcCor[idx] = 0;
        _dcTipo[idx] = 0;
      }
    });
  }

  // ── Doces especiais: criação e ativação ─────────────────────
  // Quais células um doce especial afeta ao ser ativado (não inclui a
  // bomba de cor — ela depende da cor do parceiro na troca, tratada à
  // parte em _dcAtivarEspeciaisSwap).
  function _dcCelulasEfeitoEspecial(idx, tipo) {
    var r = Math.floor(idx / _DC_TAM), c = idx % _DC_TAM, out = [], rr, cc, j;
    if (tipo === _DC_TIPO_LISTRA_H) { // limpa a LINHA inteira
      for (cc = 0; cc < _DC_TAM; cc++) { j = r * _DC_TAM + cc; if (_dcCelulaAtiva(j)) out.push(j); }
    } else if (tipo === _DC_TIPO_LISTRA_V) { // limpa a COLUNA inteira
      for (rr = 0; rr < _DC_TAM; rr++) { j = rr * _DC_TAM + c; if (_dcCelulaAtiva(j)) out.push(j); }
    } else if (tipo === _DC_TIPO_EMBRULHADO) { // explode uma área 3×3
      for (var dr = -1; dr <= 1; dr++) {
        for (var dc = -1; dc <= 1; dc++) {
          var rr2 = r + dr, cc2 = c + dc;
          if (rr2 < 0 || rr2 >= _DC_TAM || cc2 < 0 || cc2 >= _DC_TAM) continue;
          j = rr2 * _DC_TAM + cc2;
          if (_dcCelulaAtiva(j)) out.push(j);
        }
      }
    }
    return out;
  }
  // Todas as células ativas de uma cor (usado pela bomba de cor).
  function _dcCelulasCor(cor) {
    var out = [];
    for (var i = 0; i < _dcCor.length; i++) {
      if (_dcCelulaAtiva(i) && _dcCor[i] === cor && _dcTipo[i] !== _DC_TIPO_BOMBA) out.push(i);
    }
    return out;
  }
  // Reação em cadeia: se uma célula já marcada (por ter entrado numa
  // combinação normal) já era um doce especial, seu efeito também dispara
  // — ex.: um listrado pego no meio de outro match explode a linha dele
  // inteira, e se essa linha tiver outro especial, o efeito continua.
  // Bomba de cor NUNCA participa disso (só ativa por troca direta — ver
  // _dcAtivarEspeciaisSwap): sem isso, ela "combinaria" à toa como uma
  // cor comum sempre que caísse do lado de doces da mesma cor guardada.
  function _dcExpandirMarcado(marcado) {
    var fila = [], vistos = {}, i;
    for (i = 0; i < marcado.length; i++) {
      if (marcado[i] && _dcTipo[i] > 0 && _dcTipo[i] !== _DC_TIPO_BOMBA) fila.push(i);
    }
    while (fila.length) {
      var idx = fila.shift();
      if (vistos[idx]) continue;
      vistos[idx] = true;
      var extras = _dcCelulasEfeitoEspecial(idx, _dcTipo[idx]);
      extras.forEach(function (j) {
        if (!marcado[j]) marcado[j] = true;
        if (_dcTipo[j] > 0 && _dcTipo[j] !== _DC_TIPO_BOMBA && !vistos[j]) fila.push(j);
      });
    }
  }
  // Decide quais células do resultado (das combinações ORIGINAIS, antes
  // da expansão em cadeia) viram doces especiais em vez de sumir:
  // - combinação de 4: listrado (orientação = direção da combinação);
  // - combinação de 5+: bomba de cor;
  // - duas combinações de 3 (uma horizontal, uma vertical) que se cruzam
  //   numa célula livre, formando "L"/"T": embrulhado.
  // `prefCel`, quando informado, é a célula de destino da troca do
  // jogador — se ela fizer parte da combinação, o especial nasce ali
  // (igual ao Candy Crush: o doce especial aparece onde você arrastou).
  function _dcAnalisarResultado(resultado, prefCel) {
    var criar = [], usados = {};
    var runsGrandes = resultado.runs.filter(function (rn) { return rn.cells.length >= 4; });
    var runsTriplas = resultado.runs.filter(function (rn) { return rn.cells.length === 3; });

    runsGrandes.forEach(function (run) {
      var tipo = run.cells.length >= 5
        ? _DC_TIPO_BOMBA
        : (run.dir === 'h' ? _DC_TIPO_LISTRA_H : _DC_TIPO_LISTRA_V);
      var idx = (prefCel != null && run.cells.indexOf(prefCel) !== -1 && !usados[prefCel])
        ? prefCel
        : run.cells.filter(function (i) { return !usados[i]; })[0];
      if (idx == null) return;
      usados[idx] = true;
      criar.push({ idx: idx, tipo: tipo, cor: run.cor });
    });

    for (var i = 0; i < runsTriplas.length; i++) {
      if (runsTriplas[i].dir !== 'h') continue;
      for (var j = 0; j < runsTriplas.length; j++) {
        if (runsTriplas[j].dir !== 'v') continue;
        var rh = runsTriplas[i], rv = runsTriplas[j];
        var comum = rh.cells.filter(function (c) { return rv.cells.indexOf(c) !== -1 && !usados[c]; });
        if (comum.length) {
          var idxE = (prefCel != null && comum.indexOf(prefCel) !== -1) ? prefCel : comum[0];
          usados[idxE] = true;
          criar.push({ idx: idxE, tipo: _DC_TIPO_EMBRULHADO, cor: rh.cor });
        }
      }
    }
    return criar;
  }
  // Ativa doce(s) especial(is) envolvidos numa troca DIRETA do jogador
  // (mesmo sem formar uma combinação de cor comum) — devolve o array
  // marcado[64] com todas as células atingidas, já expandido em cadeia.
  function _dcAtivarEspeciaisSwap(i1, i2, tipo1, tipo2) {
    var marcado = new Array(_dcCor.length).fill(false);
    function marcarLista(lista) { lista.forEach(function (j) { marcado[j] = true; }); }
    var bomba1 = tipo1 === _DC_TIPO_BOMBA, bomba2 = tipo2 === _DC_TIPO_BOMBA;
    if (bomba1 && bomba2) {
      // duas bombas de cor trocadas entre si: limpa o tabuleiro inteiro
      for (var i = 0; i < _dcCor.length; i++) { if (_dcCelulaAtiva(i)) marcado[i] = true; }
    } else if (bomba1) {
      marcarLista(_dcCelulasCor(_dcCor[i2]));
      marcado[i1] = true;
    } else if (bomba2) {
      marcarLista(_dcCelulasCor(_dcCor[i1]));
      marcado[i2] = true;
    } else {
      if (tipo1 > 0) marcarLista(_dcCelulasEfeitoEspecial(i1, tipo1));
      if (tipo2 > 0) marcarLista(_dcCelulasEfeitoEspecial(i2, tipo2));
    }
    _dcExpandirMarcado(marcado);
    var out = [];
    marcado.forEach(function (m, idx) { if (m) out.push(idx); });
    return out;
  }

  // ── RENDER em canvas ────────────────────────────────────────
  // Carrega as imagens uma vez (idempotente); se alguma falhar, o
  // desenho cai pra cor sólida (_dcCores) sem quebrar nada.
  function _dcCarregarImagens() {
    if (_dcImgsPedidas) return;
    _dcImgsPedidas = true;
    _dcTexturas.forEach(function (src, i) {
      var img = new Image();
      img.onload = function () { _dcImgs[i] = img; };
      img.src = src;
    });
    var imgGelo = new Image();
    imgGelo.onload = function () { _dcImgs.gelo = imgGelo; };
    imgGelo.src = _DC_TEX_GELO;
    var imgBomba = new Image();
    imgBomba.onload = function () { _dcImgs.bomba = imgBomba; };
    imgBomba.src = _DC_TEX_BOMBA;
    // Listrados e embrulhados com arte própria (só no tema clássico).
    ['listrado', 'embrulhado'].forEach(function (tp) {
      _dcTexturas.forEach(function (src, i) {
        var img = new Image();
        img.onload = function () { _dcImgs[tp + i] = img; };
        img.src = src.replace('/doce-', '/' + tp + '-').replace('-v2.webp', '.webp');
      });
    });
  }

  // Layout atual do tabuleiro em pixels CSS (depende só da largura
  // exibida do canvas — ele é sempre quadrado). Recalculado a cada
  // uso porque o tamanho pode mudar (rotação, tela cheia).
  function _dcObterLayout() {
    var rect = _dcCanvas ? _dcCanvas.getBoundingClientRect() : { width: 340, height: 340 };
    var largura = rect.width || 340;
    var cellPx = (largura - 2 * _DC_PAD - (_DC_TAM - 1) * _DC_GAP) / _DC_TAM;
    return { rect: rect, cellPx: cellPx, passo: cellPx + _DC_GAP, pad: _DC_PAD };
  }
  // Centro (em px CSS, relativo ao canvas) da célula (r,c).
  function _dcCentroCelula(layout, r, c) {
    return {
      x: layout.pad + c * layout.passo + layout.cellPx / 2,
      y: layout.pad + r * layout.passo + layout.cellPx / 2
    };
  }
  // Centro em coordenadas de TELA (pra posicionar efeitos externos
  // como a explosão de estrelinhas, que espera clientX/clientY).
  function _dcCentroCelulaTela(idx) {
    if (!_dcCanvas) return null;
    var layout = _dcObterLayout();
    var r = Math.floor(idx / _DC_TAM), c = idx % _DC_TAM;
    var p = _dcCentroCelula(layout, r, c);
    return { x: layout.rect.left + p.x, y: layout.rect.top + p.y };
  }

  function _dcAjustarResolucaoCanvas() {
    if (!_dcCanvas || !_dcCtx) return;
    var rect = _dcCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return; // tela ainda escondida (display:none)
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    _dcDpr = dpr;
    var wPx = Math.round(rect.width * dpr), hPx = Math.round(rect.height * dpr);
    if (_dcCanvas.width === wPx && _dcCanvas.height === hPx) return;
    _dcCanvas.width = wPx;
    _dcCanvas.height = hPx;
    _dcCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Curvas de easing usadas nas animações.
  function _dcEaseOutQuad(t) { return 1 - (1 - t) * (1 - t); }
  function _dcEaseOutBack(t) {
    var c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  // Desenha um doce centrado em (cx, cy), com raio, escala e opacidade
  // dadas — usado pra idle, queda, pop, seleção, troca, tudo passa pelos
  // mesmos parâmetros. Sem bolinha colorida de fundo: o doce é só a
  // imagem (pirulito, diamante, coração...) ocupando quase a célula
  // inteira, igual ao Candy Crush de verdade — pedido do Bruno pra tirar
  // o "doce dentro de uma bolinha" que a versão anterior tinha.
  function _dcDesenharDoce(ctx, cx, cy, raio, corIdx, tipo, gelo, escala, alpha, offsetX) {
    if (!corIdx) return; // 0/undefined = célula vazia (transitório)
    var r = raio * (escala == null ? 1 : escala);
    if (r <= 0) return;
    var x = cx + (offsetX || 0);
    var a = alpha == null ? 1 : alpha;
    ctx.save();
    ctx.globalAlpha = a;

    // Bomba de cor: orbe arco-íris no lugar da imagem normal — não fica
    // "dentro" de gelo nem herda a textura da cor guardada (ela é curinga).
    // Doce especial: halo pulsando por trás (sprite pronto, só muda o alfa).
    if (tipo > 0 && _dcGlow) {
      var pulso = 0.55 + 0.3 * Math.sin(_dcAgora / 260 + cx * 0.05);
      var ladoG = r * (tipo === _DC_TIPO_BOMBA ? 3.4 : 3);
      ctx.globalAlpha = a * pulso;
      try { ctx.drawImage(_dcGlow, x - ladoG / 2, cy - ladoG / 2, ladoG, ladoG); } catch (e) {}
      ctx.globalAlpha = a;
    }
    if (tipo === _DC_TIPO_BOMBA) {
      if (_dcImgs.bomba) {
        var ladoB = r * 1.9;
        ctx.translate(x, cy);
        ctx.rotate((_dcAgora / 2600) % (Math.PI * 2));   // gira devagar
        try { ctx.drawImage(_dcImgs.bomba, -ladoB / 2, -ladoB / 2, ladoB, ladoB); } catch (e) {}
        ctx.restore();
        return;
      }
      // Reserva enquanto a imagem não carrega: orbe arco-íris.
      var grad = ctx.createRadialGradient(x, cy, r * 0.1, x, cy, r * 0.95);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.25, '#f87171');
      grad.addColorStop(0.45, '#fbbf24');
      grad.addColorStop(0.65, '#4ade80');
      grad.addColorStop(0.85, '#38bdf8');
      grad.addColorStop(1, '#a855f7');
      ctx.beginPath();
      ctx.arc(x, cy, r * 0.92, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = Math.max(1, r * 0.1);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (gelo) { try { ctx.filter = gelo === 2 ? 'saturate(0.5) brightness(1.05)' : 'saturate(0.3) brightness(1.12)'; } catch (e) {} }
    var img = _dcSkinSprites ? _dcSkinSprites[corIdx - 1] : _dcImgs[corIdx - 1];
    if (img && img.tagName === 'IMG' && !(img.complete && img.naturalWidth)) img = null;   // arte do tema ainda baixando
    var listra = tipo === _DC_TIPO_LISTRA_H || tipo === _DC_TIPO_LISTRA_V;
    var arteEsp = (_dcSkinSprites || !(listra || tipo === _DC_TIPO_EMBRULHADO)) ? null
      : _dcImgs[(listra ? 'listrado' : 'embrulhado') + (corIdx - 1)];
    if (arteEsp) {
      var ladoE = r * 1.9;
      ctx.save();
      ctx.translate(x, cy);
      if (tipo === _DC_TIPO_LISTRA_H) ctx.rotate(Math.PI / 2);   // a arte é vertical
      try { ctx.drawImage(arteEsp, -ladoE / 2, -ladoE / 2, ladoE, ladoE); } catch (e) {}
      ctx.restore();
    } else if (img) {
      var lado = r * 1.9; // quase o diâmetro (2r) inteiro da célula
      try { ctx.drawImage(img, x - lado / 2, cy - lado / 2, lado, lado); } catch (e) {}
    } else {
      // imagem ainda carregando (raro, só no primeiro frame): círculo da
      // cor sólida como placeholder temporário, nunca o visual final.
      ctx.beginPath();
      ctx.arc(x, cy, r * 0.75, 0, Math.PI * 2);
      ctx.fillStyle = _dcCores[corIdx - 1] || '#999';
      ctx.fill();
    }
    try { ctx.filter = 'none'; } catch (e) {}

    // Overlay do doce especial (listrado/embrulhado) por cima da imagem
    // normal — só quando não tem arte própria (temas frutas/joias).
    if (!arteEsp && listra) {
      // Listras brancas que ANDAM no sentido do efeito (recortadas no doce).
      ctx.save();
      ctx.beginPath(); ctx.arc(x, cy, r * 0.84, 0, Math.PI * 2); ctx.clip();
      ctx.globalAlpha = a * 0.8;
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      var nb = 3, lado2 = r * 1.7, vao = lado2 / nb, faixa = vao * 0.42;
      var anda = ((_dcAgora / 700) % 1) * vao;
      for (var bi = -1; bi < nb; bi++) {
        var offB = -lado2 / 2 + bi * vao + (vao - faixa) / 2 + anda;
        if (tipo === _DC_TIPO_LISTRA_H) ctx.fillRect(x - lado2 / 2, cy + offB, lado2, faixa);
        else ctx.fillRect(x + offB, cy - lado2 / 2, faixa, lado2);
      }
      ctx.restore();
    } else if (!arteEsp && tipo === _DC_TIPO_EMBRULHADO) {
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = Math.max(1.5, r * 0.14);
      ctx.beginPath();
      ctx.moveTo(x - r * 0.8, cy); ctx.lineTo(x + r * 0.8, cy);
      ctx.moveTo(x, cy - r * 0.8); ctx.lineTo(x, cy + r * 0.8);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, cy, r * 0.26, 0, Math.PI * 2);
      ctx.fillStyle = '#fbbf24';
      ctx.fill();
      ctx.restore();
    }

    if (gelo && _dcImgs.gelo) {
      ctx.globalAlpha = a * (gelo === 2 ? 1 : 0.55);
      var ladoGelo = r * 1.7;
      try { ctx.drawImage(_dcImgs.gelo, x - ladoGelo / 2, cy - ladoGelo / 2, ladoGelo, ladoGelo); } catch (e) {}
    }
    ctx.restore();
  }

  function _dcDesenharFrame() {
    if (!_dcTelaAberta) return;
    _dcDesenharTabuleiro(performance.now());
    requestAnimationFrame(_dcDesenharFrame);
  }

  // Sprite de brilho: gradiente radial branco-dourado, criado 1x.
  function _dcCriarGlow() {
    if (_dcGlow) return;
    try {
      var cv = document.createElement('canvas'); cv.width = 96; cv.height = 96;
      var c = cv.getContext('2d'), g = c.createRadialGradient(48, 48, 2, 48, 48, 48);
      g.addColorStop(0, 'rgba(255,250,210,0.95)'); g.addColorStop(0.35, 'rgba(255,225,140,0.45)'); g.addColorStop(1, 'rgba(255,220,120,0)');
      c.fillStyle = g; c.fillRect(0, 0, 96, 96);
      _dcGlow = cv;
    } catch (e) { _dcGlow = null; }
  }

  // Painel do tabuleiro pré-desenhado: uma "bandeja" escura com o FORMATO da
  // fase (as casas-buraco ficam de fora) e uma casa clara/escura por célula,
  // em xadrez. Refeito só quando muda o tamanho ou o formato — no quadro a
  // quadro é um drawImage só.
  function _dcFundoTabuleiro(layout, w, h) {
    var dpr = _dcDpr, fc = _dcFundoCache;
    if (fc && fc.w === w && fc.h === h && fc.dpr === dpr && fc.v === _dcFundoVersao) return fc.cv;
    var cv, c, forma, f;
    try {
      cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * dpr)); cv.height = Math.max(1, Math.round(h * dpr));
      c = cv.getContext('2d'); c.scale(dpr, dpr);
      forma = document.createElement('canvas'); forma.width = cv.width; forma.height = cv.height;
      f = forma.getContext('2d'); f.scale(dpr, dpr);
    } catch (e) { return null; }
    var cel = layout.cellPx, passo = layout.passo, pad = layout.pad, r, col, x, y;
    var folga = Math.min(pad, 5);
    // 1) silhueta opaca da bandeja (união das casas, um pouco maiores)
    f.fillStyle = '#1a0d2b';
    for (r = 0; r < _DC_TAM; r++) for (col = 0; col < _DC_TAM; col++) {
      if (!_dcCelulaAtiva(r * _DC_TAM + col)) continue;
      x = pad + col * passo; y = pad + r * passo;
      _dcCaminhoArredondado(f, x - folga, y - folga, cel + folga * 2, cel + folga * 2, 10); f.fill();
    }
    // 2) cola a silhueta com sombra + transparência (vidro escuro)
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.45)'; c.shadowBlur = 10 * dpr; c.shadowOffsetY = 3 * dpr;
    c.globalAlpha = 0.72;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(forma, 0, 0);
    c.restore();
    // 3) casas em xadrez, com um fio de luz em cima
    for (r = 0; r < _DC_TAM; r++) for (col = 0; col < _DC_TAM; col++) {
      if (!_dcCelulaAtiva(r * _DC_TAM + col)) continue;
      x = pad + col * passo; y = pad + r * passo;
      _dcCaminhoArredondado(c, x, y, cel, cel, Math.min(9, cel * 0.24));
      c.fillStyle = ((r + col) % 2) ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.045)';
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.07)';
      c.fillRect(x + cel * 0.16, y + 1.5, cel * 0.68, 1.5);
    }
    _dcFundoCache = { cv: cv, w: w, h: h, dpr: dpr, v: _dcFundoVersao };
    return cv;
  }

  // Estrelinha de 4 pontas (reflexo).
  function _dcEstrela(ctx, x, y, t) {
    if (t <= 0) return;
    ctx.beginPath();
    ctx.moveTo(x, y - t); ctx.quadraticCurveTo(x, y, x + t, y);
    ctx.quadraticCurveTo(x, y, x, y + t); ctx.quadraticCurveTo(x, y, x - t, y);
    ctx.quadraticCurveTo(x, y, x, y - t);
    ctx.fill();
  }

  function _dcDesenharTabuleiro(agora) {
    if (!_dcCtx || !_dcCanvas) return;
    var layout = _dcObterLayout();
    var w = layout.rect.width, h = layout.rect.height;
    var ctx = _dcCtx, i;
    _dcAgora = agora;
    ctx.clearRect(0, 0, w, h);
    ctx.save();

    // tremor do tabuleiro (estouro grande)
    if (_dcTremor) {
      var tt0 = (agora - _dcTremor.t0) / 280;
      if (tt0 >= 1) _dcTremor = null;
      else ctx.translate(Math.sin(agora * 0.09) * _dcTremor.forca * (1 - tt0), Math.cos(agora * 0.11) * _dcTremor.forca * (1 - tt0));
    }

    var fundo = _dcFundoTabuleiro(layout, w, h);
    if (fundo) ctx.drawImage(fundo, 0, 0, w, h);

    var parado = _dcRodando && !_dcAnimando && !_dcTrocaAnim;
    // reflexo que passeia pelos doces parados
    if (parado && !_dcBrilho && agora > _dcProxBrilho && !_dcMovReduzido()) {
      var sorteio = (Math.random() * _DC_TAM * _DC_TAM) | 0;
      if (_dcCelulaAtiva(sorteio) && _dcCor[sorteio]) _dcBrilho = { idx: sorteio, t0: agora };
      _dcProxBrilho = agora + 700 + Math.random() * 1300;
    }
    // dica: depois de um tempo sem jogar, dois doces "se chamam"
    if (parado && !_dcSelecionado && !_dcDica && agora - _dcUltimaAcaoMs > _DC_MS_DICA) {
      var jog = _dcAcharJogada();
      if (jog) { _dcDica = { i1: jog[0], i2: jog[1], t0: agora }; _dcMascote('dica', 'Que tal aqui?', 2600); }
      else _dcUltimaAcaoMs = agora;
    }
    if (!parado) _dcDica = null;

    for (var r = 0; r < _DC_TAM; r++) {
      for (var c = 0; c < _DC_TAM; c++) {
        var idx = r * _DC_TAM + c;
        if (!_dcCelulaAtiva(idx)) continue;   // buraco: a bandeja já não tem casa ali
        var p = _dcCentroCelula(layout, r, c);
        var cx = p.x, cy = p.y;
        var raio = layout.cellPx / 2;
        var escala = 1, alpha = 1, offX = 0, offY = 0;

        // troca deslizando (as duas peças cruzam de posição)
        if (_dcTrocaAnim && (idx === _dcTrocaAnim.i1 || idx === _dcTrocaAnim.i2)) {
          var ta = _dcTrocaAnim;
          var t = Math.min(1, (agora - ta.t0) / ta.duracao);
          var te = _dcEaseOutQuad(t);
          var proprioIdx = idx, outroIdx = idx === ta.i1 ? ta.i2 : ta.i1;
          var pProprio = _dcCentroCelula(layout, Math.floor(proprioIdx / _DC_TAM), proprioIdx % _DC_TAM);
          var pOutro = _dcCentroCelula(layout, Math.floor(outroIdx / _DC_TAM), outroIdx % _DC_TAM);
          var de = ta.reversa ? pOutro : pProprio, para = ta.reversa ? pProprio : pOutro;
          cx = de.x + (para.x - de.x) * te;
          cy = de.y + (para.y - de.y) * te;
        }

        // queda (entra de cima, com um leve "estica" ao final). t0 no futuro =
        // doce ainda não entrou (chuva de doces no começo da fase).
        var quedaInfo = _dcQuedaAnim[idx];
        if (quedaInfo) {
          if (agora < quedaInfo.t0) continue;
          var tq = Math.min(1, (agora - quedaInfo.t0) / (quedaInfo.dur || _DC_DUR_QUEDA));
          var teq = _dcEaseOutBack(tq);
          offY += -(1 - teq) * quedaInfo.filas * layout.passo;
          if (tq >= 1) {
            delete _dcQuedaAnim[idx];
            _dcPousoAnim[idx] = { t0: agora };
          }
        }
        // squash ao pousar
        var pousoInfo = _dcPousoAnim[idx];
        var escalaY = 1;
        if (pousoInfo) {
          var tp = Math.min(1, (agora - pousoInfo.t0) / _DC_DUR_POUSO);
          if (tp >= 1) delete _dcPousoAnim[idx];
          else escalaY = 1 - Math.sin(tp * Math.PI) * 0.22;
        }
        // pop/explosão
        var popInfo = _dcPopAnim[idx];
        if (popInfo) {
          var tpop = Math.min(1, (agora - popInfo.t0) / _DC_DUR_POP);
          if (tpop < 0.45) escala = 1 + (tpop / 0.45) * 0.3;
          else { var tt = (tpop - 0.45) / 0.55; escala = 1.3 - tt * 1.15; alpha = 1 - tt; }
        }
        // onda de comemoração (fase concluída): cada coluna pula na sua vez
        if (_dcVitoriaT0) {
          var tv = (agora - _dcVitoriaT0 - c * 55) / 420;
          if (tv > 0 && tv < 1) offY -= Math.sin(tv * Math.PI) * layout.cellPx * 0.42;
        }
        // seleção: cresce, pulsa e ganha anel
        var selecionada = !!(_dcSelecionado && (_dcSelecionado.r * _DC_TAM + _dcSelecionado.c) === idx);
        if (selecionada) escala *= 1.1 + Math.sin(agora / 150) * 0.04;
        // dica: os dois doces se inclinam um pro outro
        if (_dcDica && (idx === _dcDica.i1 || idx === _dcDica.i2)) {
          var td = ((agora - _dcDica.t0) % 1300) / 1300;
          var nud = td < 0.5 ? Math.sin(td / 0.5 * Math.PI) : 0;
          var outro = idx === _dcDica.i1 ? _dcDica.i2 : _dcDica.i1;
          offX += ((outro % _DC_TAM) - c) * nud * layout.passo * 0.16;
          offY += (Math.floor(outro / _DC_TAM) - r) * nud * layout.passo * 0.16;
          escala *= 1 + nud * 0.08;
        }
        // reflexo
        var brilhando = 0;
        if (_dcBrilho && _dcBrilho.idx === idx) {
          var tb = (agora - _dcBrilho.t0) / 520;
          if (tb >= 1) _dcBrilho = null;
          else { brilhando = Math.sin(tb * Math.PI); escala *= 1 + brilhando * 0.07; }
        }
        // troca inválida (tremida horizontal)
        var shakeInfo = _dcShakeAnim[idx];
        if (shakeInfo) {
          var ts = Math.min(1, (agora - shakeInfo.t0) / _DC_DUR_SHAKE);
          if (ts >= 1) delete _dcShakeAnim[idx];
          else offX += Math.sin(ts * Math.PI * 4) * 5 * (1 - ts);
        }

        if (!_dcCor[idx]) continue;
        // sombra de contato no pé da casa (fica no lugar quando o doce pula)
        if (alpha > 0.5) {
          ctx.beginPath();
          ctx.ellipse(cx + offX, p.y + raio * 0.8, raio * 0.56, raio * 0.15, 0, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(0,0,0,0.26)';
          ctx.fill();
        }
        if (selecionada && _dcGlow) {
          var ladoS = raio * 3.3;
          ctx.drawImage(_dcGlow, cx + offX - ladoS / 2, cy + offY - ladoS / 2, ladoS, ladoS);
        }
        _dcDesenharDoce(ctx, cx, cy + offY, raio, _dcCor[idx], _dcTipo[idx], _dcGelo[idx], escala * escalaY, alpha, offX);
        if (selecionada) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx + offX, cy + offY, raio * 1.02, 0, Math.PI * 2);
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([7, 5]);
          ctx.lineDashOffset = -agora / 45;   // anel "andando"
          ctx.stroke();
          ctx.restore();
        }
        if (brilhando > 0) {
          ctx.fillStyle = 'rgba(255,255,255,' + (0.9 * brilhando).toFixed(3) + ')';
          _dcEstrela(ctx, cx + offX - raio * 0.34, cy + offY - raio * 0.38, raio * 0.42 * brilhando);
        }
      }
    }

    // ── efeitos dos doces especiais (feixe, onda, raios, clarão) ──
    for (i = _dcFx.length - 1; i >= 0; i--) {
      var fx = _dcFx[i], tf = (agora - fx.t0) / fx.dur;
      if (tf >= 1) { _dcFx.splice(i, 1); continue; }
      if (tf < 0) continue;
      ctx.save();
      if (fx.tipo === 'h' || fx.tipo === 'v') {
        var esp = layout.cellPx * (0.95 - tf * 0.75);
        ctx.globalAlpha = (1 - tf) * 0.9;
        ctx.fillStyle = fx.cor;
        if (fx.tipo === 'h') ctx.fillRect(0, fx.y - esp / 2, w, esp); else ctx.fillRect(fx.x - esp / 2, 0, esp, h);
        ctx.fillStyle = '#fff';
        if (fx.tipo === 'h') ctx.fillRect(0, fx.y - esp * 0.22, w, esp * 0.44); else ctx.fillRect(fx.x - esp * 0.22, 0, esp * 0.44, h);
      } else if (fx.tipo === 'onda') {
        ctx.globalAlpha = (1 - tf) * 0.95;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = Math.max(1, layout.cellPx * 0.3 * (1 - tf));
        ctx.beginPath(); ctx.arc(fx.x, fx.y, layout.passo * (0.4 + tf * 1.5), 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = fx.cor; ctx.lineWidth *= 0.45;
        ctx.beginPath(); ctx.arc(fx.x, fx.y, layout.passo * (0.25 + tf * 1.15), 0, Math.PI * 2); ctx.stroke();
      } else if (fx.tipo === 'raios') {
        ctx.globalAlpha = (1 - tf);
        ctx.lineCap = 'round';
        for (var ri = 0; ri < fx.alvos.length; ri++) {
          var al = _dcCentroCelula(layout, Math.floor(fx.alvos[ri] / _DC_TAM), fx.alvos[ri] % _DC_TAM);
          var org = _dcCentroCelula(layout, Math.floor(fx.de / _DC_TAM), fx.de % _DC_TAM);
          var prog = Math.min(1, tf * 2.4);   // o raio "chega" no alvo
          ctx.strokeStyle = fx.cor; ctx.lineWidth = Math.max(1.5, layout.cellPx * 0.16 * (1 - tf));
          ctx.beginPath(); ctx.moveTo(org.x, org.y); ctx.lineTo(org.x + (al.x - org.x) * prog, org.y + (al.y - org.y) * prog); ctx.stroke();
          ctx.strokeStyle = '#fff'; ctx.lineWidth *= 0.4;
          ctx.beginPath(); ctx.moveTo(org.x, org.y); ctx.lineTo(org.x + (al.x - org.x) * prog, org.y + (al.y - org.y) * prog); ctx.stroke();
        }
      } else if (fx.tipo === 'flash') {
        ctx.globalAlpha = (1 - tf) * 0.3;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.restore();
    }

    // ── estilhaços dos doces estourados ──
    for (i = _dcParticulas.length - 1; i >= 0; i--) {
      var pa = _dcParticulas[i], tpa = (agora - pa.t0) / pa.dur;
      if (tpa >= 1) { _dcParticulas.splice(i, 1); continue; }
      var seg = (agora - pa.t0) / 1000;
      ctx.globalAlpha = 1 - tpa * tpa;
      ctx.fillStyle = pa.cor;
      ctx.beginPath();
      ctx.arc(pa.x + pa.vx * seg, pa.y + pa.vy * seg + 260 * seg * seg, pa.r * (1 - tpa * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // ── pontos subindo ("+30") ──
    if (_dcPopups.length) {
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '800 ' + Math.round(layout.cellPx * 0.52) + "px 'Syne', system-ui, sans-serif";
      ctx.lineJoin = 'round';
      for (i = _dcPopups.length - 1; i >= 0; i--) {
        var po = _dcPopups[i], tpo = (agora - po.t0) / _DC_DUR_POPUP;
        if (tpo >= 1) { _dcPopups.splice(i, 1); continue; }
        if (tpo < 0) continue;
        var ypo = po.y - _dcEaseOutQuad(tpo) * layout.passo * 0.95;
        ctx.globalAlpha = tpo < 0.6 ? 1 : 1 - (tpo - 0.6) / 0.4;
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(24,8,40,0.85)';
        ctx.strokeText(po.texto, po.x, ypo);
        ctx.fillStyle = po.cor; ctx.fillText(po.texto, po.x, ypo);
      }
      ctx.restore();
    }
    ctx.restore();   // fim do tremor

    // Mensagem de combo ("Delicioso!", "Combo x2!"...) — aparece só em
    // jogadas grandes, centrada sobre o tabuleiro, com pop-in e fade-out.
    if (_dcComboMsg) {
      var tc = (agora - _dcComboMsg.t0) / _dcComboMsg.duracao;
      if (tc >= 1) {
        _dcComboMsg = null;
      } else {
        var escalaMsg = 1, alphaMsg = 1;
        if (tc < 0.2) { escalaMsg = Math.max(0.01, _dcEaseOutBack(tc / 0.2)); }
        else if (tc > 0.7) { alphaMsg = 1 - (tc - 0.7) / 0.3; }
        ctx.save();
        ctx.globalAlpha = Math.max(0, alphaMsg);
        ctx.translate(w / 2, h * 0.4);
        ctx.rotate(-0.05);
        ctx.scale(escalaMsg, escalaMsg);
        // cabe sempre na largura: a Syne é larga
        var tamMsg = Math.round(w * 0.105);
        ctx.font = '800 ' + tamMsg + "px 'Syne', system-ui, sans-serif";
        var largMsg = ctx.measureText(_dcComboMsg.texto).width;
        if (largMsg > w * 0.9) { tamMsg = Math.floor(tamMsg * w * 0.9 / largMsg); ctx.font = '800 ' + tamMsg + "px 'Syne', system-ui, sans-serif"; }
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(5, tamMsg * 0.2);
        ctx.strokeStyle = 'rgba(24,8,40,0.9)';
        ctx.strokeText(_dcComboMsg.texto, 0, 0);
        ctx.lineWidth = Math.max(2, tamMsg * 0.07);
        ctx.strokeStyle = '#fff';
        ctx.strokeText(_dcComboMsg.texto, 0, 0);
        ctx.fillStyle = _dcComboMsg.cor || '#fff';
        ctx.fillText(_dcComboMsg.texto, 0, 0);
        ctx.restore();
      }
    }
  }
  function _dcCaminhoArredondado(ctx, x, y, w, h, raio) {
    ctx.beginPath();
    ctx.moveTo(x + raio, y);
    ctx.arcTo(x + w, y, x + w, y + h, raio);
    ctx.arcTo(x + w, y + h, x, y + h, raio);
    ctx.arcTo(x, y + h, x, y, raio);
    ctx.arcTo(x, y, x + w, y, raio);
    ctx.closePath();
  }

  // ── Mascote (coruja acima do tabuleiro) e balão de fala ─────
  // Só troca a imagem e o texto de elementos criados em _dcMontarVisual;
  // se eles não existirem (tela sem espaço), não faz nada.
  // Coruja confeiteira (nov/2026): um quadro por estado.
  var _DC_OWL = {};
  ['normal', 'ola', 'feliz', 'festa', 'amor', 'susto', 'dica', 'pensa', 'triste'].forEach(function (k) {
    _DC_OWL[k] = '/Jogos/assets/doces/coruja-' + k + '.webp';
  });
  var _dcMascoteT = 0;
  function _dcMascote(estado, fala, ms) {
    var img = document.getElementById('dc-mascote-img'), bal = document.getElementById('dc-balao');
    if (!img) return;
    clearTimeout(_dcMascoteT);
    var src = _DC_OWL[estado] || _DC_OWL.normal;
    if (img.getAttribute('src') !== src) img.setAttribute('src', src);
    img.classList.remove('dc-mascote-pulo');
    if (estado !== 'normal') { void img.offsetWidth; img.classList.add('dc-mascote-pulo'); }
    if (bal) { if (fala) bal.textContent = fala; bal.classList.toggle('on', !!fala); }
    if (ms) _dcMascoteT = setTimeout(_dcMascoteDescansar, ms);
  }
  // Volta pro estado "de fundo": aflita nos últimos movimentos, curiosa no resto.
  function _dcMascoteDescansar() {
    if (_dcRodando && _dcMovimentosRestantes <= 3) _dcMascote('susto', _dcMovimentosRestantes === 1 ? 'Último movimento!' : 'Últimos movimentos!');
    else _dcMascote('normal', '');
  }

  // Estouro de um passo da cascata: estilhaços na cor de cada doce, "+pontos"
  // por combinação e o efeito de cada doce especial que disparou.
  function _dcEfeitosEstouro(resultado) {
    var layout = _dcObterLayout(), agora = performance.now(), n = 0, extras = 0, primeiroEsp = -1, forte = false;
    var emRun = {}, reduzido = _dcMovReduzido(), somEsp = null;
    resultado.runs.forEach(function (run) {
      run.cells.forEach(function (i) { emRun[i] = true; });
      var meio = run.cells[Math.floor(run.cells.length / 2)];
      var pm = _dcCentroCelula(layout, Math.floor(meio / _DC_TAM), meio % _DC_TAM);
      _dcPopups.push({ x: pm.x, y: pm.y, texto: '+' + (run.cells.length * 10), cor: '#ffffff', t0: agora + 60 });
    });
    resultado.marcado.forEach(function (m, idx) {
      if (!m) return;
      n++;
      var r = Math.floor(idx / _DC_TAM), c = idx % _DC_TAM, pc = _dcCentroCelula(layout, r, c);
      var cor = _dcCores[_dcCor[idx] - 1] || '#ffffff', tipo = _dcTipo[idx];
      if (!emRun[idx]) extras++;
      if (tipo > 0 && tipo !== _DC_TIPO_BOMBA) somEsp = tipo === _DC_TIPO_EMBRULHADO ? 'doces-embrulhado' : (somEsp || 'doces-listra');
      if (tipo === _DC_TIPO_LISTRA_H) { _dcFx.push({ tipo: 'h', y: pc.y, cor: cor, t0: agora, dur: 520 }); forte = true; }
      else if (tipo === _DC_TIPO_LISTRA_V) { _dcFx.push({ tipo: 'v', x: pc.x, cor: cor, t0: agora, dur: 520 }); forte = true; }
      else if (tipo === _DC_TIPO_EMBRULHADO) { _dcFx.push({ tipo: 'onda', x: pc.x, y: pc.y, cor: cor, t0: agora, dur: 560 }); forte = true; }
      else if (tipo === _DC_TIPO_BOMBA) { primeiroEsp = idx; forte = true; }
      if (tipo > 0 && primeiroEsp < 0) primeiroEsp = idx;
      if (reduzido || _dcParticulas.length > 240) return;
      for (var k = 0; k < 6; k++) {
        var ang = Math.random() * Math.PI * 2, vel = layout.cellPx * (1.6 + Math.random() * 2.6);
        _dcParticulas.push({
          x: pc.x, y: pc.y, vx: Math.cos(ang) * vel, vy: Math.sin(ang) * vel - layout.cellPx * 1.4,
          r: layout.cellPx * (0.08 + Math.random() * 0.09), cor: k === 0 ? '#ffffff' : cor,
          t0: agora + 90, dur: _DC_DUR_PART * (0.7 + Math.random() * 0.5)
        });
      }
    });
    // bomba de cor: um raio da bomba até cada doce atingido + clarão
    resultado.marcado.forEach(function (m, idx) {
      if (!m || _dcTipo[idx] !== _DC_TIPO_BOMBA) return;
      var alvos = [];
      resultado.marcado.forEach(function (m2, j) { if (m2 && j !== idx && alvos.length < 40) alvos.push(j); });
      _dcFx.push({ tipo: 'raios', de: idx, alvos: alvos, cor: '#fde68a', t0: agora, dur: 560 });
      _dcFx.push({ tipo: 'flash', t0: agora, dur: 320 });
    });
    if (extras > 0 && primeiroEsp >= 0) {
      var pe = _dcCentroCelula(layout, Math.floor(primeiroEsp / _DC_TAM), primeiroEsp % _DC_TAM);
      _dcPopups.push({ x: pe.x, y: pe.y - layout.cellPx * 0.5, texto: '+' + (extras * 15), cor: '#fde68a', t0: agora + 140 });
    }
    if (somEsp) { var sE = _som(); if (sE && sE.tocar) sE.tocar(somEsp, null, 0.75); }
    if (!reduzido && (forte || n >= 9)) {
      _dcTremor = { t0: agora, forca: forte ? Math.min(7, 3 + n * 0.18) : 3 };
      if (navigator.vibrate) { try { navigator.vibrate(forte ? 28 : 14); } catch (e) {} }
    }
  }

  function _dcFeedbackInvalido(i1, i2) {
    var s = _som(); if (s) { if (s.tocar) s.tocar('doces-invalida', function () { s.erro(); }, 0.7); else s.erro(); }
    var agora = performance.now();
    _dcShakeAnim[i1] = { t0: agora };
    _dcShakeAnim[i2] = { t0: agora };
  }

  // ── Seleção/arraste (Pointer Events cobrem mouse e toque) ──
  var _DC_LIMIAR_SWIPE = 18;

  function _dcSelecionar(r, c) {
    _dcSelecionado = { r: r, c: c };
    var s = _som(); if (s) s.toque();
  }
  function _dcLimparSelecao() {
    _dcSelecionado = null;
  }
  function _dcAdjacente(a, b) {
    return (Math.abs(a.r - b.r) + Math.abs(a.c - b.c)) === 1;
  }
  function _dcTratarTap(r, c) {
    if (!_dcSelecionado) { _dcSelecionar(r, c); return; }
    if (_dcSelecionado.r === r && _dcSelecionado.c === c) { _dcLimparSelecao(); return; }
    if (_dcAdjacente(_dcSelecionado, { r: r, c: c })) {
      var sel = _dcSelecionado;
      _dcLimparSelecao();
      _dcTentarTrocar(sel.r, sel.c, r, c);
    } else {
      _dcSelecionar(r, c);
    }
  }

  // Converte coordenada de tela (clientX/clientY) em célula (r,c) do
  // canvas — substitui o listener por-célula que existia quando o
  // tabuleiro era feito de divs.
  function _dcCanvasParaCelula(clientX, clientY) {
    if (!_dcCanvas) return null;
    var layout = _dcObterLayout();
    var x = clientX - layout.rect.left - layout.pad;
    var y = clientY - layout.rect.top - layout.pad;
    if (x < 0 || y < 0) return null;
    var c = Math.floor(x / layout.passo), r = Math.floor(y / layout.passo);
    if (r < 0 || r >= _DC_TAM || c < 0 || c >= _DC_TAM) return null;
    if ((x - c * layout.passo) > layout.cellPx || (y - r * layout.passo) > layout.cellPx) return null; // caiu no vão entre células
    if (!_dcCelulaAtiva(r * _DC_TAM + c)) return null; // buraco do formato do tabuleiro
    return { r: r, c: c };
  }

  function _dcCanvasPointerDown(e) {
    if (!_dcRodando || _dcAnimando) return;
    _dcAcao();
    var cel = _dcCanvasParaCelula(e.clientX, e.clientY);
    if (!cel) return;
    e.preventDefault();
    try { _dcCanvas.setPointerCapture(e.pointerId); } catch (err) {}
    var estado = { r: cel.r, c: cel.c, x0: e.clientX, y0: e.clientY, resolvido: false };
    _dcArraste = estado;

    function mover(ev) {
      if (estado.resolvido) return;
      var dx = ev.clientX - estado.x0, dy = ev.clientY - estado.y0;
      if (Math.abs(dx) < _DC_LIMIAR_SWIPE && Math.abs(dy) < _DC_LIMIAR_SWIPE) return;
      ev.preventDefault();
      estado.resolvido = true;
      var dr = 0, dc = 0;
      if (Math.abs(dx) > Math.abs(dy)) dc = dx > 0 ? 1 : -1; else dr = dy > 0 ? 1 : -1;
      _dcLimparSelecao();
      _dcTentarTrocar(estado.r, estado.c, estado.r + dr, estado.c + dc);
    }
    function soltar() {
      _dcCanvas.removeEventListener('pointermove', mover);
      _dcCanvas.removeEventListener('pointerup', soltar);
      _dcCanvas.removeEventListener('pointercancel', soltar);
      _dcArraste = null;
      if (!estado.resolvido) _dcTratarTap(estado.r, estado.c);
    }
    _dcCanvas.addEventListener('pointermove', mover);
    _dcCanvas.addEventListener('pointerup', soltar);
    _dcCanvas.addEventListener('pointercancel', soltar);
  }

  // ── Troca + cascata ─────────────────────────────────────────
  // Antes a troca só existia no dado (a tela redesenhava já trocada
  // ou já desfeita, sem meio-termo visual — "teletransportava"). Agora
  // anima o deslizar das duas peças ANTES de decidir se formou
  // combinação; se não formou, desliza de volta (com "reversa") e só
  // então treme, igual ao Candy Crush.
  function _dcTentarTrocar(r1, c1, r2, c2) {
    if (!_dcRodando || _dcAnimando) return;
    if (r2 < 0 || r2 >= _DC_TAM || c2 < 0 || c2 >= _DC_TAM) return;
    var i1 = r1 * _DC_TAM + c1, i2 = r2 * _DC_TAM + c2;
    if (!_dcCelulaAtiva(i1) || !_dcCelulaAtiva(i2)) return; // buraco no tabuleiro: sem doce ali
    // (gelo não bloqueia mais a troca — ver comentário em _dcTrocaFormaMatch)

    _dcAnimando = true;
    _dcTrocaAnim = { i1: i1, i2: i2, t0: performance.now(), duracao: _DC_DUR_TROCA };
    var sT = _som(); if (sT && sT.tocar) sT.tocar('doces-trocar', null, 0.6);
    var ger = _dcGeracao;
    setTimeout(function () {
      if (ger !== _dcGeracao) return;
      _dcTrocaAnim = null;
      _dcTrocarCelulas(i1, i2);
      var tipo1 = _dcTipo[i1], tipo2 = _dcTipo[i2];
      // Trocar um doce especial (mesmo sem formar combinação de cor) SEMPRE
      // ativa o efeito dele — igual ao Candy Crush: arrastar um listrado ou
      // uma bomba de cor pra qualquer lado dispara o efeito na hora.
      var especial = tipo1 > 0 || tipo2 > 0;
      var resultado = _dcEncontrarMatches();
      if (resultado.marcado.indexOf(true) === -1 && !especial) {
        // não formou combinação nem envolveu especial: desfaz e desliza de volta
        _dcTrocarCelulas(i1, i2);
        _dcTrocaAnim = { i1: i1, i2: i2, t0: performance.now(), duracao: _DC_DUR_TROCA, reversa: true };
        setTimeout(function () {
          if (ger !== _dcGeracao) return;
          _dcTrocaAnim = null;
          _dcAnimando = false;
          _dcFeedbackInvalido(i1, i2);
        }, _DC_DUR_TROCA);
        return;
      }

      if (especial) {
        // bomba de cor ou embrulhado na troca: estouro gravado
        var sB = _som(); if (sB && sB.tocar) sB.tocar('doces-bomba', null, 0.7);
        var ativados = _dcAtivarEspeciaisSwap(i1, i2, tipo1, tipo2);
        ativados.forEach(function (idx) { resultado.marcado[idx] = true; });
      }

      _dcMovimentosRestantes = Math.max(0, _dcMovimentosRestantes - 1);
      _dcAtualizarHud();
      _dcAnimando = false;
      _dcResolverCascata({ prefCel: i2, resultadoInicial: resultado });
    }, _DC_DUR_TROCA);
  }

  // Mensagens tipo "Delicioso!"/"Combo x2!" — só aparecem em jogadas
  // grandes (4+ na mesma combinação, ou cascata com 2+ passos seguidos
  // vindos da mesma troca), pra não virar poluição visual num match
  // comum de 3.
  var _DC_MENSAGENS_RUN = { 4: ['Delicioso!', '#4ade80'], 5: ['Sensacional!', '#38bdf8'], 6: ['Incrível!', '#fb7185'] };
  // Mensagem mostrada assim que um doce especial nasce numa combinação.
  var _DC_MENSAGENS_ESPECIAL = {
    1: ['Listrado!', '#38bdf8'],
    2: ['Listrado!', '#38bdf8'],
    3: ['Embrulhado!', '#a855f7'],
    4: ['Bomba de cor!', '#fb7185']
  };
  function _dcMostrarComboMsg(texto, cor, humor) {
    _dcComboMsg = { texto: texto, cor: cor, t0: performance.now(), duracao: _DC_DUR_COMBO };
    _dcMascote(humor || 'feliz', texto, 1700);
  }
  // `opts.prefCel` (opcional): célula de destino da troca do jogador, só
  // usada no 1º passo, pra um doce especial recém-criado nascer onde o
  // jogador arrastou. `opts.resultadoInicial` (opcional): resultado já
  // calculado por _dcTentarTrocar (evita recalcular e permite incluir
  // células ativadas por troca direta com um especial).
  function _dcResolverCascata(opts) {
    _dcAnimando = true;
    var passosNestaTroca = 0, maiorRunNestaTroca = 0;
    var prefCel = (opts && opts.prefCel != null) ? opts.prefCel : null;
    var resultadoForcado = (opts && opts.resultadoInicial) ? opts.resultadoInicial : null;
    var ger = _dcGeracao;
    function passo() {
      if (ger !== _dcGeracao) return;
      var resultado = resultadoForcado || _dcEncontrarMatches();
      resultadoForcado = null;
      if (resultado.marcado.indexOf(true) === -1) {
        _dcAnimando = false;
        if (passosNestaTroca >= 2) {
          _dcMostrarComboMsg('Combo x' + passosNestaTroca + '!', '#fbbf24', passosNestaTroca >= 3 ? 'festa' : 'feliz');
        } else if (maiorRunNestaTroca >= 4) {
          var msg = _DC_MENSAGENS_RUN[Math.min(6, maiorRunNestaTroca)];
          _dcMostrarComboMsg(msg[0], msg[1]);
        }
        _dcAposCascata();
        return;
      }
      passosNestaTroca++;
      // Reação em cadeia: especiais já existentes pegos nesta combinação
      // disparam seu próprio efeito (expande o conjunto marcado).
      _dcExpandirMarcado(resultado.marcado);
      // Decide se alguma célula desta combinação vira um doce especial
      // novo em vez de simplesmente sumir.
      var criar = _dcAnalisarResultado(resultado, prefCel);
      prefCel = null;
      if (criar.length) {
        var msgEsp = _DC_MENSAGENS_ESPECIAL[criar[criar.length - 1].tipo];
        if (msgEsp) _dcMostrarComboMsg(msgEsp[0], msgEsp[1], 'amor');
        var sN = _som(); if (sN && sN.tocar) setTimeout(function () { sN.tocar('doces-especial', null, 0.7); }, 220);
      }
      // 1) "Explode" as células combinadas antes de sumirem — sem isso a
      // troca parecia teletransporte (uma cor some, outra já aparece no
      // lugar sem nenhuma ligação visual entre as duas).
      // 1º passo: crocante do match; cascata (2º passo em diante): sequência
      // de sininhos, subindo de tom a cada passo. Sem arquivo: combo sintetizado.
      var s = _som();
      if (s) {
        if (passosNestaTroca <= 1) s.tocar('doces-combina', 'combo', 0.7);
        else s.tocar('doces-cascata', 'combo', 0.6, Math.min(1.5, 1 + (passosNestaTroca - 2) * 0.08));
      }
      var fx = window.AngatubaGames && window.AngatubaGames.efeitos;
      var opcoesFx = _dcSpritesMatch ? { sprites: _dcSpritesMatch } : undefined;
      var agora = performance.now();
      resultado.runs.forEach(function (run) {
        maiorRunNestaTroca = Math.max(maiorRunNestaTroca, run.cells.length);
        var meio = run.cells[Math.floor(run.cells.length / 2)];
        if (fx && fx.estrelas) {
          var p = _dcCentroCelulaTela(meio);
          if (p) fx.estrelas(p.x, p.y, undefined, opcoesFx);
        }
      });
      resultado.marcado.forEach(function (m, idx) {
        if (m) _dcPopAnim[idx] = { t0: agora };
      });
      _dcEfeitosEstouro(resultado);
      setTimeout(function () {
        if (ger !== _dcGeracao) return;
        resultado.marcado.forEach(function (m, idx) { if (m) delete _dcPopAnim[idx]; });
        // 2) só depois da explosão os doces de cima caem no lugar —
        // com animação de queda em vez de troca instantânea de cor.
        _dcProcessarMarcados(resultado, criar);
        var quedas = _dcAplicarGravidadeComQuedas();
        _dcAtualizarHud();
        var agora2 = performance.now();
        quedas.forEach(function (q) { _dcQuedaAnim[q.idx] = { t0: agora2, filas: q.filas }; });
        setTimeout(passo, 300);
      }, _DC_DUR_POP);
    }
    passo();
  }

  function _dcAposCascata() {
    if (_dcObjetivoAtingido()) { _dcFimFase(true); return; }
    if (_dcMovimentosRestantes <= 0) { _dcFimFase(false); return; }
    if (!_dcExisteMovimentoValido()) {
      _dcEmbaralhar();
      _dcMostrarComboMsg('Embaralhando!', '#ffffff', 'susto');   // antes o tabuleiro trocava do nada
      _dcChuvaDeDoces();
    }
    _dcAcao();
    if (_dcMovimentosRestantes <= 3 && !_dcComboMsg) _dcMascoteDescansar();
  }

  // Todos os doces entram caindo, coluna por coluna (começo de fase e embaralhada).
  function _dcChuvaDeDoces() {
    var agora = performance.now();
    _dcQuedaAnim = {};
    var sC = _som(); if (sC && sC.tocar) sC.tocar('doces-chuva', null, 0.5);
    if (_dcMovReduzido()) return;
    for (var i = 0; i < _DC_TAM * _DC_TAM; i++) {
      if (!_dcCelulaAtiva(i)) continue;
      var r = Math.floor(i / _DC_TAM), c = i % _DC_TAM;
      _dcQuedaAnim[i] = { t0: agora + c * 38 + (_DC_TAM - 1 - r) * 26, filas: r + 2, dur: 360 };
    }
  }

  function _dcAtualizarHud() {
    var faseEl = document.getElementById('dc-fase'); if (faseEl) faseEl.textContent = _dcFaseAtual;
    var recEl = document.getElementById('dc-recorde'); if (recEl) recEl.textContent = _dcRecordeGet();
    var movEl = document.getElementById('dc-movimentos'); if (movEl) movEl.textContent = _dcMovimentosRestantes;
    var pontosEl = document.getElementById('dc-pontos'); if (pontosEl) pontosEl.textContent = _dcPontosFase;
    _dcObjetivoNoHud();
    var progEl = document.getElementById('dc-objetivo-progresso'); if (progEl) progEl.textContent = _dcObjetivoProgresso();
    var barra = document.getElementById('dc-barra-fill');
    if (barra) barra.style.width = (_dcObjetivoFracao() * 100).toFixed(1) + '%';
    if (movEl && movEl.parentNode) movEl.parentNode.classList.toggle('dc-mov-baixo', _dcRodando && _dcMovimentosRestantes <= 5);
  }
  // 0..1 do objetivo da fase (barra do HUD).
  function _dcObjetivoFracao() {
    if (!_dcObjetivo || !_dcObjetivo.meta) return 0;
    var v = _dcObjetivo.tipo === 'pontos' ? _dcPontosFase : (_dcObjetivo.tipo === 'cor' ? _dcMatchesCorFase : _dcObstaculosQuebrados);
    return Math.max(0, Math.min(1, v / _dcObjetivo.meta));
  }
  // Imagem do doce de uma cor (pro objetivo "combinações de …"): arte do
  // clássico, do tema com arte, ou o sprite gerado do tema de paleta.
  function _dcIconeCor(corIdx) {
    try {
      var sp = _dcSkinSprites ? _dcSkinSprites[corIdx - 1] : null;
      if (sp && sp.tagName === 'IMG') return sp.src;
      if (sp && sp.toDataURL) return sp.toDataURL();
    } catch (e) {}
    return _dcTexturas[corIdx - 1] || '';
  }
  function _dcObjetivoNoHud() {
    var objEl = document.getElementById('dc-objetivo-texto');
    if (!objEl) return;
    var chave = _dcObjetivo ? (_dcObjetivo.tipo + _dcObjetivo.meta + '|' + _dcObjetivo.corAlvo + '|' + (_dcSkinSprites ? 's' : 'c') + _dcCores[0]) : '';
    if (objEl._dcChave === chave) return;   // só mexe no DOM quando o objetivo muda
    objEl._dcChave = chave;
    // Texto curto (o rótulo "Objetivo" já está em cima): cabe em 1 linha.
    var ico = (_dcObjetivo && _dcObjetivo.tipo === 'cor') ? _dcIconeCor(_dcObjetivo.corAlvo) : '';
    if (ico) {
      objEl.textContent = 'Combine ' + _dcObjetivo.meta + '× ';
      var im = document.createElement('img');
      im.className = 'dc-obj-ico'; im.alt = _dcCoresNome[_dcObjetivo.corAlvo - 1] || ''; im.src = ico;
      objEl.appendChild(im);
    } else if (_dcObjetivo && _dcObjetivo.tipo === 'pontos') {
      objEl.textContent = _dcObjetivo.meta + ' pontos';
    } else if (_dcObjetivo && _dcObjetivo.tipo === 'obstaculo') {
      objEl.textContent = 'Derreta ' + _dcObjetivo.meta + (_dcObjetivo.meta === 1 ? ' gelo' : ' gelos');
    } else {
      objEl.textContent = _dcObjetivoTexto();
    }
  }
  function _dcMostrarOverlay(nome) {
    // Sem overlay do jogo = fase rolando → menu unificado do hub no canto.
    var G = window.AngatubaGames;
    if (G && G.menu) G.menu.partida('jogo-doces', !nome);
    var inicio = document.getElementById('dc-inicio');
    var fim = document.getElementById('dc-fim');
    if (inicio) inicio.style.display = (nome === 'inicio') ? 'flex' : 'none';
    if (fim) fim.style.display = (nome === 'fim') ? 'flex' : 'none';
  }

  // ── Início / fim de fase ────────────────────────────────────
  function _dcIniciarFase(fase) {
    _dcGeracao++;
    _dcFaseAtual = Math.max(1, fase);
    var cfg = _dcConfigFase(_dcFaseAtual);
    _dcObjetivo = { tipo: cfg.tipo, meta: cfg.meta, corAlvo: cfg.corAlvo };
    _dcMovimentosRestantes = cfg.movimentos;
    _dcPontosFase = 0; _dcMatchesCorFase = 0; _dcObstaculosQuebrados = 0;
    _dcRng = _dcMulberry32(2000 + _dcFaseAtual * 131);
    _dcInicioFaseMs = Date.now();
    _dcFormato = _dcGerarFormato(_dcFaseAtual);
    _dcFundoVersao++;
    _dcAplicarTemaFase(_dcFaseAtual);
    _dcComboMsg = null;
    _dcParticulas.length = 0; _dcPopups.length = 0; _dcFx.length = 0;
    _dcTremor = null; _dcBrilho = null; _dcVitoriaT0 = 0;

    var tentativas = 0;
    do {
      _dcGerarTabuleiroInicial();
      _dcColocarGelo(cfg.qtdGelo);
      tentativas++;
    } while (!_dcExisteMovimentoValido() && tentativas < 6);

    _dcRodando = true;
    _dcAnimando = false;
    _dcSelecionado = null;
    _dcQuedaAnim = {}; _dcPopAnim = {}; _dcPousoAnim = {}; _dcShakeAnim = {}; _dcTrocaAnim = null;
    _dcChuvaDeDoces();
    _dcAcao();
    _dcAtualizarHud();
    _dcMascote('ola', _dcObjetivoTexto() + '!', 3200);
  }

  function _dcFimFase(venceu) {
    _dcRodando = false;
    _dcDica = null; _dcSelecionado = null;
    _dcUltimoResultado = venceu ? 'venceu' : 'perdeu';
    var s = _som();
    if (venceu) {
      if (_dcFaseAtual > _dcRecordeGet()) _dcRecordeSet(_dcFaseAtual);
      if (s) s.fim(true);
      if (window.AngatubaGames && window.AngatubaGames.efeitos) window.AngatubaGames.efeitos.confete('dc-card');
      if (!_dcMovReduzido()) _dcVitoriaT0 = performance.now();   // os doces pulam em onda
      _dcMascote('festa', 'Fase concluída!');
    } else {
      if (s) s.fim(false);
      _dcMascote('susto', 'Acabaram os movimentos!');
    }
    _dcAtualizarHud();
    var recorde = _dcRecordeGet();

    var owl = document.getElementById('dc-fim-owl');
    var tit = document.getElementById('dc-fim-titulo');
    var btn = document.getElementById('dc-fim-btn');
    if (owl) { owl.src = venceu ? _DC_OWL.festa : _DC_OWL.triste; owl.style.display = ''; }
    if (tit) tit.textContent = venceu ? ('Fase ' + _dcFaseAtual + ' concluída!') : 'Acabaram os movimentos';
    // Estrelas (só vencendo): quanto mais movimentos sobraram, mais estrelas.
    var est = document.getElementById('dc-fim-estrelas');
    if (est) {
      var nEst = 0;
      if (venceu) {
        var sobra = _dcMovimentosRestantes / Math.max(1, _dcConfigFase(_dcFaseAtual).movimentos);
        nEst = sobra >= 0.4 ? 3 : (sobra >= 0.2 ? 2 : 1);
      }
      est.innerHTML = venceu ? [0, 1, 2].map(function (i) { return '<i class="' + (i < nEst ? 'dc-est-cheia' : '') + '" style="animation-delay:' + (0.25 + i * 0.22) + 's">★</i>'; }).join('') : '';
    }
    // Perdeu: o objetivo com a barra parada onde ficou e o que faltou.
    // Venceu: o que a próxima fase vai pedir.
    var obj = document.getElementById('dc-fim-obj');
    if (obj) {
      if (venceu) {
        obj.className = 'dc-fim-obj dc-fim-prox';
        obj.innerHTML = '<span>Próxima: fase ' + (_dcFaseAtual + 1) + '</span><b>' + _dcResumoFase(_dcFaseAtual + 1).replace('🎯 ', '').replace(/^./, function (c) { return c.toUpperCase(); }) + '</b>';
      } else {
        var falta = _dcObjetivo.meta - (_dcObjetivo.tipo === 'pontos' ? _dcPontosFase : (_dcObjetivo.tipo === 'cor' ? _dcMatchesCorFase : _dcObstaculosQuebrados));
        var unid = _dcObjetivo.tipo === 'pontos' ? (falta === 1 ? 'ponto' : 'pontos')
          : (_dcObjetivo.tipo === 'cor' ? (falta === 1 ? 'combinação' : 'combinações') : (falta === 1 ? 'gelo' : 'gelos'));
        var ico = _dcObjetivo.tipo === 'cor' ? _dcIconeCor(_dcObjetivo.corAlvo) : (_dcObjetivo.tipo === 'obstaculo' ? _DC_TEX_GELO : '');
        obj.className = 'dc-fim-obj';
        obj.innerHTML = '<div class="dc-fim-obj-linha">' + (ico ? '<img src="' + ico + '" alt="">' : '<em>🎯</em>') +
          '<span>' + _dcObjetivoTexto() + '</span></div>' +
          '<div class="dc-fim-obj-barra"><i style="width:' + (_dcObjetivoFracao() * 100).toFixed(1) + '%"></i><small>' + _dcObjetivoProgresso() + '</small></div>' +
          '<div class="dc-fim-falta">Faltaram <b>' + Math.max(0, falta) + ' ' + unid + '</b></div>';
      }
    }
    var stats = document.getElementById('dc-fim-stats');
    if (stats) {
      stats.innerHTML =
        // (perdendo num objetivo de pontos, a barra já mostra os pontos)
        (venceu || _dcObjetivo.tipo !== 'pontos' ? '<span class="dc-chip"><b>' + _dcPontosFase + '</b> pontos</span>' : '') +
        (venceu ? '<span class="dc-chip"><b>' + _dcMovimentosRestantes + '</b> ' + (_dcMovimentosRestantes === 1 ? 'movimento sobrando' : 'movimentos sobrando') + '</span>' : '');
    }
    var fimEl = document.getElementById('dc-fim');
    if (fimEl) fimEl.classList.toggle('dc-fim-venceu', !!venceu);
    if (btn) btn.textContent = venceu ? 'Próxima fase' : 'Tentar de novo';
    var recEl = document.getElementById('dc-recorde'); if (recEl) recEl.textContent = recorde;

    // A tela de fim entra um instante depois: dá pra ver a última jogada e a
    // comemoração dos doces. Pontos/moedas/ranking já foram gravados abaixo.
    var gerFim = _dcGeracao;
    setTimeout(function () {
      if (gerFim !== _dcGeracao || !_dcTelaAberta) return;   // saiu ou já começou outra fase
      _dcVitoriaT0 = 0;
      _dcMostrarOverlay('fim');
      if (window.AngatubaGames) window.AngatubaGames.rankFimDeJogo('doces', 'dc-rank-slot', recorde);
    }, venceu ? 1100 : 750);

    var segundos = Math.max(0, Math.round((Date.now() - _dcInicioFaseMs) / 1000));

    if (window.AngatubaGames) {
      window.AngatubaGames.rankSubmeter('doces', recorde);

      // Moedas da Loja da Coruja (teto 25 por partida) + stats locais
      // (partidas/segundos/recorde), no mesmo padrão do Voo da Coruja.
      // Só paga vencendo a fase, pela fase recém-concluída — não pelo
      // recorde histórico (senão dava pra "farmar" perdendo, P1-1).
      var moedasGanhas = venceu ? Math.max(0, Math.min(25, Math.floor(_dcFaseAtual * 3))) : 0;
      if (moedasGanhas > 0 && typeof window.AngatubaGames.moedasAdd === 'function') {
        window.AngatubaGames.moedasAdd(moedasGanhas, 'doces');
      }
      if (typeof window.AngatubaGames.statsRegistrarPartida === 'function') {
        window.AngatubaGames.statsRegistrarPartida('doces', { segundos: segundos, score: recorde });
      }
      if (moedasGanhas > 0 && stats) stats.insertAdjacentHTML('beforeend', '<span class="dc-chip dc-chip-moedas"><b>+' + moedasGanhas + '</b> moedas</span>');
    }
  }

  function _dcBotaoPrincipal() {
    if (_dcUltimoResultado === 'venceu') _dcProximaFase(); else _dcRetry();
  }
  function _dcComecar() {
    _dcAplicarSkin();
    _dcMostrarOverlay(null);
    _dcIniciarFase(_dcRecordeGet() + 1);
  }
  function _dcProximaFase() {
    _dcMostrarOverlay(null);
    _dcIniciarFase(_dcFaseAtual + 1);
  }
  function _dcRetry() {
    _dcMostrarOverlay(null);
    _dcIniciarFase(_dcFaseAtual);
  }

  // ── Menu unificado (hub.js → AngatubaGames.menu) ────────────
  // Jogo por turnos, sem relógio: "pausar" só solta o doce que estiver
  // sendo arrastado — o overlay do menu cobre o tabuleiro. Uma cascata
  // que já estava caindo termina sozinha por trás (não gasta movimento).
  function _dcRegistrarMenu() {
    var G = window.AngatubaGames;
    if (!G || !G.menu) return;
    G.menu.registrar('jogo-doces', {
      pausar: function () { _dcArraste = null; },
      continuar: function () {},
      opcoes: function () {
        var E = G.efeitos, leve = _dcMovReduzido();
        return [
          { icone: 'fa-wand-magic-sparkles', ativo: !leve,
            rotulo: leve ? ('Efeitos: leves' + (E && E.levesAutomatico && E.levesAutomatico() ? ' (automático)' : '')) : 'Efeitos: completos',
            acao: function () { if (E && E.definirLeves) E.definirLeves(!leve); _dcAplicarLeve(); } },
          { icone: 'fa-rotate-right', rotulo: 'Recomeçar',
            acao: function () { G.menu.fechar('jogo-doces', false); _dcRetry(); } }
        ];
      }
    });
  }

  // ── Visual v3: elementos extras criados aqui (1x), sem mexer no index.html ──
  function _dcMontarVisual() {
    var card = document.getElementById('dc-card'), arena = document.getElementById('dc-arena');
    if (!card || !arena || card._dcVisual) return;
    card._dcVisual = true;
    function novo(tag, cls, id) { var e = document.createElement(tag); if (cls) e.className = cls; if (id) e.id = id; return e; }
    // Telas de início/fim passam a ser filhas do CARD (cobrem o HUD), e a
    // arena volta a ser a referência dos enfeites de fundo.
    ['dc-inicio', 'dc-fim'].forEach(function (id) { var ov = document.getElementById(id); if (ov) card.appendChild(ov); });
    // Barra de progresso do objetivo (dentro do quadro "Progresso").
    var prog = document.getElementById('dc-objetivo-progresso');
    if (prog && prog.parentNode) {
      var barra = novo('div', 'dc-barra'); barra.appendChild(novo('i', '', 'dc-barra-fill'));
      prog.parentNode.insertBefore(barra, prog);
    }
    // Doces flutuando no fundo da arena (enfeite, não interagem).
    var decos = novo('div', 'dc-decos'); decos.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 7; i++) {
      var d = novo('i');
      d.style.backgroundImage = 'url(' + _dcTexturas[i % _dcTexturas.length] + ')';
      decos.appendChild(d);
    }
    arena.insertBefore(decos, arena.firstChild);
    // Mascote + balão acima do tabuleiro (o CSS só mostra quando tem altura).
    var masc = novo('div', 'dc-mascote', 'dc-mascote'), img = novo('img', '', 'dc-mascote-img'), bal = novo('div', 'dc-balao', 'dc-balao');
    img.alt = ''; img.src = _DC_OWL.normal; bal.setAttribute('aria-live', 'polite');
    masc.appendChild(img); masc.appendChild(bal);
    arena.insertBefore(masc, _dcCanvas || arena.firstChild);
    for (var k in _DC_OWL) { var pre = new Image(); pre.src = _DC_OWL[k]; }   // pré-carrega as poses
    // Início: objetivo da próxima fase.
    var faseIni = document.querySelector('#dc-inicio .dc-overlay-fase');
    if (faseIni && faseIni.parentNode) faseIni.parentNode.insertBefore(novo('div', 'dc-overlay-obj', 'dc-inicio-obj'), faseIni.nextSibling);
    var owlIni = document.querySelector('#dc-inicio .dc-overlay-owl');
    if (owlIni) { owlIni.removeAttribute('loading'); owlIni.src = _DC_OWL.ola; }
  }
  // Texto curto do que a fase pede (tela inicial).
  function _dcResumoFase(fase) {
    var cfg = _dcConfigFase(fase), alvo;
    if (cfg.tipo === 'pontos') alvo = cfg.meta + ' pontos';
    else if (cfg.tipo === 'cor') alvo = cfg.meta + ' combinações ' + (_dcCoresNome[cfg.corAlvo - 1] || '');
    else alvo = 'derreter ' + cfg.meta + (cfg.meta === 1 ? ' gelo' : ' gelos');
    return '🎯 ' + alvo + ' · ' + cfg.movimentos + ' movimentos';
  }

  // ── Preparação da tela (chamada pelo _jogoLoader ao abrir) ──
  function _dcPrepararTela() {
    var sP = _som(); if (sP && sP.precarregar) sP.precarregar(['doces-trocar', 'doces-combina', 'doces-cascata', 'doces-bomba', 'doces-listra', 'doces-embrulhado', 'doces-especial', 'doces-invalida', 'doces-chuva']);
    _dcRegistrarMenu();
    _dcCanvas = document.getElementById('dc-grid');
    if (_dcCanvas && !_dcCanvas._dcPronto) {
      _dcCanvas._dcPronto = true;
      _dcCtx = _dcCanvas.getContext('2d');
      _dcCanvas.addEventListener('pointerdown', _dcCanvasPointerDown);
      window.addEventListener('resize', _dcAjustarResolucaoCanvas);
    }
    _dcCarregarImagens();
    _dcCarregarSpritesMatch();
    _dcAplicarSkin();
    _dcCriarGlow();
    _dcMontarVisual();
    _dcAplicarLeve();
    var Ef = window.AngatubaGames && window.AngatubaGames.efeitos; if (Ef && Ef.medir) Ef.medir(_dcAplicarLeve);
    try {
      var corBorda = getComputedStyle(document.documentElement).getPropertyValue('--border').trim();
      if (corBorda) _dcCorBorda = corBorda;
    } catch (e) {}
    _dcAjustarResolucaoCanvas();
    if (!_dcTelaAberta) {
      _dcTelaAberta = true;
      requestAnimationFrame(_dcDesenharFrame);
    }
    _dcRodando = false;
    _dcAnimando = false;
    _dcArraste = null;
    _dcSelecionado = null;
    var recorde = _dcRecordeGet();
    var faseIni = document.getElementById('dc-fase-inicio'); if (faseIni) faseIni.textContent = (recorde + 1);
    var recIni = document.getElementById('dc-recorde-inicio'); if (recIni) recIni.textContent = recorde;
    var objIni = document.getElementById('dc-inicio-obj'); if (objIni) objIni.textContent = _dcResumoFase(recorde + 1);
    _dcMascote('normal', '');
    _dcAplicarTemaFase(recorde + 1);
    _dcAtualizarHud();
    _dcMostrarOverlay('inicio');
    // A tela pode ter acabado de virar visível (display:none -> flex)
    // agora mesmo; um frame depois o tamanho real já está disponível.
    requestAnimationFrame(_dcAjustarResolucaoCanvas);
  }
  function _dcParar() {
    _dcRodando = false;
    _dcAnimando = false;
    _dcArraste = null;
    _dcDica = null; _dcVitoriaT0 = 0;
    clearTimeout(_dcMascoteT);
    _dcTelaAberta = false; // para o loop de desenho (economiza bateria fora da tela)
  }

  window._dcComecar = _dcComecar;
  window._dcProximaFase = _dcProximaFase;
  window._dcRetry = _dcRetry;
  window._dcBotaoPrincipal = _dcBotaoPrincipal;

  // API pública consumida pelo loader do app (_jogoLoader).
  window.DocesGame = {
    preparar: _dcPrepararTela,
    comecar: _dcComecar,
    parar: _dcParar
  };
})();
