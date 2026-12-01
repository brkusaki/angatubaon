/* ═══════════════════════════════════════════════════════════════
   PEGA A CORUJA (Speed Tap) — módulo de jogo (lazy-loaded)
   Carregado sob demanda por /Jogos/ quando o usuário abre o jogo.
   Comunica-se com o app APENAS via window.AngatubaGames (a ponte).
   Expõe window.SpeedTapGame = { preparar, comecar, parar } e mantém
   window._stComecar pro onclick inline dos botões no HTML.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* -- Speed Tap: "Pega a Coruja" (com níveis, combo, coruja fake e 2 modos) -- */
  var _ST_DURACAO = 25;                        // segundos por partida (modo clássico)
  var _ST_VIDAS   = 3;                          // fakes que pode errar (modo sobrevivência)
  var _ST_DIR     = '/Jogos/assets/speedtap/';
  var _ST_OWL     = _ST_DIR + 'boa-acenando.webp';   // coruja boa (vale ponto)
  var _ST_FAKE    = _ST_DIR + 'fake.webp';           // impostora disfarçada (não pode tocar!)
  var _ST_BONUS   = _ST_DIR + 'dourada.webp';        // coruja bônus dourada (+5)
  // Quadro do toque: some no lugar da coruja tocada (ver _stFantasma).
  var _ST_TOQUE   = { boa: _ST_DIR + 'boa-tonta.webp', fake: _ST_DIR + 'fake-pega.webp', bonus: _ST_DIR + 'dourada-moedas.webp' };

  var _stModo = 'classico';                     // 'classico' | 'sobrevivencia'
  var _stTempo = 0, _stPontos = 0, _stCombo = 0, _stComboMax = 0;
  var _stNivel = 1, _stAcertos = 0, _stVidas = 0;
  var _stBoas = 0, _stDouradas = 0, _stFakes = 0;   // o que foi tocado (tela de fim)
  var _stTimerRelogio = null, _stTimerCiclo = null, _stRodando = false;
  var _stPausado = false;   // menu unificado do hub (ver _stRegistrarMenu)
  var _stInicioMs = 0;      // Date.now() no início da partida — segundos reais do sobrevivência (P1-2)
  var _stPausaTotalMs = 0;  // soma do tempo pausado, descontado do total
  var _stPausaInicioMs = 0; // Date.now() de quando a pausa atual começou

  // Recordes separados por modo.
  // Sons gravados (ElevenLabs — ver _ARQ em Jogos/assets/som.js).
  var _ST_SONS = ['pega-aparece', 'pega-pegou', 'pega-combo', 'recorde', 'voz-recorde'];
  function _stSom() { var G = window.AngatubaGames; return (G && G.som) || null; }

  function _stRecChave() {
    return _stModo === 'sobrevivencia' ? 'angatuba_speedtap_surv_rec' : 'angatuba_speedtap_rec';
  }
  function _stRecordeGet() {
    try { return Number(localStorage.getItem(_stRecChave())) || 0; } catch(e) { return 0; }
  }
  function _stRecordeSet(v) {
    try { localStorage.setItem(_stRecChave(), String(v)); } catch(e) {}
  }

  // Config de cada nível: intervalo de troca (ms), tamanho da coruja (px),
  // chance de a coruja ser fake (0-1) e chance de bônus dourado.
  function _stNivelCfg(nivel) {
    // Vai ficando mais rápido, menor e com mais fakes conforme sobe.
    var intervalo = Math.max(560, 1100 - (nivel - 1) * 90);
    var tamanho   = Math.max(40, 66 - (nivel - 1) * 3);
    var chanceFake = Math.min(0.42, 0.10 + (nivel - 1) * 0.05);
    var chanceBonus = nivel >= 3 ? 0.12 : 0;
    // No modo sobrevivência as fakes precisam aparecer com frequência (senão
    // é impossível perder). Garante um piso maior de fakes.
    if (_stModo === 'sobrevivencia') {
      chanceFake = Math.min(0.5, 0.22 + (nivel - 1) * 0.045);
    }
    return { intervalo: intervalo, tamanho: tamanho, chanceFake: chanceFake, chanceBonus: chanceBonus };
  }

  // A cada X acertos, sobe de nível (até 6).
  function _stAtualizarNivel() {
    var novoNivel = Math.min(6, 1 + Math.floor(_stAcertos / 6));
    if (novoNivel !== _stNivel) {
      _stNivel = novoNivel;
      var nEl = document.getElementById('st-nivel');
      if (nEl) {
        nEl.textContent = _stNivel;
        nEl.classList.remove('st-nivel-up'); void nEl.offsetWidth; nEl.classList.add('st-nivel-up');
      }
      // Aviso visual de "Nível X!"
      var arena = document.getElementById('st-arena');
      if (arena) {
        var aviso = document.createElement('div');
        aviso.className = 'st-nivelup-aviso';
        aviso.textContent = 'Nível ' + _stNivel + '! 🚀';
        arena.appendChild(aviso);
        setTimeout(function(){ if (aviso.parentNode) aviso.remove(); }, 900);
      }
      if (navigator.vibrate) { try { navigator.vibrate([20, 40, 20]); } catch(e) {} }
    }
  }

  function _stComboMostrar() {
    // Multiplicador ao lado dos pontos: x2 do 3º acerto seguido, x3 do 6º.
    var mEl = document.getElementById('st-mult');
    if (mEl) {
      var mult = _stCombo >= 6 ? 3 : (_stCombo >= 3 ? 2 : 1);
      if (mEl.textContent !== (mult > 1 ? '×' + mult : '')) {
        mEl.textContent = mult > 1 ? '×' + mult : '';
        mEl.className = 'st-mult' + (mult > 1 ? ' st-mult-' + mult : '');
      }
    }
    var cEl = document.getElementById('st-combo');
    if (!cEl) return;
    if (_stCombo >= 2) {
      cEl.textContent = 'Combo x' + _stCombo;
      cEl.style.display = '';
      cEl.classList.remove('st-combo-pulse'); void cEl.offsetWidth; cEl.classList.add('st-combo-pulse');
    } else {
      cEl.style.display = 'none';
    }
  }

  // Mostra o slot de "Tempo" ou "Vidas" conforme o modo, e atualiza o valor.
  function _stAtualizarSlotTempoVidas() {
    var labelEl = document.getElementById('st-slot-label');
    var valEl = document.getElementById('st-tempo');
    if (_stModo === 'sobrevivencia') {
      if (labelEl) labelEl.textContent = 'Vidas';
      if (valEl) {
        var cheias = '', vazias = '';
        for (var i = 0; i < _stVidas; i++) cheias += '❤️';
        for (var j = 0; j < (_ST_VIDAS - _stVidas); j++) vazias += '🖤';
        valEl.innerHTML = '<span class="st-vidas">' + cheias + vazias + '</span>';
        valEl.classList.remove('st-tempo-baixo');
      }
    } else {
      if (labelEl) labelEl.textContent = 'Tempo';
      if (valEl) valEl.textContent = _stTempo;
    }
  }

  // Skin da coruja BOA — loja dentro do jogo (hub.js). Filtro CSS na <img>
  // (igual ao Voo); a brava e a dourada nunca mudam, pra skin não confundir
  // o que vale ponto. 'arcoiris' usa a classe .skin-arcoiris-anim (styles.css).
  var _stSkinFiltro = '', _stSkinArco = false;
  function _stAplicarSkin() {
    var G = window.AngatubaGames, it = null;
    try { it = (G && typeof G.skinEquipada === 'function') ? G.skinEquipada('st_tema') : null; } catch (e) {}
    _stSkinFiltro = (it && it.filtroCss) || '';
    _stSkinArco = !!(it && it.animado === 'arcoiris');
    var boa = document.querySelector('#st-arena .st-boa img');
    if (boa) _stPintarBoa(boa);
    _stAplicarFundo();
  }
  // Cenário da arena (slot st_fundo). Sem item com 'fundo', volta ao
  // CSS de sempre (floresta à noite, em speedtap.css).
  function _stAplicarFundo() {
    var arena = document.getElementById('st-arena');
    if (!arena) return;
    var G = window.AngatubaGames, it = null;
    try { it = (G && typeof G.skinEquipada === 'function') ? G.skinEquipada('st_fundo') : null; } catch (e) {}
    if (it && it.fundo) {
      arena.style.backgroundImage = 'linear-gradient(rgba(8,10,20,.45), rgba(8,10,20,.55)), url("' + it.fundo + '")';
      arena.style.backgroundSize = 'cover';
      arena.style.backgroundPosition = 'center';
    } else {
      arena.style.backgroundImage = '';
      arena.style.backgroundSize = '';
      arena.style.backgroundPosition = '';
    }
  }
  function _stPintarBoa(img) {
    img.style.filter = _stSkinFiltro;
    if (_stSkinArco) img.classList.add('skin-arcoiris-anim');
    else img.classList.remove('skin-arcoiris-anim');
  }
  window.addEventListener('angatuba:equipado', function (e) {
    if (e && e.detail && (e.detail.slot === 'st_tema' || e.detail.slot === 'st_fundo')) _stAplicarSkin();
  });

  // Prepara a tela (estado inicial, mostra recorde). Não inicia o jogo ainda.
  function _stPreparar() {
    var Sp = _stSom(); if (Sp && Sp.precarregar) Sp.precarregar(_ST_SONS);
    _stParar();
    _stAplicarSkin();
    _stRegistrarMenu();
    var recEl = document.getElementById('st-recorde');
    if (recEl) recEl.textContent = _stRecordeGet();
    var pEl = document.getElementById('st-pontos'); if (pEl) pEl.textContent = '0';
    var labelEl = document.getElementById('st-slot-label'); if (labelEl) labelEl.textContent = 'Tempo';
    var tEl = document.getElementById('st-tempo');  if (tEl) { tEl.textContent = _ST_DURACAO; tEl.classList.remove('st-tempo-baixo'); }
    var nEl = document.getElementById('st-nivel');  if (nEl) nEl.textContent = '1';
    var cEl = document.getElementById('st-combo');  if (cEl) cEl.style.display = 'none';
    var inicio = document.getElementById('st-inicio');
    var fim = document.getElementById('st-fim');
    if (inicio) inicio.style.display = 'flex';
    if (fim) fim.style.display = 'none';
    var arena = document.getElementById('st-arena');
    if (arena) { var a = arena.querySelector('.st-alvo'); if (a) a.remove(); }
  }

  // Para tudo (timers, alvo). Seguro chamar a qualquer momento.
  function _stParar() {
    _stRodando = false;
    _stMenuPartida(false);
    if (_stTimerRelogio) { clearInterval(_stTimerRelogio); _stTimerRelogio = null; }
    if (_stTimerCiclo)   { clearTimeout(_stTimerCiclo);   _stTimerCiclo = null; }
    var arena = document.getElementById('st-arena');
    if (arena) { var a = arena.querySelector('.st-alvo'); if (a) a.remove(); }
  }

  // Posiciona a coruja-alvo num ponto aleatório da arena.
  function _stPosicionar(alvo, arena, tamanho) {
    var w = arena.clientWidth, h = arena.clientHeight;
    var margem = tamanho * 0.7 + 8;
    var x = margem + Math.random() * Math.max(1, (w - margem * 2));
    var y = margem + Math.random() * Math.max(1, (h - margem * 2));
    alvo.style.left = x + 'px';
    alvo.style.top = y + 'px';
  }

  // Decide o tipo da próxima coruja e a mostra. Chamado em ciclo.
  function _stProximaCoruja() {
    if (!_stRodando) return;
    var arena = document.getElementById('st-arena');
    if (!arena) return;
    var cfg = _stNivelCfg(_stNivel);

    // Remove a anterior.
    var antiga = arena.querySelector('.st-alvo');
    if (antiga) antiga.remove();

    // Sorteia o tipo: bônus > fake > boa.
    var r = Math.random();
    var tipo = 'boa';
    if (r < cfg.chanceBonus) tipo = 'bonus';
    else if (r < cfg.chanceBonus + cfg.chanceFake) tipo = 'fake';

    var alvo = document.createElement('button');
    alvo.type = 'button';
    alvo.className = 'st-alvo st-' + tipo;
    alvo.style.width = cfg.tamanho + 'px';
    alvo.style.height = cfg.tamanho + 'px';
    var img = document.createElement('img');
    img.src = tipo === 'fake' ? _ST_FAKE : (tipo === 'bonus' ? _ST_BONUS : _ST_OWL);
    img.alt = 'coruja';
    img.onerror = function(){ this.style.visibility = 'hidden'; };
    if (tipo === 'boa') _stPintarBoa(img);
    alvo.appendChild(img);
    arena.appendChild(alvo);
    _stPosicionar(alvo, arena, cfg.tamanho);
    var Sa = _stSom(); if (Sa) Sa.tocar('pega-aparece', null, 0.3, 0.95 + Math.random() * 0.1);

    alvo.addEventListener('click', function(){
      if (!_stRodando || _stPausado) return;
      _stTocarCoruja(tipo, alvo, arena);
    });

    // Agenda a próxima troca. Se o jogador não tocar, a coruja "some" e troca.
    _stTimerCiclo = setTimeout(function(){
      // Perder a coruja boa por inação zera o combo (mas não tira ponto).
      if (tipo === 'boa') { _stCombo = 0; _stComboMostrar(); }
      _stProximaCoruja();
    }, cfg.intervalo);
  }

  // Trata o toque conforme o tipo de coruja.
  function _stTocarCoruja(tipo, alvo, arena) {
    var pEl = document.getElementById('st-pontos');
    _stFantasma(tipo, alvo, arena);

    if (tipo === 'fake') {
      _stFakes++;
      if (_stModo === 'sobrevivencia') {
        // Perde 1 vida. Combo zera. Se acabaram as vidas, fim de jogo.
        var Sv = _stSom(); if (Sv) Sv.dano();
        _stVidas = Math.max(0, _stVidas - 1);
        _stCombo = 0;
        _stComboMostrar();
        _stAtualizarSlotTempoVidas();
        _stFlutuante('-1 ❤️', alvo, arena, 'st-menos');
        if (navigator.vibrate) { try { navigator.vibrate(160); } catch(e) {} }
        var arS = document.getElementById('st-arena');
        if (arS) { arS.classList.remove('st-shake'); void arS.offsetWidth; arS.classList.add('st-shake'); }
        if (_stTimerCiclo) { clearTimeout(_stTimerCiclo); _stTimerCiclo = null; }
        if (_stVidas <= 0) { _stFim(); return; }
        _stProximaCoruja();
        return;
      }
      // Modo clássico: tocou na errada, perde 2 pontos, zera combo, treme.
      var Sx = _stSom(); if (Sx) Sx.erro();
      _stPontos = Math.max(0, _stPontos - 2);
      _stCombo = 0;
      if (pEl) pEl.textContent = _stPontos;
      _stComboMostrar();
      _stFlutuante('-2', alvo, arena, 'st-menos');
      if (navigator.vibrate) { try { navigator.vibrate(120); } catch(e) {} }
      var ar = document.getElementById('st-arena');
      if (ar) { ar.classList.remove('st-shake'); void ar.offsetWidth; ar.classList.add('st-shake'); }
      if (_stTimerCiclo) { clearTimeout(_stTimerCiclo); _stTimerCiclo = null; }
      _stProximaCoruja();
      return;
    }

    // Coruja boa ou bônus: pontua com multiplicador de combo.
    if (tipo === 'bonus') _stDouradas++; else _stBoas++;
    _stCombo++;
    if (_stCombo > _stComboMax) _stComboMax = _stCombo;
    _stAcertos++;
    var mult = _stCombo >= 6 ? 3 : (_stCombo >= 3 ? 2 : 1);
    var base = tipo === 'bonus' ? 5 : 1;
    var ganho = base * mult;
    _stPontos += ganho;
    if (pEl) pEl.textContent = _stPontos;

    _stComboMostrar();
    var Sg = _stSom();
    if (Sg) {
      Sg.tocar('pega-pegou', 'acerto', 0.7, tipo === 'bonus' ? 1.25 : 1);
      if (tipo === 'bonus') Sg.bonus();
      // subiu o multiplicador (x2 no 3º acerto seguido, x3 no 6º): ding de combo
      if (_stCombo === 3 || _stCombo === 6) Sg.combo(_stCombo);
    }
    _stFlutuante('+' + ganho, alvo, arena, tipo === 'bonus' ? 'st-bonus-txt' : (mult > 1 ? 'st-mult-txt' : ''));
    if (navigator.vibrate) { try { navigator.vibrate(tipo === 'bonus' ? [15,30,15] : 15); } catch(e) {} }
    alvo.classList.remove('st-pop'); void alvo.offsetWidth; alvo.classList.add('st-pop');

    _stAtualizarNivel();
    if (_stTimerCiclo) { clearTimeout(_stTimerCiclo); _stTimerCiclo = null; }
    _stProximaCoruja();
  }

  // Reação da coruja tocada (tonta / disfarce caindo / chuva de moedas):
  // um <img> solto no lugar do alvo, que some sozinho — o alvo em si é
  // trocado na hora pela próxima coruja. A coruja boa leva o filtro da
  // skin equipada, igual ao alvo.
  function _stFantasma(tipo, alvo, arena) {
    var src = _ST_TOQUE[tipo];
    if (!src || !alvo || !arena) return;
    var el = document.createElement('img');
    el.className = 'st-fantasma';
    el.src = src; el.alt = '';
    el.style.left = alvo.style.left; el.style.top = alvo.style.top;
    el.style.width = alvo.style.width; el.style.height = alvo.style.height;
    if (tipo === 'boa') _stPintarBoa(el);
    arena.appendChild(el);
    setTimeout(function(){ if (el.parentNode) el.remove(); }, 520);
  }

  // Badge de texto flutuante (+N / -N) na posição da coruja.
  function _stFlutuante(txt, alvo, arena, classe) {
    var el = document.createElement('div');
    el.className = 'st-mais' + (classe ? ' ' + classe : '');
    el.textContent = txt;
    el.style.left = alvo.style.left; el.style.top = alvo.style.top;
    arena.appendChild(el);
    setTimeout(function(){ if (el.parentNode) el.remove(); }, 600);
  }

  function _stComecar(modo) {
    var arena = document.getElementById('st-arena');
    if (!arena) return;
    _stParar();
    _stAplicarSkin();
    // Define o modo (default: mantém o atual, ou clássico se indefinido).
    if (modo === 'classico' || modo === 'sobrevivencia') _stModo = modo;
    _stPontos = 0; _stCombo = 0; _stComboMax = 0;
    _stNivel = 1; _stAcertos = 0;
    _stBoas = 0; _stDouradas = 0; _stFakes = 0;
    _stVidas = _ST_VIDAS;
    _stTempo = _ST_DURACAO;
    var pEl = document.getElementById('st-pontos'); if (pEl) pEl.textContent = '0';
    var nEl = document.getElementById('st-nivel');  if (nEl) nEl.textContent = '1';
    var cEl = document.getElementById('st-combo');  if (cEl) cEl.style.display = 'none';
    _stComboMostrar();
    _stAtualizarSlotTempoVidas();
    var inicio = document.getElementById('st-inicio'); if (inicio) inicio.style.display = 'none';
    var fim = document.getElementById('st-fim'); if (fim) fim.style.display = 'none';
    var recEl = document.getElementById('st-recorde');
    if (recEl) { recEl.textContent = _stRecordeGet(); recEl.classList.remove('st-recorde-novo'); }

    _stInicioMs = Date.now(); _stPausaTotalMs = 0; _stPausaInicioMs = 0;
    _stRodando = true;
    _stRelogioBarra();
    _stMenuPartida(true);
    _stProximaCoruja();

    // Contagem regressiva só no modo clássico. Sobrevivência não tem relógio.
    if (_stModo === 'classico') _stLigarRelogio();
  }

  // Extraído de _stComecar pra também servir de "retomar" ao voltar do
  // segundo plano (ver _stAoVisibilidade / A2.11).
  function _stLigarRelogio() {
    var tEl = document.getElementById('st-tempo');
    _stTimerRelogio = setInterval(function(){
      _stTempo--;
      if (tEl) tEl.textContent = _stTempo;
      if (_stTempo <= 5 && tEl) { tEl.classList.add('st-tempo-baixo'); }
      _stRelogioBarra();
      if (_stTempo <= 0) { _stFim(); }
    }, 1000);
  }

  // Pavio do tempo no topo da arena (só no Clássico): encolhe 1 s por vez
  // (a transição do CSS deixa contínuo) e fica vermelho nos últimos 5.
  function _stRelogioBarra() {
    var bar = document.getElementById('st-relogio'), fill = document.getElementById('st-relogio-fill');
    if (!bar || !fill) return;
    var mostrar = _stRodando && _stModo === 'classico';
    bar.style.display = mostrar ? '' : 'none';
    if (!mostrar) return;
    fill.style.transform = 'scaleX(' + Math.max(0, _stTempo / _ST_DURACAO).toFixed(3) + ')';
    bar.classList.toggle('st-relogio-fim', _stTempo <= 5);
  }

  // Fix A2.11: sem isto, o relógio seguia contando (a ~1Hz, sem travar)
  // enquanto o app estava em segundo plano — quem recebia uma ligação no
  // meio da partida voltava e via o jogo já encerrado e o placar
  // submetido sem ter percebido. Pausa o relógio enquanto oculto e
  // retoma de onde parou ao voltar.
  // Pausado pelo menu unificado o relógio fica parado mesmo ao voltar —
  // quem religa é o "Continuar" (ver _stRegistrarMenu).
  document.addEventListener('visibilitychange', function () {
    if (!_stRodando || _stModo !== 'classico') return;
    if (document.hidden) {
      if (_stTimerRelogio) { clearInterval(_stTimerRelogio); _stTimerRelogio = null; }
    } else if (!_stTimerRelogio && !_stPausado) {
      _stLigarRelogio();
    }
  });

  /* ── Menu unificado (hub.js → AngatubaGames.menu) ──────────────
     ⏸ no canto durante a partida: para o relógio e a troca de corujas;
     ao continuar o relógio volta de onde parou e uma coruja nova aparece.
     Dentro de uma rodada do Coruja Party não pausa (o tempo da rodada é
     igual pra todo mundo) — o menu só cobre a tela. */
  function _stMenu() {
    var G = window.AngatubaGames;
    return (G && G.menu) || null;
  }
  function _stNaParty() {
    var G = window.AngatubaGames;
    return !!(G && G.party && G.party.ativo());
  }
  function _stMenuPartida(ativa) {
    _stPausado = false;
    var M = _stMenu();
    if (M) M.partida('jogo-speedtap', ativa);
  }
  function _stRegistrarMenu() {
    var M = _stMenu();
    if (!M) return;
    M.registrar('jogo-speedtap', {
      podePausar: function () { return !_stNaParty(); },
      pausar: function () {
        if (!_stRodando) return;
        _stPausado = true;
        _stPausaInicioMs = Date.now();
        if (_stTimerRelogio) { clearInterval(_stTimerRelogio); _stTimerRelogio = null; }
        if (_stTimerCiclo)   { clearTimeout(_stTimerCiclo);   _stTimerCiclo = null; }
      },
      continuar: function () {
        if (!_stPausado) return;
        _stPausado = false;
        if (_stPausaInicioMs) { _stPausaTotalMs += Date.now() - _stPausaInicioMs; _stPausaInicioMs = 0; }
        if (!_stRodando) return;
        if (_stModo === 'classico' && !_stTimerRelogio) _stLigarRelogio();
        _stProximaCoruja();
      }
    });
  }

  function _stFim() {
    _stRodando = false;
    _stMenuPartida(false);
    if (_stTimerRelogio) { clearInterval(_stTimerRelogio); _stTimerRelogio = null; }
    if (_stTimerCiclo)   { clearTimeout(_stTimerCiclo);   _stTimerCiclo = null; }
    var arena = document.getElementById('st-arena');
    if (arena) { var a = arena.querySelector('.st-alvo'); if (a) a.remove(); }
    var tEl = document.getElementById('st-tempo'); if (tEl) tEl.classList.remove('st-tempo-baixo');
    var cEl = document.getElementById('st-combo'); if (cEl) cEl.style.display = 'none';
    _stRelogioBarra();
    _stCombo = 0; _stComboMostrar();

    // ── Modo Coruja Party: reporta o resultado pro anfitrião e pula a
    // tela de fim solo (o Party cuida da própria tela de resultado). ──
    if (window.AngatubaGames && window.AngatubaGames.party && window.AngatubaGames.party.ativo()) {
      window.AngatubaGames.party.reportarResultado(_stPontos);
      return;
    }

    var rec = _stRecordeGet();
    var bateuRecorde = _stPontos > rec;
    if (bateuRecorde) { _stRecordeSet(_stPontos); }
    // Ranking: submete ao Firestore (se logado). Modo define a coleção.
    var _stJogoKey = _stModo === 'sobrevivencia' ? 'pegacoruja_surv' : 'pegacoruja';
    if (window.AngatubaGames) {
      window.AngatubaGames.rankSubmeter(_stJogoKey, _stPontos);
    }

    // Moedas da Loja da Coruja (teto 25 por partida) + stats locais
    // (partidas/segundos/recorde), no mesmo padrão do Voo da Coruja.
    var moedasGanhas = 0;
    if (window.AngatubaGames) {
      var _stDivisor = _stModo === 'sobrevivencia' ? 80 : 30;
      moedasGanhas = Math.max(0, Math.min(25, Math.floor(_stPontos / _stDivisor)));
      if (moedasGanhas > 0 && typeof window.AngatubaGames.moedasAdd === 'function') {
        window.AngatubaGames.moedasAdd(moedasGanhas, _stJogoKey);
      }
      if (typeof window.AngatubaGames.statsRegistrarPartida === 'function') {
        var _stSegundosSurv = Math.max(0, Math.round((Date.now() - _stInicioMs - _stPausaTotalMs) / 1000));
        window.AngatubaGames.statsRegistrarPartida(_stJogoKey, {
          segundos: _stModo === 'sobrevivencia' ? _stSegundosSurv : _ST_DURACAO,
          score: _stPontos
        });
      }
    }

    var Sf = _stSom();
    if (Sf) {
      if (bateuRecorde && Sf.tocar('recorde', null, 0.8)) setTimeout(function () { Sf.voz('recorde'); }, 900);
      else Sf.fim(bateuRecorde);
    }

    var fim = document.getElementById('st-fim');
    var fimOwl = document.getElementById('st-fim-owl');
    var fimPontos = document.getElementById('st-fim-pontos');
    var fimMsg = document.getElementById('st-fim-msg');
    var recEl = document.getElementById('st-recorde');
    if (recEl) recEl.textContent = _stRecordeGet();

    if (fimOwl) {
      fimOwl.src = bateuRecorde ? '/webp/owl-celebrate-pro.webp' : '/webp/owl-thumbsup.webp';
      fimOwl.style.display = '';
    }
    var segFim = Math.max(0, Math.round((Date.now() - _stInicioMs - _stPausaTotalMs) / 1000));
    var modoEl = document.getElementById('st-fim-modo');
    if (modoEl) modoEl.textContent = _stModo === 'sobrevivencia'
      ? 'Sobrevivência · ' + Math.floor(segFim / 60) + ':' + ('0' + segFim % 60).slice(-2) + ' de pé'
      : 'Clássico · ' + _ST_DURACAO + ' segundos';
    if (fimPontos) fimPontos.innerHTML = '<b>' + _stPontos + '</b> ' + (_stPontos === 1 ? 'ponto' : 'pontos');
    if (fimMsg) fimMsg.innerHTML = bateuRecorde ? (rec > 0 ? 'Novo recorde! <b>+' + (_stPontos - rec) + '</b>' : 'Seu primeiro recorde!')
      : (rec > 0 ? 'Faltaram <b>' + (rec - _stPontos) + '</b> pro recorde' : '');
    // O que foi tocado, com a arte de cada coruja.
    var pegou = document.getElementById('st-fim-pegou');
    if (pegou) {
      var itens = [[_ST_OWL, _stBoas, _stBoas === 1 ? 'boa' : 'boas', 'st-pg-boa'],
        [_ST_BONUS, _stDouradas, _stDouradas === 1 ? 'dourada' : 'douradas', 'st-pg-dourada'],
        [_ST_FAKE, _stFakes, _stFakes === 1 ? 'impostora' : 'impostoras', 'st-pg-fake']];
      pegou.innerHTML = itens.map(function (it) {
        return '<span class="' + it[3] + '"><img src="' + it[0] + '" alt=""><b>' + it[1] + '</b>' + it[2] + '</span>';
      }).join('');
      var boaImg = pegou.querySelector('.st-pg-boa img'); if (boaImg) _stPintarBoa(boaImg);
    }
    var stFim = document.getElementById('st-fim-stats');
    if (stFim) stFim.innerHTML = '<span>Combo máx. <b>x' + _stComboMax + '</b></span><span>Nível <b>' + _stNivel + '</b></span>' +
      (moedasGanhas > 0 ? '<span class="st-st-moedas"><b>+' + moedasGanhas + '</b> moedas</span>' : '');
    if (bateuRecorde && recEl) recEl.classList.add('st-recorde-novo');
    if (fim) fim.style.display = 'flex';
    if (window.AngatubaGames) {
      window.AngatubaGames.rankFimDeJogo(_stJogoKey, 'st-rank-slot', _stPontos);
    }
  }

  window._stComecar = _stComecar;

  // API pública consumida pelo loader do app (_jogoLoader).
  window.SpeedTapGame = {
    preparar: _stPreparar,
    comecar:  _stComecar,
    parar:    _stParar
  };
})();
