'use strict';

/* ══════════════════════════════════════════════════════════════
   HUB DE JOGOS DA CORUJA — Jogos/hub.js
   Extraído do app.js (que ficou só com cardápio/lojas/admin/avisos +
   o núcleo de login compartilhado com "Hoje em Angatuba"). Este
   arquivo carrega sob demanda (ver _carregarHubJogos em app.js),
   disparado no primeiro toque no badge da coruja ou na pill
   "Joguinhos" — quem só quer ver o cardápio nunca baixa isto.

   Escopo: menu/filtro do hub, tela cheia, ofensiva (streak), som e
   efeitos compartilhados, quiz da coruja (diário/relâmpago/tema),
   loader dos jogos externos (/Jogos/<nome>.min.js), ranking
   (Firestore) e a ponte window.AngatubaGames usada pelos módulos
   de cada jogo.

   Roda no MESMO escopo global do app.js (script clássico, sem
   módulo/IIFE) — os dois se enxergam por identificador direto,
   sem precisar de window.* pra se chamar (ver comentário em
   app.js perto de window.cliAbrirLogin). Depende de app.js já ter
   rodado antes (login/conta, _injetarScript/_injetarCSS,
   _carregarFirebaseAuthCore) — nunca é carregado sozinho.
══════════════════════════════════════════════════════════════ */

  /* ── Quiz da Coruja — mini-quiz diário (5 perguntas + placar) ──
     Carrega o banco de perguntas ativas e monta um bloco de 5 por dia
     (rotação determinística por data). O usuário responde as 5 em sequência
     e vê o placar (ex: 4/5). Trava o dia todo (localStorage). Fundo do card
     acompanha a Igreja Matriz dia/noite. Falha silenciosa. */

  var _QUIZ_POR_DIA = 5; // quantas perguntas no mini-quiz de cada dia.
  var _quizEstado = null; // estado da sessão atual (perguntas do dia, índice, acertos).
  var _quizBancoCompleto = []; // banco inteiro de perguntas (reusado pelo Relâmpago).

  // Corujas por faixa de acerto no placar (caminho real: /webp/ com hífen).
  var _QUIZ_OWL = {
    otimo:    '/webp/owl-celebrate-pro.webp', // 4-5 acertos
    bom:      '/webp/owl-thumbsup.webp',      // 2-3 acertos
    fraco:    '/webp/owl-idea.webp',          // 0-1 acerto
    perfeito: '/webp/owl-tada.webp'           // acertou todas (placar do diário)
  };

  // Coruja reativa ao lado das perguntas (diário e tema reaproveitam pelo id da img).
  var _QUIZ_OWL_LIVE = {
    idea:   '/webp/owl-idea.webp',      // ao mostrar a pergunta
    acerto: '/webp/owl-thumbsup.webp',  // ao acertar
    erro:   '/webp/owl-surprised.webp'  // ao errar
  };
  function _quizOwlReact(imgId, estado) {
    var img = document.getElementById(imgId);
    if (!img) return;
    img.src = _QUIZ_OWL_LIVE[estado] || _QUIZ_OWL_LIVE.idea;
    img.classList.remove('qz-owl-pop'); void img.offsetWidth; img.classList.add('qz-owl-pop');
  }

  // Explicação opcional da pergunta: só aparece se o campo vier do banco.
  function _quizExplicacaoMostrar(elId, pergunta) {
    var el = document.getElementById(elId);
    if (!el) return;
    var txt = pergunta && pergunta.explicacao;
    if (typeof txt === 'string' && txt.trim()) {
      el.textContent = txt;
      el.classList.add('show');
    }
  }
  function _quizExplicacaoLimpar(elId) {
    var el = document.getElementById(elId);
    if (!el) return;
    el.textContent = '';
    el.classList.remove('show');
  }

  function _quizChaveDia() { return 'angatuba_quiz_' + Math.floor(Date.now() / 86400000); }

  // Tema dia/noite do card, igual ao header-top.
  function _quizAplicarTema(card) {
    var h = new Date().getHours();
    var ehDia = (h >= 5 && h < 18), ehNoite = (h >= 22 || h < 5);
    card.classList.toggle('qz-dia', ehDia);
    card.classList.toggle('qz-noite', ehNoite);
    card.classList.toggle('qz-neutro', !ehDia && !ehNoite);
  }

  // Seleciona o bloco de 5 perguntas do dia. Começa num offset que roda por
  // dia, pegando 5 consecutivas (com wrap-around se chegar ao fim do banco).
  function _quizBlocoDoDia(banco) {
    var n = banco.length;
    var qtd = Math.min(_QUIZ_POR_DIA, n);
    var diaEpoch = Math.floor(Date.now() / 86400000);
    // Offset avança de 'qtd' em 'qtd' por dia, pra não repetir o mesmo bloco.
    var inicio = (diaEpoch * qtd) % n;
    var bloco = [];
    for (var i = 0; i < qtd; i++) { bloco.push(banco[(inicio + i) % n]); }
    return bloco;
  }

  // Renderiza a pergunta atual do estado.
  function _quizRenderPergunta() {
    if (!_quizEstado) return;
    var idx = _quizEstado.idx;
    var total = _quizEstado.perguntas.length;
    var pergunta = _quizEstado.perguntas[idx];
    var perguntaEl = document.getElementById('quiz-pergunta');
    var opcoesEl = document.getElementById('quiz-opcoes');
    var progEl = document.getElementById('quiz-progresso');
    var barraEl = document.getElementById('quiz-barra-fill');
    if (!perguntaEl || !opcoesEl) return;
    _quizOwlReact('quiz-owl-live', 'idea');
    _quizExplicacaoLimpar('quiz-explicacao');
    if (progEl) progEl.textContent = (idx + 1) + '/' + total;
    if (barraEl) barraEl.style.width = Math.round((idx / total) * 100) + '%';
    perguntaEl.textContent = pergunta.pergunta;
    perguntaEl.classList.remove('quiz-fade'); void perguntaEl.offsetWidth; perguntaEl.classList.add('quiz-fade');
    var letras = ['A','B','C'];
    opcoesEl.innerHTML = '';
    for (var i = 0; i < 3; i++) {
      (function(li){
        var btn = document.createElement('button');
        btn.className = 'quiz-opt'; btn.type = 'button';
        var span = document.createElement('span');
        span.className = 'quiz-opt-letra'; span.textContent = letras[li];
        var txt = document.createElement('span');
        txt.textContent = pergunta.opcoes[li];
        btn.appendChild(span); btn.appendChild(txt);
        btn.addEventListener('click', function(){ _quizResponder(letras[li]); });
        opcoesEl.appendChild(btn);
      })(i);
    }
  }

  // Trata a resposta de UMA pergunta: marca visual, conta acerto, avança.
  function _quizResponder(escolha) {
    if (!_quizEstado || _quizEstado.travado) return;
    _quizEstado.travado = true; // evita duplo-clique enquanto anima
    var pergunta = _quizEstado.perguntas[_quizEstado.idx];
    var acertou = (escolha === pergunta.correta);
    if (acertou) _quizEstado.acertos++;
    var opcoesEl = document.getElementById('quiz-opcoes');
    var botoes = opcoesEl ? opcoesEl.querySelectorAll('.quiz-opt') : [];
    var letras = ['A','B','C'];
    for (var i = 0; i < botoes.length; i++) {
      botoes[i].disabled = true;
      if (letras[i] === pergunta.correta) botoes[i].classList.add('qz-certa');
      else if (letras[i] === escolha) botoes[i].classList.add('qz-errada');
    }
    if (acertou) {
      AngatubaGames.som.acerto();
      if (navigator.vibrate) { try { navigator.vibrate(35); } catch(e) {} }
    } else {
      AngatubaGames.som.erro();
      if (navigator.vibrate) { try { navigator.vibrate(100); } catch(e) {} }
    }
    _quizOwlReact('quiz-owl-live', acertou ? 'acerto' : 'erro');
    _quizExplicacaoMostrar('quiz-explicacao', pergunta);
    // Aguarda 1.1s pra pessoa ver o resultado, depois avança.
    setTimeout(function(){
      _quizEstado.idx++;
      _quizEstado.travado = false;
      if (_quizEstado.idx >= _quizEstado.perguntas.length) { _quizMostrarPlacar(); }
      else { _quizRenderPergunta(); }
    }, 1100);
  }

  // Mostra a tela de placar final e salva conclusão no localStorage.
  function _quizMostrarPlacar() {
    var acertos = _quizEstado.acertos;
    var total = _quizEstado.perguntas.length;
    // Trava o dia: guarda que completou (não refaz hoje).
    try { localStorage.setItem(_quizChaveDia(), String(acertos)); } catch(e) {}
    AngatubaGames.som.fim(acertos >= 4);
    var faseEl = document.getElementById('quiz-fase-perguntas');
    var placarEl = document.getElementById('quiz-placar');
    var imgEl = document.getElementById('quiz-placar-img');
    var notaEl = document.getElementById('quiz-placar-nota');
    var msgEl = document.getElementById('quiz-placar-msg');
    if (faseEl) faseEl.style.display = 'none';
    if (!placarEl || !imgEl || !notaEl || !msgEl) return;
    // Coruja + mensagem conforme desempenho (gabaritou é um caso especial
    // dentro da faixa "ótimo" — as 3 faixas de sempre continuam as mesmas).
    var owl, msg;
    var pct = acertos / total;
    if (acertos === total)  { owl = _QUIZ_OWL.perfeito; msg = 'Gabaritou! A coruja se orgulha de você! 🏆'; }
    else if (pct >= 0.8)    { owl = _QUIZ_OWL.otimo; msg = 'Você manja MUITO de Angatuba! 🏆'; }
    else if (pct >= 0.4)    { owl = _QUIZ_OWL.bom;   msg = 'Mandou bem! Dá pra melhorar amanhã! 😉'; }
    else                    { owl = _QUIZ_OWL.fraco; msg = 'Bora estudar a cidade e voltar amanhã! 🦉'; }
    imgEl.src = owl; imgEl.style.display = '';
    notaEl.innerHTML = 'Você acertou <b>' + acertos + '</b> de ' + total + '!';
    msgEl.textContent = msg;
    placarEl.classList.add('show');
  }

  // _tentativa: 0 na primeira. Em falha (timeout/rede), 1 retry após 3s.
  async function _carregarQuizCoruja(_tentativa) {
    _tentativa = _tentativa || 0;
    var card = document.getElementById('quiz-coruja');
    if (!card) return;
    try {
      var params = new URLSearchParams();
      // tema:'angatuba' garante que o desafio diário e o Relâmpago (que reusa
      // este banco) fiquem só com perguntas da cidade, mesmo com outros temas
      // ativos na mesma aba Quiz.
      params.append('payload', JSON.stringify({ action: 'quizCoruja', tema: 'angatuba' }));
      var resp = await fetch(APPS_SCRIPT_URL, { method: 'POST', body: params, signal: AbortSignal.timeout(8000) });
      var json = await resp.json();
      var banco = (json && json.status === 'ok' && Array.isArray(json.data)) ? json.data : [];
      if (!banco.length) return; // sem perguntas: card escondido
      _quizBancoCompleto = banco; // guarda pra o Modo Relâmpago reutilizar
      _quizAplicarTema(card);
      var bloco = _quizBlocoDoDia(banco);
      _quizEstado = { perguntas: bloco, idx: 0, acertos: 0, travado: false };
      // Limpa o display inline em vez de forçar 'block' — só assim a regra
      // "body.games-fs-open .quiz-coruja { display:flex; flex:1 }" consegue
      // valer (estilo inline sempre vence regra de classe). Mesmo motivo do
      // fix já aplicado em _abrirJogo().
      card.style.display = '';
      // Carregou com sucesso: esconde o "Carregando o quiz…" na hora, em vez
      // de depender só do setTimeout de segurança em _abrirJogo().
      var ld = document.getElementById('games-loading');
      if (ld) ld.style.display = 'none';
      // Já jogou hoje? Mostra o placar salvo direto (não deixa refazer).
      var jaJogou = null;
      try { jaJogou = localStorage.getItem(_quizChaveDia()); } catch(e) {}
      if (jaJogou !== null && jaJogou !== '') {
        _quizEstado.acertos = Number(jaJogou) || 0;
        _quizEstado.idx = bloco.length;
        _quizMostrarPlacar();
      } else {
        _quizRenderPergunta();
      }
    } catch(e) {
      if (_tentativa < 1) setTimeout(function(){ _carregarQuizCoruja(_tentativa + 1); }, 3000);
    }
  }


  /* -- Modo Relâmpago: quiz de treino com timer por pergunta -- */
  var _RL_TEMPO = 6000;   // ms por pergunta
  var _RL_MAX = 20;       // máx de perguntas por partida (pra não ser infinito)
  var _rlFila = [];       // perguntas embaralhadas da partida
  var _rlIdx = 0;
  var _rlPontos = 0, _rlAcertos = 0;
  var _rlTravado = false;
  var _rlTimerBarra = null, _rlTimerFim = null, _rlInicioPergunta = 0;
  var _rlTempoSoma = 0;   // ms somados das respostas certas (média na tela de fim)
  var _rlParou = null;    // { pergunta, escolha } — a que encerrou (escolha null = tempo)

  function _rlRecordeGet() {
    try { return Number(localStorage.getItem('angatuba_relampago_rec')) || 0; } catch(e) { return 0; }
  }
  function _rlRecordeSet(v) {
    try { localStorage.setItem('angatuba_relampago_rec', String(v)); } catch(e) {}
  }

  function _rlLimparTimers() {
    if (_rlTimerBarra) { clearInterval(_rlTimerBarra); _rlTimerBarra = null; }
    if (_rlTimerFim)   { clearTimeout(_rlTimerFim);    _rlTimerFim = null; }
  }

  // Embaralha uma cópia do array (Fisher-Yates).
  function _rlEmbaralhar(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // Abre a tela do Relâmpago (a partir do botão no placar do quiz).
  function _rlAbrir() {
    // Precisa do banco carregado (vem do quiz). Se vazio, tenta usar o que houver.
    if (!_quizBancoCompleto || !_quizBancoCompleto.length) {
      alert('O banco de perguntas ainda está carregando. Abra o Quiz da Coruja primeiro. 🦉');
      return;
    }
    var menu = document.getElementById('games-menu');
    if (menu) menu.style.display = 'none';
    var telas = document.querySelectorAll('.jogo-tela');
    for (var i = 0; i < telas.length; i++) telas[i].style.display = 'none';
    var tela = document.getElementById('jogo-relampago');
    // Limpa o inline em vez de 'block' — mesmo motivo do fix em _abrirJogo():
    // "body.games-fs-open .jogo-tela { display:flex }" só vale sem inline.
    if (tela) tela.style.display = '';
    _rlPreparar();
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch(e) {}
  }

  function _rlPreparar() {
    _rlLimparTimers();
    _rlTravado = false;
    var pEl = document.getElementById('rl-pontos'); if (pEl) pEl.textContent = '0';
    var aEl = document.getElementById('rl-acertos'); if (aEl) aEl.textContent = '0';
    var recEl = document.getElementById('rl-recorde'); if (recEl) recEl.textContent = _rlRecordeGet();
    var fill = document.getElementById('rl-timer-fill'); if (fill) fill.style.width = '100%';
    var inicio = document.getElementById('rl-inicio'); if (inicio) inicio.style.display = 'flex';
    var fim = document.getElementById('rl-fim'); if (fim) fim.style.display = 'none';
  }

  function _rlComecar() {
    _rlLimparTimers();
    _rlFila = _rlEmbaralhar(_quizBancoCompleto).slice(0, _RL_MAX);
    _rlIdx = 0; _rlPontos = 0; _rlAcertos = 0; _rlTravado = false;
    _rlTempoSoma = 0; _rlParou = null;
    var pEl = document.getElementById('rl-pontos'); if (pEl) pEl.textContent = '0';
    var aEl = document.getElementById('rl-acertos'); if (aEl) aEl.textContent = '0';
    var recEl = document.getElementById('rl-recorde'); if (recEl) { recEl.textContent = _rlRecordeGet(); recEl.classList.remove('rl-recorde-novo'); }
    var inicio = document.getElementById('rl-inicio'); if (inicio) inicio.style.display = 'none';
    var fim = document.getElementById('rl-fim'); if (fim) fim.style.display = 'none';
    _rlRenderPergunta();
  }

  function _rlRenderPergunta() {
    if (_rlIdx >= _rlFila.length) { _rlFim(true); return; } // acabou o banco: vitória
    _rlTravado = false;
    var pergunta = _rlFila[_rlIdx];
    var pergEl = document.getElementById('rl-pergunta');
    var opcoesEl = document.getElementById('rl-opcoes');
    if (!pergEl || !opcoesEl) return;
    pergEl.textContent = pergunta.pergunta;
    pergEl.classList.remove('rl-fade'); void pergEl.offsetWidth; pergEl.classList.add('rl-fade');
    var letras = ['A','B','C'];
    opcoesEl.innerHTML = '';
    for (var i = 0; i < 3; i++) {
      (function(li){
        var btn = document.createElement('button');
        btn.className = 'rl-opt'; btn.type = 'button';
        var span = document.createElement('span');
        span.className = 'rl-opt-letra'; span.textContent = letras[li];
        var txt = document.createElement('span');
        txt.textContent = pergunta.opcoes[li];
        btn.appendChild(span); btn.appendChild(txt);
        btn.addEventListener('click', function(){ _rlResponder(letras[li]); });
        opcoesEl.appendChild(btn);
      })(i);
    }
    _rlIniciarTimer();
  }

  // Barra de tempo regressiva + timeout que encerra por tempo esgotado.
  function _rlIniciarTimer() {
    _rlLimparTimers();
    _rlInicioPergunta = Date.now();
    var fill = document.getElementById('rl-timer-fill');
    if (fill) { fill.style.width = '100%'; }
    _rlTimerBarra = setInterval(function(){
      var passou = Date.now() - _rlInicioPergunta;
      var restante = Math.max(0, 1 - passou / _RL_TEMPO);
      if (fill) fill.style.width = (restante * 100) + '%';
      if (fill) fill.classList.toggle('rl-timer-critico', restante < 0.3);
    }, 60);
    _rlTimerFim = setTimeout(function(){
      if (_rlTravado) return;
      _rlTravado = true;
      _rlRevelarErro(null); // ninguém respondeu: mostra a certa e encerra
    }, _RL_TEMPO);
  }

  function _rlResponder(escolha) {
    if (_rlTravado) return;
    _rlTravado = true;
    _rlLimparTimers();
    var pergunta = _rlFila[_rlIdx];
    var acertou = (escolha === pergunta.correta);
    var opcoesEl = document.getElementById('rl-opcoes');
    var botoes = opcoesEl ? opcoesEl.querySelectorAll('.rl-opt') : [];
    var letras = ['A','B','C'];
    for (var i = 0; i < botoes.length; i++) {
      botoes[i].disabled = true;
      if (letras[i] === pergunta.correta) botoes[i].classList.add('rl-certa');
      else if (letras[i] === escolha) botoes[i].classList.add('rl-errada');
    }
    if (acertou) {
      // Pontos por rapidez: 100 base + até 100 de bônus pelo tempo restante.
      var passou = Date.now() - _rlInicioPergunta;
      var restante = Math.max(0, 1 - passou / _RL_TEMPO);
      var ganho = 100 + Math.round(restante * 100);
      _rlTempoSoma += passou;
      _rlPontos += ganho;
      _rlAcertos++;
      var pEl = document.getElementById('rl-pontos'); if (pEl) pEl.textContent = _rlPontos;
      var aEl = document.getElementById('rl-acertos'); if (aEl) aEl.textContent = _rlAcertos;
      AngatubaGames.som.acerto();
      if (navigator.vibrate) { try { navigator.vibrate(30); } catch(e) {} }
      setTimeout(function(){ _rlIdx++; _rlRenderPergunta(); }, 700);
    } else {
      _rlParou = { pergunta: pergunta, escolha: escolha };
      AngatubaGames.som.erro();
      if (navigator.vibrate) { try { navigator.vibrate(150); } catch(e) {} }
      setTimeout(function(){ _rlFim(false); }, 900);
    }
  }

  // Chamado no timeout (sem resposta): revela a certa e encerra.
  function _rlRevelarErro() {
    var pergunta = _rlFila[_rlIdx];
    _rlParou = { pergunta: pergunta, escolha: null };
    var opcoesEl = document.getElementById('rl-opcoes');
    var botoes = opcoesEl ? opcoesEl.querySelectorAll('.rl-opt') : [];
    var letras = ['A','B','C'];
    for (var i = 0; i < botoes.length; i++) {
      botoes[i].disabled = true;
      if (letras[i] === pergunta.correta) botoes[i].classList.add('rl-certa');
    }
    AngatubaGames.som.erro();
    if (navigator.vibrate) { try { navigator.vibrate(150); } catch(e) {} }
    setTimeout(function(){ _rlFim(false); }, 900);
  }

  function _rlFim(venceuBanco) {
    _rlLimparTimers();
    _rlTravado = true;
    var rec = _rlRecordeGet();
    var bateu = _rlPontos > rec;
    if (bateu) _rlRecordeSet(_rlPontos);
    AngatubaGames.som.fim(bateu || venceuBanco);
    if (typeof rankSubmeter === 'function') rankSubmeter('relampago', _rlPontos);
    var recEl = document.getElementById('rl-recorde'); if (recEl) recEl.textContent = _rlRecordeGet();
    var fim = document.getElementById('rl-fim');
    var fimOwl = document.getElementById('rl-fim-owl');
    var fimTit = document.getElementById('rl-fim-titulo');
    var fimMsg = document.getElementById('rl-fim-msg');
    if (fimOwl) { fimOwl.src = bateu ? '/webp/owl-celebrate-pro.webp' : '/webp/owl-thumbsup.webp'; fimOwl.style.display = ''; }
    if (fimTit) fimTit.textContent = bateu ? 'Novo recorde!' : (venceuBanco ? 'Zerou as ' + _RL_MAX + ' perguntas!' : _rlPontos + ' pontos');
    if (fimMsg) {
      var media = _rlAcertos ? (_rlTempoSoma / _rlAcertos / 1000).toFixed(1).replace('.', ',') : '';
      fimMsg.innerHTML = '<b>' + _rlAcertos + '</b> ' + (_rlAcertos === 1 ? 'acerto' : 'acertos') +
        (media ? ' · média de <b>' + media + ' s</b> por resposta' : '') +
        (bateu ? '' : (rec > 0 ? '<br>Recorde: ' + rec + ' pontos' : ''));
    }
    // Os raios da partida: um por pergunta possível, acesos até onde foi.
    var raios = document.getElementById('rl-fim-raios');
    if (raios) {
      var hr = '';
      for (var ri = 0; ri < _rlFila.length; ri++) hr += '<i class="' + (ri < _rlAcertos ? 'rl-raio-ok' : (ri === _rlAcertos && !venceuBanco ? 'rl-raio-parou' : '')) + '">⚡</i>';
      raios.innerHTML = hr;
    }
    // A pergunta que encerrou: o enunciado e a resposta certa (e a escolhida).
    var pegou = document.getElementById('rl-fim-pegou');
    if (pegou) {
      var pp = _rlParou && _rlParou.pergunta, idxL = { A: 0, B: 1, C: 2 };
      if (pp && !venceuBanco) {
        var certaTxt = pp.opcoes[idxL[pp.correta]];
        pegou.innerHTML = '<span>' + (_rlParou.escolha ? 'A pergunta que te pegou' : 'O tempo acabou nesta') + '</span>' +
          '<p></p><div class="rl-fim-resp"><em>' + pp.correta + '</em><b></b></div>';
        pegou.querySelector('p').textContent = pp.pergunta;
        pegou.querySelector('.rl-fim-resp b').textContent = certaTxt;
        pegou.style.display = '';
      } else { pegou.innerHTML = ''; pegou.style.display = 'none'; }
    }
    if (bateu && recEl) recEl.classList.add('rl-recorde-novo');
    if (fim) fim.style.display = 'flex';
    if (typeof rankFimDeJogo === 'function') rankFimDeJogo('relampago', 'rl-rank-slot', _rlPontos);
  }

  window._rlAbrir = _rlAbrir;
  window._rlComecar = _rlComecar;

  /* -- "Quanto você conhece de..." — quiz temático (15 perguntas, sem timer) --
     Reaproveita o motor de perguntas do Quiz da Coruja (opções A/B/C, placar
     com coruja, _rlEmbaralhar pra sortear) só que com o banco filtrado por
     tema (futebol, música, séries e filmes) e nota em %. Sem trava de dia —
     dá pra jogar de novo na hora. Tela própria (#jogo-tema-escolha e
     #jogo-tema-quiz) pra não disputar elementos com o desafio diário. */
  var _QT_TEMAS = {
    futebol:       { label: 'Futebol',        emoji: '⚽',
                      iniciante: 'Só de passagem no futebol ⚽', manja: 'Manja bem de futebol! 👏', expert: 'Lenda da bola! 🏆' },
    musica:        { label: 'Música',         emoji: '🎵',
                      iniciante: 'Só ouve no rádio 📻',          manja: 'Manja de música! 🎧',      expert: 'DJ dos hits! 🎤' },
    series_filmes: { label: 'Séries e Filmes', emoji: '🎬',
                      iniciante: 'Só vê o trailer 🍿',            manja: 'Manja de cinema! 🎥',      expert: 'Crítico de Hollywood! 🏆' }
  };
  var _QT_POR_TEMA = 15; // perguntas por rodada (ou todas, se o banco do tema tiver menos)

  var _qtEstado = null;    // { perguntas, idx, acertos, travado }
  var _qtTemaAtual = null; // chave do tema em jogo agora (ex.: 'futebol')

  // Abre a tela de escolha de tema (botão no placar do desafio diário).
  function _qtAbrirEscolha() {
    var menu = document.getElementById('games-menu');
    if (menu) menu.style.display = 'none';
    var telas = document.querySelectorAll('.jogo-tela');
    for (var i = 0; i < telas.length; i++) telas[i].style.display = 'none';
    var tela = document.getElementById('jogo-tema-escolha');
    // Limpa o inline em vez de 'block' — mesmo motivo do fix em _abrirJogo().
    if (tela) tela.style.display = '';
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch(e) {}
  }
  window._qtAbrirEscolha = _qtAbrirEscolha;

  // Da tela de perguntas/placar, volta pra escolha de tema (sem sair do hub).
  function _qtVoltarEscolha() {
    var telas = document.querySelectorAll('.jogo-tela');
    for (var i = 0; i < telas.length; i++) telas[i].style.display = 'none';
    var tela = document.getElementById('jogo-tema-escolha');
    if (tela) tela.style.display = '';
  }
  window._qtVoltarEscolha = _qtVoltarEscolha;

  // Usuário escolheu um tema: busca o banco daquele tema e começa a rodada.
  async function _qtEscolherTema(tema) {
    var cfg = _QT_TEMAS[tema];
    if (!cfg) return;
    _qtTemaAtual = tema;
    var telas = document.querySelectorAll('.jogo-tela');
    for (var i = 0; i < telas.length; i++) telas[i].style.display = 'none';
    var tela = document.getElementById('jogo-tema-quiz');
    // Limpa o inline em vez de 'block' — mesmo motivo do fix em _abrirJogo().
    if (tela) tela.style.display = '';
    var card = document.getElementById('qt-card');
    var fase = document.getElementById('qt-fase-perguntas');
    var placar = document.getElementById('qt-placar');
    var loading = document.getElementById('qt-loading');
    var headTxt = document.getElementById('qt-head-txt');
    if (placar) placar.classList.remove('show');
    if (fase) fase.style.display = 'none';
    if (card) card.style.display = 'none';
    if (loading) loading.style.display = 'block';
    if (headTxt) headTxt.textContent = cfg.emoji + ' ' + cfg.label;
    try {
      var params = new URLSearchParams();
      params.append('payload', JSON.stringify({ action: 'quizCoruja', tema: tema }));
      var resp = await fetch(APPS_SCRIPT_URL, { method: 'POST', body: params, signal: AbortSignal.timeout(8000) });
      var json = await resp.json();
      var banco = (json && json.status === 'ok' && Array.isArray(json.data)) ? json.data : [];
      if (loading) loading.style.display = 'none';
      if (!banco.length) {
        alert('Não encontrei perguntas desse tema ainda. Volta mais tarde! 🦉');
        _qtVoltarEscolha();
        return;
      }
      // Idem: '' em vez de 'block' — #qt-card usa a mesma classe .quiz-coruja
      // que precisa de display:flex no fullscreen (ver _carregarQuizCoruja).
      card && (card.style.display = '');
      var qtd = Math.min(_QT_POR_TEMA, banco.length);
      var perguntas = _rlEmbaralhar(banco).slice(0, qtd);
      _qtEstado = { perguntas: perguntas, idx: 0, acertos: 0, travado: false };
      if (fase) fase.style.display = '';
      _qtRenderPergunta();
    } catch(e) {
      if (loading) loading.style.display = 'none';
      alert('Não deu pra carregar as perguntas agora. Tenta de novo. 🦉');
      _qtVoltarEscolha();
    }
  }
  window._qtEscolherTema = _qtEscolherTema;

  // Joga de novo o mesmo tema (novo sorteio das perguntas já carregadas).
  function _qtJogarDeNovo() {
    if (!_qtTemaAtual) { _qtVoltarEscolha(); return; }
    _qtEscolherTema(_qtTemaAtual);
  }
  window._qtJogarDeNovo = _qtJogarDeNovo;

  // Renderiza a pergunta atual do tema (mesmo padrão do _quizRenderPergunta).
  function _qtRenderPergunta() {
    if (!_qtEstado) return;
    var idx = _qtEstado.idx;
    var total = _qtEstado.perguntas.length;
    var pergunta = _qtEstado.perguntas[idx];
    var perguntaEl = document.getElementById('qt-pergunta');
    var opcoesEl = document.getElementById('qt-opcoes');
    var progEl = document.getElementById('qt-progresso');
    var barraEl = document.getElementById('qt-barra-fill');
    if (!perguntaEl || !opcoesEl) return;
    _quizOwlReact('qt-owl-live', 'idea');
    _quizExplicacaoLimpar('qt-explicacao');
    if (progEl) progEl.textContent = (idx + 1) + '/' + total;
    if (barraEl) barraEl.style.width = Math.round((idx / total) * 100) + '%';
    perguntaEl.textContent = pergunta.pergunta;
    perguntaEl.classList.remove('quiz-fade'); void perguntaEl.offsetWidth; perguntaEl.classList.add('quiz-fade');
    var letras = ['A','B','C'];
    opcoesEl.innerHTML = '';
    for (var i = 0; i < 3; i++) {
      (function(li){
        var btn = document.createElement('button');
        btn.className = 'quiz-opt'; btn.type = 'button';
        var span = document.createElement('span');
        span.className = 'quiz-opt-letra'; span.textContent = letras[li];
        var txt = document.createElement('span');
        txt.textContent = pergunta.opcoes[li];
        btn.appendChild(span); btn.appendChild(txt);
        btn.addEventListener('click', function(){ _qtResponder(letras[li]); });
        opcoesEl.appendChild(btn);
      })(i);
    }
  }

  // Trata a resposta de UMA pergunta do tema (mesmo padrão do _quizResponder).
  function _qtResponder(escolha) {
    if (!_qtEstado || _qtEstado.travado) return;
    _qtEstado.travado = true;
    var pergunta = _qtEstado.perguntas[_qtEstado.idx];
    var acertou = (escolha === pergunta.correta);
    if (acertou) _qtEstado.acertos++;
    var opcoesEl = document.getElementById('qt-opcoes');
    var botoes = opcoesEl ? opcoesEl.querySelectorAll('.quiz-opt') : [];
    var letras = ['A','B','C'];
    for (var i = 0; i < botoes.length; i++) {
      botoes[i].disabled = true;
      if (letras[i] === pergunta.correta) botoes[i].classList.add('qz-certa');
      else if (letras[i] === escolha) botoes[i].classList.add('qz-errada');
    }
    if (acertou) {
      AngatubaGames.som.acerto();
      if (navigator.vibrate) { try { navigator.vibrate(35); } catch(e) {} }
    } else {
      AngatubaGames.som.erro();
      if (navigator.vibrate) { try { navigator.vibrate(100); } catch(e) {} }
    }
    _quizOwlReact('qt-owl-live', acertou ? 'acerto' : 'erro');
    _quizExplicacaoMostrar('qt-explicacao', pergunta);
    setTimeout(function(){
      _qtEstado.idx++;
      _qtEstado.travado = false;
      if (_qtEstado.idx >= _qtEstado.perguntas.length) { _qtMostrarPlacar(); }
      else { _qtRenderPergunta(); }
    }, 1100);
  }

  // Mostra o placar final em % + título de acordo com a faixa de acerto:
  // 0–40% iniciante, 41–70% manja do assunto, 71–100% expert/lenda.
  function _qtMostrarPlacar() {
    var acertos = _qtEstado.acertos;
    var total = _qtEstado.perguntas.length;
    var pct = total ? Math.round((acertos / total) * 100) : 0;
    AngatubaGames.som.fim(pct >= 71);
    var cfg = _QT_TEMAS[_qtTemaAtual] || { label: 'isso', iniciante: 'Só de passagem', manja: 'Manja do assunto!', expert: 'Expert!' };
    var faseEl = document.getElementById('qt-fase-perguntas');
    var placarEl = document.getElementById('qt-placar');
    var imgEl = document.getElementById('qt-placar-img');
    var notaEl = document.getElementById('qt-placar-nota');
    var msgEl = document.getElementById('qt-placar-msg');
    if (faseEl) faseEl.style.display = 'none';
    if (!placarEl || !imgEl || !notaEl || !msgEl) return;
    var owl, titulo;
    if (pct >= 71)      { owl = _QUIZ_OWL.otimo; titulo = cfg.expert; }
    else if (pct >= 41) { owl = _QUIZ_OWL.bom;   titulo = cfg.manja; }
    else                { owl = _QUIZ_OWL.fraco; titulo = cfg.iniciante; }
    imgEl.src = owl; imgEl.style.display = '';
    notaEl.innerHTML = 'Você acertou <b>' + acertos + '</b> de ' + total + '!';
    msgEl.textContent = 'Você conhece ' + pct + '% de ' + cfg.label + ' — ' + titulo;
    placarEl.classList.add('show');
  }

  /* ── Ofensiva (streak diário) ───────────
     Conta dias seguidos em que a pessoa jogou QUALQUER jogo. 100% local.
     Guarda { dias, ultimoDia } onde ultimoDia é o epoch em dias (Date.now/86400000).
     Regras ao registrar atividade:
       - mesmo dia  -> mantém (não conta de novo)
       - dia seguinte -> incrementa
       - pulou 1+ dia -> reseta para 1
     A faixa aparece no topo do hub quando dias >= 1. */
  function _streakDiaAtual() { return Math.floor(Date.now() / 86400000); }

  var _streakAumentouAgora = false; // true se o streak subiu ao abrir o último jogo

  function _streakLer() {
    try {
      var raw = localStorage.getItem('angatuba_streak');
      if (!raw) return { dias: 0, ultimoDia: 0 };
      var obj = JSON.parse(raw);
      return { dias: Number(obj.dias) || 0, ultimoDia: Number(obj.ultimoDia) || 0 };
    } catch (e) { return { dias: 0, ultimoDia: 0 }; }
  }

  function _streakSalvar(dias, ultimoDia) {
    try { localStorage.setItem('angatuba_streak', JSON.stringify({ dias: dias, ultimoDia: ultimoDia })); } catch (e) {}
  }

  // Chamado quando a pessoa começa a jogar. Atualiza o streak conforme a data.
  // Retorna true se o streak AUMENTOU nesta chamada (pra dar feedback visual).
  function _streakRegistrar() {
    var hoje = _streakDiaAtual();
    var s = _streakLer();
    if (s.ultimoDia === hoje) {
      return false; // já contou hoje
    }
    if (s.ultimoDia === hoje - 1) {
      s.dias = s.dias + 1; // dia seguinte: continua a ofensiva
    } else {
      s.dias = 1; // primeiro dia ou quebrou a sequência
    }
    s.ultimoDia = hoje;
    _streakSalvar(s.dias, s.ultimoDia);
    return true;
  }

  // Próximo marco de dias (3, 7, 14, 30, 60, 100...) acima do valor atual.
  function _streakProxMarco(dias) {
    var marcos = [3, 7, 14, 30, 60, 100, 200, 365];
    for (var i = 0; i < marcos.length; i++) { if (marcos[i] > dias) return marcos[i]; }
    return null;
  }

  // Atualiza o chip de ofensiva do hub conforme o estado do streak
  // (textos curtos: o chip fica na barra de atalhos, ex. "1 dia · Faltam 2 pra 3").
  function _streakAtualizarFaixa(comAnimacao) {
    var faixa = document.getElementById('streak-faixa');
    if (!faixa) return;
    var s = _streakLer();
    var hoje = _streakDiaAtual();

    // Streak "vivo" = jogou hoje ou ontem. 2+ dias sem jogar = ofensiva esfriou.
    var vivo = (s.ultimoDia === hoje || s.ultimoDia === hoje - 1);

    if (s.dias <= 0) { faixa.style.display = 'none'; return; }

    var numEl = document.getElementById('streak-num');
    var subEl = document.getElementById('streak-sub');
    var chamaEl = document.getElementById('streak-chama');

    faixa.style.display = 'flex';
    faixa.classList.toggle('streak-apagada', !vivo);

    if (numEl) numEl.textContent = s.dias + (s.dias === 1 ? ' dia' : ' dias');

    if (subEl) {
      if (!vivo) {
        subEl.textContent = 'Esfriou! Jogue pra reacender';
      } else if (s.ultimoDia === hoje) {
        var proxMarco = _streakProxMarco(s.dias);
        subEl.textContent = proxMarco
          ? ('Faltam ' + (proxMarco - s.dias) + ' pra ' + proxMarco)
          : 'On fire!';
      } else {
        subEl.textContent = 'Jogue hoje!';
      }
    }

    if (comAnimacao && chamaEl) {
      chamaEl.classList.remove('streak-chama-pop'); void chamaEl.offsetWidth; chamaEl.classList.add('streak-chama-pop');
    }
  }

  /* ── Tela cheia NATIVA dos jogos ─────────────────────────────
     Usa a Fullscreen API do navegador pra colocar o hub de jogos em
     tela cheia de verdade: some a barra de status/URL do navegador e a
     navbar do app. Só funciona dentro de um gesto do usuário (por isso
     chamamos no toque que abre o jogo). Degrada em silêncio se a API
     não existir ou o navegador recusar (ex.: alguns iOS) — aí vale o
     fallback CSS games-fs-open, que já cobre a viewport.
     Prefixos: padrão + webkit (Safari/iOS antigos). */
  function _fsElemento() {
    return document.getElementById('games-hub') || document.documentElement;
  }
  function _fsAtivo() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }
  function _entrarTelaCheia() {
    if (_fsAtivo()) return;
    var el = _fsElemento();
    if (!el) return;
    try {
      var p = null;
      if (el.requestFullscreen)            p = el.requestFullscreen();
      else if (el.webkitRequestFullscreen) p = el.webkitRequestFullscreen();
      // A promessa pode rejeitar (gesto expirado, permissão); engolimos.
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } catch (e) { /* fallback CSS cobre */ }
  }
  function _sairTelaCheia() {
    if (!_fsAtivo()) return;
    try {
      if (document.exitFullscreen)            document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    } catch (e) {}
  }
  // Quando o estado de tela cheia muda, o tamanho útil da tela muda também;
  // reavisamos os jogos ativos pra redimensionar o canvas na hora (senão a
  // arena fica com o tamanho antigo até um resize manual).
  var _fsListenerOn = false;
  /* Jogo aberto guardado na sessão da aba: se o Android descartar a página
     em segundo plano e ela recarregar, app.js reabre o hub direto neste
     jogo (ver _restaurarJogoAberto em app.js). Some ao sair do jogo. */
  var _fsUltimaTrocaApp = 0, _jogoAbertoNome = null;
  function _jogoAbertoMarcar(nome) {
    _jogoAbertoNome = nome || null;
    try {
      if (nome) sessionStorage.setItem('angatuba_jogo_aberto', JSON.stringify({ n: nome, t: Date.now() }));
      else sessionStorage.removeItem('angatuba_jogo_aberto');
    } catch (e) {}
  }

  function _ligarFsListener() {
    if (_fsListenerOn) return;
    _fsListenerOn = true;
    var aoMudar = function () {
      // Se o usuário SAIU da tela cheia por gesto do sistema (back/ESC/swipe)
      // enquanto um jogo estava ativo, voltamos pro menu — senão o jogo
      // ficaria rodando num layout meia-boca. (_fsAtivo false + jogo aberto.)
      // MAS: se a aba está oculta (document.hidden), quem soltou a tela
      // cheia foi o PRÓPRIO NAVEGADOR ao perder o foco — ex.: a pessoa saiu
      // pra colar o código da sala no WhatsApp — não o usuário saindo do
      // jogo. Só tratamos como saída de verdade com a aba visível; senão
      // isso derrubava o jogo (e a sala multiplayer) toda vez que alguém
      // só trocava de app um instante.
      // No Android, ao apertar Home/trocar de app, a tela cheia sai ANTES
      // do visibilitychange avisar que a aba ficou oculta — e ao voltar o
      // evento pode chegar com a aba já visível. Em ambos os casos o jogo
      // era fechado sem a pessoa pedir. Agora a decisão espera um pouco e
      // ignora qualquer saída de tela cheia perto de uma troca de app (o
      // botão voltar do Android continua saindo do jogo pelo popstate).
      if (!_fsAtivo()) {
        setTimeout(function () {
          var hubEl = document.getElementById('games-hub');
          var jogoAberto = hubEl && hubEl.classList.contains('jogo-ativo');
          var trocouDeApp = document.hidden || !document.hasFocus() || (Date.now() - _fsUltimaTrocaApp < 2500);
          // Evita loop: _voltarAoMenu chama _sairTelaCheia, que é no-op aqui.
          if (!_fsAtivo() && jogoAberto && !trocouDeApp) _voltarAoMenu();
        }, 600);
      }
      // Deixa o layout assentar antes de medir (dois frames).
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(function () {
          requestAnimationFrame(function () { window.dispatchEvent(new Event('resize')); });
        });
      } else {
        setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 60);
      }
    };
    document.addEventListener('fullscreenchange', aoMudar);
    document.addEventListener('webkitfullscreenchange', aoMudar);

    // Ao voltar pro app com um jogo ainda ativo mas sem tela cheia (porque
    // o navegador soltou sozinho ao ir pro segundo plano), tenta reentrar —
    // silencioso se o navegador recusar, o fallback CSS já cobre a viewport.
    document.addEventListener('visibilitychange', function () {
      _fsUltimaTrocaApp = Date.now();
      var hubEl = document.getElementById('games-hub');
      var jogoAberto = hubEl && hubEl.classList.contains('jogo-ativo');
      if (document.hidden) { if (jogoAberto) _jogoAbertoMarcar(_jogoAbertoNome); return; }
      if (jogoAberto && !_fsAtivo()) _entrarTelaCheia();
    });
    window.addEventListener('blur', function () { _fsUltimaTrocaApp = Date.now(); });
  }



  function _abrirGamesHub() {
    var hub = document.getElementById('games-hub');
    if (!hub) return;
    // Item 12: a lista de lojas agora vive dentro do carrossel horizontal
    // da home (ver initHomeCarouselSwipe); escondemos o carrossel inteiro
    // (e as bolinhas do indicador) em vez da <section> isolada.
    var secao = document.getElementById('home-carousel-wrap');
    var dots  = document.getElementById('home-dots');
    var footer = document.querySelector('main.main .footer');
    if (secao)  secao.style.display = 'none';
    if (dots)   dots.style.display = 'none';
    if (footer) footer.style.display = 'none';
    var siga = document.getElementById('bloco-siga');
    if (siga) siga.style.display = 'none';
    hub.style.display = 'block';
    document.body.classList.add('games-fs-open');   // trava scroll do body (tela cheia)
    _ligarFsListener();                              // redimensiona ao entrar/sair da tela cheia nativa
    _voltarAoMenu(); // sempre abre mostrando o menu de jogos
    _gamesLimparFiltros(); // reseta busca/categoria a cada entrada no hub
    _streakAtualizarFaixa(false); // mostra a ofensiva atual (sem animar)
    _carregarAssetsJogos();  // som + efeitos (uma vez, sob demanda)
    // Firestore (ranking) + Database (sinalização multiplayer) — dispara
    // em paralelo assim que o hub abre, bem antes de terminar uma partida
    // ou entrar numa sala. Ver _carregarFirebaseJogos.
    if (typeof _carregarFirebaseJogos === 'function') _carregarFirebaseJogos().catch(function () {});
    // Remote Config (app.js): banner de evento, Corujinha e multiplicador
    // de moedas. Aplica o cache na hora e busca no Firebase em segundo
    // plano (no máx. 1x/h) — nunca trava a abertura do hub.
    if (window.AngatubaConfig && typeof window.AngatubaConfig.atualizar === 'function') window.AngatubaConfig.atualizar();
    // Fix A1.18/A1.20: se o hub fechou antes suspendeu o áudio (ver
    // _fecharGamesHub) — reabrir é, ele mesmo, um gesto do usuário, então dá
    // pra acordar o contexto na hora (cobre 'suspended' e o 'interrupted' do
    // iOS). Nas primeiras aberturas AngatubaSom ainda não existe (script
    // carregando); o listener de _ligarDestravarAudio cobre esse caso.
    if (window.AngatubaSom && typeof window.AngatubaSom._destravar === 'function') window.AngatubaSom._destravar();
    _somHubEntrar();
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch(e) { window.scrollTo(0,0); }
    // Fix: entrada no histórico pro botão "voltar" (Android) fechar o hub e
    // cair na tela inicial — sem isso, abrir o hub não empilhava nada e o
    // "voltar" saía direto do PWA.
    if (history.state?.modal !== 'jogos-hub') history.pushState({ modal: 'jogos-hub' }, '');
  }
  // Exposto pro badge da coruja no header (index.html), que abre o hub
  // direto no clique/toque, sem depender da pill de filtros.
  window._abrirGamesHub = _abrirGamesHub;

  /* ── Assets compartilhados dos jogos (som + efeitos visuais) ──
     Carregados uma única vez quando o hub abre. São leves e
     usados por vários jogos + pelo botão de som do hub, então não
     valem um lazy-load por jogo. O SW cacheia no 1º fetch.
     iOS: o AudioContext só acorda dentro de um gesto; por isso
     destravamos o áudio no 1º toque em qualquer lugar do hub. */
  var _assetsJogosCarregados = false;
  // Sons gravados do hub (ElevenLabs): baixados assim que o som.js chega,
  // pra já saírem gravados no 1º uso. Ver _ARQ em Jogos/assets/som.js.
  var _SONS_HUB = ['hub-entrar', 'card-abrir', 'moeda', 'comprar', 'equipar', 'bau-abrir', 'insignia',
    'recorde', 'vitoria', 'fim-de-jogo', 'voz-oi', 'voz-recorde', 'contagem-tick', 'contagem-ja',
    'voz-tres', 'voz-dois', 'voz-um', 'voz-ja', 'risada', 'decolar'];
  function _somHub(nome, vol) {
    var S = window.AngatubaSom;
    if (S && typeof S.tocar === 'function') { try { return S.tocar(nome, null, vol); } catch (e) {} }
    return false;
  }
  // Entrar no hub: whoosh + "Oi! Que bom te ver por aqui!" da Corujinha
  // (a voz só 1x por dia, pra não cansar).
  function _somHubEntrar() {
    _somHub('hub-entrar', 0.8);
    var hoje = new Date().toDateString(), ja = '';
    try { ja = localStorage.getItem('angatuba_voz_oi') || ''; } catch (e) {}
    if (ja === hoje || !window.AngatubaSom || !window.AngatubaSom.voz) return;
    setTimeout(function () {
      if (window.AngatubaSom.voz('oi')) { try { localStorage.setItem('angatuba_voz_oi', hoje); } catch (e) {} }
    }, 700);
  }
  function _carregarAssetsJogos() {
    if (_assetsJogosCarregados) { _sincronizarBotaoSom(); return; }
    Promise.all([
      _injetarScript('/Jogos/assets/som.min.js'),
      _injetarScript('/Jogos/assets/efeitos.min.js')
    ]).then(function () {
      _assetsJogosCarregados = true;
      _sincronizarBotaoSom();
      if (window.AngatubaSom && window.AngatubaSom.precarregar) window.AngatubaSom.precarregar(_SONS_HUB);
    }).catch(function () { _assetsJogosCarregados = false; /* permite nova tentativa na próxima abertura */ });
    _ligarDestravarAudio();
  }

  // Destrava o áudio no primeiro gesto do usuário dentro do hub.
  // Um único listener 'once' basta (o AudioContext fica acordado
  // depois disso na sessão).
  function _ligarDestravarAudio() {
    var hub = document.getElementById('games-hub');
    if (!hub || hub._audioLig) return;
    hub._audioLig = true;
    // Fix A1.16: nem pointerdown nem touchstart tinham { once: true } — em
    // aparelho com toque os dois disparam no mesmo gesto e ficavam
    // pendurados no hub pelo resto da vida da página. Agora cada um se
    // remove sozinho (once) e também remove o irmão dentro do handler.
    var destravar = function () {
      if (window.AngatubaSom && typeof window.AngatubaSom._destravar === 'function') {
        window.AngatubaSom._destravar();
      }
      hub.removeEventListener('pointerdown', destravar);
      hub.removeEventListener('touchstart', destravar);
    };
    hub.addEventListener('pointerdown', destravar, { once: true });
    hub.addEventListener('touchstart', destravar, { once: true, passive: true });
  }

  // Atualiza o ícone/estado do botão de som do hub conforme a
  // preferência atual. Chamado ao carregar os assets e ao alternar.
  function _sincronizarBotaoSom() {
    var btn = document.getElementById('games-som-btn');
    if (!btn) return;
    var ativo = !!(window.AngatubaSom && window.AngatubaSom.ativo());
    var ic = btn.querySelector('i');
    if (ic) ic.className = ativo ? 'fa fa-volume-high' : 'fa fa-volume-xmark';
    btn.setAttribute('aria-label', ativo ? 'Desligar som dos jogos' : 'Ligar som dos jogos');
    btn.setAttribute('title', ativo ? 'Som ligado' : 'Som desligado');
    btn.classList.toggle('games-som-off', !ativo);
  }

  // Liga/desliga o som dos jogos (botão do hub). Toca um bip curto
  // ao LIGAR pra dar retorno imediato (e já destrava dentro do gesto).
  function _alternarSomJogos() {
    if (!window.AngatubaSom) return;
    var agoraAtivo = window.AngatubaSom.alternar();
    _sincronizarBotaoSom();
    if (agoraAtivo && typeof window.AngatubaSom.toque === 'function') {
      window.AngatubaSom._destravar();
      window.AngatubaSom.toque();
    }
  }
  window._alternarSomJogos = _alternarSomJogos;

  function _fecharGamesHub(viaPopstate) {
    _jogoAbertoMarcar(null);
    _pararJogosExternos(); // para Speed Tap / Sequência / Voo se estavam rodando
    // Fix A1.18: suspende os dois AudioContext (som compartilhado + piano,
    // que tem o seu próprio) — sem isso o indicador de mídia do navegador
    // ficava preso ativo com a pessoa já de volta na lista de lojas.
    if (window.AngatubaSom && typeof window.AngatubaSom._suspender === 'function') window.AngatubaSom._suspender();
    if (window.PianoGame && typeof window.PianoGame.suspenderAudio === 'function') window.PianoGame.suspenderAudio();
    _sairTelaCheia();      // garante sair da tela cheia nativa
    if (typeof _rlLimparTimers === 'function') _rlLimparTimers();
    var hub = document.getElementById('games-hub');
    if (!hub) return;
    hub.style.display = 'none';
    document.body.classList.remove('games-fs-open');  // destrava scroll do body
    var secao = document.getElementById('home-carousel-wrap');
    var dots  = document.getElementById('home-dots');
    var footer = document.querySelector('main.main .footer');
    if (secao)  secao.style.display = '';
    if (dots)   dots.style.display = '';
    if (footer) footer.style.display = '';
    var siga = document.getElementById('bloco-siga');
    if (siga) siga.style.display = '';
    // Fix: desfaz a entrada do histórico ao fechar manualmente (popstate já
    // consumiu) — mesmo padrão usado nos outros modais do app.
    if (!viaPopstate && history.state?.modal === 'jogos-hub') { _popstateNosso = true; history.back(); }
  }

  // Sai por completo do hub de jogos e volta pra tela inicial (lista de
  // lojas). Fecha o hub, desmarca a pill "Joguinhos" e re-renderiza a
  // lista — o mesmo efeito de clicar de novo na pill, mas acessível de
  // dentro do próprio hub (botão no topo do menu de jogos) e do botão
  // "voltar" do Android (viaPopstate=true, ver handler de popstate).
  function _sairDosJogos(viaPopstate) {
    _fecharGamesHub(viaPopstate);
    try { document.querySelectorAll('.pill-btn').forEach(function (b) { b.classList.remove('active'); }); } catch (e) {}
    if (typeof activePillFilter !== 'undefined') activePillFilter = 'all';
    if (typeof renderLojas === 'function') renderLojas();
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
  }
  window._sairDosJogos = _sairDosJogos;

  function _gamesHubAberto() {
    var hub = document.getElementById('games-hub');
    return !!(hub && hub.style.display !== 'none' && hub.style.display !== '');
  }
  // Exposto pra os módulos de jogo externos (ex.: voo.js) checarem se o
  // hub ainda está aberto antes de reagir a resize/timers.
  window._gamesHubAberto = _gamesHubAberto;

  // Para todos os jogos externos que possam estar rodando. Cada módulo
  // só existe depois de carregado sob demanda; por isso o guard typeof.
  /* ── Presença rica (Fase 1, item 4) ───────────────────────────
     Nome legível de cada jogo do menu, pro "Jogando <nome>" que os
     amigos veem (AngatubaPresenca em app.js) e pro histórico de
     partidas do perfil (jogos sem RANK_INFO: Ping Pong, Tanques...).
     Chaves = os mesmos ids de _abrirJogo(). */
  var JOGO_NOMES = {
    quiz: 'Quiz da Coruja', speedtap: 'Pega a Coruja', sequencia: 'Sequência da Coruja',
    voo: 'Voo da Coruja', corrida: 'Corrida da Coruja', piano: 'Piano da Coruja',
    blocos: 'Blocos da Coruja', doces: 'Doces da Coruja', '2048': '2048 da Coruja',
    armadilha: 'Armadilha da Coruja', pingpong: 'Ping Pong da Coruja',
    tanques: 'Batalha de Tanques', hoquei: 'Hóquei da Coruja', party: 'Coruja Party',
    negocios: 'Negócios da Cidade', baralho: 'Baralho', corujinha: 'Corujinha',
    ritmo: 'Ritmo da Coruja', hexarena: 'Hex Arena', sinalbranco: 'Sinal Branco',
    naopare: 'Não Pare', cacafolclore: 'Guardiões do Folclore', abduzida: 'Abduzida'
  };
  var JOGO_ICOS = { pingpong: '🏓', tanques: '💥', hoquei: '🏒', ritmo: '🎵', hexarena: '⬡' };

  // nome = id do jogo aberto, ou null pra limpar. Só mexe na atividade
  // de origem 'jogo' — não apaga um "Na Biblioteca" de outra origem.
  function _presencaJogo(nome) {
    var P = window.AngatubaPresenca;
    if (!P || typeof P.atividade !== 'function') return;
    if (nome) P.atividade('jogo', nome, 'Jogando ' + (JOGO_NOMES[nome] || 'na Coruja'));
    else P.limparAtividade('jogo');
  }

  function _pararJogosExternos() {
    // Toda saída de jogo passa por aqui (voltar ao menu, fechar o hub,
    // abrir perfil/ranking/loja) — é o ponto único pra tirar o "Jogando".
    _presencaJogo(null);
    if (window.SpeedTapGame  && typeof window.SpeedTapGame.parar  === 'function') window.SpeedTapGame.parar();
    if (window.SequenciaGame && typeof window.SequenciaGame.parar === 'function') window.SequenciaGame.parar();
    if (window.VooGame       && typeof window.VooGame.parar       === 'function') window.VooGame.parar();
    if (window.CorridaGame   && typeof window.CorridaGame.parar   === 'function') window.CorridaGame.parar();
    if (window.PianoGame     && typeof window.PianoGame.parar     === 'function') window.PianoGame.parar();
    if (window.RitmoGame     && typeof window.RitmoGame.parar     === 'function') window.RitmoGame.parar();
    if (window.PingPongGame  && typeof window.PingPongGame.parar  === 'function') window.PingPongGame.parar();
    if (window.TanquesGame   && typeof window.TanquesGame.parar   === 'function') window.TanquesGame.parar();
    if (window.HoqueiGame    && typeof window.HoqueiGame.parar    === 'function') window.HoqueiGame.parar();
    // Puff/Ervilhas só existem dentro de uma rodada de Party (container,
    // não tela própria) — ver A2.2. PartyGame.parar(), logo abaixo, já
    // chama isto por conta própria; aqui cobre a saída pelo botão genérico
    // quando por algum motivo o Party não tiver rodado sua própria limpeza.
    if (window.PuffGame      && typeof window.PuffGame.parar      === 'function') window.PuffGame.parar();
    if (window.ErvilhasGame  && typeof window.ErvilhasGame.parar  === 'function') window.ErvilhasGame.parar();
    if (window.HexArenaGame  && typeof window.HexArenaGame.parar  === 'function') window.HexArenaGame.parar();
    if (window.BlocosGame    && typeof window.BlocosGame.parar    === 'function') window.BlocosGame.parar();
    if (window.DocesGame     && typeof window.DocesGame.parar     === 'function') window.DocesGame.parar();
    if (window.Game2048      && typeof window.Game2048.parar      === 'function') window.Game2048.parar();
    if (window.ArmadilhaGame && typeof window.ArmadilhaGame.parar === 'function') window.ArmadilhaGame.parar();
    if (window.SinalBrancoGame && typeof window.SinalBrancoGame.parar === 'function') window.SinalBrancoGame.parar();
    if (window.NaoPareGame   && typeof window.NaoPareGame.parar   === 'function') window.NaoPareGame.parar();
    if (window.CacaFolcloreGame && typeof window.CacaFolcloreGame.parar === 'function') window.CacaFolcloreGame.parar();
    if (window.AbduzidaGame  && typeof window.AbduzidaGame.parar  === 'function') window.AbduzidaGame.parar();
    if (window.CorujinhaGame && typeof window.CorujinhaGame.parar === 'function') window.CorujinhaGame.parar();
    // Negócios da Cidade: parar() só mata timers e fecha modal — a partida
    // em andamento sobrevive de propósito, pra quem sai pro menu por engano
    // conseguir voltar de onde parou (ver _retomar em negocios.js).
    if (window.NegociosGame  && typeof window.NegociosGame.parar  === 'function') window.NegociosGame.parar();
    // Coruja Party: sem isto, sair da lobby pelo botão genérico (em vez
    // das telas próprias do Party) não avisava o Firebase — a sala
    // ficava fantasma na lista pública. Ver PartyGame.parar em party.js.
    if (window.PartyGame     && typeof window.PartyGame.parar     === 'function') window.PartyGame.parar();
    // Jogos de Baralho: mesmo motivo do Coruja Party acima — sem isto, sair
    // pelo botão genérico não avisava o Firebase e a sala ficava fantasma
    // na lista pública. Ver BaralhoGame.parar em baralho.js.
    if (window.BaralhoGame   && typeof window.BaralhoGame.parar   === 'function') window.BaralhoGame.parar();
  }

  /* -- Roteador de jogos: menu <-> tela de cada jogo -- */
  var _quizJaCarregadoNaTela = false; // lazy-load do quiz só quando abre a tela dele

  // Avatar do header do hub (abre Meu Perfil). Mesmo avatar do Ranking/
  // Perfil: foto se logado, senão iniciais com cor derivada do uid.
  function _ghAvatarAtualizar() {
    var el = document.getElementById('gh-avatar');
    if (!el || typeof _rankAvatar !== 'function') return;
    var logado = (typeof _cliUser !== 'undefined' && !!_cliUser);
    var nome = (typeof cliNomeExibicao === 'function' && cliNomeExibicao()) || (logado ? 'Jogador' : 'Visitante');
    el.innerHTML = _rankAvatar({ uid: logado ? _cliUser.uid : '', nome: nome, photoURL: logado ? _cliUser.photoURL : '' }, 'gh-avatar');
  }

  function _voltarAoMenu() {
    _jogoAbertoMarcar(null);
    // Loja de skins aberta dentro do jogo: o "voltar" do Android (entrada
    // 'lojajogo' já consumida) fecha só a loja e fica no jogo. Saída por
    // outro caminho fecha a loja e desfaz as 2 entradas (lojajogo + jogo).
    var _saiuDaLojaJogo = false;
    if (_lojaJogoAtual) {
      if (!(history.state && history.state.modal === 'lojajogo')) { lojaJogoFechar(true); return; }
      lojaJogoFechar(true);
      _saiuDaLojaJogo = true;
    }
    _pararJogosExternos();
    // Menu unificado (AngatubaJogoMenu): nenhuma tela fica em modo partida
    // nem com o overlay aberto ao voltar pro menu de jogos.
    if (window.AngatubaJogoMenu) window.AngatubaJogoMenu.resetar();
    // Sai da tela cheia nativa ao voltar pro menu de jogos (o menu rola e
    // não precisa/quer tela cheia travada).
    _sairTelaCheia();
    // Volta a mostrar o cabeçalho/ranking do hub (sai do estado "jogo ativo").
    var hubEl = document.getElementById('games-hub');
    if (hubEl) hubEl.classList.remove('jogo-ativo');
    if (typeof _rlLimparTimers === 'function') _rlLimparTimers();
    var menu = document.getElementById('games-menu');
    var telas = document.querySelectorAll('.jogo-tela');
    for (var i = 0; i < telas.length; i++) telas[i].style.display = 'none';
    if (menu) menu.style.display = '';
    _gamesFavAplicarOrdem();
    _gamesAplicarFiltro();
    // Atualiza a faixa de ofensiva; anima a chama se subiu nesta visita.
    _streakAtualizarFaixa(_streakAumentouAgora);
    _streakAumentouAgora = false;
    _ghAvatarAtualizar(); // avatar do header (reflete login feito no Ranking/Perfil)
    // Fix A1.15: desfaz o pushState({modal:'jogo'}) de _abrirJogo ao sair do
    // jogo por qualquer caminho que não seja o botão "voltar" do Android
    // (que já consumiu a entrada sozinho) — mesmo padrão dos outros modais.
    if (history.state?.modal === 'jogo') { _popstateNosso = true; history.back(); }
    else if (_saiuDaLojaJogo && history.state?.modal === 'lojajogo') { _popstateNosso = true; history.go(-2); }
  }

  /* ══════════════════════════════════════════════════════════════
     BUSCA + FILTRO DE CATEGORIA (grid de jogos redesenhado)
     Filtra os cards de #games-menu por texto (data-nome/data-desc)
     e por categoria (data-cat), combinando os dois critérios.
  ══════════════════════════════════════════════════════════════ */
  var _gamesCatAtual = 'todos';
  function _gamesAplicarFiltro() {
    var termo = (document.getElementById('games-search-input') || {}).value || '';
    termo = termo.toLowerCase().trim();
    var cards = document.querySelectorAll('#games-menu .game-card');
    var visiveis = 0;
    cards.forEach(function (c) {
      var cat = c.getAttribute('data-cat') || '';
      var nome = c.getAttribute('data-nome') || '';
      var desc = c.getAttribute('data-desc') || '';
      var fav = c.querySelector('.gc-fav');
      var jogoId = fav ? fav.getAttribute('data-jogo') : '';
      var passaCat = _gamesCatAtual === 'favoritos'
        ? _gamesFavIs(jogoId)
        : (_gamesCatAtual === 'todos' || cat === _gamesCatAtual);
      var passaBusca = !termo || nome.indexOf(termo) !== -1 || desc.indexOf(termo) !== -1;
      // .rc-oculto: jogo desligado pelo Remote Config (ver _rcAplicar em app.js).
      var mostra = passaCat && passaBusca && !c.classList.contains('rc-oculto');
      c.style.display = mostra ? '' : 'none';
      if (mostra) visiveis++;
    });
    var vazio = document.getElementById('games-empty');
    if (vazio) vazio.style.display = visiveis === 0 ? 'flex' : 'none';
  }
  window._gamesFiltrar = _gamesAplicarFiltro;

  function _gamesFiltrarCat(cat, btn) {
    _gamesCatAtual = cat;
    document.querySelectorAll('.games-cat-chip').forEach(function (b) { b.classList.remove('games-cat-ativa'); });
    if (btn) btn.classList.add('games-cat-ativa');
    _gamesAplicarFiltro();
  }
  window._gamesFiltrarCat = _gamesFiltrarCat;

  function _gamesLimparFiltros() {
    var input = document.getElementById('games-search-input');
    if (input) input.value = '';
    _gamesFavAplicarOrdem();
    _gamesFavAtualizarEstrelas();
    var todosBtn = document.querySelector('.games-cat-chip[data-cat="todos"]');
    _gamesFiltrarCat('todos', todosBtn);
  }
  window._gamesLimparFiltros = _gamesLimparFiltros;

  /* ══════════════════════════════════════════════════════════════
     FAVORITOS DOS JOGOS (estrela nos cards)
     Persistência local (localStorage) — sem Firestore. A pessoa
     favorita/desfavorita pelo botão .gc-fav de cada card; os
     favoritos sobem pro topo do menu "Todos" e ganham a categoria
     própria "favoritos" nos chips (ver _gamesAplicarFiltro acima).
  ══════════════════════════════════════════════════════════════ */
  var GAMES_FAV_KEY = 'angatuba_jogos_favoritos';

  function _gamesFavGet() {
    try {
      var arr = JSON.parse(localStorage.getItem(GAMES_FAV_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }

  function _gamesFavSet(arr) {
    try { localStorage.setItem(GAMES_FAV_KEY, JSON.stringify(arr)); } catch (e) {}
  }

  function _gamesFavIs(id) {
    return _gamesFavGet().indexOf(id) !== -1;
  }

  // Adiciona ou remove o id da lista de favoritos; devolve se ficou
  // favorito (true) ou não (false) depois do toggle.
  function _gamesFavToggle(id) {
    var arr = _gamesFavGet();
    var i = arr.indexOf(id);
    if (i === -1) { arr.push(id); _gamesFavSet(arr); return true; }
    arr.splice(i, 1);
    _gamesFavSet(arr);
    return false;
  }

  // Reordena os cards de #games-menu: favoritos primeiro (na ordem em
  // que estão salvos), depois o resto na ordem original do DOM.
  function _gamesFavAplicarOrdem() {
    var menu = document.getElementById('games-menu');
    if (!menu) return;
    var cards = Array.prototype.slice.call(menu.querySelectorAll('.game-card'));
    if (!cards.length) return;
    var restantes = cards.slice();
    var frag = document.createDocumentFragment();
    _gamesFavGet().forEach(function (id) {
      for (var i = 0; i < restantes.length; i++) {
        var fav = restantes[i].querySelector('.gc-fav');
        if (fav && fav.getAttribute('data-jogo') === id) {
          frag.appendChild(restantes[i]);
          restantes.splice(i, 1);
          break;
        }
      }
    });
    restantes.forEach(function (c) { frag.appendChild(c); });
    menu.appendChild(frag);
  }
  window._gamesFavAplicarOrdem = _gamesFavAplicarOrdem;

  // Atualiza a classe visual (estrela dourada) de todos os botões de
  // favorito conforme o estado salvo — usado ao (re)entrar no hub.
  function _gamesFavAtualizarEstrelas() {
    document.querySelectorAll('#games-menu .gc-fav').forEach(function (btn) {
      btn.classList.toggle('favoritado', _gamesFavIs(btn.getAttribute('data-jogo')));
    });
  }
  window._gamesFavAtualizarEstrelas = _gamesFavAtualizarEstrelas;

  // Clique/toque na estrela de um card: favorita ou desfavorita,
  // atualiza a estrela, reordena a lista e reaplica o filtro atual.
  function _gamesFavToggleUI(btn) {
    var id = btn && btn.getAttribute('data-jogo');
    if (!id) return;
    var ficouFav = _gamesFavToggle(id);
    btn.classList.toggle('favoritado', ficouFav);
    _gamesFavAplicarOrdem();
    _gamesAplicarFiltro();
  }
  window._gamesFavToggleUI = _gamesFavToggleUI;

  /* ══════════════════════════════════════════════════════════════
     LOADER DE JOGOS SOB DEMANDA (_jogoLoader)
     Jogos pesados vivem em /jogos/<nome>.js (+ .css) e só são
     baixados quando o usuário abre o jogo pela primeira vez. Depois,
     o Service Worker cacheia e a abertura é instantânea.
     Cada jogo externo expõe um objeto global (ex.: window.VooGame)
     com { preparar, comecar, parar }.
  ══════════════════════════════════════════════════════════════ */
  var JOGOS_EXTERNOS = {
    voo: { js: '/Jogos/voo.min.js', css: '/Jogos/voo.css', global: 'VooGame' },
    speedtap: { js: '/Jogos/speedtap.min.js', css: '/Jogos/speedtap.css', global: 'SpeedTapGame' },
    sequencia: { js: '/Jogos/sequencia.min.js', css: '/Jogos/sequencia.css', global: 'SequenciaGame' },
    corrida: { js: '/Jogos/corrida.min.js', css: '/Jogos/corrida.css', global: 'CorridaGame' },
    piano: { js: '/Jogos/piano.min.js', css: '/Jogos/piano.css', global: 'PianoGame' },
    // Ritmo da Coruja (estilo osu!mania, 4 colunas). As músicas (/musicas/*.mp3)
    // e os beatmaps (/Jogos/ritmo/beatmaps/*.json) são baixados só quando a
    // pessoa escolhe a música — o SW guarda o MP3 no CACHE_JOGOS sozinho.
    ritmo: { js: '/Jogos/ritmo.min.js', css: '/Jogos/ritmo.css', global: 'RitmoGame' },
    // Ping Pong depende de Jogos/multiplayer.js (AngatubaMP), carregado
    // sob demanda pelo _jogoLoader (ver flag mp abaixo) — infraestrutura
    // leve e compartilhável com futuros jogos, sem custar nada em quem
    // nunca abre jogo nenhum.
    pingpong: { js: '/Jogos/pingpong.min.js', css: '/Jogos/pingpong.css', global: 'PingPongGame', mp: true },
    // Batalha de Tanques também depende de Jogos/multiplayer.js (AngatubaMP),
    // carregado sob demanda pelo _jogoLoader (ver flag mp abaixo) — mesma
    // infraestrutura do Ping Pong.
    tanques: { js: '/Jogos/tanques.min.js', css: '/Jogos/tanques.css', global: 'TanquesGame', mp: true },
    // Hóquei da Coruja (air hockey 1x1): também depende de
    // Jogos/multiplayer.js (AngatubaMP) — mesmo esquema do Ping Pong.
    hoquei: { js: '/Jogos/hoquei.min.js', css: '/Jogos/hoquei.css', global: 'HoqueiGame', mp: true },
    // Coruja Party (2-4 jogadores): fala direto com o Firebase Realtime
    // Database, não usa AngatubaMP (que é só 1x1). Ver Jogos/party.js.
    party: { js: '/Jogos/party.min.js', css: '/Jogos/party.css', global: 'PartyGame' },
    // Puff e Ervilhas (módulos antigos, um jogador por tela): desde o SW
    // v488 a Party usa as versões com todo mundo na mesma cena, dentro do
    // maquina.js. Ficam aqui pra um modo solo futuro.
    puff: { js: '/Jogos/puff.min.js', css: '/Jogos/puff.css', global: 'PuffGame' },
    ervilhas: { js: '/Jogos/ervilhas.min.js', css: '/Jogos/ervilhas.css', global: 'ErvilhasGame' },
    // Hex Arena: modo "módulo" do Coruja Party (todo mundo no mesmo jogo,
    // arena hexagonal). Sem tela nem card próprios — party.js carrega via
    // window._jogoLoader('hexarena') e monta em #pty-arena-container.
    hexarena: { js: '/Jogos/hexarena.min.js', css: '/Jogos/hexarena.css', global: 'HexArenaGame' },
    // A Máquina da Coruja: os minigames estilo Machine Party (Lâminas,
    // Escada, Piso, Esteira, Empurra-Empurra, Campo Minado, Túnel, Puff,
    // Ervilhas) num módulo só, mesmo contrato
    // "container" do Puff — party.js chama render(container, {jogo, ...}).
    maquina: { js: '/Jogos/maquina.min.js', css: '/Jogos/maquina.css', global: 'MaquinaGame' },
    // Blocos da Coruja e Doces da Coruja: solo com fases (não entram na
    // pool do Coruja Party). Ranking = maior fase concluída.
    blocos: { js: '/Jogos/blocos.min.js', css: '/Jogos/blocos.css', global: 'BlocosGame' },
    doces: { js: '/Jogos/doces.min.js', css: '/Jogos/doces.css', global: 'DocesGame' },
    // 2048 da Coruja: solo sem fases (corrida única, sem "vitória final"
    // que trava o jogo) — ranking = maior pontuação, igual a Voo/Piano.
    '2048': { js: '/Jogos/2048.min.js', css: '/Jogos/2048.css', global: 'Game2048' },
    // Corujinha: slot 3×3 da coruja (moedas/cosméticos, 100% local). Monta
    // tudo em #corujinha-root — ver Jogos/corujinha.js.
    corujinha: { js: '/Jogos/corujinha.min.js', css: '/Jogos/corujinha.css', global: 'CorujinhaGame' },
    // Armadilha da Coruja: platformer de armadilhas (estilo Level Devil),
    // solo com 3 fases, sem ranking. Desenha tudo em #armadilha-root.
    armadilha: { js: '/Jogos/armadilha.min.js', css: '/Jogos/armadilha.css', global: 'ArmadilhaGame' },
    // Sinal Branco: aventura de mistério em 1ª pessoa (cenas ilustradas,
    // celular deitado). Solo, sem ranking por enquanto. Monta tudo em
    // #sinalbranco-root — ver Jogos/sinalbranco.js e o doc do projeto
    // claude/sinal-branco-biblia.md.
    sinalbranco: { js: '/Jogos/sinalbranco.min.js', css: '/Jogos/sinalbranco.css', global: 'SinalBrancoGame' },
    // Não Pare: terror ao volante em 3D (Three.js), solo, celular deitado.
    // O próprio naopare.js carrega /Jogos/vendor/three-naopare.min.js e
    // monta tudo em #naopare-root — ver doc claude/nao-pare-mecanicas.md.
    naopare: { js: '/Jogos/naopare.min.js', css: '/Jogos/naopare.css', global: 'NaoPareGame' },
    // Abduzida: metroidvania 2.5D de terror cósmico (Three.js), solo, celular
    // deitado. Monta tudo em #abduzida-root; save em angatuba_abduzida_save1
    // (vai junto no save da nuvem) — ver claude/jogo-alienigena-design.md.
    abduzida: { js: '/Jogos/abduzida.min.js', css: '/Jogos/abduzida.css', global: 'AbduzidaGame' },
    // Caça Folclore: coleta de criaturas do folclore em pixel art (canvas), solo,
    // celular deitado. Roda num iframe de /Jogos/caca-folclore/index.html.
    cacafolclore: { js: '/Jogos/cacafolclore.min.js', css: '/Jogos/cacafolclore.css', global: 'CacaFolcloreGame' },
    // Negócios da Cidade: banco imobiliário de Angatuba, 2 a 8 pessoas no
    // MESMO aparelho (passa-o-celular). Não usa AngatubaMP (não é 1x1 em
    // rede) nem ranking: não existe pontuação individual, o placar é a
    // própria partida. Monta tudo em #negocios-root — ver Jogos/negocios.js.
    negocios: { js: '/Jogos/negocios.min.js', css: '/Jogos/negocios.css', global: 'NegociosGame' },
    // Jogos de Baralho: hub + sistema de salas (Firebase RTDB), no mesmo
    // espírito do Coruja Party mas com estado jogada a jogada validado
    // pelo anfitrião — ver Jogos/baralho.js. Truco Paulista e Uno são os
    // modos de hoje; NENHUM tem tela nem card próprios (mesmo esquema do
    // Puff/Ervilhas dentro do party.js) — baralho.js carrega cada um sob
    // demanda via window._jogoLoader('truco'|'uno') assim que o hub de
    // baralho abre.
    baralho: { js: '/Jogos/baralho.min.js', css: '/Jogos/baralho.css', global: 'BaralhoGame' },
    truco: { js: '/Jogos/truco.min.js', css: '/Jogos/truco.css', global: 'TrucoGame' },
    uno: { js: '/Jogos/uno.min.js', css: '/Jogos/uno.css', global: 'UnoGame' }
  };
  var _jogosCarregados = {};   // nome -> true quando js+css já injetados

  /* ── Cache sob demanda dos assets dos jogos (offline de verdade) ──
     Lista, por jogo, os arquivos pesados (sprites, sons, músicas,
     vídeos) que vivem em /Jogos/assets/<jogo>/ (+ o js/css do próprio
     jogo e o multiplayer.min.js quando o jogo usa AngatubaMP). Jogos
     sem assets pesados (piano = Web Audio, speedtap, sequencia, quiz,
     2048, truco, uno...) não precisam de entrada aqui — o SW já
     cacheia js/css deles no cache principal via stale-while-revalidate.
     Quem consome esta lista é o _jogosCacheAssets logo abaixo. */
  var JOGOS_ASSETS = {
    sinalbranco: [
      '/Jogos/sinalbranco.min.js', '/Jogos/sinalbranco.css',
      '/Jogos/assets/sinalbranco/heliponto-v1.webp',
      '/Jogos/assets/sinalbranco/helicoptero-v2.webp',
      '/Jogos/assets/sinalbranco/ato3-escadaria-v1.webp',
      '/Jogos/assets/sinalbranco/ato3-salao-v1.webp',
      '/Jogos/assets/sinalbranco/ato3-monolitos-v1.webp',
      '/Jogos/assets/sinalbranco/ato3-monolitos-solto-v1.webp',
      '/Jogos/assets/sinalbranco/ato3-ressonancia-v1.webp',
      '/Jogos/assets/sinalbranco/ato3-ressonancia-errada-v1.webp',
      '/Jogos/assets/sinalbranco/ato3-mirante-v1.webp',
      '/Jogos/assets/sinalbranco/ato3-mirante-luz-v1.webp',
      '/Jogos/assets/sinalbranco/ato3-nucleo-v1.webp',
      '/Jogos/assets/sinalbranco/item-caderneta-v1.webp',
      '/Jogos/assets/sinalbranco/item-notas-v1.webp',
      '/Jogos/assets/sinalbranco/item-cartaomem-v1.webp',
      '/Jogos/assets/sinalbranco/item-pasta-v1.webp',
      '/Jogos/assets/sinalbranco/item-oculos-v1.webp',
      '/Jogos/assets/sinalbranco/item-chavereator-v1.webp',
      '/Jogos/assets/sinalbranco/item-disco-v1.webp',
      '/Jogos/assets/sinalbranco/item-crachaconselho-v1.webp',
      '/Jogos/assets/sinalbranco/item-envelope-v1.webp',
      '/Jogos/assets/sinalbranco/ato4-transmissao-v1.webp',
      '/Jogos/assets/sinalbranco/ato4-reatores-v1.webp',
      '/Jogos/assets/sinalbranco/ato4-fim-revelacao-v1.webp',
      '/Jogos/assets/sinalbranco/ato4-fim-abrir-v1.webp',
      '/Jogos/assets/sinalbranco/ato4-fim-transmitir-v1.webp',
      '/Jogos/assets/sinalbranco/ato4-fim-soterrar-v2.webp',
      '/Jogos/assets/sinalbranco/ato5-crista-v1.webp',
      '/Jogos/assets/sinalbranco/ato5-posto-v1.webp',
      '/Jogos/assets/sinalbranco/ato5-equipamentos-v1.webp',
      '/Jogos/assets/sinalbranco/ato5-quarto-v1.webp',
      '/Jogos/assets/sinalbranco/ato5-galeria-v1.webp',
      '/Jogos/assets/sinalbranco/ato5-camara-v1.webp',
      '/Jogos/assets/sinalbranco/item-fragmento-v1.webp',
      '/Jogos/assets/sinalbranco/entrada-v1.webp',
      '/Jogos/assets/sinalbranco/refeitorio-v1.webp',
      '/Jogos/assets/sinalbranco/corredor-v1.webp',
      '/Jogos/assets/sinalbranco/quarto-v1.webp',
      '/Jogos/assets/sinalbranco/lab-v1.webp',
      '/Jogos/assets/sinalbranco/radio-v1.webp',
      '/Jogos/assets/sinalbranco/gerador-escuro-v1.webp',
      '/Jogos/assets/sinalbranco/gerador-ligado-v1.webp',
      '/Jogos/assets/sinalbranco/item-multimetro-v1.webp',
      '/Jogos/assets/sinalbranco/item-lanterna-v1.webp',
      '/Jogos/assets/sinalbranco/item-bilhete-v1.webp',
      '/Jogos/assets/sinalbranco/item-chaves-v1.webp',
      '/Jogos/assets/sinalbranco/item-gravador-v1.webp',
      '/Jogos/assets/sinalbranco/item-fusivel-v1.webp',
      // Ato 2
      '/Jogos/assets/sinalbranco/almoxarifado-v1.webp',
      '/Jogos/assets/sinalbranco/almoxarifado-aberto-v1.webp',
      '/Jogos/assets/sinalbranco/elevador-v1.webp',
      '/Jogos/assets/sinalbranco/servico-v1.webp',
      '/Jogos/assets/sinalbranco/servidores-v1.webp',
      '/Jogos/assets/sinalbranco/arquivo-v1.webp',
      '/Jogos/assets/sinalbranco/biolab-v1.webp',
      '/Jogos/assets/sinalbranco/porta-antiga-v1.webp',
      '/Jogos/assets/sinalbranco/porta-aberta-v1.webp',
      '/Jogos/assets/sinalbranco/terminal-antigo-v1.webp',
      '/Jogos/assets/sinalbranco/item-pecabra-v1.webp',
      '/Jogos/assets/sinalbranco/item-valvula-v1.webp',
      '/Jogos/assets/sinalbranco/item-cracha-vermelho-v1.webp',
      '/Jogos/assets/sinalbranco/item-fita-v1.webp',
      '/Jogos/assets/sinalbranco/item-polaroid-v1.webp',
      '/Jogos/assets/sinalbranco/item-mapa-v1.webp',
      '/Jogos/assets/sinalbranco/item-frasco-v1.webp',
      '/Jogos/assets/sinalbranco/item-cartao-v1.webp',
      // sons e vozes (ElevenLabs)
      '/Jogos/assets/sinalbranco/sfx/coro-loop.mp3',
      '/Jogos/assets/sinalbranco/sfx/rotor-loop.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-coro-pedido1a-v1.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-coro-pedido2a-v1.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-coro-pedido2b-v1.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-coro-pedido3a-v1.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-audio_mae-v1.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-central-posto-v1.mp3',
      '/Jogos/assets/sinalbranco/sfx/estatica-loop.mp3',
      '/Jogos/assets/sinalbranco/sfx/gerador-liga.mp3',
      '/Jogos/assets/sinalbranco/sfx/gerador-loop.mp3',
      '/Jogos/assets/sinalbranco/sfx/gravador.mp3',
      '/Jogos/assets/sinalbranco/sfx/interior-loop.mp3',
      '/Jogos/assets/sinalbranco/sfx/lanterna.mp3',
      '/Jogos/assets/sinalbranco/sfx/luzes.mp3',
      '/Jogos/assets/sinalbranco/sfx/papel.mp3',
      '/Jogos/assets/sinalbranco/sfx/passos-metal.mp3',
      '/Jogos/assets/sinalbranco/sfx/passos-neve.mp3',
      '/Jogos/assets/sinalbranco/sfx/peca.mp3',
      '/Jogos/assets/sinalbranco/sfx/pegar.mp3',
      '/Jogos/assets/sinalbranco/sfx/porta.mp3',
      '/Jogos/assets/sinalbranco/sfx/revelacao.mp3',
      '/Jogos/assets/sinalbranco/sfx/sinal-ok.mp3',
      '/Jogos/assets/sinalbranco/sfx/vento-loop.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-audio_ingrid-v3.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-sinal-v2.mp3',
      '/Jogos/assets/sinalbranco/sfx/elevador-loop.mp3',
      '/Jogos/assets/sinalbranco/sfx/elevador-freio.mp3',
      '/Jogos/assets/sinalbranco/sfx/faisca.mp3',
      '/Jogos/assets/sinalbranco/sfx/porta-pedra.mp3',
      '/Jogos/assets/sinalbranco/sfx/cabra.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-fita_kazuo-v2.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-central-abertura-v1.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-central-guia-v1.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-central-otimo-v1.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-central-quadro-v1.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-central-desca-v1.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-audio_ingrid_final-v1.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-central-suba-v1.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-central-treze-v1.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-central-primeiro-v1.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-central-chegou-v1.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-coro-pedido1b-v1.mp3',
      '/Jogos/assets/sinalbranco/sfx/voz-coro-pedido3b-v1.mp3',
      // retratos dos personagens
      '/Jogos/assets/sinalbranco/ret-teo-neutro-v2.webp',
      '/Jogos/assets/sinalbranco/ret-teo-tenso-v2.webp',
      '/Jogos/assets/sinalbranco/ret-teo-confuso-v2.webp',
      '/Jogos/assets/sinalbranco/ret-teo-obediente-v2.webp',
      '/Jogos/assets/sinalbranco/ret-teo-fundido-v2.webp',
      '/Jogos/assets/sinalbranco/ret-ingrid-serena-v2.webp',
      '/Jogos/assets/sinalbranco/ret-ingrid-obsessiva-v2.webp',
      '/Jogos/assets/sinalbranco/ret-ingrid-assustada-v2.webp',
      '/Jogos/assets/sinalbranco/ret-ingrid-transe-v2.webp',
      '/Jogos/assets/sinalbranco/ret-kazuo-tecnico-v2.webp',
      '/Jogos/assets/sinalbranco/ret-kazuo-desconfiado-v2.webp',
      '/Jogos/assets/sinalbranco/ret-kazuo-cansado-v2.webp',
      '/Jogos/assets/sinalbranco/ret-mira-curiosa-v2.webp',
      '/Jogos/assets/sinalbranco/ret-mira-perturbada-v2.webp',
      '/Jogos/assets/sinalbranco/ret-mira-firme-v2.webp',
      '/Jogos/assets/sinalbranco/ret-pavel-paranoico-v2.webp',
      '/Jogos/assets/sinalbranco/ret-pavel-arrependido-v2.webp'
    ],
    cacafolclore: [
      '/Jogos/cacafolclore.min.js', '/Jogos/cacafolclore.css', '/Jogos/caca-folclore/index.html'
    ],
    abduzida: [
      '/Jogos/abduzida.min.js', '/Jogos/abduzida.css', '/Jogos/vendor/three-naopare.min.js?v=187b',
      '/Jogos/assets/abduzida/cre-v1.webp',
      '/Jogos/assets/abduzida/fx-v1.webp',
      '/Jogos/assets/abduzida/pen-v1.webp',
      '/Jogos/assets/abduzida/pontas-v1.webp',
      '/Jogos/assets/abduzida/veia-v1.webp',
      '/Jogos/assets/abduzida/sons/gemido1-v1.mp3',
      '/Jogos/assets/abduzida/sons/gemido2-v1.mp3',
      '/Jogos/assets/abduzida/sons/gosma1-v1.mp3',
      '/Jogos/assets/abduzida/sons/gota1-v1.mp3',
      '/Jogos/assets/abduzida/sons/gota2-v1.mp3',
      '/Jogos/assets/abduzida/sons/gota3-v1.mp3',
      '/Jogos/assets/abduzida/sons/passo1-v1.mp3',
      '/Jogos/assets/abduzida/sons/passo2-v1.mp3',
      '/Jogos/assets/abduzida/sons/passo3-v1.mp3',
      '/Jogos/assets/abduzida/sons/pouso1-v1.mp3',
      '/Jogos/assets/abduzida/sons/pouso2-v1.mp3',
      '/Jogos/assets/abduzida/sons/range1-v1.mp3',
      '/Jogos/assets/abduzida/sons/range2-v1.mp3',
      '/Jogos/assets/abduzida/sons/respira1-v1.mp3',
      '/Jogos/assets/abduzida/sons/respira2-v1.mp3',
      '/Jogos/assets/abduzida/borda-v1.webp', '/Jogos/assets/abduzida/casulo-v1.webp', '/Jogos/assets/abduzida/casulovazio-v1.webp',
      '/Jogos/assets/abduzida/chao-v1.webp', '/Jogos/assets/abduzida/coisaarrasta-v1.webp', '/Jogos/assets/abduzida/coisaespera-v1.webp',
      '/Jogos/assets/abduzida/coisainvestida-v1.webp', '/Jogos/assets/abduzida/coruja-andar-v1.webp', '/Jogos/assets/abduzida/coruja-parado-v1.webp',
      '/Jogos/assets/abduzida/coruja-planar-v1.webp', '/Jogos/assets/abduzida/coruja-v1.webp', '/Jogos/assets/abduzida/enf-costela-v1.webp',
      '/Jogos/assets/abduzida/enf-jarra1-v1.webp', '/Jogos/assets/abduzida/enf-jarra2-v1.webp', '/Jogos/assets/abduzida/enf-ovos-v1.webp',
      '/Jogos/assets/abduzida/enf-tubos-v1.webp', '/Jogos/assets/abduzida/enf-vagem-v1.webp', '/Jogos/assets/abduzida/frente-v1.webp',
      '/Jogos/assets/abduzida/fundo-abismo-v1.webp', '/Jogos/assets/abduzida/fundo-casulo-v1.webp',
      '/Jogos/assets/abduzida/fundo-esconderijo-v1.webp', '/Jogos/assets/abduzida/fundo-fuga-v1.webp', '/Jogos/assets/abduzida/fundo-ninho-v1.webp',
      '/Jogos/assets/abduzida/fundo-pena-v1.webp', '/Jogos/assets/abduzida/fundo-poco-v1.webp', '/Jogos/assets/abduzida/fundo-prateleiras-v1.webp',
      '/Jogos/assets/abduzida/fundo-v1.webp', '/Jogos/assets/abduzida/larva1-v1.webp', '/Jogos/assets/abduzida/larva2-v1.webp',
      '/Jogos/assets/abduzida/larva3-v1.webp', '/Jogos/assets/abduzida/meio-v1.webp', '/Jogos/assets/abduzida/ninho-v1.webp',
      '/Jogos/assets/abduzida/parede-v1.webp', '/Jogos/assets/abduzida/pena-v1.webp', '/Jogos/assets/abduzida/sons/amb-nave-v1.mp3',
      '/Jogos/assets/abduzida/sons/arrasto-v1.mp3', '/Jogos/assets/abduzida/sons/casulo-v1.mp3', '/Jogos/assets/abduzida/sons/chiado-v1.mp3',
      '/Jogos/assets/abduzida/sons/fungo-v1.mp3', '/Jogos/assets/abduzida/sons/golpe-v1.mp3', '/Jogos/assets/abduzida/sons/inspira-v1.mp3',
      '/Jogos/assets/abduzida/sons/pegou-v1.mp3', '/Jogos/assets/abduzida/sons/rugido-v1.mp3', '/Jogos/assets/abduzida/teto-v1.webp',
      '/Jogos/assets/abduzida/olho-v1.webp', '/Jogos/assets/abduzida/dedo-v1.webp', '/Jogos/assets/abduzida/membrana-v1.webp', '/Jogos/assets/abduzida/mao-v1.webp',
      '/Jogos/assets/abduzida/bicho-galinha-v1.webp', '/Jogos/assets/abduzida/bicho-tatu-v1.webp', '/Jogos/assets/abduzida/bicho-capivara-v1.webp',
      '/Jogos/assets/abduzida/fundo-galeria-v1.webp', '/Jogos/assets/abduzida/fundo-mao-v1.webp',
      '/Jogos/assets/abduzida/sons/olho-v1.mp3', '/Jogos/assets/abduzida/sons/dedo-v1.mp3', '/Jogos/assets/abduzida/sons/membrana-v1.mp3',
      '/Jogos/assets/abduzida/sons/mao-v1.mp3', '/Jogos/assets/abduzida/sons/piado-v1.mp3', '/Jogos/assets/abduzida/sons/caixa-v1.mp3',
      '/Jogos/assets/abduzida/ui/barra-v1.webp', '/Jogos/assets/abduzida/ui/btn-esquiva-v1.webp', '/Jogos/assets/abduzida/ui/btn-golpe-v1.webp',
      '/Jogos/assets/abduzida/ui/btn-mapa-v1.webp', '/Jogos/assets/abduzida/ui/btn-piado-v1.webp', '/Jogos/assets/abduzida/ui/btn-pular-v1.webp',
      '/Jogos/assets/abduzida/ui/btn-som-v1.webp', '/Jogos/assets/abduzida/ui/ic-casulo-v1.webp', '/Jogos/assets/abduzida/ui/ic-fungo-v1.webp',
      '/Jogos/assets/abduzida/ui/ic-lampiao-v1.webp', '/Jogos/assets/abduzida/ui/ic-ninho-v1.webp', '/Jogos/assets/abduzida/ui/ic-olho-v1.webp',
      '/Jogos/assets/abduzida/ui/ic-pena-v1.webp', '/Jogos/assets/abduzida/ui/ic-penaperdida-v1.webp',
      '/Jogos/assets/abduzida/ui/ic-vagalume-v1.webp', '/Jogos/assets/abduzida/ui/stick-base-v1.webp',
      '/Jogos/assets/abduzida/ui/stick-pino-v1.webp'
    ],
    naopare: [
      '/Jogos/naopare.min.js', '/Jogos/naopare.css', '/Jogos/vendor/three-naopare.min.js?v=187b',
      '/Jogos/assets/naopare/carro-v1.glb', '/Jogos/assets/naopare/cabine-v2.glb', '/Jogos/assets/naopare/mula-v1.glb',
      '/Jogos/assets/naopare/tronco-v1.glb', '/Jogos/assets/naopare/pedra-v1.glb',
      '/Jogos/assets/naopare/tex/estrada-cor.webp', '/Jogos/assets/naopare/tex/estrada-normal.webp', '/Jogos/assets/naopare/tex/estrada-aspereza.webp',
      '/Jogos/assets/naopare/tex/chao-cor.webp', '/Jogos/assets/naopare/tex/chao-normal.webp',
      '/Jogos/assets/naopare/tex/casca-cor.webp', '/Jogos/assets/naopare/tex/casca-normal.webp',
      '/Jogos/assets/naopare/tex/ceu.webp',
      '/Jogos/assets/naopare/sfx/grito.mp3', '/Jogos/assets/naopare/sfx/impacto.mp3', '/Jogos/assets/naopare/sfx/trinca.mp3', '/Jogos/assets/naopare/sfx/casco.mp3', '/Jogos/assets/naopare/sfx/susto-v2.mp3',
      '/Jogos/assets/naopare/sfx/estatica.mp3', '/Jogos/assets/naopare/sfx/ferroada.mp3', '/Jogos/assets/naopare/sfx/rasga.mp3', '/Jogos/assets/naopare/sfx/grilos.mp3', '/Jogos/assets/naopare/sfx/fogo.mp3',
      '/Jogos/assets/naopare/susto-v2.mp4'
    ],
    corujinha: [
      '/Jogos/corujinha.min.js', '/Jogos/corujinha.css',
      '/Jogos/assets/corujinha/coruja-sheet-v2.webp', '/Jogos/assets/corujinha/moldura.png',
      '/Jogos/assets/corujinha/skyline.png',
      '/Jogos/assets/corujinha/sim-coruja-v2.webp', '/Jogos/assets/corujinha/sim-coroa-v2.webp',
      '/Jogos/assets/corujinha/sim-igreja-v2.webp', '/Jogos/assets/corujinha/sim-livro-v2.webp',
      '/Jogos/assets/corujinha/sim-estrela-v2.webp', '/Jogos/assets/corujinha/sim-milho-v2.webp',
      '/Jogos/assets/corujinha/sim-moeda-v2.webp', '/Jogos/assets/corujinha/sim-ovo-v2.webp'
    ],
    corrida: [
      '/Jogos/corrida.min.js', '/Jogos/corrida.css',
      '/fonts/saira-stencil-400-latin.woff2', '/fonts/saira-condensed-600-latin.woff2', '/fonts/saira-condensed-800-latin.woff2',
      '/Jogos/assets/corrida/arma-v4.webp',
      '/Jogos/assets/corrida/cenario-floresta.webp',
      '/Jogos/assets/corrida/municao-v2.webp',
      '/Jogos/assets/corrida/musica-fundo.mp3',
      // v6.5: efeitos gravados (ElevenLabs)
      '/Jogos/assets/corrida/sfx/acerto-1.mp3', '/Jogos/assets/corrida/sfx/agarrao-1.mp3', '/Jogos/assets/corrida/sfx/batida-1.mp3',
      '/Jogos/assets/corrida/sfx/caixa-1.mp3', '/Jogos/assets/corrida/sfx/chuva-loop-1.mp3', '/Jogos/assets/corrida/sfx/coracao-1.mp3',
      '/Jogos/assets/corrida/sfx/corredora-1.mp3', '/Jogos/assets/corrida/sfx/esbarrao-1.mp3', '/Jogos/assets/corrida/sfx/escopeta-1.mp3',
      '/Jogos/assets/corrida/sfx/gemido-1.mp3', '/Jogos/assets/corrida/sfx/gemido-2.mp3', '/Jogos/assets/corrida/sfx/guardia-1.mp3',
      '/Jogos/assets/corrida/sfx/metralhadora-1.mp3', '/Jogos/assets/corrida/sfx/morre-1.mp3', '/Jogos/assets/corrida/sfx/passos-loop-1.mp3',
      '/Jogos/assets/corrida/sfx/recarga-1.mp3', '/Jogos/assets/corrida/sfx/respiracao-loop-1.mp3', '/Jogos/assets/corrida/sfx/rosnado-1.mp3',
      '/Jogos/assets/corrida/sfx/terra-1.mp3', '/Jogos/assets/corrida/sfx/tiro-1.mp3', '/Jogos/assets/corrida/sfx/tiro-2.mp3',
      '/Jogos/assets/corrida/sfx/trovao-1.mp3', '/Jogos/assets/corrida/sfx/uivo-1.mp3', '/Jogos/assets/corrida/sfx/vazio-1.mp3',
      '/Jogos/assets/corrida/sfx/moeda-1.mp3',
      '/Jogos/assets/corrida/zumbi-coruja-normal.webp',
      '/Jogos/assets/corrida/zumbi-coruja-normal-b.webp',
      '/Jogos/assets/corrida/zumbi-coruja-rapido.webp',
      '/Jogos/assets/corrida/zumbi-coruja-forte.webp',
      '/Jogos/assets/corrida/obst-carro.webp?v=2', '/Jogos/assets/corrida/obst-cerca.webp',
      '/Jogos/assets/corrida/obst-entulho.webp?v=2', '/Jogos/assets/corrida/obst-pedra.webp',
      '/Jogos/assets/corrida/obst-toco.webp', '/Jogos/assets/corrida/obst-placa.webp',
      '/Jogos/assets/corrida/obst-abobora.webp', '/Jogos/assets/corrida/obst-lapide.webp',
      // v6: armas, caixa, guardiã, agarrão, zonas e obstáculos das zonas
      '/Jogos/assets/corrida/arma-escopeta.webp', '/Jogos/assets/corrida/arma-metralhadora.webp',
      '/Jogos/assets/corrida/caixa-arma.webp', '/Jogos/assets/corrida/item-guardia.webp',
      '/Jogos/assets/corrida/coruja-guardia.webp', '/Jogos/assets/corrida/zumbi-agarrao.webp',
      '/Jogos/assets/corrida/cenario-sitio.webp', '/Jogos/assets/corrida/cenario-estrada.webp',
      '/Jogos/assets/corrida/cenario-centro.webp',
      '/Jogos/assets/corrida/obst-feno.webp', '/Jogos/assets/corrida/obst-trator.webp',
      '/Jogos/assets/corrida/obst-espantalho.webp', '/Jogos/assets/corrida/obst-cone.webp',
      '/Jogos/assets/corrida/obst-barricada.webp', '/Jogos/assets/corrida/obst-onibus.webp',
      '/Jogos/assets/corrida/obst-banco.webp', '/Jogos/assets/corrida/obst-poste.webp',
      '/Jogos/assets/corrida/obst-carrinho.webp',
      '/Jogos/assets/corrida/mato-frente.webp?v=2',
      '/Jogos/assets/corrida/deco-arvore1.webp?v=2', '/Jogos/assets/corrida/deco-arvore2.webp?v=2',
      '/Jogos/assets/corrida/deco-pinheiro.webp?v=2', '/Jogos/assets/corrida/deco-arbusto.webp?v=2',
      '/Jogos/assets/corrida/deco-capim.webp?v=2', '/Jogos/assets/corrida/deco-tufo.webp?v=2',
      '/Jogos/assets/corrida/deco-mato.webp?v=2', '/Jogos/assets/corrida/deco-mourao.webp?v=2',
      '/Jogos/assets/corrida/deco-pedra.webp?v=2',
      // v6.3: zumbis corredora/rastejante/saindo do chão, texturas do chão e objetos de beira das zonas
      '/Jogos/assets/corrida/chao-centro.webp', '/Jogos/assets/corrida/chao-estrada.webp',
      '/Jogos/assets/corrida/chao-floresta.webp', '/Jogos/assets/corrida/chao-sitio.webp',
      '/Jogos/assets/corrida/deco-banca.webp?v=2', '/Jogos/assets/corrida/deco-bicicleta.webp?v=2',
      '/Jogos/assets/corrida/deco-cacamba.webp?v=2', '/Jogos/assets/corrida/deco-caixadagua.webp?v=2',
      '/Jogos/assets/corrida/deco-capotado.webp?v=2', '/Jogos/assets/corrida/deco-carroca.webp?v=2',
      '/Jogos/assets/corrida/deco-chafariz.webp?v=2', '/Jogos/assets/corrida/deco-floreira.webp?v=2',
      '/Jogos/assets/corrida/deco-galinheiro.webp?v=2', '/Jogos/assets/corrida/deco-hidrante.webp?v=2',
      '/Jogos/assets/corrida/deco-latao.webp?v=2', '/Jogos/assets/corrida/deco-lenha.webp?v=2',
      '/Jogos/assets/corrida/deco-lixeira.webp?v=2', '/Jogos/assets/corrida/deco-lixo.webp?v=2',
      '/Jogos/assets/corrida/deco-mercado.webp?v=2', '/Jogos/assets/corrida/deco-mesabar.webp?v=2',
      '/Jogos/assets/corrida/deco-milho.webp?v=2', '/Jogos/assets/corrida/deco-moinho.webp?v=2',
      '/Jogos/assets/corrida/deco-orelhao.webp?v=2', '/Jogos/assets/corrida/deco-outdoor.webp?v=2',
      '/Jogos/assets/corrida/deco-placavel.webp?v=2', '/Jogos/assets/corrida/deco-pneus.webp?v=2',
      '/Jogos/assets/corrida/deco-poco.webp?v=2', '/Jogos/assets/corrida/deco-ponto.webp?v=2',
      '/Jogos/assets/corrida/deco-porteira.webp?v=2', '/Jogos/assets/corrida/deco-relogio.webp?v=2',
      '/Jogos/assets/corrida/deco-semaforo.webp?v=2', '/Jogos/assets/corrida/zumbi-coruja-chao.webp',
      '/Jogos/assets/corrida/zumbi-coruja-corredor.webp', '/Jogos/assets/corrida/zumbi-coruja-rastejante.webp',
      '/Jogos/assets/corujinha/sim-moeda-v2.webp',
      // partículas usadas pela corrida:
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
    ],
    voo: [
      '/Jogos/voo.min.js', '/Jogos/voo.css',
      // out/2026: sons gravados + música tema (ElevenLabs)
      '/Jogos/assets/voo/sfx/pulo.mp3', '/Jogos/assets/voo/sfx/mola.mp3', '/Jogos/assets/voo/sfx/quebra.mp3',
      '/Jogos/assets/voo/sfx/foguete.mp3', '/Jogos/assets/voo/sfx/queda.mp3', '/Jogos/assets/voo/musica/tema.mp3',
      '/Jogos/assets/voo/aviao.webp',
      '/Jogos/assets/voo/balao.webp',
      '/Jogos/assets/voo/buraconegro-v2.webp',
      '/Jogos/assets/voo/ceu-1-dia.webp', '/Jogos/assets/voo/ceu-2-por-do-sol.webp',
      '/Jogos/assets/voo/ceu-3-noite.webp', '/Jogos/assets/voo/ceu-4-espaco.webp',
      '/Jogos/assets/voo/foguete.webp',
      '/Jogos/assets/voo/ovni.webp',
      '/Jogos/assets/voo/passaro-sheet.webp',
      '/Jogos/assets/voo/plat-break-atm.webp',
      '/Jogos/assets/voo/plat-break-ceu.webp',
      '/Jogos/assets/voo/plat-break-esp.webp',
      '/Jogos/assets/voo/plat-move-atm.webp',
      '/Jogos/assets/voo/plat-move-ceu.webp',
      '/Jogos/assets/voo/plat-move-esp.webp',
      '/Jogos/assets/voo/plat-normal-atm.webp',
      '/Jogos/assets/voo/plat-normal-ceu.webp',
      '/Jogos/assets/voo/plat-normal-esp.webp',
      '/Jogos/assets/corujinha/sim-moeda-v2.webp'
    ],
    blocos: [
      '/Jogos/blocos.min.js', '/Jogos/blocos.css',
      '/Jogos/assets/blocos/bloco-amarelo.webp',
      '/Jogos/assets/blocos/bloco-azul.webp',
      '/Jogos/assets/blocos/bloco-ciano.webp',
      '/Jogos/assets/blocos/bloco-rosa.webp',
      '/Jogos/assets/blocos/bloco-roxo.webp',
      '/Jogos/assets/blocos/bloco-verde.webp',
      '/Jogos/assets/blocos/coruja-normal.webp', '/Jogos/assets/blocos/coruja-ola.webp',
      '/Jogos/assets/blocos/coruja-feliz.webp', '/Jogos/assets/blocos/coruja-festa.webp',
      '/Jogos/assets/blocos/coruja-uau.webp', '/Jogos/assets/blocos/coruja-aperto.webp',
      '/Jogos/assets/blocos/coruja-pensa.webp', '/Jogos/assets/blocos/coruja-triste.webp',
      '/Jogos/assets/blocos/coruja-vitoria.webp',
      '/Jogos/assets/blocos/cenario-1.webp', '/Jogos/assets/blocos/cenario-2.webp'
    ],
    doces: [
      '/Jogos/doces.min.js', '/Jogos/doces.css',
      '/Jogos/assets/doces/sfx/trocar.mp3', '/Jogos/assets/doces/sfx/combina-3.mp3',
      '/Jogos/assets/doces/sfx/cascata.mp3', '/Jogos/assets/doces/sfx/bomba.mp3',
      '/Jogos/assets/doces/doce-amarelo-v2.webp',
      '/Jogos/assets/doces/doce-azul-v2.webp',
      '/Jogos/assets/doces/doce-roxo-v2.webp',
      '/Jogos/assets/doces/doce-verde-v2.webp',
      '/Jogos/assets/doces/doce-vermelho-v2.webp',
      '/Jogos/assets/doces/gelo-v2.webp',
      '/Jogos/assets/doces/bomba-v2.webp',
      '/Jogos/assets/doces/coruja-normal.webp', '/Jogos/assets/doces/coruja-ola.webp',
      '/Jogos/assets/doces/coruja-feliz.webp', '/Jogos/assets/doces/coruja-festa.webp',
      '/Jogos/assets/doces/coruja-amor.webp', '/Jogos/assets/doces/coruja-susto.webp',
      '/Jogos/assets/doces/coruja-dica.webp', '/Jogos/assets/doces/coruja-pensa.webp',
      '/Jogos/assets/doces/coruja-triste.webp',
      '/Jogos/assets/doces/listrado-vermelho.webp', '/Jogos/assets/doces/listrado-roxo.webp',
      '/Jogos/assets/doces/listrado-verde.webp', '/Jogos/assets/doces/listrado-amarelo.webp',
      '/Jogos/assets/doces/listrado-azul.webp',
      '/Jogos/assets/doces/embrulhado-vermelho.webp', '/Jogos/assets/doces/embrulhado-roxo.webp',
      '/Jogos/assets/doces/embrulhado-verde.webp', '/Jogos/assets/doces/embrulhado-amarelo.webp',
      '/Jogos/assets/doces/embrulhado-azul.webp',
      '/Jogos/assets/doces/cenario-1.webp', '/Jogos/assets/doces/cenario-2.webp'
    ],
    tanques: [
      '/Jogos/tanques.min.js', '/Jogos/tanques.css', '/Jogos/multiplayer.min.js',
      '/Jogos/assets/tanques/arbusto-1-v2.webp',
      '/Jogos/assets/tanques/arbusto-2-v2.webp',
      '/Jogos/assets/tanques/arvore-1.webp',
      '/Jogos/assets/tanques/arvore-2.webp',
      '/Jogos/assets/tanques/barril-v2.webp',
      '/Jogos/assets/tanques/chao-floresta.webp',
      '/Jogos/assets/tanques/escombro-floresta-v2.webp',
      '/Jogos/assets/tanques/parede-metal-v2.webp',
      '/Jogos/assets/tanques/rocha-parede-v2.webp',
      '/Jogos/assets/tanques/tronco-parede-v2.webp',
      '/Jogos/assets/tanques/tank-azul-v2.webp',
      '/Jogos/assets/tanques/tank-vermelho-v2.webp'
    ],
    pingpong: [
      '/Jogos/pingpong.min.js', '/Jogos/pingpong.css', '/Jogos/multiplayer.min.js',
      '/Jogos/vendor/three-naopare.min.js?v=187b',   // 3D (mesmo pacote do Não Pare)
      '/Jogos/assets/pingpong/cenario-arena.webp',
      '/Jogos/assets/pingpong/coruja-pp-sheet.webp',
      // narrador (ver PP_NARRADOR em pingpong.js)
      '/Jogos/assets/pingpong/voz/inicio.mp3',
      '/Jogos/assets/pingpong/voz/ponto-voce.mp3',
      '/Jogos/assets/pingpong/voz/ponto-coruja.mp3',
      '/Jogos/assets/pingpong/voz/ponto-adversario.mp3',
      '/Jogos/assets/pingpong/voz/ace.mp3',
      '/Jogos/assets/pingpong/voz/rali.mp3',
      '/Jogos/assets/pingpong/voz/fogo.mp3',
      '/Jogos/assets/pingpong/voz/set-point.mp3',
      '/Jogos/assets/pingpong/voz/match-point.mp3',
      '/Jogos/assets/pingpong/voz/empate.mp3',
      '/Jogos/assets/pingpong/voz/fim-set.mp3',
      '/Jogos/assets/pingpong/voz/vitoria.mp3',
      '/Jogos/assets/pingpong/voz/derrota-coruja.mp3',
      '/Jogos/assets/pingpong/voz/fim-jogo.mp3'
    ],
    hoquei: [
      '/Jogos/hoquei.min.js', '/Jogos/hoquei.css', '/Jogos/multiplayer.min.js',
      '/Jogos/assets/hoquei/disco.webp',
      '/Jogos/assets/hoquei/mesa.webp',
      '/Jogos/assets/hoquei/raquete-azul.webp',
      '/Jogos/assets/hoquei/raquete-vermelha.webp'
    ],
    puff: [
      '/Jogos/puff.min.js', '/Jogos/puff.css',
      '/Jogos/assets/puff/puff-sheet-v2.webp', '/Jogos/assets/puff/sfx/estoura.mp3'
    ],
    maquina: [
      '/Jogos/maquina.min.js', '/Jogos/maquina.css',
      '/Jogos/vendor/three-naopare.min.js?v=187b', '/Jogos/maquina3d.min.js',
      '/Jogos/assets/maquina/3d-tex-a.webp', '/Jogos/assets/maquina/3d-tex-b.webp', '/Jogos/assets/maquina/3d-paineis.webp',
      '/Jogos/assets/maquina/asas-fp.webp', '/Jogos/assets/maquina/props-3d.webp',
      '/Jogos/assets/maquina/sfx/eliminado-1.mp3', '/Jogos/assets/maquina/sfx/ultimo-vivo-1.mp3',
      '/Jogos/assets/maquina/coruja-party-sheet.webp', '/Jogos/assets/maquina/serra.webp', '/Jogos/assets/maquina/itens.webp',
      '/Jogos/assets/maquina/coruja-mesa-sheet.webp',
      '/Jogos/assets/maquina/prensa.webp', '/Jogos/assets/maquina/chao-laminas.webp', '/Jogos/assets/maquina/piso-tile.webp',
      // Puff e Ervilhas viraram minigames da Máquina (todos na mesma cena)
      // e reaproveitam a arte dos módulos antigos.
      '/Jogos/assets/puff/puff-sheet-v2.webp', '/Jogos/assets/ervilhas/chefe-sheet.webp', '/Jogos/assets/ervilhas/sala.webp',
      '/Jogos/assets/ervilhas/mesa.webp', '/Jogos/assets/ervilhas/prato.webp', '/Jogos/assets/ervilhas/ervilha.webp',
      '/Jogos/assets/maquina/mesa-longa.webp', '/Jogos/assets/maquina/plataforma.webp', '/Jogos/assets/maquina/braco.webp',
      '/Jogos/assets/maquina/pistao.webp', '/Jogos/assets/maquina/piso-mina.webp', '/Jogos/assets/maquina/mina.webp',
      '/Jogos/assets/corujinha/sim-moeda-v2.webp',
      // efeitos gravados (ElevenLabs)
      '/Jogos/assets/maquina/sfx/serra-1.mp3', '/Jogos/assets/maquina/sfx/clank-1.mp3', '/Jogos/assets/maquina/sfx/raspao-1.mp3', '/Jogos/assets/maquina/sfx/alerta-1.mp3', '/Jogos/assets/maquina/sfx/morte-1.mp3', '/Jogos/assets/maquina/sfx/prensa-1.mp3', '/Jogos/assets/maquina/sfx/passo-1.mp3', '/Jogos/assets/maquina/sfx/erro-1.mp3', '/Jogos/assets/maquina/sfx/sirene-1.mp3', '/Jogos/assets/maquina/sfx/queda-1.mp3', '/Jogos/assets/maquina/sfx/fogo-1.mp3', '/Jogos/assets/maquina/sfx/acerto-1.mp3', '/Jogos/assets/maquina/sfx/moeda-1.mp3', '/Jogos/assets/maquina/sfx/vitoria-1.mp3', '/Jogos/assets/maquina/sfx/investida-1.mp3', '/Jogos/assets/maquina/sfx/explosao-1.mp3', '/Jogos/assets/maquina/sfx/tosse-1.mp3', '/Jogos/assets/maquina/sfx/mastigar-1.mp3'
    ],
    ervilhas: [
      '/Jogos/ervilhas.min.js', '/Jogos/ervilhas.css',
      '/Jogos/assets/ervilhas/sala.webp', '/Jogos/assets/ervilhas/chefe-sheet.webp',
      '/Jogos/assets/ervilhas/mesa.webp', '/Jogos/assets/ervilhas/prato.webp',
      '/Jogos/assets/ervilhas/ervilha.webp', '/Jogos/assets/ervilhas/asa-garfo-1.webp',
      '/Jogos/assets/ervilhas/asa-garfo-2.webp', '/Jogos/assets/ervilhas/asa-garfo-3.webp',
      '/Jogos/assets/ervilhas/guardanapo.webp', '/Jogos/assets/ervilhas/suco.webp'
    ],
    baralho: [
      '/Jogos/baralho.min.js', '/Jogos/baralho.css',
      '/Jogos/assets/baralho/sfx/embaralhar.mp3', '/Jogos/assets/baralho/sfx/distribuir.mp3',
      '/Jogos/assets/baralho/sfx/jogar-carta.mp3', '/Jogos/assets/baralho/sfx/uno.mp3',
      '/Jogos/assets/hub/voz/truco.mp3', '/Jogos/assets/hub/voz/uno.mp3',
      '/Jogos/assets/baralho/owl-comemorando-v2.webp',
      '/Jogos/assets/baralho/owl-neutra-v2.webp',
      '/Jogos/assets/baralho/owl-provocando-v2.webp',
      '/Jogos/assets/baralho/verso-truco.webp',
      '/Jogos/assets/baralho/verso-uno.webp',
      // faces das cartas (Truco: naipes + Rei/Dama/Valete; Uno: especiais)
      '/Jogos/assets/baralho/coruja-rei.webp',
      '/Jogos/assets/baralho/coruja-dama.webp',
      '/Jogos/assets/baralho/coruja-valete.webp',
      '/Jogos/assets/baralho/coruja-coringa.webp',
      '/Jogos/assets/baralho/naipe-ouros.webp',
      '/Jogos/assets/baralho/naipe-espadas.webp',
      '/Jogos/assets/baralho/naipe-copas.webp',
      '/Jogos/assets/baralho/naipe-paus.webp',
      '/Jogos/assets/baralho/uno-mais4.webp',
      '/Jogos/assets/baralho/uno-pula-R.webp',
      '/Jogos/assets/baralho/uno-pula-B.webp',
      '/Jogos/assets/baralho/uno-pula-G.webp',
      '/Jogos/assets/baralho/uno-pula-Y.webp',
      '/Jogos/assets/baralho/uno-inverte-R.webp',
      '/Jogos/assets/baralho/uno-inverte-B.webp',
      '/Jogos/assets/baralho/uno-inverte-G.webp',
      '/Jogos/assets/baralho/uno-inverte-Y.webp',
      '/Jogos/assets/baralho/uno-mais2-R.webp',
      '/Jogos/assets/baralho/uno-mais2-B.webp',
      '/Jogos/assets/baralho/uno-mais2-G.webp',
      '/Jogos/assets/baralho/uno-mais2-Y.webp'
    ],
    '2048': [
      '/Jogos/2048.min.js', '/Jogos/2048.css',
      // Evolução da Coruja: arte de cada peça + coruja do troféu
      '/Jogos/assets/2048/evo-2.webp',
      '/Jogos/assets/2048/evo-4.webp',
      '/Jogos/assets/2048/evo-8.webp',
      '/Jogos/assets/2048/evo-16.webp',
      '/Jogos/assets/2048/evo-32.webp',
      '/Jogos/assets/2048/evo-64.webp',
      '/Jogos/assets/2048/evo-128.webp',
      '/Jogos/assets/2048/evo-256.webp',
      '/Jogos/assets/2048/evo-512.webp',
      '/Jogos/assets/2048/evo-1024.webp',
      '/Jogos/assets/2048/evo-2048.webp',
      '/Jogos/assets/2048/evo-super.webp',
      '/Jogos/assets/2048/coruja-trofeu.webp'
    ],
    negocios: [
      '/Jogos/negocios.min.js', '/Jogos/negocios.css',
      '/Jogos/assets/negocios/dados-coruja-sheet-v2.webp',
      '/Jogos/assets/negocios/centro-angatuba.webp',
      '/Jogos/assets/negocios/ic-partida.webp',
      '/Jogos/assets/negocios/ic-sorte.webp',
      '/Jogos/assets/negocios/ic-azar.webp',
      '/Jogos/assets/negocios/ic-imposto.webp',
      '/Jogos/assets/negocios/ic-delegacia.webp',
      '/Jogos/assets/negocios/ic-vadelegacia.webp',
      '/Jogos/assets/negocios/ic-livre.webp',
      '/Jogos/assets/negocios/ic-estrada.webp',
      '/Jogos/assets/negocios/ic-trem.webp',
      '/Jogos/assets/negocios/ic-onibus.webp',
      '/Jogos/assets/negocios/ic-luz.webp',
      '/Jogos/assets/negocios/ic-agua.webp',
      '/Jogos/assets/negocios/token-bike-amarela.webp',
      '/Jogos/assets/negocios/token-bike-colorida.webp',
      '/Jogos/assets/negocios/token-caminhao-laranja.webp',
      '/Jogos/assets/negocios/token-carrinho-colorido.webp',
      '/Jogos/assets/negocios/token-carrinho-preto.webp',
      '/Jogos/assets/negocios/token-onibus.webp',
      '/Jogos/assets/negocios/token-trator-azul.webp',
      '/Jogos/assets/negocios/token-trator-branco.webp',
      '/Jogos/assets/negocios/coruja-magnata-4-v2.webp',
      '/Jogos/assets/negocios/coruja-magnata-5-v2.webp',
      '/Jogos/assets/negocios/coruja-magnata-6-v2.webp',
      '/Jogos/assets/negocios/coruja-magnata-7-v2.webp',
      '/Jogos/assets/negocios/coruja-magnata-8-v2.webp',
      '/Jogos/assets/negocios/obj-casa-v2.webp',
      '/Jogos/assets/negocios/obj-hotel-v2.webp',
      '/Jogos/assets/negocios/obj-cadeado-v2.webp',
      '/Jogos/assets/negocios/mesa-fundo-v2.webp',
      '/Jogos/assets/negocios/marco-santacasa-v2.webp',
      '/Jogos/assets/negocios/marco-camara-v2.webp',
      '/Jogos/assets/negocios/marco-forum-v2.webp',
      '/Jogos/assets/negocios/marco-prefeitura-v2.webp',
      '/Jogos/assets/negocios/marco-comercial-v2.webp',
      '/Jogos/assets/negocios/marco-polenghi-v2.webp',
      '/Jogos/assets/negocios/marco-klabin-v2.webp',
      '/Jogos/assets/negocios/marco-confeccao-v2.webp',
      '/Jogos/assets/negocios/marco-cachoeira-v2.webp'
    ]
  };

  // Depois que um jogo termina de carregar (js/css injetados com
  // sucesso), baixa em paralelo os assets pesados dele pro cache
  // separado do Service Worker (CACHE_JOGOS = 'angatubaon-jogos-v5') —
  // assim a próxima abertura funciona offline, mesmo depois de um
  // update do app (o SW nunca apaga esse cache, ver service-worker.js).
  // Fire-and-forget: não atrasa o "Jogar" nem trava se algum asset
  // falhar (allSettled). Se o asset já está no cache, não baixa de novo.
  function _jogosCacheAssets(nome) {
    var urls = JOGOS_ASSETS[nome];
    if (!urls || !urls.length) return;
    if (typeof caches === 'undefined' || !caches.open) return;
    // Mesmo nome do CACHE_JOGOS em service-worker.js — mudou lá, muda aqui.
    // (v2: o v1 congelava o js/css dos jogos — ver P0-1 no SW.)
    // (v3: tema floresta do Tanques — barril.webp e parede-metal.webp
    // mudaram de conteúdo com o MESMO nome; sem subir, o cache-first
    // serviria a imagem velha pra sempre.)
    // (v4: chão e árvores do Tanques trocados pela arte da ElevenLabs.)
    caches.open('angatubaon-jogos-v5').then(function (c) {
      return Promise.allSettled(urls.map(function (url) {
        return c.match(url).then(function (jaTem) {
          if (jaTem) return;
          return fetch(url).then(function (resp) {
            if (resp && resp.ok) return c.put(url, resp);
          });
        });
      }));
    }).catch(function () {});
  }

  var _fbJogosCarregado = null;
  function _carregarFirebaseJogos() {
    // Firestore (ranking) + Realtime Database (sinalização multiplayer) —
    // só usados dentro do hub de jogos.
    if (_fbJogosCarregado) return _fbJogosCarregado;
    _fbJogosCarregado = _carregarFirebaseAuthCore().then(function () {
      return Promise.all([
        _injetarScript(FIREBASE_SDK_BASE + 'firebase-firestore-compat.js'),
        _injetarScript(FIREBASE_SDK_BASE + 'firebase-database-compat.js')
      ]);
    }).catch(function (err) { _fbJogosCarregado = null; throw err; });
    return _fbJogosCarregado;
  }

  // Mostra/esconde o overlay de carregamento do jogo (reaproveita o
  // #games-loading se existir; senão cria um simples na tela do jogo).
  function _jogoLoadingMostrar(tela, mostrar) {
    if (!tela) return;
    var ld = tela.querySelector('.jogo-loading-lazy');
    if (mostrar) {
      if (!ld) {
        ld = document.createElement('div');
        ld.className = 'jogo-loading-lazy';
        ld.innerHTML = '<img src="/webp/owl-search.webp" alt="" onerror="this.style.display=\'none\'">' +
                       '<div class="jll-txt">Carregando o jogo\u2026</div>';
        tela.appendChild(ld);
      }
      ld.style.display = 'flex';
    } else if (ld) {
      ld.style.display = 'none';
    }
  }

  // Carrega (se preciso) e prepara um jogo externo. Retorna Promise
  // que resolve com o objeto global do jogo (ex.: window.VooGame).
  function _jogoLoader(nome) {
    var cfg = JOGOS_EXTERNOS[nome];
    var tela = document.getElementById('jogo-' + nome);
    if (!cfg) return Promise.reject(new Error('Jogo externo desconhecido: ' + nome));
    // Já carregado: só resolve.
    if (_jogosCarregados[nome] && window[cfg.global]) {
      return Promise.resolve(window[cfg.global]);
    }
    _jogoLoadingMostrar(tela, true);
    _injetarCSS(cfg.css);
    // Firestore/Database já devem estar carregando desde a abertura do hub
    // (ver _abrirGamesHub); aqui só garante (é idempotente — Promise
    // cacheada), sem travar a abertura do jogo por isso: ranking e
    // multiplayer degradam sozinhos se o SDK não vier (ver _rankDb /
    // multiplayer.js).
    if (typeof _carregarFirebaseJogos === 'function') _carregarFirebaseJogos().catch(function () {});
    // Ping Pong e Batalha de Tanques dependem do multiplayer.min.js
    // (AngatubaMP). Injeta em paralelo ao script do próprio jogo — como os
    // dois usam script.async=false (ver _injetarScript), a ordem de
    // EXECUÇÃO fica garantida (multiplayer antes do jogo) mesmo com
    // download em paralelo.
    var _pMultiplayer = cfg.mp ? _injetarScript('/Jogos/multiplayer.min.js') : null;
    var _pJogo = _injetarScript(cfg.js);
    var _pronto = _pMultiplayer ? Promise.all([_pMultiplayer, _pJogo]) : _pJogo;
    return _pronto.then(function () {
      _jogosCarregados[nome] = true;
      // Assets pesados (sprites, sons) em paralelo — não trava a abertura.
      _jogosCacheAssets(nome);
      _jogoLoadingMostrar(tela, false);
      var api = window[cfg.global];
      if (!api) throw new Error('Módulo ' + nome + ' não expôs ' + cfg.global);
      return api;
    }).catch(function (err) {
      _jogoLoadingMostrar(tela, false);
      if (tela) {
        var er = tela.querySelector('.jogo-erro-lazy') || document.createElement('div');
        er.className = 'jogo-erro-lazy';
        er.innerHTML = 'Não foi possível carregar o jogo. Verifique a conexão e tente de novo.';
        if (!er.parentNode) tela.appendChild(er);
      }
      if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[jogoLoader]', err && err.message);
      throw err;
    });
  }
  window._jogoLoader = _jogoLoader;

  function _abrirJogo(nome) {
    // Registra a ofensiva do dia (qualquer jogo conta). Guarda se aumentou
    // pra animar a chama quando a pessoa voltar ao menu de jogos.
    // A Corujinha (jogo de sorte) não conta pra ofensiva.
    _streakAumentouAgora = (nome === 'corujinha') ? false : _streakRegistrar();
    // Tela cheia NATIVA: estamos dentro do gesto de toque no card do jogo,
    // então o navegador aceita. (No menu não pedimos — só ao abrir um jogo.)
    _entrarTelaCheia();
    // Marca o hub como "jogo ativo" pra o CSS esconder o cabeçalho, a
    // faixa de ofensiva e o botão de ranking — tela cheia de verdade só
    // com a arena do jogo.
    var hubEl = document.getElementById('games-hub');
    if (hubEl) hubEl.classList.add('jogo-ativo');
    var menu = document.getElementById('games-menu');
    if (menu) menu.style.display = 'none';
    var telas = document.querySelectorAll('.jogo-tela');
    for (var i = 0; i < telas.length; i++) telas[i].style.display = 'none';
    var tela = document.getElementById('jogo-' + nome);
    // Fix: limpa o display inline em vez de forçar 'block' — só assim a
    // regra de CSS "body.games-fs-open .jogo-tela { display:flex }" (que
    // faz o cartão do jogo esticar pra tela toda) consegue valer, já que
    // estilo inline sempre vence regra de classe.
    if (tela) tela.style.display = '';
    if (nome === 'quiz') {
      // Lazy-load do quiz na primeira abertura da tela.
      if (!_quizJaCarregadoNaTela) {
        _quizJaCarregadoNaTela = true;
        _carregarQuizCoruja();
        setTimeout(function(){
          var ld = document.getElementById('games-loading');
          var qz = document.getElementById('quiz-coruja');
          if (ld && qz && qz.style.display !== 'none') ld.style.display = 'none';
        }, 1200);
        setTimeout(function(){ var ld = document.getElementById('games-loading'); if (ld) ld.style.display = 'none'; }, 12000);
      }
    } else if (JOGOS_EXTERNOS[nome]) {
      // Fix A1.17: antes a lista vinha duplicada à mão aqui — quem
      // adicionasse um jogo novo em JOGOS_EXTERNOS e esquecesse esta linha
      // abria uma tela vazia sem nenhum erro. Puff/Ervilhas não têm tela
      // própria (só existem dentro de uma rodada do Party) e por isso nunca
      // entram em JOGOS_EXTERNOS — a checagem já os exclui sozinha.
      // Jogos externos: carrega sob demanda e prepara quando pronto.
      _jogoLoader(nome).then(function (api) {
        if (api && typeof api.preparar === 'function') api.preparar();
      }).catch(function () {});
    }
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch(e) {}
    // Presença rica: amigos passam a ver "Jogando <nome>".
    _presencaJogo(nome);
    _jogoAbertoMarcar(nome);
    _somHub('card-abrir', 0.7);
    // Fix A1.15: empilha uma entrada própria pro jogo — sem isto, o botão
    // "voltar" do Android saía do hub inteiro em vez de só fechar o jogo
    // (ver ramo "jogo-ativo" no handler de popstate, mais abaixo).
    if (history.state?.modal !== 'jogo') history.pushState({ modal: 'jogo' }, '');
  }
  window._abrirJogo = _abrirJogo;
  window._voltarAoMenu = _voltarAoMenu;

  /* ══════════════════════════════════════════════════════════════
     MENU UNIFICADO DENTRO DOS JOGOS — window.AngatubaJogoMenu
     (o mesmo objeto sai na ponte como AngatubaGames.menu).
     Durante a PARTIDA a tela do jogo fica limpa: o "Voltar aos jogos"
     (.jogo-voltar) some e no canto aparece um botão redondo — o mesmo
     visual do antigo ⏸ do Hóquei. Tocar nele pausa o jogo (quando dá) e
     abre um overlay com Continuar · Som · Voltar aos jogos. Fora da
     partida (menu/lobby/fim do próprio jogo) o .jogo-voltar volta.
     O botão e o overlay são criados aqui, uma vez por tela, dentro da
     própria .jogo-tela — nenhum jogo precisa de markup novo.

     Uso por um jogo (tudo opcional, menos o id da tela):
       M.registrar('jogo-x', {
         podePausar: fn → bool,  // padrão: true se houver pausar()
         pausar: fn, continuar: fn,
         descricao: fn → string, // linha abaixo do título
         extra: { rotulo: 'Sair da partida', acao: fn }, // link secundário
         opcoes: fn → [{ icone: 'fa-…', rotulo: 'Controle: Arrastar',
                         ativo: true|false|null, acao: fn }],
                                 // opções próprias do jogo (grade de botões;
                                 // tocar chama acao() e redesenha o menu)
         teclaPropria: true,     // o jogo já trata Esc/P (não duplicar)
         pausarAoOcultar: false  // padrão true: app foi pro 2º plano → abre pausado
       });
       M.partida('jogo-x', true|false);   // entrou / saiu da partida
       M.sincronizar('jogo-x', aberto);   // pausa que nasce no próprio jogo
                                          // (Hóquei: tecla P, pausa do outro jogador)
     Sem pausa possível (ex.: multiplayer do Ping Pong/Tanques) o botão vira
     ☰ e o overlay só cobre a tela — a partida segue rolando por trás.
  ══════════════════════════════════════════════════════════════ */
  (function () {
    var _cfg = {};      // id da tela → config do jogo
    var _est = {};      // id da tela → { partida, aberto, btn, ov }

    function _st(id) { return _est[id] || (_est[id] = { partida: false, aberto: false, btn: null, ov: null }); }
    function _pode(id) {
      var c = _cfg[id] || {};
      if (typeof c.podePausar === 'function') { try { return !!c.podePausar(); } catch (e) { return false; } }
      return typeof c.pausar === 'function';
    }
    function _chamar(fn) { if (typeof fn === 'function') { try { fn(); } catch (e) {} } }

    function _montar(id) {
      var s = _st(id), tela = document.getElementById(id);
      if (!tela) return null;
      if (s.btn && s.btn.parentNode === tela) return s;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'jm-btn';
      btn.innerHTML = '<i class="fa fa-pause"></i>';
      btn.addEventListener('click', function () { btn.blur(); _abrir(id); });
      var ov = document.createElement('div');
      ov.className = 'jm-overlay';
      ov.setAttribute('role', 'dialog');
      ov.setAttribute('aria-modal', 'true');
      ov.setAttribute('aria-label', 'Menu do jogo');
      ov.innerHTML =
        '<div class="jm-caixa">' +
          '<div class="jm-titulo">Pausado</div>' +
          '<div class="jm-desc"></div>' +
          '<button type="button" class="jm-play" data-jm="continuar"><i class="fa fa-play"></i><span>Continuar</span></button>' +
          '<button type="button" class="jm-opcao" data-jm="som"><i class="fa fa-volume-high"></i><span>Som ligado</span></button>' +
          '<div class="jm-opcoes" style="display:none;"></div>' +
          '<button type="button" class="jm-opcao" data-jm="sair"><i class="fa fa-chevron-left"></i><span>Voltar aos jogos</span></button>' +
          '<button type="button" class="jm-link" data-jm="extra" style="display:none;"></button>' +
        '</div>';
      ov.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('[data-jm]');
        if (!b || b.disabled) return;
        var acao = b.getAttribute('data-jm'), c = _cfg[id] || {};
        if (acao === 'continuar') _fechar(id, true);
        else if (acao === 'som') {
          if (typeof window._alternarSomJogos === 'function') window._alternarSomJogos();
          _render(id);
        } else if (acao === 'sair') {
          _fechar(id, false);
          if (typeof c.sair === 'function') _chamar(c.sair); else _voltarAoMenu();
        } else if (acao === 'extra') {
          _fechar(id, false);
          if (c.extra) _chamar(c.extra.acao);
        } else if (acao === 'op') {
          var lista = _opcoes(id), op = lista[+b.getAttribute('data-op')];
          if (op) _chamar(op.acao);
          _render(id);
        }
      });
      tela.appendChild(btn);
      tela.appendChild(ov);
      s.btn = btn; s.ov = ov;
      return s;
    }

    function _opcoes(id) {
      var c = _cfg[id] || {}, l = [];
      if (typeof c.opcoes === 'function') { try { l = c.opcoes() || []; } catch (e) { l = []; } }
      return l;
    }

    function _render(id) {
      var s = _st(id);
      var tela = document.getElementById(id);
      if (tela) tela.classList.toggle('jm-partida', s.partida);
      if (!s.btn) return;
      var pode = _pode(id), c = _cfg[id] || {};
      var ic = s.btn.querySelector('i');
      if (ic) ic.className = 'fa ' + (pode ? 'fa-pause' : 'fa-bars');
      s.btn.setAttribute('aria-label', pode ? 'Pausar e abrir o menu' : 'Abrir o menu');
      var mostrar = s.partida && s.aberto;
      s.ov.classList.toggle('jm-aberto', mostrar);
      s.ov.setAttribute('aria-hidden', mostrar ? 'false' : 'true');
      if (!mostrar) return;
      var q = function (sel) { return s.ov.querySelector(sel); };
      q('.jm-titulo').textContent = pode ? 'Pausado' : 'Menu';
      var desc = '';
      if (typeof c.descricao === 'function') { try { desc = c.descricao() || ''; } catch (e) {} }
      if (!desc && !pode) desc = 'A partida continua rolando enquanto este menu está aberto.';
      var d = q('.jm-desc');
      d.textContent = desc;
      d.style.display = desc ? '' : 'none';
      var bc = q('[data-jm="continuar"]');
      bc.querySelector('i').className = 'fa fa-play';
      bc.querySelector('span').textContent = pode ? 'Continuar' : 'Voltar à partida';
      var S = window.AngatubaSom, somOn = !!(S && S.ativo());
      var bs = q('[data-jm="som"]');
      bs.disabled = !S;
      bs.classList.toggle('jm-som-off', !somOn);
      bs.setAttribute('aria-pressed', somOn ? 'true' : 'false');
      bs.querySelector('i').className = 'fa ' + (somOn ? 'fa-volume-high' : 'fa-volume-xmark');
      bs.querySelector('span').textContent = somOn ? 'Som ligado' : 'Som desligado';
      var ops = _opcoes(id), cx = q('.jm-opcoes');
      if (cx) {
        var h = '';
        for (var oi = 0; oi < ops.length; oi++) {
          var op = ops[oi];
          h += '<button type="button" class="jm-opcao jm-op' + (op.ativo === false ? ' jm-som-off' : '') + '" data-jm="op" data-op="' + oi + '">' +
               '<i class="fa ' + (op.icone || 'fa-gear') + '"></i><span>' + String(op.rotulo || '').replace(/[<>&]/g, '') + '</span></button>';
        }
        cx.innerHTML = h;
        cx.style.display = ops.length ? '' : 'none';
      }
      var bx = q('[data-jm="extra"]');
      bx.style.display = c.extra ? '' : 'none';
      if (c.extra) bx.textContent = c.extra.rotulo || '';
    }

    function _abrir(id) {
      var s = _st(id), c = _cfg[id] || {};
      if (!s.partida || s.aberto) return;
      s.aberto = true;
      if (_pode(id)) _chamar(c.pausar);
      _render(id);
      var bc = s.ov && s.ov.querySelector('[data-jm="continuar"]');
      if (bc) { try { bc.focus({ preventScroll: true }); } catch (e) {} }
    }

    function _fechar(id, retomar) {
      var s = _st(id), c = _cfg[id] || {};
      if (!s.aberto) return;
      s.aberto = false;
      _render(id);
      if (retomar && _pode(id)) _chamar(c.continuar);
    }

    var _AngatubaJogoMenu = {
      registrar: function (id, cfg) {
        _cfg[id] = cfg || {};
        _montar(id);
        _render(id);
      },
      // Liga/desliga o "modo partida". Sair da partida (fim, lobby, queda)
      // fecha o overlay sem chamar continuar() — o jogo zera a própria pausa.
      partida: function (id, ativa) {
        var s = _st(id);
        ativa = !!ativa;
        if (ativa && !_montar(id)) return;
        if (ativa && !s.partida) {
          // .jogo-voltar em fluxo (Pega a Coruja, Sequência, 2048, Blocos,
          // Doces): só fica invisível, guardando a altura dele — o layout
          // do jogo não pula. Flutuante (Voo, Hóquei, Tanques…): some.
          var tela = document.getElementById(id);
          var v = tela && tela.querySelector('.jogo-voltar');
          var fluxo = false;
          try { fluxo = !!(v && window.getComputedStyle(v).position !== 'absolute'); } catch (e) {}
          if (tela) tela.classList.toggle('jm-fluxo', fluxo);
        }
        s.partida = ativa;
        if (!ativa) s.aberto = false;
        _render(id);
      },
      sincronizar: function (id, aberto) {
        var s = _st(id);
        s.aberto = !!aberto && s.partida;
        _render(id);
      },
      abrir: _abrir,
      fechar: function (id, retomar) { _fechar(id, retomar !== false); },
      aberto: function (id) { var s = _st(id); return s.partida && s.aberto; },
      // Chamado por _voltarAoMenu: nenhuma tela fica presa em modo partida.
      resetar: function () {
        for (var id in _est) {
          if (!_est.hasOwnProperty(id)) continue;
          _est[id].partida = false;
          _est[id].aberto = false;
          _render(id);
        }
      }
    };
    window.AngatubaJogoMenu = _AngatubaJogoMenu;

    // Tela em partida visível agora (só uma por vez).
    function _telaAtiva() {
      for (var id in _est) {
        if (!_est.hasOwnProperty(id) || !_est[id].partida) continue;
        var t = document.getElementById(id);
        if (t && t.style.display !== 'none') return id;
      }
      return null;
    }
    // Esc abre/fecha o menu (quem já trata a tecla — Hóquei — fica de fora).
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' && e.key !== 'Esc') return;
      var id = _telaAtiva();
      if (!id || (_cfg[id] || {}).teclaPropria) return;
      e.preventDefault();
      if (_est[id].aberto) _fechar(id, true); else _abrir(id);
    });
    // App foi pro segundo plano no meio da partida → volta pausado.
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) return;
      var id = _telaAtiva();
      if (!id || _est[id].aberto || (_cfg[id] || {}).pausarAoOcultar === false || !_pode(id)) return;
      _abrir(id);
    });
  })();

  /* ── Jogos extraídos para /Jogos/ (lazy load) ───────────────────
     Voo da Coruja      → /Jogos/voo.js        (window.VooGame)
     Pega a Coruja      → /Jogos/speedtap.js   (window.SpeedTapGame)
     Sequência da Coruja→ /Jogos/sequencia.js  (window.SequenciaGame)
     Cada jogo é um módulo carregado sob demanda pelo _jogoLoader
     quando o usuário abre a tela. Fala com o app só via a ponte
     window.AngatubaGames. Quiz e Modo Relâmpago seguem inline
     abaixo (compartilham o banco de perguntas do dia).
  */
  /* ── Recordes dos jogos ─────────────────────
     Mostra a melhor pontuação de cada jogo, mas só os que a pessoa já
     jogou (recorde > 0) — senão a lista fica cheia de zeros à toa.
     Nomes/ícones vêm de RANK_INFO e a chave local de RANK_REC_LOCAL
     (ambos já existem no módulo de ranking, Camada 2.4 — aqui só
     reaproveitamos, sem duplicar a lista de jogos por dois lugares).
     Acima de CLI_REC_LIMITE itens, o resto fica atrás de "ver mais".
     Preferimos o recorde do Firestore (rankMinhaPontuacao) quando
     logado; se vier vazio, caímos no recorde local (localStorage). */
  var CLI_REC_LIMITE = 4; // itens visíveis antes do "ver mais"
  var CLI_REC_COR = {
    pegacoruja:      '#fbbf24',
    pegacoruja_surv: '#ef4444',
    relampago:       '#c084fc',
    sequencia:       '#34d399',
    voo:             '#38bdf8',
    corrida:         '#a3e635',
    piano:           '#f472b6',
    blocos:          '#22d3ee',
    doces:           '#fb7185',
    '2048':          '#fb923c',
    naopare:         '#f97316',
    cacafolclore:    '#22c55e'
  };

  function cliRenderRecordes() {
    var wrap = document.getElementById('cli-conta-recordes');
    var maisBtn = document.getElementById('cli-conta-recordes-mais');
    var vazio = document.getElementById('cli-conta-recordes-vazio');
    if (!wrap) return;
    var RANK = (typeof RANK_INFO !== 'undefined') ? RANK_INFO : {};
    var ordem = Object.keys(RANK);

    function montar(dados) {
      var jogados = dados.filter(function (d) { return d.valor > 0; });
      // Contagem pro resumo 2×2 do painel de conta (app.js).
      if (typeof cliContaResumoSet === 'function') cliContaResumoSet('recordes', jogados.length);
      if (!jogados.length) {
        wrap.innerHTML = '';
        wrap.style.display = 'none';
        if (maisBtn) maisBtn.style.display = 'none';
        if (vazio) vazio.style.display = 'block';
        return;
      }
      wrap.style.display = '';
      if (vazio) vazio.style.display = 'none';
      wrap.innerHTML = jogados.map(function (d, i) {
        var info = RANK[d.key] || {};
        var sub = info.sub ? '<span class="cli-rec-sub">' + info.sub + '</span>' : '';
        var extra = (i >= CLI_REC_LIMITE) ? ' cli-rec-extra' : '';
        var cor = CLI_REC_COR[d.key] || '';
        var estilo = cor ? ' style="--rc:' + cor + '"' : '';
        return '<div class="cli-rec-item' + extra + '"' + estilo + '>' +
          '<div class="cli-rec-top"><span class="cli-rec-ico">' + (info.ico || '🏆') + '</span>' +
          '<span class="cli-rec-val">' + d.valor + '</span></div>' +
          '<span class="cli-rec-nome">' + (info.label || d.key) + sub + '</span></div>';
      }).join('');
      if (maisBtn) {
        var extraQtd = jogados.length - CLI_REC_LIMITE;
        if (extraQtd > 0) {
          maisBtn.style.display = 'flex';
          maisBtn.dataset.extra = extraQtd;
          var aberto = wrap.classList.contains('aberto');
          var txt = maisBtn.querySelector('.txt');
          if (txt) txt.textContent = aberto ? 'Ver menos' : ('Ver mais ' + extraQtd);
          maisBtn.classList.toggle('aberto', aberto);
        } else {
          maisBtn.style.display = 'none';
          wrap.classList.remove('aberto');
        }
      }
    }

    // Render inicial com o recorde local (instantâneo, sem esperar rede).
    var dados = ordem.map(function (k) { return { key: k, valor: _rankRecordeLocal(k) }; });
    montar(dados);
    // Se logado e o Firestore responde, prevalece o recorde do servidor
    // (fonte da verdade do ranking) quando for maior. Espera todas as
    // consultas responderem pra re-renderizar uma vez só (sem "piscar").
    if (_cliUser && typeof rankMinhaPontuacao === 'function') {
      var pendentes = ordem.length;
      ordem.forEach(function (k, idx) {
        rankMinhaPontuacao(k).then(function (s) {
          if (s != null && s > dados[idx].valor) dados[idx].valor = s;
        }).catch(function () {}).finally(function () {
          if (--pendentes === 0) montar(dados);
        });
      });
    }
  }

  /* ── Expandir/recolher a lista de recordes ──────────────
     Botão "ver mais" só aparece quando há mais jogos jogados do que
     CLI_REC_LIMITE (ver cliRenderRecordes). */
  function cliToggleRecordesMais() {
    var wrap = document.getElementById('cli-conta-recordes');
    var btn = document.getElementById('cli-conta-recordes-mais');
    if (!wrap || !btn) return;
    var aberto = wrap.classList.toggle('aberto');
    btn.classList.toggle('aberto', aberto);
    var extra = Number(btn.dataset.extra) || 0;
    var txt = btn.querySelector('.txt');
    if (txt) txt.textContent = aberto ? 'Ver menos' : ('Ver mais ' + extra);
  }
  window.cliToggleRecordesMais = cliToggleRecordesMais;
  /* ══════════════════════════════════════════════════════════════
     RANKING DOS JOGOS (Cloud Firestore)
     — Camada 2: grava a pontuação quando o cliente logado bate
       recorde, e lê o rank para exibir.
     — Depende da camada 1 (cliente-auth). Se o cliente NÃO estiver
       logado, rankSubmeter() é um no-op silencioso: o jogo livre
       continua idêntico ao de hoje (recorde local no localStorage).
     — Segurança: as regras do Firestore garantem que só o dono grava
       o próprio doc, só recorde (score maior) passa, e há teto por
       jogo. O cliente NÃO precisa confiar em nada disso; é o servidor
       (Firebase) que aplica.
  ══════════════════════════════════════════════════════════════ */

  // Referência ao Firestore (compat). Injetado sob demanda por
  // _carregarFirebaseJogos() ao abrir o hub de jogos (ver perto de
  // _jogoLoader). Degradação graciosa se o SDK não carregou: ranking
  // fica indisponível, jogo segue normal.
  var _fbDb = null;
  // Guarda a última pontuação feita DESLOGADO ({jogo, score}), pra ser
  // re-submetida automaticamente assim que o cliente logar. Zerada após
  // enviar. Sem isso, um recorde jogado sem login se perdia ao entrar.
  var _rankPendente = null;

  // Pedido de login vindo de dentro de um jogo (botão "Entrar e competir"
  // na tela de fim). O jogo roda em tela cheia NATIVA num elemento; um
  // modal fora desse elemento não é exibido pelo navegador. Então saímos
  // da tela cheia ANTES de abrir o login. Um pequeno atraso deixa o layout
  // reassentar antes do modal aparecer.
  function rankPedirLogin() {
    var estavaFs = (typeof _fsAtivo === 'function' && _fsAtivo());
    if (typeof _sairTelaCheia === 'function') _sairTelaCheia();
    var abrir = function () {
      if (typeof cliAbrirLogin === 'function') cliAbrirLogin('Entre para aparecer no ranking de Angatuba!');
    };
    if (estavaFs) setTimeout(abrir, 220); else abrir();
  }
  window.rankPedirLogin = rankPedirLogin;

  function _rankDb() {
    if (_fbDb) return _fbDb;
    if (typeof firebase === 'undefined' || !firebase.firestore) return null;
    try { _fbDb = firebase.firestore(); } catch (e) { _fbDb = null; }
    return _fbDb;
  }

  // P0-2: Firestore PRONTO (Promise). Numa sessão fria o hub.min.js pode
  // ter sido carregado pelo painel de conta/amigos, que não injeta o SDK
  // do Firestore — aí _rankDb() ainda é null e isso virava "perfil não
  // existe" / "ninguém pontuou". Aqui espera o _carregarFirebaseJogos()
  // (idempotente, Promise cacheada) e só rejeita se o SDK não vier
  // mesmo (offline) — quem chama trata a rejeição como erro, não como
  // "vazio".
  function _rankDbPronto() {
    var db = _rankDb();
    if (db) return Promise.resolve(db);
    return _carregarFirebaseJogos().then(function () {
      var d = _rankDb();
      if (!d) throw new Error('Firestore indisponível');
      return d;
    });
  }

  // Mapa jogo -> coleção no Firestore. Mantém os nomes das regras.
  var RANK_COLECOES = {
    pegacoruja:      'ranking_pegacoruja',
    pegacoruja_surv: 'ranking_pegacoruja_surv',
    relampago:       'ranking_relampago',
    sequencia:       'ranking_sequencia',
    voo:             'ranking_voo',
    corrida:         'ranking_corrida',
    piano:           'ranking_piano',
    blocos:          'ranking_blocos',
    doces:           'ranking_doces',
    '2048':          'ranking_2048',
    naopare:         'ranking_naopare'
  };

  // Chave do recorde LOCAL (localStorage) de cada jogo. Usada para, ao
  // logar, subir também o melhor recorde já feito DESLOGADO — não só a
  // pontuação da partida que acabou. Mantém em sincronia com as chaves
  // definidas dentro de cada módulo de jogo.
  var RANK_REC_LOCAL = {
    pegacoruja:      'angatuba_speedtap_rec',
    pegacoruja_surv: 'angatuba_speedtap_surv_rec',
    relampago:       'angatuba_relampago_rec',
    sequencia:       'angatuba_seq_rec',
    voo:             'angatuba_voo_rec',
    corrida:         'angatuba_corrida_rec',
    piano:           'angatuba_piano_rec',
    blocos:          'angatuba_blocos_fase',
    doces:           'angatuba_doces_fase',
    '2048':          'angatuba_2048_rec',
    naopare:         'angatuba_naopare_rec'
  };
  function _rankRecordeLocal(jogoKey) {
    var chave = RANK_REC_LOCAL[jogoKey];
    if (!chave) return 0;
    try { return Math.max(0, Math.round(Number(localStorage.getItem(chave)) || 0)); }
    catch (e) { return 0; }
  }

  /* ── Submeter uma pontuação ─────────────────────────────────
     Chamada nos pontos de "bateu recorde" de cada jogo.
     - jogoKey: chave de RANK_COLECOES (ex.: 'pegacoruja')
     - score: número inteiro da pontuação
     Comportamento:
     - Sem login → não faz nada (silencioso). Jogo livre preservado.
     - Com login → grava/atualiza o doc do próprio uid. A regra do
       Firestore só aceita se for recorde (score maior que o atual)
       e dentro do teto; então não precisamos checar aqui — mas
       tratamos o erro com discrição (sem quebrar o fim de jogo).
     Usa merge/set no doc de id = uid. */
  function rankSubmeter(jogoKey, score) {
    // Só faz sentido se houver cliente logado (camada 1).
    if (typeof _cliUser === 'undefined' || !_cliUser) return;
    var colecao = RANK_COLECOES[jogoKey];
    if (!colecao) return;

    var uid = _cliUser.uid;
    // cliNomeExibicao() é a fonte única do nome visível (app.js): mesmo
    // trim e mesmo truncamento do header, do painel de conta e das salas
    // de multiplayer. Antes o ranking montava o nome por conta própria e
    // podia divergir do que a pessoa via no painel.
    var nome = (typeof cliNomeExibicao === 'function' && cliNomeExibicao()) || 'Jogador';
    // Garante nome válido pras regras do Firestore (mín. 2 caracteres).
    if (nome.length < 2) nome = 'Jogador';
    // Reconcilia com o recorde LOCAL do dispositivo: sempre tentamos subir
    // o MAIOR entre a pontuação da partida e o melhor recorde já salvo no
    // localStorage. Assim, um recorde feito DESLOGADO sobe sozinho na
    // primeira partida jogada logado — sem depender do fluxo de login.
    // Celular compartilhado (decisão A): o recorde local só entra se o
    // progresso deste aparelho é DESTA conta (ver _progressoGarantirDono).
    var recLocal = _progressoGarantirDono() ? _rankRecordeLocal(jogoKey) : 0;
    var val = Math.max(0, Math.round(Number(score) || 0), recLocal);
    var foto = _cliUser.photoURL || '';

    // Read-before-write: lê o score atual do próprio doc e só grava se o
    // novo for MAIOR. Isso garante o comportamento correto mesmo que as
    // regras do Firestore não estejam barrando downgrade — uma partida
    // pior nunca sobrescreve o recorde. (A regra do servidor continua
    // sendo a defesa final; aqui é a defesa do cliente.)
    // P0-2: espera o Firestore carregar (sessão fria) em vez de desistir
    // em silêncio com db null.
    _rankDbPronto().then(function (db) {
      // Trocou de conta enquanto o SDK carregava: não grava no uid antigo.
      if (typeof _cliUser === 'undefined' || !_cliUser || _cliUser.uid !== uid) return;
      var ref = db.collection(colecao).doc(uid);
      return ref.get().then(function (doc) {
        var atual = 0;
        if (doc && doc.exists) {
          var d = doc.data() || {};
          atual = (typeof d.score === 'number') ? d.score : 0;
        }
        // Não é recorde: não grava (evita downgrade e escrita desnecessária).
        if (val <= atual) {
          if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[rank] não é recorde (' + val + ' <= ' + atual + '):', colecao);
          return;
        }
        ref.set({
          uid: uid,
          nome: nome,
          score: val,
          photoURL: foto,
          atualizadoEm: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true }).then(function () {
          _rankMeuGuardar(jogoKey, val);
        }).catch(function (err) {
          // permission-denied aqui = regra do servidor rejeitou (ex.: teto
          // por jogo nas security rules do Firestore menor que o score).
          // Se um recorde legítimo não sobe, é o teto do servidor que precisa
          // ser revisto no console do Firebase — não há o que fazer no cliente.
          if (typeof DEBUG !== 'undefined' && DEBUG) {
            console.log('[rank] servidor rejeitou gravação (verifique teto nas regras do Firestore):', colecao, val, err && err.code);
          }
        });
      });
    }).catch(function (err) {
      if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[rank] falha ao ler antes de gravar (ou SDK ausente):', err && err.message);
    });
  }

  /* ── Ler o top de um ranking ────────────────────────────────
     Retorna uma Promise com array [{uid, nome, score}], ordenado
     do maior pro menor, limitado a `limite` (default 20).
     Leitura é pública (regra allow read: true), funciona logado ou
     não. */
  // Versão que PROPAGA o erro (SDK ausente, offline, permission-denied) —
  // usada pelo cache dos tops pra não guardar "vazio" falso (P0-2).
  function _rankLerTopOuErro(jogoKey, limite) {
    var colecao = RANK_COLECOES[jogoKey];
    if (!colecao) return Promise.resolve([]);
    var n = limite || 20;
    return _rankDbPronto().then(function (db) {
      return db.collection(colecao)
        .orderBy('score', 'desc')
        .limit(n)
        .get();
    }).then(function (snap) {
      var out = [];
      snap.forEach(function (doc) {
        var d = doc.data() || {};
        out.push({ uid: d.uid || doc.id, nome: d.nome || 'Jogador', score: d.score || 0, photoURL: d.photoURL || '' });
      });
      return out;
    });
  }
  // Top ≤ 20 sai dos tops guardados/resumo (0–1 leitura); só vai direto
  // na coleção (limite leituras) se nenhum dos dois servir — nunca dispara
  // as 200 leituras do modo antigo por causa de uma aba ou do fim de jogo.
  function rankLerTop(jogoKey, limite) {
    var n = limite || 20;
    if (n <= 20 && RANK_COLECOES[jogoKey]) {
      return _rankTopsBarato().then(function (l) {
        l = _rankMeusAplicar(l);
        if (l) for (var i = 0; i < l.length; i++) if (l[i].jogo === jogoKey) return l[i].top.slice(0, n);
        return _rankLerTopDiretoSeguro(jogoKey, n);
      });
    }
    return _rankLerTopDiretoSeguro(jogoKey, n);
  }
  function _rankLerTopDiretoSeguro(jogoKey, limite) {
    return _rankLerTopOuErro(jogoKey, limite).catch(function (err) {
      if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[rank] erro ao ler:', err && err.message);
      return [];
    });
  }

  /* ── Ler a própria posição/pontuação num ranking ────────────
     Útil para mostrar "sua melhor: X" mesmo que fora do top.
     Retorna Promise<number|null>. */
  function rankMinhaPontuacao(jogoKey) {
    if (typeof _cliUser === 'undefined' || !_cliUser) return Promise.resolve(null);
    var colecao = RANK_COLECOES[jogoKey];
    if (!colecao) return Promise.resolve(null);
    var uid = _cliUser.uid;
    return _rankDbPronto()
      .then(function (db) { return db.collection(colecao).doc(uid).get(); })
      .then(function (doc) {
        if (!doc.exists) return null;
        var d = doc.data() || {};
        return typeof d.score === 'number' ? d.score : null;
      })
      .catch(function () { return null; });
  }

  /* ── Ranking por MAPA (Ritmo da Coruja) ──────────────────────
     Um ranking pra cada música + dificuldade + nº de colunas, numa
     subcoleção: ranking_ritmo/{mapa}/scores/{uid}, com
     mapa = "<musica>_<easy|normal|hard|expert>_<4|5|7>k" (ex.: "mare-alta_hard_4k").
     Doc igual ao dos outros rankings (uid, nome, score, photoURL,
     atualizadoEm) e mesmo read-before-write do rankSubmeter. Teto
     1.000.000 = score máximo possível no jogo (ver firestore.rules).
     Não entra no Ranking GERAL nem nas abas do painel (são dezenas de
     mapas) — o Ritmo mostra a posição na própria tela de seleção. */
  var RANK_MAPA_RE = /^[a-z0-9-]{1,40}_(easy|normal|hard|expert)_(4|5|7)k$/;
  function _rankMapaCol(db, mapa) {
    return db.collection('ranking_ritmo').doc(mapa).collection('scores');
  }
  // Promise<boolean>: true se gravou um recorde novo.
  function rankMapaSubmeter(mapa, score) {
    if (!RANK_MAPA_RE.test(String(mapa || ''))) return Promise.resolve(false);
    if (typeof _cliUser === 'undefined' || !_cliUser) return Promise.resolve(false);
    var uid = _cliUser.uid;
    var nome = (typeof cliNomeExibicao === 'function' && cliNomeExibicao()) || 'Jogador';
    if (nome.length < 2) nome = 'Jogador';
    var foto = _cliUser.photoURL || '';
    var val = Math.max(0, Math.min(1000000, Math.round(Number(score) || 0)));
    return _rankDbPronto().then(function (db) {
      if (typeof _cliUser === 'undefined' || !_cliUser || _cliUser.uid !== uid) return false;
      var ref = _rankMapaCol(db, mapa).doc(uid);
      return ref.get().then(function (doc) {
        var atual = (doc && doc.exists && typeof (doc.data() || {}).score === 'number') ? doc.data().score : 0;
        if (val <= atual) return false;
        return ref.set({
          uid: uid, nome: nome, score: val, photoURL: foto,
          atualizadoEm: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true }).then(function () { return true; });
      });
    }).catch(function (err) {
      if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[rank-mapa] não gravou:', mapa, err && (err.code || err.message));
      return false;
    });
  }
  // Promise<{ top:[{uid,nome,score,photoURL}], pos:number|null, meu:number|null }>
  // pos = sua colocação se estiver no top 50; meu = seu score (mesmo fora
  // do top 50). Erro/offline → top vazio (nunca rejeita).
  // Custo: a linha da seleção (lista=false) só precisa do líder — lê 1 doc
  // do topo + o seu + quem está acima de você (até 49), em vez dos 50
  // melhores a cada música escolhida. lista=true (janela do ranking da
  // música) traz o top 10, que é o que a janela mostra.
  function rankMapaPosicao(mapa, lista) {
    var vazio = { top: [], pos: null, meu: null, erro: true };
    if (!RANK_MAPA_RE.test(String(mapa || ''))) return Promise.resolve(vazio);
    var uid = (typeof _cliUser !== 'undefined' && _cliUser) ? _cliUser.uid : null;
    var n = lista ? 10 : 1;
    return _rankDbPronto().then(function (db) {
      var col = _rankMapaCol(db, mapa);
      return col.orderBy('score', 'desc').limit(n).get().then(function (snap) {
        var top = [], pos = null, meu = null;
        snap.forEach(function (doc) {
          var item = _rankItemNorm(doc.data(), doc.id);
          top.push(item);
          if (uid && item.uid === uid) { pos = top.length; meu = item.score; }
        });
        if (!uid || pos || !top.length) return { top: top, pos: pos, meu: meu };
        return col.doc(uid).get().then(function (doc) {
          var d = doc && doc.exists ? (doc.data() || {}) : null;
          meu = d && typeof d.score === 'number' ? d.score : null;
          if (meu == null) return { top: top, pos: null, meu: null };
          // Quantos têm score maior que o meu (até 49 → posição até 50).
          return col.where('score', '>', meu).orderBy('score', 'desc').limit(49).get().then(function (acima) {
            var qtd = acima.size;
            return { top: top, pos: qtd < 49 ? qtd + 1 : null, meu: meu };
          });
        });
      });
    }).catch(function () { return vazio; });
  }

  /* ── Ranking GERAL (agregado dos 7 jogos) ────────────────────
     Pontuação estilo F1: cada jogo dá pontos pela colocação da
     pessoa no seu próprio Top 20 (1º = 25, 2º = 18 ... 10º = 1,
     11º–20º = 1 de participação). Soma os pontos dos 7 jogos.
     Só enxerga quem está no Top 20 de cada jogo — não faz leitura
     extra por jogador (mantém o custo igual ao das abas de hoje).
     Por isso só entra no geral quem aparece no Top 20 de pelo menos
     RANK_GERAL_MIN_JOGOS jogos diferentes: sem esse piso, alguém
     ótimo em 1 jogo só ficaria bem colocado no geral sem ter
     variado de jogo.
     Retorna Promise<array [{uid, nome, score, photoURL, jogos}]>,
     já ordenada e limitada a `limite`. */
  var RANK_GERAL_MIN_JOGOS = 3;
  var RANK_GERAL_PONTOS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  function _rankGeralPontos(pos) {
    if (pos <= RANK_GERAL_PONTOS.length) return RANK_GERAL_PONTOS[pos - 1];
    return (pos <= 20) ? 1 : 0;
  }

  /* ── Tops de todos os jogos (Ranking geral, abas, títulos, fim de jogo) ──
     Era a operação mais cara do app: top 20 × 10 jogos = 200 leituras do
     Firestore a cada abertura do Ranking OU do próprio perfil (títulos).
     Agora, nesta ordem, para no primeiro que servir:
       1. memória / aparelho (localStorage, sobrevive a reabrir o app);
       2. ranking_resumo/atual — um doc só, montado a cada 15 min pelo
          Worker de notícias (cron) = 1 leitura;
       3. modo antigo (200 leituras), só se o resumo faltar ou estiver
          velho (Worker parado). Guardado 10 min no aparelho.
     Os recordes que a própria pessoa acabou de fazer entram por cima
     (_rankMeusAplicar), já que o resumo pode estar até 15 min atrasado. */
  var RANK_RESUMO_DOC = 'ranking_resumo/atual';
  var RANK_TOPS_LS = 'angatuba_rank_tops_v1';
  var RANK_TOPS_TTL_RESUMO = 5 * 60000;
  var RANK_TOPS_TTL_DIRETO = 10 * 60000;
  var RANK_RESUMO_VELHO = 60 * 60000;
  var RANK_MEUS_LS = 'angatuba_rank_meus_v1';
  var RANK_MEUS_TTL = 30 * 60000;
  var _rankTopsMem = null, _rankTopsMemAte = 0;
  var _rankResumoP = null, _rankDiretoP = null;

  function _rankTopsGuardar(listas, ttl) {
    _rankTopsMem = listas;
    _rankTopsMemAte = Date.now() + ttl;
    try { localStorage.setItem(RANK_TOPS_LS, JSON.stringify({ ate: _rankTopsMemAte, listas: listas })); } catch (e) {}
  }
  function _rankTopsInvalidar() {
    _rankTopsMem = null; _rankTopsMemAte = 0;
    try { localStorage.removeItem(RANK_TOPS_LS); } catch (e) {}
  }
  function _rankItemNorm(d, id) {
    d = d || {};
    return { uid: d.uid || id || '', nome: d.nome || 'Jogador', score: Number(d.score) || 0, photoURL: d.photoURL || '' };
  }

  // Resumo montado pelo Worker. null = não serve (não existe, velho,
  // regra ainda não publicada, offline): quem chama cai no modo antigo.
  function _rankResumoLer() {
    return _rankDbPronto().then(function (db) {
      return db.doc(RANK_RESUMO_DOC).get();
    }).then(function (doc) {
      if (!doc || !doc.exists) return null;
      var d = doc.data() || {};
      var t = (d.atualizadoEm && typeof d.atualizadoEm.toMillis === 'function') ? d.atualizadoEm.toMillis() : 0;
      if (!t || Date.now() - t > RANK_RESUMO_VELHO || !d.jogos || typeof d.jogos !== 'object') return null;
      var faltam = [];
      var listas = Object.keys(RANK_COLECOES).map(function (k) {
        var arr = d.jogos[k];
        if (!Array.isArray(arr)) { faltam.push(k); return { jogo: k, top: [] }; }
        return { jogo: k, top: arr.slice(0, 20).map(function (it) { return _rankItemNorm(it); }) };
      });
      if (!faltam.length) return listas;
      // Jogo novo que o Worker ainda não conhece: só ele vai direto.
      return Promise.all(faltam.map(function (k) {
        return _rankLerTopOuErro(k, 20).then(function (top) {
          for (var i = 0; i < listas.length; i++) if (listas[i].jogo === k) listas[i].top = top;
        });
      })).then(function () { return listas; });
    }).catch(function (err) {
      if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[rank] resumo indisponível:', err && (err.code || err.message));
      return null;
    });
  }

  // Memória → aparelho → resumo. Promise<listas|null> (null = só o modo
  // antigo resolveria).
  function _rankTopsBarato() {
    var agora = Date.now();
    if (_rankTopsMem && agora < _rankTopsMemAte) return Promise.resolve(_rankTopsMem);
    try {
      var c = JSON.parse(localStorage.getItem(RANK_TOPS_LS) || 'null');
      if (c && Array.isArray(c.listas) && agora < c.ate && c.ate - agora <= RANK_TOPS_TTL_DIRETO) {
        _rankTopsMem = c.listas; _rankTopsMemAte = c.ate;
        return Promise.resolve(c.listas);
      }
    } catch (e) {}
    if (!_rankResumoP) {
      _rankResumoP = _rankResumoLer().then(function (l) {
        _rankResumoP = null;
        if (l) _rankTopsGuardar(l, RANK_TOPS_TTL_RESUMO);
        return l;
      });
    }
    return _rankResumoP;
  }

  // Modo antigo: top 20 de cada coleção (200 leituras).
  function _rankTopsDireto() {
    if (_rankDiretoP) return _rankDiretoP;
    var falhou = false;
    _rankDiretoP = Promise.all(Object.keys(RANK_COLECOES).map(function (k) {
      return _rankLerTopOuErro(k, 20).then(function (top) {
        return { jogo: k, top: top };
      }, function (err) {
        falhou = true;
        if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[rank] erro ao ler:', k, err && err.message);
        return { jogo: k, top: [] };
      });
    })).then(function (listas) {
      _rankDiretoP = null;
      // P0-2: resultado com falha (SDK ausente, offline, erro) volta pra
      // tela, mas NÃO fica guardado — senão seriam minutos de "ninguém
      // pontuou" falso.
      if (!falhou) _rankTopsGuardar(listas, RANK_TOPS_TTL_DIRETO);
      return listas;
    });
    return _rankDiretoP;
  }

  // Recorde que a própria pessoa acabou de fazer (fim de partida ou
  // gravação no Firestore): vale por 30 min por cima de qualquer fonte.
  function _rankMeuGuardar(jogoKey, score) {
    if (typeof _cliUser === 'undefined' || !_cliUser) return;
    var s = Math.max(0, Math.round(Number(score) || 0));
    if (!s || !RANK_COLECOES[jogoKey]) return;
    var nome = (typeof cliNomeExibicao === 'function' && cliNomeExibicao()) || 'Jogador';
    if (nome.length < 2) nome = 'Jogador';
    try {
      var m = JSON.parse(localStorage.getItem(RANK_MEUS_LS) || 'null');
      if (!m || m.uid !== _cliUser.uid || !m.j) m = { uid: _cliUser.uid, j: {} };
      var ant = m.j[jogoKey];
      if (ant && ant.s >= s && Date.now() - ant.em < RANK_MEUS_TTL) return;
      m.j[jogoKey] = { s: s, n: nome, f: _cliUser.photoURL || '', em: Date.now() };
      localStorage.setItem(RANK_MEUS_LS, JSON.stringify(m));
    } catch (e) {}
  }
  function _rankMeusAplicar(listas) {
    var uid = (typeof _cliUser !== 'undefined' && _cliUser) ? _cliUser.uid : null;
    if (!uid || !listas) return listas;
    var m = null;
    try { m = JSON.parse(localStorage.getItem(RANK_MEUS_LS) || 'null'); } catch (e) {}
    if (!m || m.uid !== uid || !m.j) return listas;
    var agora = Date.now();
    return listas.map(function (e) {
      var r = m.j[e.jogo];
      if (!r || agora - r.em > RANK_MEUS_TTL) return e;
      var outros = [], antigo = null;
      e.top.forEach(function (it) { if (it.uid === uid) antigo = it; else outros.push(it); });
      if (antigo && antigo.score >= r.s) return e;
      outros.push({ uid: uid, nome: r.n, score: r.s, photoURL: r.f });
      outros.sort(function (a, b) { return b.score - a.score; });
      return { jogo: e.jogo, top: outros.slice(0, 20) };
    });
  }

  function _rankTopsTodosJogos() {
    return _rankTopsBarato().then(function (l) { return l || _rankTopsDireto(); }).then(_rankMeusAplicar);
  }

  function rankLerGeral(limite) {
    return _rankTopsTodosJogos().then(function (listas) {
      var mapa = {};
      listas.forEach(function (entry) {
        entry.top.forEach(function (item, i) {
          var acc = mapa[item.uid];
          if (!acc) { acc = mapa[item.uid] = { uid: item.uid, nome: item.nome, photoURL: item.photoURL, score: 0, jogos: 0 }; }
          acc.score += _rankGeralPontos(i + 1);
          acc.jogos += 1;
          acc.nome = item.nome; acc.photoURL = item.photoURL;
        });
      });
      return Object.keys(mapa).map(function (uid) { return mapa[uid]; })
        .filter(function (p) { return p.jogos >= RANK_GERAL_MIN_JOGOS; })
        .sort(function (a, b) { return b.score - a.score || b.jogos - a.jogos; })
        .slice(0, limite || 20);
    }).catch(function (err) {
      if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[rank] erro ao calcular geral:', err && err.message);
      return [];
    });
  }

  // Ordem das abas por popularidade: quantas pessoas aparecem no Top 20
  // de cada jogo (proxy de "quem mais joga" sem precisar contar partidas,
  // que o app não guarda). 'geral' fica sempre primeiro, fixo.
  function _rankOrdemPorPopularidade() {
    return _rankTopsTodosJogos().then(function (listas) {
      var ordenado = listas.slice().sort(function (a, b) { return b.top.length - a.top.length; });
      return ['geral'].concat(ordenado.map(function (e) { return e.jogo; }));
    }).catch(function () { return null; });
  }

  /* ── Espelhar nome/foto do painel de conta nos docs de ranking ──
     Chamada quando a pessoa troca apelido ou foto no painel. NÃO mexe
     no score: só corrige nome/photoURL nos docs de ranking que a
     pessoa já tem, pra não ficar com identidade desatualizada até
     bater um novo recorde (a regra do Firestore só aceita update com
     score igual quando nome OU foto mudam — ver rankUpdateOk).
     - Sem login → não faz nada. Firestore ainda não carregado → espera
       (_rankDbPronto); se não vier (offline) → não faz nada (silencioso).
     - Doc inexistente pra um jogo → ignora esse jogo (nada a fazer;
       o primeiro recorde ainda cria o doc normalmente).
     - Falha por jogo não quebra os demais nem o painel (catch por
       coleção). */
  function rankAtualizarIdentidade() {
    if (typeof _cliUser === 'undefined' || !_cliUser) return;

    var nome = (typeof cliNomeExibicao === 'function' && cliNomeExibicao()) || 'Jogador';
    if (nome.length < 2) nome = 'Jogador';
    var foto = _cliUser.photoURL || '';
    if (foto.length >= 300) foto = foto.slice(0, 299);
    var uid = _cliUser.uid;

    // P0-2: o painel de conta carrega o hub sem o SDK do Firestore —
    // espera ele em vez de desistir em silêncio.
    _rankDbPronto().then(function (db) {
      if (typeof _cliUser === 'undefined' || !_cliUser || _cliUser.uid !== uid) return;
      Object.keys(RANK_COLECOES).forEach(function (jogoKey) {
        var colecao = RANK_COLECOES[jogoKey];
        var ref = db.collection(colecao).doc(uid);
        ref.get().then(function (doc) {
          if (!doc || !doc.exists) return;
          var d = doc.data() || {};
          if (d.nome === nome && (d.photoURL || '') === foto) return;
          var scoreAtual = (typeof d.score === 'number') ? d.score : 0;
          ref.set({
            uid: uid,
            nome: nome,
            score: scoreAtual,
            photoURL: foto,
            atualizadoEm: firebase.firestore.FieldValue.serverTimestamp()
          }, { merge: true }).catch(function (err) {
            if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[rank] falha ao espelhar identidade:', colecao, err && err.code);
          });
        }).catch(function (err) {
          if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[rank] falha ao ler antes de espelhar identidade:', colecao, err && err.message);
        });
      });
    }).catch(function (err) {
      if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[rank] Firestore indisponível ao espelhar identidade:', err && err.message);
    });

    // Docs podem ter mudado de nome/foto: invalida o cache dos tops.
    _rankTopsInvalidar();
  }

  window.rankSubmeter            = rankSubmeter;
  window.rankLerTop              = rankLerTop;
  window.rankMinhaPontuacao      = rankMinhaPontuacao;
  window.rankLerGeral            = rankLerGeral;
  window.rankAtualizarIdentidade = rankAtualizarIdentidade;

  /* ══════════════════════════════════════════════════════════════
     UI DO RANKING (Camada 2.4)
     — Renderiza o rank na tela de Joguinhos (lar do rank: 4 rankings
       com abas) e o mini-rank no fim de cada jogo (Opção 3).
     — Usa rankLerTop/rankMinhaPontuacao (módulo da 2.3).
     — Convite pós-jogo: se o jogador NÃO está logado ao terminar,
       mostra um convite para entrar (liga o login sob demanda da
       camada 1).
  ══════════════════════════════════════════════════════════════ */

  // Metadados dos rankings (rótulo amigável + coleção). 'geral' não é uma
  // coleção do Firestore — é o agregado calculado por rankLerGeral().
  var RANK_INFO = {
    geral:           { label: 'Geral',          sub: '',             ico: '🏆' },
    pegacoruja:      { label: 'Pega a Coruja', sub: 'Clássico',      ico: '🦉' },
    pegacoruja_surv: { label: 'Pega a Coruja', sub: 'Sobrevivência', ico: '❤️' },
    relampago:       { label: 'Relâmpago',      sub: '',             ico: '⚡' },
    sequencia:       { label: 'Sequência',      sub: '',             ico: '🧠' },
    voo:             { label: 'Voo da Coruja',   sub: '',            ico: '☁️' },
    corrida:         { label: 'Corrida da Coruja', sub: '',          ico: '🧟' },
    piano:           { label: 'Piano da Coruja',   sub: '',          ico: '🎹' },
    blocos:          { label: 'Blocos da Coruja',  sub: '',          ico: '🧱' },
    doces:           { label: 'Doces da Coruja',   sub: '',          ico: '🍬' },
    '2048':          { label: '2048 da Coruja',    sub: '',          ico: '🔢' },
    naopare:         { label: 'Não Pare',          sub: 'Sem Fim (m)', ico: '🔥' }
  };

  var _rankAbaAtual = 'geral';
  // Ordem de exibição das abas: 'geral' sempre primeiro, o resto por
  // popularidade (calculado em _rankOrdemPorPopularidade). Começa null
  // e usa a ordem de RANK_INFO como fallback até a primeira leitura
  // responder — rankAbrirPainel atualiza e re-renderiza em seguida.
  var _rankOrdemAbas = null;

  // Escapa texto do usuário para evitar HTML injection ao montar a lista.
  function _rankEsc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ── Abrir o Ranking (tela cheia dentro do hub de Joguinhos) ─
     Antes era um bottom-sheet (modal-rank) por cima do hub. Sobre a
     tela cheia dos jogos aquilo virava "janela colada na janela".
     Agora o ranking é uma TELA do hub, irmã das telas de jogo: mesma
     moldura, mesmo botão voltar, sem overlay — e, vindo do fim de um
     jogo, nem precisa sair da tela cheia nativa. */
  function rankAbrirPainel(jogoKey) {
    var tela = document.getElementById('jogo-ranking');
    if (!tela) return;
    // Chamado de fora do hub (ponte/deep link): abre o hub antes.
    if (typeof _gamesHubAberto === 'function' && !_gamesHubAberto()) {
      if (typeof _abrirGamesHub === 'function') _abrirGamesHub();
    }
    if (typeof _pararJogosExternos === 'function') _pararJogosExternos();
    if (typeof _rlLimparTimers === 'function') _rlLimparTimers();

    // Esconde o menu e as telas de jogo; só o ranking fica visível.
    var menu = document.getElementById('games-menu');
    if (menu) menu.style.display = 'none';
    var telas = document.querySelectorAll('.jogo-tela');
    for (var i = 0; i < telas.length; i++) telas[i].style.display = 'none';
    // flex (não block): o layout da tela é herói + abas + lista rolável
    // + barra "você" no rodapé, em coluna.
    tela.style.display = 'flex';
    tela.classList.add('rank-open');

    // Mesmo estado das telas de jogo: esconde cabeçalho do hub, ofensiva
    // e o próprio botão de ranking. Mantém a tela cheia nativa se já ativa.
    var hubEl = document.getElementById('games-hub');
    if (hubEl) hubEl.classList.add('jogo-ativo');

    _rankAbaAtual = jogoKey || _rankAbaAtual || 'geral';
    rankRenderAbas();
    rankCarregarAba(_rankAbaAtual);

    // Reordena as abas por popularidade assim que os totais chegarem
    // (a primeira exibição acima já sai instantânea, com a ordem
    // anterior ou a de RANK_INFO — sem esperar rede pra abrir a tela).
    if (typeof _rankOrdemPorPopularidade === 'function') {
      _rankOrdemPorPopularidade().then(function (ordem) {
        if (!ordem) return;
        _rankOrdemAbas = ordem;
        rankRenderAbas();
      });
    }

    if (history.state && history.state.modal !== 'rank') history.pushState({ modal: 'rank' }, '');
    else if (!history.state) history.pushState({ modal: 'rank' }, '');
  }

  function rankFecharPainel(viaPopstate) {
    var tela = document.getElementById('jogo-ranking');
    if (tela) tela.classList.remove('rank-open');
    // Volta pro menu de jogos (esconde todas as .jogo-tela, incl. esta).
    if (typeof _voltarAoMenu === 'function') _voltarAoMenu();
    // Reavalia títulos de ranking com o que acabou de ser lido pro painel
    // (silencioso — o perfil, se estiver aberto na próxima vez, já reflete).
    if (typeof _titulosAtualizar === 'function') _titulosAtualizar();
    if (!viaPopstate && history.state?.modal === 'rank') { _popstateNosso = true; history.back(); }
  }

  // Monta as abas (uma por ranking), com ícone do jogo. Ordem: 'geral'
  // primeiro, depois os jogos do mais pro menos jogado (_rankOrdemAbas,
  // calculada em rankAbrirPainel); antes da primeira leitura responder,
  // usa a ordem declarada em RANK_INFO como fallback.
  function rankRenderAbas() {
    var wrap = document.getElementById('rank-abas');
    if (!wrap) return;
    var html = '';
    var chaves = _rankOrdemAbas || Object.keys(RANK_INFO);
    chaves.forEach(function (k) {
      var info = RANK_INFO[k];
      if (!info) return;
      var ativa = (k === _rankAbaAtual) ? ' rank-aba-ativa' : '';
      html += '<button class="rank-aba' + ativa + '" onclick="rankCarregarAba(\'' + k + '\')">' +
                '<span class="rank-aba-ico" aria-hidden="true">' + info.ico + '</span>' +
                '<span class="rank-aba-txt">' + _rankEsc(info.label) +
                  (info.sub ? '<span class="rank-aba-sub">' + _rankEsc(info.sub) + '</span>' : '') +
                '</span>' +
              '</button>';
    });
    wrap.innerHTML = html;
    // Deixa a aba ativa visível na faixa rolável (ex.: ao abrir vindo
    // do fim de um jogo que está lá no fim da lista).
    var at = wrap.querySelector('.rank-aba-ativa');
    if (at && at.scrollIntoView) {
      try { at.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); } catch (e) {}
    }
  }

  /* ── Avatar do jogador ───────────────────────────────────────
     O documento do ranking guarda só {uid, nome, score} — não há foto.
     Então geramos um avatar de iniciais com cor derivada do uid: a
     mesma pessoa tem sempre a mesma cor, sem custo de leitura extra.
     Para o próprio usuário, se houver photoURL, usamos a foto real. */
  function _rankCorUid(uid) {
    var s = String(uid || ''), h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h * 16777619) >>> 0;   // FNV-1a: espalha bem mesmo em uids parecidos
    }
    return h % 360;
  }
  function _rankIniciais(nome) {
    var p = String(nome || '?').trim().split(/\s+/);
    var a = p[0] ? p[0].charAt(0) : '?';
    var b = (p.length > 1 && p[p.length - 1]) ? p[p.length - 1].charAt(0) : '';
    return (a + b).toUpperCase();
  }
  function _rankAvatar(item, cls) {
    var souEu = (typeof _cliUser !== 'undefined' && _cliUser && item.uid === _cliUser.uid);
    var foto  = (souEu && _cliUser.photoURL) ? _cliUser.photoURL : (item.photoURL || '');
    var h     = _rankCorUid(item.uid);
    var bg    = 'background:linear-gradient(135deg,hsl(' + h + ',62%,44%),hsl(' + ((h + 42) % 360) + ',58%,28%));';
    if (foto) {
      return '<span class="' + cls + '" style="' + bg + '">' +
               '<img src="' + _rankEsc(foto) + '" alt="" onerror="this.style.display=\'none\'">' +
             '</span>';
    }
    return '<span class="' + cls + '" style="' + bg + '">' + _rankEsc(_rankIniciais(item.nome)) + '</span>';
  }

  /* ── Pódio do top 3 ──────────────────────────────────────────
     Ordem VISUAL 2º · 1º · 3º (o campeão no meio, mais alto), que é
     como as pessoas leem pódio. Com 1 ou 2 jogadores os degraus que
     faltam simplesmente não são desenhados. */
  function _rankPodio(top, meuUid) {
    var ordemVisual = [1, 0, 2];
    var html = '<div class="rank-podio">';
    ordemVisual.forEach(function (i) {
      var it = top[i];
      if (!it) return;
      var pos = i + 1;
      var eu  = (meuUid && it.uid === meuUid);
      var coroa = pos === 1 ? '👑' : (pos === 2 ? '🥈' : '🥉');
      // Clicável → abre o perfil (o próprio ou o de outro jogador, ver
      // perfilAbrirUid). Só existe quando há uid (evita quebrar o
      // agregado "geral" se algum item vier sem uid por algum motivo).
      var clique = it.uid ? ' rank-clicavel" onclick="perfilAbrirUid(\'' + it.uid + '\')' : '';
      html += '<div class="rank-pod rank-pod-' + pos + (eu ? ' rank-pod-eu' : '') + clique + '">' +
                '<div class="rank-pod-coroa" aria-hidden="true">' + coroa + '</div>' +
                _rankAvatar(it, 'rank-pod-av') +
                '<div class="rank-pod-nome">' + _rankEsc(it.nome) + '</div>' +
                '<div class="rank-pod-tag">' + (eu ? 'você' : '') + '</div>' +
                '<div class="rank-pod-score">' + it.score + '</div>' +
                '<div class="rank-pod-base"><span class="rank-pod-pos">' + pos + 'º</span></div>' +
              '</div>';
    });
    return html + '</div>';
  }

  // Carrega e mostra um ranking específico. jogoKey === 'geral' é o
  // agregado dos 7 jogos (rankLerGeral) — mesma renderização de sempre,
  // só troca a fonte dos dados e mostra "pts" em vez do score bruto.
  function rankCarregarAba(jogoKey) {
    _rankAbaAtual = jogoKey;
    rankRenderAbas();
    var lista = document.getElementById('rank-lista');
    var barra = document.getElementById('rank-eu-barra');
    if (barra) { barra.innerHTML = ''; barra.style.display = 'none'; }
    if (lista) lista.innerHTML = '<div class="rank-loading"><span class="rank-spin"></span>Carregando ranking…</div>';

    if (typeof rankLerTop !== 'function') {
      if (lista) lista.innerHTML = '<div class="rank-vazio"><div class="rank-vazio-tit">Ranking indisponível agora</div>' +
                                   '<div class="rank-vazio-sub">Verifique sua conexão e tente de novo.</div></div>';
      return;
    }

    var ehGeral = (jogoKey === 'geral');
    var meuUid = (typeof _cliUser !== 'undefined' && _cliUser) ? _cliUser.uid : null;
    var leitura = ehGeral ? rankLerGeral(20) : rankLerTop(jogoKey, 20);

    leitura.then(function (top) {
      if (!lista) return;
      // Trocou de aba enquanto carregava: descarta o resultado atrasado.
      if (jogoKey !== _rankAbaAtual) return;
      if (!top || !top.length) {
        lista.innerHTML = '<div class="rank-vazio">' +
            '<img src="/Jogos/assets/hub/rank-vazio.webp" alt="" class="rank-vazio-owl" onerror="this.style.display=\'none\'">' +
            '<div class="rank-vazio-tit">Ninguém pontuou ainda</div>' +
            '<div class="rank-vazio-sub">' + (ehGeral
              ? 'Jogue pelo menos ' + RANK_GERAL_MIN_JOGOS + ' jogos diferentes pra entrar no geral! 🦉'
              : 'Jogue agora e seja o primeiro do ranking! 🦉') + '</div>' +
          '</div>';
        return;
      }

      // No geral o número é pontos (soma da colocação em cada jogo), não
      // uma pontuação bruta — mostramos com sufixo pra não confundir com
      // metros/notas/etc. dos rankings por jogo.
      var exibir = ehGeral ? top.map(function (t) {
        return { uid: t.uid, nome: t.nome, photoURL: t.photoURL, score: t.score + ' pts' };
      }) : top;

      var html = _rankPodio(exibir, meuUid);
      if (exibir.length > 3) {
        html += '<div class="rank-lista-resto">';
        for (var i = 3; i < exibir.length; i++) {
          var it = exibir[i], pos = i + 1;
          var eu = (meuUid && it.uid === meuUid) ? ' rank-linha-eu' : '';
          var clique = it.uid ? ' rank-clicavel" onclick="perfilAbrirUid(\'' + it.uid + '\')' : '';
          html += '<div class="rank-linha' + eu + clique + '">' +
                    '<div class="rank-pos-num">' + pos + '</div>' +
                    _rankAvatar(it, 'rank-av') +
                    '<div class="rank-nome">' + _rankEsc(it.nome) +
                      (eu ? ' <span class="rank-voce">(você)</span>' : '') + '</div>' +
                    '<div class="rank-score">' + it.score + '</div>' +
                  '</div>';
        }
        html += '</div>';
      }
      lista.innerHTML = html;

      // Logado e fora do top 20: a própria posição vira uma barra
      // grudada no rodapé, sempre visível enquanto rola a lista.
      // No geral não lemos as coleções inteiras (só o Top 20 de cada
      // jogo), então não dá pra achar com precisão quem ficou fora do
      // Top 20 do agregado — a barra fica só pras abas por jogo.
      if (meuUid && !ehGeral) {
        var estaNoTop = top.some(function (t) { return t.uid === meuUid; });
        if (!estaNoTop && typeof rankMinhaPontuacao === 'function') {
          rankMinhaPontuacao(jogoKey).then(function (minha) {
            if (minha == null || !barra || jogoKey !== _rankAbaAtual) return;
            var meuNome = (typeof cliNomeExibicao === 'function' && cliNomeExibicao()) || 'Você';
            var rotulo = (top.length >= 20) ? '(fora do top 20)' : '(sua marca)';
            barra.innerHTML = '<div class="rank-linha rank-linha-eu">' +
                '<div class="rank-pos-num">—</div>' +
                _rankAvatar({ uid: meuUid, nome: meuNome }, 'rank-av') +
                '<div class="rank-nome">Você <span class="rank-voce">' + rotulo + '</span></div>' +
                '<div class="rank-score">' + minha + '</div>' +
              '</div>';
            barra.style.display = 'block';
          });
        }
      }
    });
  }

  /* ── Mini-rank no fim de jogo (Opção 3) ─────────────────────
     Preenche o slot de rank dentro da tela de fim do jogo com o
     top 5 + a posição do jogador. Se deslogado, mostra o convite. */
  function rankFimDeJogo(jogoKey, slotId, scoreObtido) {
    var slot = document.getElementById(slotId);
    if (!slot) return;

    var logado = (typeof _cliUser !== 'undefined' && !!_cliUser);

    // Deslogado: convite para entrar (liga o login sob demanda).
    if (!logado) {
      // Guarda a pontuação recém-feita pra re-submeter automaticamente
      // assim que a pessoa logar (senão o recorde jogado deslogado se
      // perdia — rankSubmeter só grava se já houver usuário no fim de jogo).
      _rankPendente = { jogo: jogoKey, score: Math.max(0, Math.round(Number(scoreObtido) || 0)) };
      slot.innerHTML =
        '<div class="rank-fim-convite">' +
          '<img src="/Jogos/assets/hub/rank-fim.webp" alt="" class="rank-fim-owl" onerror="this.style.display=\'none\'">' +
          '<div class="rank-fim-txt">Entre para salvar <b>' + (scoreObtido || 0) + '</b> no ranking da cidade!</div>' +
          '<button class="rank-fim-btn" onclick="rankPedirLogin()">Entrar e competir</button>' +
        '</div>';
      slot.style.display = '';
      return;
    }

    // Logado: mostra o top 5 do jogo.
    if (typeof rankLerTop !== 'function') { slot.style.display = 'none'; return; }
    slot.innerHTML = '<div class="rank-loading">Carregando ranking…</div>';
    slot.style.display = '';

    var meuUid = _cliUser.uid;
    // A partida que acabou de terminar entra no top na hora (os tops podem
    // ter vindo do aparelho/resumo, de antes desta partida).
    _rankMeuGuardar(jogoKey, Math.max(Math.round(Number(scoreObtido) || 0),
      _progressoGarantirDono() ? _rankRecordeLocal(jogoKey) : 0));
    rankLerTop(jogoKey, 5).then(function (top) {
      if (!top || !top.length) {
        slot.innerHTML = '<div class="rank-fim-titulo">🏆 Ranking</div>' +
                         '<div class="rank-vazio-mini">Você é o primeiro! 🦉</div>';
        return;
      }
      var html = '<div class="rank-fim-titulo">🏆 Top 5 · ' + _rankEsc(RANK_INFO[jogoKey] ? RANK_INFO[jogoKey].label : 'Ranking') + '</div>';
      top.forEach(function (item, i) {
        var pos = i + 1;
        var medal = pos === 1 ? '🥇' : pos === 2 ? '🥈' : pos === 3 ? '🥉' : pos;
        var eu = (item.uid === meuUid) ? ' rank-linha-eu' : '';
        html += '<div class="rank-linha rank-linha-mini' + eu + '">' +
                  '<div class="rank-medal">' + medal + '</div>' +
                  '<div class="rank-nome">' + _rankEsc(item.nome) + (eu ? ' <span class="rank-voce">(você)</span>' : '') + '</div>' +
                  '<div class="rank-score">' + item.score + '</div>' +
                '</div>';
      });
      html += '<button class="rank-fim-vertudo" onclick="rankAbrirPainel(\'' + jogoKey + '\')">Ver ranking completo</button>';
      slot.innerHTML = html;
    });
  }

  // Slot de cada jogo na tela de fim (pra re-renderizar após login).
  var RANK_SLOTS = {
    pegacoruja:      'st-rank-slot',
    pegacoruja_surv: 'st-rank-slot',
    relampago:       'rl-rank-slot',
    sequencia:       'sq-rank-slot',
    voo:             'vo-rank-slot',
    corrida:         'cor-rank-slot',
    piano:           'pn-rank-slot',
    blocos:          'bb-rank-slot',
    doces:           'dc-rank-slot',
    '2048':          't48-rank-slot',
    naopare:         'np-rank-slot'
  };
  // Depois que a pessoa loga a partir da tela de fim, troca o convite de
  // login pelo ranking (top 5), já contabilizando a pontuação re-submetida.
  function _rankAtualizarSlotAposLogin(jogoKey, score) {
    var slotId = RANK_SLOTS[jogoKey];
    if (!slotId) return;
    var slot = document.getElementById(slotId);
    // Só atualiza se o slot ainda está visível (a tela de fim continua aberta).
    if (!slot || slot.style.display === 'none') return;
    if (typeof rankFimDeJogo === 'function') rankFimDeJogo(jogoKey, slotId, score);
  }

  window.rankAbrirPainel  = rankAbrirPainel;
  window.rankFecharPainel = rankFecharPainel;
  window.rankCarregarAba  = rankCarregarAba;
  window.rankFimDeJogo    = rankFimDeJogo;

  /* ══════════════════════════════════════════════════════════════
     ECONOMIA — MOEDAS, INVENTÁRIO E LOJA DA CORUJA (Camada 1)
     100% local (localStorage), sem Firestore ainda. É a base de dados
     de um futuro perfil estilo Steam: carteira de moedas, inventário
     de cosméticos comprados e slots equipados (coruja do Voo, badge,
     BG e card de perfil). BG/card NUNCA são upload — só catálogo.
     Tudo síncrono e à prova de falha (try/catch em cada acesso ao
     localStorage), no mesmo padrão do streak/favoritos acima.
  ══════════════════════════════════════════════════════════════ */
  var LOJA_KEY_MOEDAS     = 'angatuba_moedas';
  var LOJA_KEY_INVENTARIO = 'angatuba_inventario';
  var LOJA_KEY_EQUIPADO   = 'angatuba_equipado';
  var LOJA_KEY_STATS      = 'angatuba_stats_jogos';
  // Histórico das últimas partidas (Fase 1, item 2) — ver bloco
  // "HISTÓRICO DE PARTIDAS" logo depois de _statsRegistrarPartida.
  var HIST_KEY            = 'angatuba_historico_jogos';

  /* ── Teto diário de GANHO de moedas ────────────────────────────
     A economia roda no localStorage; com conta logada, o pacote é
     copiado pro save PRIVADO da conta (progresso/{uid} — ver SAVE NA
     NUVEM). Este teto só mitiga farm trivial no aparelho (console,
     auto-play): é do aparelho, não da conta, e não é gravado no
     servidor. Jogos pagam no máx. ~25 por partida; 500 ≈ dia muito
     ativo. Gasto/aposta (qtd <= 0) nunca é limitado.
     O prêmio da Corujinha fica fora do teto (e da soma do dia): ele só
     devolve aposta já debitada, com RTP < 100% e teto por giro — se
     contasse, quem passasse do teto perderia a aposta sem poder receber.
     O resgate diário ('diario', 100 fixas, 1x por dia civil) também fica
     fora: é bônus de presença, não ganho de partida.
     Jogos com moedas coletáveis sem teto por partida (Voo da Coruja,
     estilo Sky Jump do Pou; Corrida da Coruja, moedas na pista) também ficam fora do teto do dia — senão
     quem fizesse um recorde alto veria as moedas pegas não entrarem —
     mas continuam recebendo o multiplicador de evento. */
  var TETO_DIARIO_MOEDAS = 500;
  var LOJA_KEY_MOEDAS_DIA = 'angatuba_moedas_dia';
  var TETO_MOTIVOS_ISENTOS = { 'corujinha-premio': true, 'diario': true };
  // 'party': moedas pegas nos minigames da Máquina + bônus do pódio (out/2026).
  var TETO_MOTIVOS_SEM_TETO = { 'voo': true, 'corrida': true, 'party': true };
  // Resgate diário: guarda o dia civil local ('YYYY-MM-DD') do último resgate.
  // É do APARELHO (fica fora do pacote por conta em _progressoGarantirDono),
  // pra trocar de conta no mesmo celular não render um 2º resgate no dia.
  var LOJA_KEY_DAILY_CLAIM = 'angatuba_moedas_daily_claim';
  var MOEDAS_DIARIO_QTD = 100;

  /* ── Dono do progresso local (celular compartilhado — decisão A) ──
     Moedas, inventário, equipado, stats, títulos, ofensiva e recordes
     locais de rank são de UMA conta por vez neste aparelho.
     angatuba_progresso_uid guarda de quem é. Quando entra outra conta
     nomeada, o progresso atual é guardado à parte
     (angatuba_progresso_de_<uid antigo>), as chaves são limpas e, se a
     conta nova já tinha progresso guardado aqui, ele volta. 1º login
     depois deste deploy (sem dono gravado): adota o que já está no
     aparelho. Deslogado: não mexe em nada.
     Retorna true se o progresso local é da conta logada. */
  var PROGRESSO_UID_KEY = 'angatuba_progresso_uid';
  var PROGRESSO_GUARDADO_PREFIXO = 'angatuba_progresso_de_';
  // Chaves do "pacote" de progresso de UMA conta: as mesmas que a troca de
  // conta guarda à parte e que o save na nuvem (progresso/{uid}) sobe.
  // A marca da nuvem (NUVEM_MARCA_KEY) vai junto na troca de conta — é
  // por conta — mas nunca sobe pro Firestore (ver _nuvemPacoteLocal).
  var LOJA_KEY_DIARIO_CONTA = 'angatuba_moedas_diario_conta';
  var NUVEM_MARCA_KEY = 'angatuba_progresso_nuvem';
  function _progressoChaves() {
    var chaves = [LOJA_KEY_MOEDAS, LOJA_KEY_INVENTARIO, LOJA_KEY_EQUIPADO, LOJA_KEY_STATS,
                  TITULOS_KEY_DESBLOQUEADOS, TITULOS_KEY_EQUIPADOS, 'angatuba_streak',
                  HIST_KEY, TITULOS_KEY_DESTAQUE, 'angatuba_ritmo_recordes', 'angatuba_corrida_missoes',
                  'angatuba_corrida_melhorias', LOJA_KEY_DIARIO_CONTA,
                  'angatuba_abduzida_save1'];
    Object.keys(RANK_REC_LOCAL).forEach(function (k) { chaves.push(RANK_REC_LOCAL[k]); });
    return chaves;
  }
  function _progressoGarantirDono() {
    if (typeof _cliUser === 'undefined' || !_cliUser || !_cliUser.uid) return false;
    var uid = _cliUser.uid;
    try {
      var dono = localStorage.getItem(PROGRESSO_UID_KEY);
      if (dono === uid) { _nuvemAoConfirmarDono(uid); return true; }
      if (dono) {
        var chaves = _progressoChaves().concat([NUVEM_MARCA_KEY]);
        var pacote = {};
        chaves.forEach(function (c) { var v = localStorage.getItem(c); if (v !== null) pacote[c] = v; });
        localStorage.setItem(PROGRESSO_GUARDADO_PREFIXO + dono, JSON.stringify(pacote));
        chaves.forEach(function (c) { localStorage.removeItem(c); });
        localStorage.setItem(PROGRESSO_UID_KEY, uid);
        var meu = JSON.parse(localStorage.getItem(PROGRESSO_GUARDADO_PREFIXO + uid) || 'null');
        if (meu && typeof meu === 'object') {
          chaves.forEach(function (c) { if (typeof meu[c] === 'string') localStorage.setItem(c, meu[c]); });
          localStorage.removeItem(PROGRESSO_GUARDADO_PREFIXO + uid);
        }
        _lojaInit();              // itens grátis + equipado padrão pra quem chegou zerado
        _lojaAtualizarSaldoUI();
        if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[progresso] trocou de conta: progresso local isolado por uid');
      } else {
        localStorage.setItem(PROGRESSO_UID_KEY, uid);
      }
      _nuvemAoConfirmarDono(uid);
      return true;
    } catch (e) { return false; }
  }

  /* ══════════════════════════════════════════════════════════════
     SAVE NA NUVEM — progresso dos jogos preso à CONTA
     ------------------------------------------------------------
     Antes, moedas/inventário/equipado/stats/títulos/recordes viviam só
     no localStorage: limpar os dados do navegador (ou trocar de
     celular) zerava tudo. Agora, com conta nomeada logada, o pacote de
     _progressoChaves() tem uma cópia PRIVADA em progresso/{uid}
     (só o dono lê/escreve — ver firestore.rules):
       { v: 1, rev: N, dados: { <chave do localStorage>: <string> }, atualizadoEm }
     O localStorage continua sendo onde os jogos leem/gravam (nada muda
     neles); a nuvem é o backup que viaja com a conta.

     Marca local (NUVEM_MARCA_KEY, por conta): { uid, rev, moedas, sig }
     = como a nuvem estava na última sincronia deste aparelho. Com ela:
       · local igual à marca  → nada a subir (sem rede, sem custo);
       · nuvem no mesmo rev   → este aparelho é o mais novo: sobe o local;
       · nuvem andou e o local não mudou → baixa a nuvem inteira;
       · os dois mudaram      → mescla (abaixo) e sobe o resultado.
     Sem marca (aparelho novo, dados apagados, 1ª vez desta conta aqui)
     → mescla somando as moedas: o que foi ganho aqui como visitante
     entra na conta, e quem apagou os dados (local zerado) recebe tudo
     de volta.

     Mesclagem por chave: moedas = nuvem + (local − base da marca);
     inventário/títulos desbloqueados = união (item comprado nunca some);
     recordes/stats/melhorias = maior valor; histórico = _histMesclar;
     ofensiva = a de último dia mais recente; equipado/títulos
     equipados/destaque/missões = o lado "preferido" (o local quando ele
     tem mudança, a nuvem quando o aparelho é novo).

     Sempre por transação (lê → mescla → grava), como os favoritos: a
     regra exige rev+1, então dois aparelhos nunca se sobrescrevem às
     cegas. Roda ao confirmar o dono (login / hub aberto), 4s depois de
     mexer em moedas/itens/stats, ao esconder a aba, quando a rede volta
     e numa checagem leve a cada 45s (só compara, não acessa a rede se
     nada mudou). Sem login: tudo como antes, só no aparelho.
  ══════════════════════════════════════════════════════════════ */
  var NUVEM_COLECAO = 'progresso';
  var NUVEM_DEBOUNCE_MS = 4000;
  // Chaves cujo valor vem do lado "preferido" em vez de mesclado.
  var NUVEM_CHAVES_PREFERIDO = {};
  NUVEM_CHAVES_PREFERIDO[LOJA_KEY_EQUIPADO] = true;
  NUVEM_CHAVES_PREFERIDO['angatuba_titulos_equipados'] = true;
  NUVEM_CHAVES_PREFERIDO['angatuba_titulo_destaque'] = true;
  NUVEM_CHAVES_PREFERIDO['angatuba_corrida_missoes'] = true;
  // Abduzida: o save é um ponto no mapa (sala, x, y…); mesclar campo a
  // campo misturaria dois saves. Vale o lado preferido inteiro.
  NUVEM_CHAVES_PREFERIDO['angatuba_abduzida_save1'] = true;
  var _nuvemTimer = null;
  var _nuvemSincronizando = null;
  var _nuvemPuxadoUid = null;      // uid que já fez a 1ª sincronia nesta sessão
  var _nuvemPuxando = false;       // 1ª sincronia de aparelho sem marca em andamento
  var _nuvemUltima = 0;            // ms da última sincronia concluída

  function _nuvemPacoteLocal() {
    var p = {};
    try {
      _progressoChaves().forEach(function (c) {
        var v = localStorage.getItem(c);
        if (v !== null) p[c] = v;
      });
    } catch (e) {}
    return p;
  }
  // Hash curto (djb2) — a marca guarda só a assinatura, não o pacote.
  function _nuvemAssinatura(p) {
    var s = Object.keys(p || {}).sort().map(function (k) { return k + '=' + p[k]; }).join('\u0001');
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36) + '.' + s.length;
  }
  function _nuvemMoedasDe(p) {
    return Math.max(0, Math.floor(Number(p && p[LOJA_KEY_MOEDAS]) || 0));
  }
  function _nuvemMarcaLer(uid) {
    try {
      var m = JSON.parse(localStorage.getItem(NUVEM_MARCA_KEY) || 'null');
      if (m && m.uid === uid && typeof m.rev === 'number' && typeof m.sig === 'string') return m;
    } catch (e) {}
    return null;
  }
  function _nuvemMarcaSalvar(uid, rev, pacote) {
    try {
      localStorage.setItem(NUVEM_MARCA_KEY, JSON.stringify({
        uid: uid, rev: rev, moedas: _nuvemMoedasDe(pacote), sig: _nuvemAssinatura(pacote)
      }));
    } catch (e) {}
  }
  // Doc da nuvem → { rev, dados } só com chaves conhecidas e valores string.
  function _nuvemNormRemoto(d) {
    if (!d || typeof d !== 'object') return null;
    var dados = {}, src = (d.dados && typeof d.dados === 'object') ? d.dados : {};
    _progressoChaves().forEach(function (c) { if (typeof src[c] === 'string') dados[c] = src[c]; });
    return { rev: Math.max(0, Math.floor(Number(d.rev) || 0)), dados: dados };
  }

  // Valor guardado (string do localStorage) → valor JS pra mesclar.
  function _nvLer(s) {
    if (typeof s !== 'string') return undefined;
    try { return { j: true, v: JSON.parse(s) }; } catch (e) { return { j: false, v: s }; }
  }
  function _nvEscrever(r) { return r.j ? JSON.stringify(r.v) : String(r.v); }
  var _NV_DATA = /^\d{4}-\d{2}-\d{2}$/;
  // Mescla "o maior vence": número → max, booleano → ou, lista de valores
  // simples → união, objeto → chave a chave, data 'YYYY-MM-DD' → a mais
  // nova. Resto (texto, listas de objetos): o lado preferido (a).
  function _nvMaxProf(a, b) {
    if (a === undefined || a === null) return b;
    if (b === undefined || b === null) return a;
    if (typeof a === 'number' && typeof b === 'number') return Math.max(a, b);
    if (typeof a === 'boolean' && typeof b === 'boolean') return a || b;
    if (typeof a === 'string' && typeof b === 'string') {
      return (_NV_DATA.test(a) && _NV_DATA.test(b)) ? (a > b ? a : b) : a;
    }
    if (Array.isArray(a) && Array.isArray(b)) {
      var simples = function (x) { return x === null || typeof x !== 'object'; };
      if (!a.every(simples) || !b.every(simples)) return a;
      var out = a.slice();
      b.forEach(function (x) { if (out.indexOf(x) === -1) out.push(x); });
      return out;
    }
    if (typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
      var o = {};
      Object.keys(a).forEach(function (k) { o[k] = a[k]; });
      Object.keys(b).forEach(function (k) { o[k] = _nvMaxProf(a[k], b[k]); });
      return o;
    }
    return a;
  }
  // local L, nuvem R, base = moedas da nuvem que o local já contém
  // (marca.moedas; 0 sem marca → soma), preferirLocal = quem vence no
  // equipado e afins.
  function _nuvemMesclar(L, R, baseMoedas, preferirLocal) {
    var P = preferirLocal ? L : R, O = preferirLocal ? R : L;
    var out = {};
    _progressoChaves().forEach(function (c) {
      var p = P[c], o = O[c];
      if (p === undefined && o === undefined) return;
      if (p === undefined) { out[c] = o; return; }
      if (o === undefined) { out[c] = p; return; }
      if (c === LOJA_KEY_MOEDAS) {
        out[c] = String(Math.max(0, _nuvemMoedasDe(R) + (_nuvemMoedasDe(L) - baseMoedas)));
        return;
      }
      if (NUVEM_CHAVES_PREFERIDO[c]) { out[c] = p; return; }
      var rp = _nvLer(p), ro = _nvLer(o);
      if (c === HIST_KEY) {
        out[c] = JSON.stringify(_histMesclar(Array.isArray(rp.v) ? rp.v : [], Array.isArray(ro.v) ? ro.v : []));
        return;
      }
      if (c === 'angatuba_streak') {
        var sp = (rp.v && typeof rp.v === 'object') ? rp.v : {}, so = (ro.v && typeof ro.v === 'object') ? ro.v : {};
        var up = Number(sp.ultimoDia) || 0, uo = Number(so.ultimoDia) || 0;
        out[c] = (uo > up || (uo === up && (Number(so.dias) || 0) > (Number(sp.dias) || 0))) ? o : p;
        return;
      }
      out[c] = _nvEscrever({ j: rp.j && ro.j, v: (rp.j === ro.j) ? _nvMaxProf(rp.v, ro.v) : rp.v });
    });
    return out;
  }

  // Grava o pacote no localStorage e atualiza o que estiver na tela.
  function _nuvemAplicar(pacote) {
    var eqAntes = _equipadoLer();
    try {
      _progressoChaves().forEach(function (c) {
        if (typeof pacote[c] === 'string' && localStorage.getItem(c) !== pacote[c]) localStorage.setItem(c, pacote[c]);
      });
    } catch (e) {}
    _lojaInit();
    _lojaAtualizarSaldoUI();
    try { _lojaRenderCorpo(); } catch (e) {}
    try { _lojaJogoRender(); } catch (e) {}
    var tela = document.getElementById('jogo-perfil');
    if (tela && tela.classList.contains('perfil-open') && _perfilModo === 'eu') { try { _perfilRender(); } catch (e) {} }
    var eqDepois = _equipadoLer();
    LOJA_SLOTS.forEach(function (slot) {
      if (eqAntes[slot] === eqDepois[slot]) return;
      try { window.dispatchEvent(new CustomEvent('angatuba:equipado', { detail: { slot: slot, id: eqDepois[slot] } })); } catch (e) {}
    });
    try { window.dispatchEvent(new CustomEvent('angatuba:progresso')); } catch (e) {}
    if (typeof _perfilPublicoSyncDebounced === 'function') _perfilPublicoSyncDebounced();
  }

  function _nuvemUidLogado() {
    return (typeof _cliUser !== 'undefined' && _cliUser && _cliUser.uid) ? _cliUser.uid : null;
  }
  // Tem mudança local ainda não confirmada na nuvem?
  function _nuvemSujo(uid) {
    var m = _nuvemMarcaLer(uid);
    return !m || m.sig !== _nuvemAssinatura(_nuvemPacoteLocal());
  }

  function _nuvemSincronizar() {
    var uid = _nuvemUidLogado();
    if (_nuvemSincronizando) return _nuvemSincronizando;
    var desiste = function () { _nuvemPuxando = false; return Promise.resolve(false); };
    if (!uid) return desiste();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return desiste();
    // Celular compartilhado: só sincroniza se o progresso local é desta conta.
    try { if (localStorage.getItem(PROGRESSO_UID_KEY) !== uid) return desiste(); } catch (e) { return desiste(); }

    var L = _nuvemPacoteLocal(), sigL = _nuvemAssinatura(L), M = _nuvemMarcaLer(uid);
    if (!M) _nuvemPuxando = true;
    var res = null;
    _nuvemSincronizando = _rankDbPronto().then(function (db) {
      if (_nuvemUidLogado() !== uid) return false;
      var ref = db.collection(NUVEM_COLECAO).doc(uid);
      return db.runTransaction(function (tx) {
        return tx.get(ref).then(function (doc) {
          var R = (doc && doc.exists) ? _nuvemNormRemoto(doc.data()) : null;
          var final, rev, escrever;
          if (!R) {                                   // 1ª vez da conta: sobe o local
            final = L; rev = 1; escrever = true;
          } else if (M && M.rev === R.rev) {          // nuvem parada: o local é o mais novo
            final = L; escrever = (sigL !== _nuvemAssinatura(R.dados));
          } else if (M && M.sig === sigL) {           // só a nuvem andou: baixa
            final = R.dados; escrever = false;
          } else {                                    // os dois andaram, ou aparelho sem marca
            final = _nuvemMesclar(L, R.dados, M ? (Number(M.moedas) || 0) : 0, !!M);
            escrever = (_nuvemAssinatura(final) !== _nuvemAssinatura(R.dados));
          }
          if (R) rev = escrever ? R.rev + 1 : R.rev;
          if (escrever) {
            tx.set(ref, { v: 1, rev: rev, dados: final,
                          atualizadoEm: firebase.firestore.FieldValue.serverTimestamp() });
          }
          res = { final: final, rev: rev };
        });
      }).then(function () {
        if (!res || _nuvemUidLogado() !== uid) return false;
        try { if (localStorage.getItem(PROGRESSO_UID_KEY) !== uid) return false; } catch (e) { return false; }
        var atual = _nuvemPacoteLocal();
        var sigFinal = _nuvemAssinatura(res.final);
        if (_nuvemAssinatura(atual) === sigL) {
          // Nada mudou no aparelho durante a ida à rede.
          if (sigFinal !== sigL) _nuvemAplicar(res.final);
          _nuvemMarcaSalvar(uid, res.rev, res.final);
        } else {
          // Ganhou/gastou algo enquanto sincronizava: soma essa diferença
          // em cima do que foi pra nuvem e agenda outra rodada.
          _nuvemMarcaSalvar(uid, res.rev, res.final);
          var junto = _nuvemMesclar(atual, res.final, _nuvemMoedasDe(L), true);
          if (_nuvemAssinatura(junto) !== _nuvemAssinatura(atual)) _nuvemAplicar(junto);
          _nuvemAgendar();
        }
        _nuvemPuxadoUid = uid;
        _nuvemUltima = Date.now();
        return true;
      });
    }).catch(function (err) {
      if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[nuvem] sincronia do progresso falhou (offline ou firestore.rules):', err && (err.code || err.message));
      return false;
    }).then(function (ok) {
      _nuvemSincronizando = null;
      if (_nuvemPuxando) {
        _nuvemPuxando = false;
        // Libera/atualiza o botão do resgate diário (ver _moedasDiarioDisponivel).
        try { _lojaRenderCorpo(); } catch (e) {}
        try { _lojaJogoRender(); } catch (e) {}
      }
      return ok;
    });
    return _nuvemSincronizando;
  }

  // Agenda uma sincronia (debounce). Chamado de quem grava moedas/itens/stats.
  function _nuvemAgendar(ms) {
    if (!_nuvemUidLogado()) return;
    if (_nuvemTimer) clearTimeout(_nuvemTimer);
    _nuvemTimer = setTimeout(function () {
      _nuvemTimer = null;
      var uid = _nuvemUidLogado();
      // A 1ª da sessão sempre vai à rede (pode ter vindo algo de outro aparelho).
      if (uid && (_nuvemPuxadoUid !== uid || _nuvemSujo(uid))) _nuvemSincronizar();
    }, (typeof ms === 'number') ? ms : NUVEM_DEBOUNCE_MS);
  }
  // Login / hub aberto com a conta: 1ª sincronia desta conta na sessão.
  function _nuvemAoConfirmarDono(uid) {
    if (_nuvemPuxadoUid === uid || _nuvemSincronizando) return;
    // Aparelho sem marca desta conta: segura o resgate diário até a nuvem responder.
    if (!_nuvemMarcaLer(uid)) _nuvemPuxando = true;
    _nuvemAgendar(300);
  }

  // Aba escondida (app minimizado/fechando): sobe o que estiver pendente.
  // Aba voltou depois de um tempo: puxa o que outro aparelho mudou.
  document.addEventListener('visibilitychange', function () {
    var uid = _nuvemUidLogado();
    if (!uid) return;
    if (document.visibilityState === 'hidden') {
      if (_nuvemSujo(uid)) { if (_nuvemTimer) { clearTimeout(_nuvemTimer); _nuvemTimer = null; } _nuvemSincronizar(); }
    } else if (Date.now() - _nuvemUltima > 5 * 60 * 1000) {
      _nuvemAgendar(500);
    }
  });
  window.addEventListener('online', function () {
    var uid = _nuvemUidLogado();
    if (uid && (_nuvemPuxadoUid !== uid || _nuvemSujo(uid))) _nuvemAgendar(1000);
  });
  // Rede de segurança pros jogos que gravam direto no localStorage
  // (recordes, missões): só compara a assinatura; rede só se mudou algo.
  setInterval(function () {
    var uid = _nuvemUidLogado();
    if (uid && _nuvemPuxadoUid === uid && !_nuvemTimer && !_nuvemSincronizando && _nuvemSujo(uid)) _nuvemSincronizar();
  }, 45000);

  // Aviso na loja/perfil: visitante é lembrado de que sem conta o
  // progresso é só do aparelho; logado vê que está salvo.
  function _nuvemAvisoHtml() {
    if (!_nuvemUidLogado()) {
      return '<button type="button" class="nuvem-aviso" onclick="_nuvemPedirLogin()">' +
               '<span class="nuvem-aviso-ico" aria-hidden="true">☁️</span>' +
               '<span class="nuvem-aviso-txt">Sem conta, suas moedas e itens ficam só neste aparelho. <b>Entre pra salvar na sua conta</b></span>' +
             '</button>';
    }
    return '<div class="nuvem-ok"><span aria-hidden="true">☁️</span> Moedas e itens salvos na sua conta</div>';
  }
  function _nuvemPedirLogin() {
    var estavaFs = (typeof _fsAtivo === 'function' && _fsAtivo());
    if (typeof _sairTelaCheia === 'function') _sairTelaCheia();
    var abrir = function () {
      if (typeof cliAbrirLogin === 'function') cliAbrirLogin('Entre pra salvar suas moedas e cosméticos na sua conta!');
    };
    if (estavaFs) setTimeout(abrir, 220); else abrir();
  }
  window._nuvemPedirLogin = _nuvemPedirLogin;

  // Slots válidos de equipamento — mesmo formato que o perfil público vai usar depois.
  // Slots de skin por jogo (t48_tema ... dc_tema): vendidos só na loja
  // dentro de cada jogo (lojaJogoAbrir) e NÃO publicados no perfil
  // público (_perfilPublicoSync só manda voo_owl/badge/bg/card).
  var LOJA_SLOTS = ['voo_owl', 'badge', 'bg', 'card',
    't48_tema', 'piano_tema', 'pp_skin', 'sq_tema', 'st_tema',
    'bb_tema', 'tq_skin', 'dc_tema', 'rt_nota', 'rt_fundo', 'rt_pista', 'hx_tema', 'st_fundo', 'tq_chao',
    // "Monte sua coruja" da Coruja Party (cor da pena + skin = roupa completa)
    'pty_cor', 'pty_skin'];

  function _equipadoPadrao() {
    return { voo_owl: 'voo_skin_classica', badge: null, bg: 'bg_padrao', card: 'card_padrao',
      t48_tema: 't48_classico', piano_tema: 'piano_classico', pp_skin: 'pp_classico',
      sq_tema: 'sq_classico', st_tema: 'st_classico', bb_tema: 'bb_classico',
      tq_skin: 'tq_classico', dc_tema: 'dc_classico', rt_nota: 'rt_classico',
      rt_fundo: 'rtf_padrao', rt_pista: 'rtp_padrao', hx_tema: 'hx_classico', st_fundo: 'stf_noite', tq_chao: 'tqc_floresta',
      pty_cor: 'ptyc_classica', pty_skin: 'ptys_nenhuma' };
  }
  // Título de cada slot na loja dentro do jogo — só aparece quando o jogo
  // vende mais de um slot (hoje só o Ritmo: notas, fundo e pista).
  var LOJA_SLOT_ROTULO = { rt_nota: '🎵 Notas e receptores', rt_fundo: '🖼️ Fundo', rt_pista: '🎸 Pista',
    st_tema: '🦉 Coruja', st_fundo: '🌳 Cenário', tq_skin: '🎨 Pintura do tanque', tq_chao: '🗺️ Arena' };

  /* ── Catálogo (hardcoded) ──────────────────────────────────────
     Cada item: { id, nome, desc, preco, slot, tipo, preview, jogo }.
     Skins do Voo reusam o mesmo sprite (/webp/owl-flying.webp) e se
     diferenciam por filtro CSS/canvas (filtroCss) — exceto as que têm
     'sheet': arte própria (sheet de voo em /Jogos/assets/voo/, mesma
     geometria do clássico) + 'preview' parado, sem filtro.
     Item com 'jogo' preenchido é vendido SÓ na loja dentro do próprio
     jogo (lojaJogoAbrir) — a Loja da Coruja principal não lista. Id novo
     de skin precisa entrar também em equipadoValido (firestore.rules). */
  var LOJA_CATALOGO = [
    // Skins da coruja no Voo da Coruja
    { id: 'voo_skin_classica', nome: 'Coruja Clássica', desc: 'O visual de sempre.',        preco: 0,   slot: 'voo_owl', tipo: 'skin', preview: '/webp/owl-flying.webp', jogo: 'voo', filtroCss: '' },
    { id: 'voo_skin_neon',     nome: 'Coruja Neon',      desc: 'Brilho neon nas asas.',      preco: 80,  slot: 'voo_owl', tipo: 'skin', preview: '/webp/owl-flying.webp', jogo: 'voo', filtroCss: 'hue-rotate(150deg) saturate(2.4) brightness(1.15) drop-shadow(0 0 7px #22e3ff)' },
    { id: 'voo_skin_dourada',  nome: 'Coruja Dourada',   desc: 'Penas de ouro polido.',      preco: 150, slot: 'voo_owl', tipo: 'skin', preview: '/Jogos/assets/voo/skin-dourada.webp', sheet: 'coruja_voo_sheet_dourada.webp', jogo: 'voo', filtroCss: '' },
    { id: 'voo_skin_pixel',    nome: 'Coruja Pixel',     desc: 'Estilo 8-bit retrô.',        preco: 120, slot: 'voo_owl', tipo: 'skin', preview: '/webp/owl-flying.webp', jogo: 'voo', filtroCss: 'contrast(1.45) saturate(.5) brightness(1.05)', pixelado: true },
    { id: 'voo_skin_rosa',     nome: 'Coruja Magenta',   desc: 'Rosa choque com brilho.',    preco: 90,  slot: 'voo_owl', tipo: 'skin', preview: '/webp/owl-flying.webp', jogo: 'voo', filtroCss: 'hue-rotate(285deg) saturate(2.2) brightness(1.12) drop-shadow(0 0 6px rgba(255,80,200,.75))' },
    { id: 'voo_skin_floresta', nome: 'Coruja Floresta',  desc: 'Verde de mata fechada.',     preco: 110, slot: 'voo_owl', tipo: 'skin', preview: '/webp/owl-flying.webp', jogo: 'voo', filtroCss: 'sepia(.6) hue-rotate(60deg) saturate(2.2) brightness(.9) drop-shadow(0 0 5px rgba(60,200,90,.6))' },
    { id: 'voo_skin_sombra',   nome: 'Coruja Sombra',    desc: 'Preta, com aura roxa.',      preco: 130, slot: 'voo_owl', tipo: 'skin', preview: '/Jogos/assets/voo/skin-sombra.webp', sheet: 'coruja_voo_sheet_sombra.webp', jogo: 'voo', filtroCss: '' },
    { id: 'voo_skin_gelo',     nome: 'Coruja Gelo',      desc: 'Azul-claro congelante.',     preco: 140, slot: 'voo_owl', tipo: 'skin', preview: '/Jogos/assets/voo/skin-gelo.webp', sheet: 'coruja_voo_sheet_gelo.webp', jogo: 'voo', filtroCss: '' },
    { id: 'voo_skin_fogo',     nome: 'Coruja Fogo',      desc: 'Asas em brasa.',             preco: 160, slot: 'voo_owl', tipo: 'skin', preview: '/Jogos/assets/voo/skin-fogo.webp', sheet: 'coruja_voo_sheet_fogo.webp', jogo: 'voo', filtroCss: '' },
    { id: 'voo_skin_galaxia',  nome: 'Coruja Galáxia',   desc: 'Penas de céu estrelado.',    preco: 220, slot: 'voo_owl', tipo: 'skin', preview: '/Jogos/assets/voo/skin-galaxia.webp', sheet: 'coruja_voo_sheet_galaxia.webp', jogo: 'voo', filtroCss: '' },
    // animado: 'arcoiris' → o Voo gira o hue-rotate(0deg) do filtro a cada
    // frame (ver _vooDesenharCoruja); na loja, a classe .skin-arcoiris-anim
    // (styles.css) faz o mesmo giro na miniatura.
    { id: 'voo_skin_arcoiris', nome: 'Coruja Arco-íris', desc: 'Muda de cor sem parar.',     preco: 200, slot: 'voo_owl', tipo: 'skin', preview: '/webp/owl-flying.webp', jogo: 'voo', filtroCss: 'sepia(1) saturate(5) hue-rotate(0deg) brightness(1.08) drop-shadow(0 0 6px rgba(255,255,255,.55))', animado: 'arcoiris' },

    // ── Skins dos outros jogos (loja dentro de cada jogo) ─────────────
    // Sem asset novo: o jogo lê os dados visuais do próprio item
    // (paleta/cores/filtroCss/tinta) via AngatubaGames.skinEquipada(slot).
    // 'amostra' = cores mostradas na miniatura da loja in-game. O clássico
    // de cada slot não traz dados visuais → o jogo usa o visual de sempre.
    // 2048 — paleta: 12 cores, peças 2,4,8,...,2048 + "super" (>2048).
    { id: 't48_classico', nome: 'Clássico',  desc: 'As cores de sempre.',      preco: 0,   slot: 't48_tema', tipo: 'skin', preview: null, jogo: '2048', amostra: ['#eee4da', '#f2b179', '#f65e3b', '#edc850', '#fbbf24', '#64748b'] },
    { id: 't48_oceano',   nome: 'Oceano',    desc: 'Azuis e verde-água.',      preco: 85,  slot: 't48_tema', tipo: 'skin', preview: null, jogo: '2048', paleta: ['#e0f2fe', '#bae6fd', '#7dd3fc', '#38bdf8', '#0ea5e9', '#0284c7', '#2dd4bf', '#14b8a6', '#0d9488', '#0f766e', '#06b6d4', '#1e3a8a'] },
    { id: 't48_floresta', nome: 'Floresta',  desc: 'Do broto à mata fechada.', preco: 120, slot: 't48_tema', tipo: 'skin', preview: null, jogo: '2048', paleta: ['#ecfccb', '#d9f99d', '#bef264', '#a3e635', '#84cc16', '#65a30d', '#4ade80', '#22c55e', '#16a34a', '#15803d', '#166534', '#3f2a14'] },
    { id: 't48_neon',     nome: 'Neon',      desc: 'Rosa, ciano e limão.',     preco: 150, slot: 't48_tema', tipo: 'skin', preview: null, jogo: '2048', paleta: ['#f5d0fe', '#f0abfc', '#e879f9', '#d946ef', '#c026d3', '#a21caf', '#22d3ee', '#06b6d4', '#a3e635', '#facc15', '#f472b6', '#0f172a'] },
    { id: 't48_galaxia',  nome: 'Galáxia',   desc: 'Roxo profundo e ouro.',    preco: 200, slot: 't48_tema', tipo: 'skin', preview: null, jogo: '2048', paleta: ['#e0e7ff', '#c7d2fe', '#a5b4fc', '#818cf8', '#6366f1', '#4f46e5', '#7c3aed', '#6d28d9', '#5b21b6', '#4c1d95', '#fbbf24', '#020617'] },
    // Piano — cores: azulejo, azulejo tocado ('r,g,b'), onda do acerto e fundo.
    { id: 'piano_classico', nome: 'Clássico',      desc: 'Vermelho e verde-água.', preco: 0,   slot: 'piano_tema', tipo: 'skin', preview: null, jogo: 'piano', amostra: ['#e3354f', '#21a67b', '#0d1420'] },
    { id: 'piano_oceano',   nome: 'Oceano',        desc: 'Teclas azul-marinho.',   preco: 85,  slot: 'piano_tema', tipo: 'skin', preview: null, jogo: 'piano', cores: { tecla: '#2563eb', tocada: '56,189,248',  onda: '#a5f3fc', fundo: '#071426' }, amostra: ['#2563eb', '#38bdf8', '#071426'] },
    { id: 'piano_algodao',  nome: 'Algodão-doce',  desc: 'Rosa com lilás.',        preco: 120, slot: 'piano_tema', tipo: 'skin', preview: null, jogo: 'piano', cores: { tecla: '#ec4899', tocada: '196,181,253', onda: '#fbcfe8', fundo: '#1a0d1f' }, amostra: ['#ec4899', '#c4b5fd', '#1a0d1f'] },
    { id: 'piano_ouro',     nome: 'Ouro',          desc: 'Teclas douradas.',       preco: 150, slot: 'piano_tema', tipo: 'skin', preview: null, jogo: 'piano', cores: { tecla: '#d97706', tocada: '250,204,21',  onda: '#fde68a', fundo: '#140f05' }, amostra: ['#d97706', '#facc15', '#140f05'] },
    { id: 'piano_neon',     nome: 'Neon',          desc: 'Roxo e ciano elétrico.', preco: 200, slot: 'piano_tema', tipo: 'skin', preview: null, jogo: 'piano', cores: { tecla: '#a855f7', tocada: '34,211,238',  onda: '#67e8f9', fundo: '#05010d' }, amostra: ['#a855f7', '#22d3ee', '#05010d'] },
    // Com arte: 'azulejos' = imagens da tecla e da tecla tocada (piano.js
    // desenha a imagem no lugar da cor; 'cores' segue valendo pra onda,
    // fundo e fallback enquanto a imagem carrega).
    { id: 'piano_vidro',     nome: 'Vidro Negro',   desc: 'Teclas de vidro preto.',  preco: 180, slot: 'piano_tema', tipo: 'skin', preview: '/Jogos/assets/piano/azulejo-preto.webp', jogo: 'piano', cores: { tecla: '#111318', tocada: '255,255,255', onda: '#ffffff', fundo: '#07080c' }, azulejos: { tecla: '/Jogos/assets/piano/azulejo-preto.webp', tocada: '/Jogos/assets/piano/azulejo-preto-tocado.webp' } },
    { id: 'piano_neonvidro', nome: 'Neon de Vidro', desc: 'Roxo que acende ciano.',  preco: 220, slot: 'piano_tema', tipo: 'skin', preview: '/Jogos/assets/piano/azulejo-neon-roxo.webp', jogo: 'piano', cores: { tecla: '#9333ea', tocada: '34,211,238', onda: '#67e8f9', fundo: '#05010d' }, azulejos: { tecla: '/Jogos/assets/piano/azulejo-neon-roxo.webp', tocada: '/Jogos/assets/piano/azulejo-neon-ciano.webp' } },
    // nov/2026: 'palco' troca também o fundo da sala.
    { id: 'piano_jazz',      nome: 'Clube de Jazz', desc: 'Laca vinho e ouro, no palco do jazz.', preco: 200, slot: 'piano_tema', tipo: 'skin', preview: '/Jogos/assets/piano/azulejo-jazz.webp', jogo: 'piano', cores: { tecla: '#4a0d18', tocada: '251,191,36', onda: '#fde68a', fundo: '#0c0507' }, azulejos: { tecla: '/Jogos/assets/piano/azulejo-jazz.webp', tocada: '/Jogos/assets/piano/azulejo-jazz-tocado.webp' }, palco: '/Jogos/assets/piano/palco-jazz.webp' },
    { id: 'piano_coreto',    nome: 'Coreto',        desc: 'Bala de coco na praça à noite.',      preco: 160, slot: 'piano_tema', tipo: 'skin', preview: '/Jogos/assets/piano/azulejo-doce.webp', jogo: 'piano', cores: { tecla: '#f472b6', tocada: '251,207,232', onda: '#fbcfe8', fundo: '#120a10' }, azulejos: { tecla: '/Jogos/assets/piano/azulejo-doce.webp', tocada: '/Jogos/assets/piano/azulejo-doce-tocado.webp' }, palco: '/Jogos/assets/piano/palco-praca.webp' },
    { id: 'piano_galaxia',   nome: 'Galáxia',       desc: 'Teclas de céu estrelado.',            preco: 250, slot: 'piano_tema', tipo: 'skin', preview: '/Jogos/assets/piano/azulejo-galaxia.webp', jogo: 'piano', cores: { tecla: '#1e1b4b', tocada: '34,211,238', onda: '#a5f3fc', fundo: '#03030c' }, azulejos: { tecla: '/Jogos/assets/piano/azulejo-galaxia.webp', tocada: '/Jogos/assets/piano/azulejo-galaxia-tocado.webp' } },
    // Ping Pong — só a SUA raquete e a bola (local; o adversário não vê).
    { id: 'pp_classico', nome: 'Clássico',     desc: 'Raquete azul, bola branca.', preco: 0,   slot: 'pp_skin', tipo: 'skin', preview: null, jogo: 'pingpong', amostra: ['#38bdf8', '#ffffff'] },
    { id: 'pp_limao',    nome: 'Verde Limão',  desc: 'Raquete limão.',             preco: 85,  slot: 'pp_skin', tipo: 'skin', preview: null, jogo: 'pingpong', corRaquete: '#84cc16', corBola: '#fef08a', amostra: ['#84cc16', '#fef08a'] },
    { id: 'pp_roxo',     nome: 'Roxo Neon',    desc: 'Raquete roxa brilhante.',    preco: 120, slot: 'pp_skin', tipo: 'skin', preview: null, jogo: 'pingpong', corRaquete: '#a855f7', corBola: '#f0abfc', amostra: ['#a855f7', '#f0abfc'] },
    { id: 'pp_fogo',     nome: 'Laranja Fogo', desc: 'Raquete em brasa.',          preco: 150, slot: 'pp_skin', tipo: 'skin', preview: null, jogo: 'pingpong', corRaquete: '#f97316', corBola: '#fde047', amostra: ['#f97316', '#fde047'] },
    { id: 'pp_ouro',     nome: 'Ouro',         desc: 'Raquete e bola douradas.',   preco: 200, slot: 'pp_skin', tipo: 'skin', preview: null, jogo: 'pingpong', corRaquete: '#fbbf24', corBola: '#fff3c4', amostra: ['#fbbf24', '#fff3c4'] },
    // Sequência — paleta das 6 corujas (as 2 últimas destravam na rodada 6).
    { id: 'sq_classico', nome: 'Clássico', desc: 'As 6 cores de sempre.',  preco: 0,   slot: 'sq_tema', tipo: 'skin', preview: null, jogo: 'sequencia', amostra: ['#a855f7', '#f59e0b', '#4ade80', '#3b82f6', '#ec4899', '#14b8a6'] },
    { id: 'sq_pastel',   nome: 'Pastel',   desc: 'Tons suaves.',           preco: 85,  slot: 'sq_tema', tipo: 'skin', preview: null, jogo: 'sequencia', paleta: ['#c4b5fd', '#fcd34d', '#86efac', '#93c5fd', '#f9a8d4', '#5eead4'] },
    { id: 'sq_neon',     nome: 'Neon',     desc: 'Cores elétricas.',       preco: 120, slot: 'sq_tema', tipo: 'skin', preview: null, jogo: 'sequencia', paleta: ['#d946ef', '#facc15', '#22c55e', '#06b6d4', '#f43f5e', '#a3e635'] },
    { id: 'sq_doces',    nome: 'Doces',    desc: 'Cores de confeitaria.',  preco: 150, slot: 'sq_tema', tipo: 'skin', preview: null, jogo: 'sequencia', paleta: ['#fb7185', '#fbbf24', '#34d399', '#60a5fa', '#c084fc', '#f97316'] },
    { id: 'sq_galaxia',  nome: 'Galáxia',  desc: 'Nebulosas e estrelas.',  preco: 200, slot: 'sq_tema', tipo: 'skin', preview: null, jogo: 'sequencia', paleta: ['#8b5cf6', '#f472b6', '#22d3ee', '#facc15', '#34d399', '#fb923c'] },
    // Pega a Coruja — filtro só na coruja BOA (brava e dourada ficam iguais,
    // pra skin nunca confundir o jogo).
    { id: 'st_classico', nome: 'Clássica',          desc: 'A coruja de sempre.',   preco: 0,   slot: 'st_tema', tipo: 'skin', preview: '/Jogos/assets/speedtap/boa-acenando.webp', jogo: 'speedtap', filtroCss: '' },
    { id: 'st_neon',     nome: 'Coruja Neon',       desc: 'Brilho ciano.',         preco: 85,  slot: 'st_tema', tipo: 'skin', preview: '/Jogos/assets/speedtap/boa-acenando.webp', jogo: 'speedtap', filtroCss: 'hue-rotate(150deg) saturate(2.4) brightness(1.15) drop-shadow(0 0 7px #22e3ff)' },
    // st_dourada: id mantido (quem comprou continua com o item), mas a cor
    // virou esmeralda — dourada confundia com a coruja bônus, que é de ouro.
    { id: 'st_dourada',  nome: 'Coruja Esmeralda',  desc: 'Verde brilhante.',      preco: 120, slot: 'st_tema', tipo: 'skin', preview: '/Jogos/assets/speedtap/boa-acenando.webp', jogo: 'speedtap', filtroCss: 'sepia(.5) hue-rotate(70deg) saturate(2.6) brightness(1.05) drop-shadow(0 0 7px rgba(52,211,153,.85))' },
    { id: 'st_gelo',     nome: 'Coruja Gelo',       desc: 'Azul congelante.',      preco: 150, slot: 'st_tema', tipo: 'skin', preview: '/Jogos/assets/speedtap/boa-acenando.webp', jogo: 'speedtap', filtroCss: 'hue-rotate(165deg) saturate(1.2) brightness(1.4) drop-shadow(0 0 7px rgba(170,230,255,.9))' },
    { id: 'st_arcoiris', nome: 'Coruja Arco-íris',  desc: 'Muda de cor sem parar.', preco: 200, slot: 'st_tema', tipo: 'skin', preview: '/Jogos/assets/speedtap/boa-acenando.webp', jogo: 'speedtap', filtroCss: 'sepia(1) saturate(5) hue-rotate(0deg) brightness(1.08) drop-shadow(0 0 6px rgba(255,255,255,.55))', animado: 'arcoiris' },
    // Pega a Coruja — cenário da arena (slot st_fundo). 'fundo' = imagem
    // atrás das corujas (speedtap.js põe por cima o mesmo véu escuro).
    { id: 'stf_noite',  nome: 'Floresta à Noite', desc: 'O cenário de sempre.',  preco: 0,   slot: 'st_fundo', tipo: 'bg', preview: '/Jogos/assets/speedtap/floresta.webp',        jogo: 'speedtap' },
    { id: 'stf_dia',    nome: 'Manhã na Mata',    desc: 'Sol entre as árvores.', preco: 100, slot: 'st_fundo', tipo: 'bg', preview: '/Jogos/assets/speedtap/floresta-dia.webp',    jogo: 'speedtap', fundo: '/Jogos/assets/speedtap/floresta-dia.webp' },
    { id: 'stf_outono', nome: 'Outono',           desc: 'Folhas caindo.',        preco: 120, slot: 'st_fundo', tipo: 'bg', preview: '/Jogos/assets/speedtap/floresta-outono.webp', jogo: 'speedtap', fundo: '/Jogos/assets/speedtap/floresta-outono.webp' },
    { id: 'stf_chuva',  nome: 'Dia de Chuva',     desc: 'Chuva fina na mata.',   preco: 140, slot: 'st_fundo', tipo: 'bg', preview: '/Jogos/assets/speedtap/floresta-chuva.webp',  jogo: 'speedtap', fundo: '/Jogos/assets/speedtap/floresta-chuva.webp' },
    { id: 'stf_neve',   nome: 'Inverno',          desc: 'Mata coberta de neve.', preco: 160, slot: 'st_fundo', tipo: 'bg', preview: '/Jogos/assets/speedtap/floresta-neve.webp',   jogo: 'speedtap', fundo: '/Jogos/assets/speedtap/floresta-neve.webp' },
    // Blocos — paleta: 6 cores das peças (sem as texturas do clássico).
    { id: 'bb_classico', nome: 'Clássico', desc: 'Peças com textura.',     preco: 0,   slot: 'bb_tema', tipo: 'skin', preview: null, jogo: 'blocos', amostra: ['#a855f7', '#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#22d3ee'] },
    { id: 'bb_pastel',   nome: 'Pastel',   desc: 'Tons suaves.',           preco: 85,  slot: 'bb_tema', tipo: 'skin', preview: null, jogo: 'blocos', paleta: ['#c4b5fd', '#93c5fd', '#86efac', '#fde68a', '#fda4af', '#a5f3fc'] },
    { id: 'bb_neon',     nome: 'Neon',     desc: 'Cores elétricas.',       preco: 120, slot: 'bb_tema', tipo: 'skin', preview: null, jogo: 'blocos', paleta: ['#d946ef', '#3b82f6', '#22c55e', '#facc15', '#f43f5e', '#06b6d4'] },
    { id: 'bb_madeira',  nome: 'Madeira',  desc: 'Blocos de marcenaria.',  preco: 150, slot: 'bb_tema', tipo: 'skin', preview: null, jogo: 'blocos', paleta: ['#7c4a24', '#a0632f', '#c08552', '#8b5a2b', '#d4a373', '#5c3a1e'] },
    { id: 'bb_galaxia',  nome: 'Galáxia',  desc: 'Roxos, rosas e ouro.',   preco: 200, slot: 'bb_tema', tipo: 'skin', preview: null, jogo: 'blocos', paleta: ['#7c3aed', '#4f46e5', '#db2777', '#0ea5e9', '#9333ea', '#f59e0b'] },
    // Com arte: 'texturas' (6, mesma ordem das cores) no lugar das do
    // clássico; 'paleta' fica de fundo enquanto a imagem carrega.
    { id: 'bb_elementos', nome: 'Elementos', desc: 'Lava, gelo, grama, cristal, ouro e doce.', preco: 220, slot: 'bb_tema', tipo: 'skin', preview: '/Jogos/assets/blocos/elem-lava.webp', jogo: 'blocos', paleta: ['#c2410c', '#7dd3fc', '#4d7c0f', '#2563eb', '#ca8a04', '#f472b6'], texturas: ['/Jogos/assets/blocos/elem-lava.webp', '/Jogos/assets/blocos/elem-gelo.webp', '/Jogos/assets/blocos/elem-grama.webp', '/Jogos/assets/blocos/elem-cristal.webp', '/Jogos/assets/blocos/elem-ouro.webp', '/Jogos/assets/blocos/elem-doce.webp'] },
    // Batalha de Tanques — tinta sobre o sprite do SEU tanque (local; o
    // adversário continua vendo a cor padrão). Sem vermelho/azul puros,
    // pra não confundir com as cores dos dois lados.
    { id: 'tq_classico', nome: 'Clássico',      desc: 'A pintura de fábrica.', preco: 0,   slot: 'tq_skin', tipo: 'skin', preview: null, jogo: 'tanques', amostra: ['#3b82f6', '#ef4444'] },
    { id: 'tq_militar',  nome: 'Verde Militar', desc: 'Verde-oliva.',          preco: 85,  slot: 'tq_skin', tipo: 'skin', preview: null, jogo: 'tanques', tinta: 'rgba(77,124,15,0.62)',  amostra: ['#4d7c0f'] },
    { id: 'tq_deserto',  nome: 'Deserto',       desc: 'Camuflagem de areia.',  preco: 120, slot: 'tq_skin', tipo: 'skin', preview: null, jogo: 'tanques', tinta: 'rgba(194,164,107,0.66)', amostra: ['#c2a46b'] },
    { id: 'tq_onix',     nome: 'Ônix',          desc: 'Preto fosco.',          preco: 150, slot: 'tq_skin', tipo: 'skin', preview: null, jogo: 'tanques', tinta: 'rgba(24,28,36,0.72)',   amostra: ['#1f2937'] },
    { id: 'tq_ouro',     nome: 'Ouro',          desc: 'Blindagem dourada.',    preco: 200, slot: 'tq_skin', tipo: 'skin', preview: null, jogo: 'tanques', tinta: 'rgba(245,183,10,0.62)', amostra: ['#f5b70a'] },
    // Tanques — chão da arena (slot tq_chao, só no SEU aparelho).
    { id: 'tqc_floresta', nome: 'Floresta', desc: 'O chão de sempre.',     preco: 0,   slot: 'tq_chao', tipo: 'bg', preview: '/Jogos/assets/tanques/chao-floresta.webp', jogo: 'tanques' },
    { id: 'tqc_deserto',  nome: 'Deserto',  desc: 'Areia e pedrinhas.',    preco: 120, slot: 'tq_chao', tipo: 'bg', preview: '/Jogos/assets/tanques/chao-deserto.webp',  jogo: 'tanques', chao: 'chao-deserto.webp',
      obst: { 'arvore-1.webp': 'deserto-cacto-g.webp', 'arvore-2.webp': 'deserto-cacto-p.webp', 'arbusto-1-v2.webp': 'deserto-arbusto.webp', 'arbusto-2-v2.webp': 'deserto-pedra-p.webp', 'barril-v2.webp': 'deserto-barril.webp', 'rocha-parede-v2.webp': 'deserto-pedra-g.webp', 'tronco-parede-v2.webp': 'deserto-sacos.webp', 'escombro-floresta-v2.webp': 'deserto-ruina.webp', 'parede-metal-v2.webp': 'deserto-caixa.webp' } },
    { id: 'tqc_neve',     nome: 'Neve',     desc: 'Campo gelado.',          preco: 150, slot: 'tq_chao', tipo: 'bg', preview: '/Jogos/assets/tanques/chao-neve.webp',     jogo: 'tanques', chao: 'chao-neve.webp',
      obst: { 'arvore-1.webp': 'neve-pinheiro-g.webp', 'arvore-2.webp': 'neve-pinheiro-p.webp', 'arbusto-1-v2.webp': 'neve-arbusto.webp', 'arbusto-2-v2.webp': 'neve-boneco.webp', 'barril-v2.webp': 'neve-barril.webp', 'rocha-parede-v2.webp': 'neve-gelo.webp', 'tronco-parede-v2.webp': 'neve-muro.webp', 'escombro-floresta-v2.webp': 'neve-pedra-p.webp', 'parede-metal-v2.webp': 'neve-tronco.webp' } },
    // Doces — paleta: 5 cores (cada uma com formato próprio) + nomes pro
    // objetivo "Faça N combinações <cor>".
    { id: 'dc_classico', nome: 'Clássico', desc: 'Os doces de sempre.',     preco: 0,   slot: 'dc_tema', tipo: 'skin', preview: null, jogo: 'doces', amostra: ['#ef4444', '#a855f7', '#4ade80', '#fbbf24', '#38bdf8'] },
    { id: 'dc_frutas',   nome: 'Frutas',   desc: 'Balas sabor fruta.',      preco: 85,  slot: 'dc_tema', tipo: 'skin', preview: null, jogo: 'doces', paleta: ['#e11d48', '#f97316', '#84cc16', '#facc15', '#8b5cf6'], nomes: ['🍓 morango', '🍊 laranja', '🍏 maçã', '🍋 limão', '🍇 uva'] },
    { id: 'dc_pastel',   nome: 'Pastel',   desc: 'Confeitos suaves.',       preco: 120, slot: 'dc_tema', tipo: 'skin', preview: null, jogo: 'doces', paleta: ['#fda4af', '#c4b5fd', '#86efac', '#fde68a', '#93c5fd'], nomes: ['🌸 rosa', '💜 lilás', '🌿 menta', '🌼 baunilha', '💙 céu'] },
    { id: 'dc_neon',     nome: 'Neon',     desc: 'Balas que brilham.',      preco: 150, slot: 'dc_tema', tipo: 'skin', preview: null, jogo: 'doces', paleta: ['#f43f5e', '#d946ef', '#22c55e', '#facc15', '#06b6d4'], nomes: ['🔴 pink', '🟣 magenta', '🟢 verde', '🟡 amarelo', '🔵 ciano'] },
    { id: 'dc_joias',    nome: 'Joias',    desc: 'Rubi, safira e cia.',     preco: 200, slot: 'dc_tema', tipo: 'skin', preview: null, jogo: 'doces', paleta: ['#dc2626', '#7c3aed', '#059669', '#f59e0b', '#2563eb'], nomes: ['❤️ rubi', '💜 ametista', '💚 esmeralda', '💛 topázio', '💙 safira'] },
    // Com arte: 'texturas' (5, ordem das cores) no lugar dos doces clássicos.
    { id: 'dc_gomas', nome: 'Gomas de Fruta', desc: 'Morango, uva, maçã, limão e mirtilo.', preco: 180, slot: 'dc_tema', tipo: 'skin', preview: '/Jogos/assets/doces/fruta-vermelho.webp', jogo: 'doces', paleta: ['#e11d48', '#7c3aed', '#65a30d', '#facc15', '#2563eb'], nomes: ['🍓 morango', '🍇 uva', '🍏 maçã', '🍋 limão', '🫐 mirtilo'], texturas: ['/Jogos/assets/doces/fruta-vermelho.webp', '/Jogos/assets/doces/fruta-roxo.webp', '/Jogos/assets/doces/fruta-verde.webp', '/Jogos/assets/doces/fruta-amarelo.webp', '/Jogos/assets/doces/fruta-azul.webp'] },
    { id: 'dc_gemas', nome: 'Gemas Lapidadas', desc: 'Rubi, ametista, esmeralda, topázio e safira.', preco: 240, slot: 'dc_tema', tipo: 'skin', preview: '/Jogos/assets/doces/joia-roxo.webp', jogo: 'doces', paleta: ['#dc2626', '#7c3aed', '#059669', '#f59e0b', '#2563eb'], nomes: ['❤️ rubi', '💜 ametista', '💚 esmeralda', '💛 topázio', '💙 safira'], texturas: ['/Jogos/assets/doces/joia-vermelho.webp', '/Jogos/assets/doces/joia-roxo.webp', '/Jogos/assets/doces/joia-verde.webp', '/Jogos/assets/doces/joia-amarelo.webp', '/Jogos/assets/doces/joia-azul.webp'] },
    // Hex Arena — piso da arena (só no SEU aparelho; os outros veem o
    // deles). 'casa' = arte da casa; o anel que vai desabar usa a mesma
    // arte com o véu vermelho de sempre por cima. Vendida pelo botão de
    // skins no lobby da Party quando o modo Hex Arena está escolhido.
    { id: 'hx_classico', nome: 'Pedra',   desc: 'O piso de sempre.',    preco: 0,   slot: 'hx_tema', tipo: 'skin', preview: '/Jogos/assets/hexarena/hex.webp',  jogo: 'hexarena' },
    { id: 'hx_gelo',     nome: 'Gelo',    desc: 'Arena congelada.',     preco: 85,  slot: 'hx_tema', tipo: 'skin', preview: '/Jogos/assets/hexarena/hex-gelo.webp',    jogo: 'hexarena', casa: 'hex-gelo' },
    { id: 'hx_grama',    nome: 'Gramado', desc: 'Campinho verde.',      preco: 120, slot: 'hx_tema', tipo: 'skin', preview: '/Jogos/assets/hexarena/hex-grama.webp',   jogo: 'hexarena', casa: 'hex-grama' },
    { id: 'hx_lava',     nome: 'Lava',    desc: 'Rocha em brasa.',      preco: 150, slot: 'hx_tema', tipo: 'skin', preview: '/Jogos/assets/hexarena/hex-lava.webp',    jogo: 'hexarena', casa: 'hex-lava' },
    { id: 'hx_cristal',  nome: 'Cristal', desc: 'Piso de safira.',      preco: 200, slot: 'hx_tema', tipo: 'skin', preview: '/Jogos/assets/hexarena/hex-cristal.webp', jogo: 'hexarena', casa: 'hex-cristal' },
    // ── Coruja Party: "Monte sua coruja" (vendido na própria Party, tela
    // pty-visual em party.js). 'valor' é o que vai no visual da sala
    // ("cor|skin", ver Jogos/maquina.js). Skin só dá pra escolher quando
    // a folha de arte dela existe (SKINS no maquina.js).
    { id: 'ptyc_classica', nome: 'Clássica', desc: 'Cinza-azulada de sempre.', preco: 0, slot: 'pty_cor', tipo: 'skin', preview: null, jogo: 'party', valor: 'classica', amostra: '#7189a6' },
    { id: 'ptyc_azul', nome: 'Azul', desc: 'Azul-céu.', preco: 0, slot: 'pty_cor', tipo: 'skin', preview: null, jogo: 'party', valor: 'azul', amostra: '#3b9be8' },
    { id: 'ptyc_vermelha', nome: 'Vermelha', desc: 'Vermelho vivo.', preco: 0, slot: 'pty_cor', tipo: 'skin', preview: null, jogo: 'party', valor: 'vermelha', amostra: '#e23b4b' },
    { id: 'ptyc_verde', nome: 'Verde', desc: 'Verde mato.', preco: 0, slot: 'pty_cor', tipo: 'skin', preview: null, jogo: 'party', valor: 'verde', amostra: '#3fae4a' },
    { id: 'ptyc_menta', nome: 'Menta', desc: 'Verde-água.', preco: 60, slot: 'pty_cor', tipo: 'skin', preview: null, jogo: 'party', valor: 'menta', amostra: '#3cc7a5' },
    { id: 'ptyc_roxa', nome: 'Roxa', desc: 'Roxo uva.', preco: 80, slot: 'pty_cor', tipo: 'skin', preview: null, jogo: 'party', valor: 'roxa', amostra: '#8b4fd8' },
    { id: 'ptyc_rosa', nome: 'Rosa', desc: 'Rosa chiclete.', preco: 80, slot: 'pty_cor', tipo: 'skin', preview: null, jogo: 'party', valor: 'rosa', amostra: '#ec5fae' },
    { id: 'ptyc_laranja', nome: 'Laranja', desc: 'Laranja fogo.', preco: 90, slot: 'pty_cor', tipo: 'skin', preview: null, jogo: 'party', valor: 'laranja', amostra: '#f2802f' },
    { id: 'ptyc_branca', nome: 'Branca', desc: 'Branca como neve.', preco: 120, slot: 'pty_cor', tipo: 'skin', preview: null, jogo: 'party', valor: 'branca', amostra: '#e7ebf0' },
    { id: 'ptyc_preta', nome: 'Preta', desc: 'Preta como a noite.', preco: 140, slot: 'pty_cor', tipo: 'skin', preview: null, jogo: 'party', valor: 'preta', amostra: '#262a31' },
    { id: 'ptyc_dourada', nome: 'Dourada', desc: 'Penas de ouro.', preco: 220, slot: 'pty_cor', tipo: 'skin', preview: null, jogo: 'party', valor: 'dourada', amostra: '#e6b422' },
    { id: 'ptys_nenhuma', nome: 'Sem roupa', desc: 'Só a coruja.', preco: 0, slot: 'pty_skin', tipo: 'skin', preview: null, jogo: 'party', valor: '' },
    { id: 'ptys_operaria', nome: 'Operária', desc: 'Capacete e colete refletivo.', preco: 0, slot: 'pty_skin', tipo: 'skin', preview: null, jogo: 'party', valor: 'operaria' },
    { id: 'ptys_caipira', nome: 'Caipira', desc: 'Festa junina de Angatuba.', preco: 0, slot: 'pty_skin', tipo: 'skin', preview: null, jogo: 'party', valor: 'caipira' },
    { id: 'ptys_cauboi', nome: 'Caubói', desc: 'Chapéu e lenço no pescoço.', preco: 90, slot: 'pty_skin', tipo: 'skin', preview: null, jogo: 'party', valor: 'cauboi' },
    { id: 'ptys_nerd', nome: 'Nerd', desc: 'Óculos e gravata.', preco: 90, slot: 'pty_skin', tipo: 'skin', preview: null, jogo: 'party', valor: 'nerd' },
    { id: 'ptys_chef', nome: 'Chef', desc: 'Touca e avental.', preco: 110, slot: 'pty_skin', tipo: 'skin', preview: null, jogo: 'party', valor: 'chef' },
    { id: 'ptys_pirata', nome: 'Pirata', desc: 'Chapéu, tapa-olho e casaco.', preco: 130, slot: 'pty_skin', tipo: 'skin', preview: null, jogo: 'party', valor: 'pirata' },
    { id: 'ptys_detetive', nome: 'Detetive', desc: 'Sobretudo e lupa.', preco: 130, slot: 'pty_skin', tipo: 'skin', preview: null, jogo: 'party', valor: 'detetive' },
    { id: 'ptys_bruxa', nome: 'Bruxa', desc: 'Chapéu pontudo e capa.', preco: 150, slot: 'pty_skin', tipo: 'skin', preview: null, jogo: 'party', valor: 'bruxa' },
    { id: 'ptys_roqueira', nome: 'Roqueira', desc: 'Jaqueta de couro e óculos escuros.', preco: 150, slot: 'pty_skin', tipo: 'skin', preview: null, jogo: 'party', valor: 'roqueira' },
    { id: 'ptys_heroina', nome: 'Super-heroína', desc: 'Máscara e capa.', preco: 180, slot: 'pty_skin', tipo: 'skin', preview: null, jogo: 'party', valor: 'heroina' },
    { id: 'ptys_astronauta', nome: 'Astronauta', desc: 'Traje espacial.', preco: 220, slot: 'pty_skin', tipo: 'skin', preview: null, jogo: 'party', valor: 'astronauta' },
    { id: 'ptys_realeza', nome: 'Realeza', desc: 'Coroa e manto.', preco: 250, slot: 'pty_skin', tipo: 'skin', preview: null, jogo: 'party', valor: 'realeza' },
    // Ritmo da Coruja — skin das notas E dos receptores (slot rt_nota).
    // nota.estilo diz COMO desenhar (ver _rtDesenharNota em Jogos/ritmo.js:
    // gema | flat | olho | neon | ouro); nota.cores = [pistas de fora,
    // pistas de dentro, pista do meio (5K/7K)]. Vale pra todas as músicas.
    { id: 'rt_classico', nome: 'Clássica',       desc: 'Gemas roxas e âmbar.',          preco: 0,   slot: 'rt_nota', tipo: 'skin', preview: null, jogo: 'ritmo', nota: { estilo: 'gema', cores: ['#a78bfa', '#fbbf24', '#5eead4'] }, amostra: ['#a78bfa', '#fbbf24', '#5eead4'] },
    { id: 'rt_minimal',  nome: 'Minimal',        desc: 'Discos lisos, sem firula.',     preco: 85,  slot: 'rt_nota', tipo: 'skin', preview: null, jogo: 'ritmo', nota: { estilo: 'flat', cores: ['#e2e8f0', '#94a3b8', '#f8fafc'] }, amostra: ['#e2e8f0', '#94a3b8', '#f8fafc'] },
    { id: 'rt_coruja',   nome: 'Olho de Coruja', desc: 'Cada nota é um olhão âmbar.',   preco: 130, slot: 'rt_nota', tipo: 'skin', preview: null, jogo: 'ritmo', nota: { estilo: 'olho', cores: ['#f59e0b', '#fb923c', '#fde047'] }, amostra: ['#f59e0b', '#fb923c', '#1c1206'] },
    { id: 'rt_neon',     nome: 'Neon',           desc: 'Anéis que brilham no escuro.',  preco: 160, slot: 'rt_nota', tipo: 'skin', preview: null, jogo: 'ritmo', nota: { estilo: 'neon', cores: ['#f0abfc', '#22d3ee', '#a3e635'] }, amostra: ['#f0abfc', '#22d3ee', '#a3e635'] },
    { id: 'rt_ouro',     nome: 'Ouro Real',      desc: 'Ouro com brilho que corre.',    preco: 250, slot: 'rt_nota', tipo: 'skin', preview: null, jogo: 'ritmo', nota: { estilo: 'ouro', cores: ['#f59e0b', '#fbbf24', '#fde68a'] }, amostra: ['#b45309', '#fbbf24', '#fef3c7'] },
    // Ritmo — fundo da partida (slot rt_fundo). O preview É a imagem que o
    // jogo desenha atrás das pistas (cover, ver _rtFundoPronto em ritmo.js);
    // sem preview = o fundo escuro de sempre. Artes em pé (9:16) com o terço
    // de baixo escuro, pra não brigar com as notas na linha de acerto.
    { id: 'rtf_padrao', nome: 'Padrão',      desc: 'Fundo escuro limpo.',           preco: 0,   slot: 'rt_fundo', tipo: 'bg', preview: null,                              jogo: 'ritmo' },
    { id: 'rtf_anime',  nome: 'Anime Night', desc: 'Garota anime, cidade neon.',    preco: 140, slot: 'rt_fundo', tipo: 'bg', preview: '/img/cosmeticos/rtf-anime.jpg',  jogo: 'ritmo' },
    { id: 'rtf_anime2', nome: 'Anime Boy',   desc: 'Garoto anime, luzes azuis.',    preco: 140, slot: 'rt_fundo', tipo: 'bg', preview: '/img/cosmeticos/rtf-anime2.jpg', jogo: 'ritmo' },
    { id: 'rtf_carro',  nome: 'Night Drive', desc: 'Carro esportivo em rua neon.',  preco: 160, slot: 'rt_fundo', tipo: 'bg', preview: '/img/cosmeticos/rtf-carro.jpg',  jogo: 'ritmo' },
    { id: 'rtf_jdm',    nome: 'JDM Garage',  desc: 'Carro JDM com underglow.',      preco: 160, slot: 'rt_fundo', tipo: 'bg', preview: '/img/cosmeticos/rtf-jdm.jpg',    jogo: 'ritmo' },
    { id: 'rtf_espaco', nome: 'Espaço',      desc: 'Nebulosa roxa e azul.',         preco: 130, slot: 'rt_fundo', tipo: 'bg', preview: '/img/cosmeticos/rtf-espaco.jpg', jogo: 'ritmo' },
    { id: 'rtf_cyber',  nome: 'Cyberpunk',   desc: 'Cidade cyberpunk chuvosa.',     preco: 150, slot: 'rt_fundo', tipo: 'bg', preview: '/img/cosmeticos/rtf-cyber.jpg',  jogo: 'ritmo' },
    // Ritmo — pista / fretboard (slot rt_pista), só cor (sem imagem).
    // pista.faixa = [pistas pares, pistas ímpares]; linha = divisórias;
    // acerto = linha de acerto; aperto = 'r,g,b' do realce da coluna
    // pressionada; brilho (opcional) = halo largo e translúcido por baixo
    // das linhas (no lugar de shadowBlur). Padrão sem 'pista' = visual de sempre.
    { id: 'rtp_padrao', nome: 'Padrão',        desc: 'Pistas sutis de sempre.',   preco: 0,   slot: 'rt_pista', tipo: 'skin', preview: null, jogo: 'ritmo', amostra: ['#1e1b2e', '#a78bfa'] },
    { id: 'rtp_neon',   nome: 'Neon',          desc: 'Colunas com brilho neon.',  preco: 110, slot: 'rt_pista', tipo: 'skin', preview: null, jogo: 'ritmo', pista: { faixa: ['rgba(217,70,239,0.06)', 'rgba(34,211,238,0.06)'], linha: 'rgba(240,171,252,0.6)', acerto: '#22d3ee', aperto: '34,211,238', brilho: 'rgba(217,70,239,0.2)' }, amostra: ['#d946ef', '#22d3ee'] },
    { id: 'rtp_ouro',   nome: 'Dourado',       desc: 'Tons dourados metálicos.',  preco: 130, slot: 'rt_pista', tipo: 'skin', preview: null, jogo: 'ritmo', pista: { faixa: ['rgba(251,191,36,0.05)', 'rgba(146,64,14,0.12)'], linha: 'rgba(253,230,138,0.45)', acerto: '#fbbf24', aperto: '251,191,36', brilho: 'rgba(245,158,11,0.16)' }, amostra: ['#92400e', '#fbbf24'] },
    { id: 'rtp_gelo',   nome: 'Gelo',          desc: 'Azul claro e frio.',        preco: 120, slot: 'rt_pista', tipo: 'skin', preview: null, jogo: 'ritmo', pista: { faixa: ['rgba(186,230,253,0.06)', 'rgba(125,211,252,0.1)'], linha: 'rgba(186,230,253,0.38)', acerto: '#e0f2fe', aperto: '125,211,252', brilho: 'rgba(125,211,252,0.14)' }, amostra: ['#0c4a6e', '#bae6fd'] },
    { id: 'rtp_roxo',   nome: 'Roxo Profundo', desc: 'Roxo escuro elegante.',     preco: 100, slot: 'rt_pista', tipo: 'skin', preview: null, jogo: 'ritmo', pista: { faixa: ['rgba(76,29,149,0.24)', 'rgba(46,16,101,0.32)'], linha: 'rgba(167,139,250,0.24)', acerto: 'rgba(196,181,253,0.65)', aperto: '139,92,246' }, amostra: ['#2e1065', '#8b5cf6'] },

    // Badges
    { id: 'badge_estrela', nome: 'Estrela da Coruja', desc: 'Pra quem brilha nos jogos.',         preco: 50,  slot: 'badge', tipo: 'badge', preview: '/Jogos/assets/medalhas/estrela.webp',   jogo: null },
    { id: 'badge_fogo',    nome: 'Chama da Ofensiva',  desc: 'Homenagem a quem não falta um dia.', preco: 100, slot: 'badge', tipo: 'badge', preview: '/Jogos/assets/medalhas/fogo.webp',   jogo: null },
    { id: 'badge_coroa',   nome: 'Coroa de Angatuba',  desc: 'Pros campeões do ranking.',          preco: 200, slot: 'badge', tipo: 'badge', preview: '/Jogos/assets/medalhas/coroa.webp', jogo: null },
    { id: 'badge_raio', nome: 'Raio Azul', desc: 'Velocidade pura.', preco: 60, slot: 'badge', tipo: 'badge', preview: '/Jogos/assets/medalhas/badge-raio.webp', jogo: null },
    { id: 'badge_pena', nome: 'Pena Mística', desc: 'Leve como a coruja.', preco: 80, slot: 'badge', tipo: 'badge', preview: '/Jogos/assets/medalhas/badge-pena.webp', jogo: null },
    { id: 'badge_coracao', nome: 'Coração', desc: 'Joga com o coração.', preco: 70, slot: 'badge', tipo: 'badge', preview: '/Jogos/assets/medalhas/badge-coracao.webp', jogo: null },
    { id: 'badge_musica', nome: 'Ritmo no Sangue', desc: 'Pros mestres do Ritmo.', preco: 110, slot: 'badge', tipo: 'badge', preview: '/Jogos/assets/medalhas/badge-musica.webp', jogo: null },
    { id: 'badge_estrela_verde', nome: 'Estrela Verde', desc: 'Brilha diferente.', preco: 90, slot: 'badge', tipo: 'badge', preview: '/Jogos/assets/medalhas/badge-estrela-verde.webp', jogo: null },
    { id: 'badge_lua', nome: 'Coruja da Noite', desc: 'Joga de madrugada.', preco: 130, slot: 'badge', tipo: 'badge', preview: '/Jogos/assets/medalhas/badge-lua.webp', jogo: null },
    { id: 'badge_sol', nome: 'Sol de Angatuba', desc: 'Pra quem joga de dia.', preco: 120, slot: 'badge', tipo: 'badge', preview: '/Jogos/assets/medalhas/badge-sol.webp', jogo: null },
    { id: 'badge_diamante', nome: 'Diamante', desc: 'Raro e valioso.', preco: 180, slot: 'badge', tipo: 'badge', preview: '/Jogos/assets/medalhas/badge-diamante.webp', jogo: null },
    { id: 'badge_coruja_dourada', nome: 'Coruja Dourada', desc: 'A insígnia mais rara.', preco: 250, slot: 'badge', tipo: 'badge', preview: '/Jogos/assets/medalhas/badge-coruja-dourada.webp', jogo: null },

    // Planos de fundo de perfil (catálogo — sem upload)
    { id: 'bg_padrao', nome: 'Céu de Angatuba', desc: 'O fundo padrão do seu perfil.', preco: 0,   slot: 'bg', tipo: 'bg', preview: null,               jogo: null },
    { id: 'bg_noite',  nome: 'Noite na Praça',  desc: 'A cidade sob as estrelas.',     preco: 100, slot: 'bg', tipo: 'bg', preview: '/img/igreja-noite.jpg', jogo: null },
    { id: 'bg_dia',    nome: 'Manhã na Igreja', desc: 'Angatuba ao amanhecer.',        preco: 100, slot: 'bg', tipo: 'bg', preview: '/img/igreja-dia.jpg',   jogo: null },
    { id: 'bg_neon',   nome: 'Neon da Coruja',  desc: 'Gradiente roxo e neon.',        preco: 180, slot: 'bg', tipo: 'bg', preview: null,               jogo: null },
    // Fotos geradas (Gemini) em /img/cosmeticos/ — 1024px, JPG. O preview É o fundo
    // do perfil (ver _perfilBgEstilo); se o arquivo faltar, a loja esconde a <img>
    // (onerror) e o perfil cai no gradiente padrão do CSS.
    { id: 'bg_neblina',           nome: 'Neblina na Praça',        desc: 'Manhã enevoada na Matriz.',      preco: 80,  slot: 'bg', tipo: 'bg', preview: '/img/cosmeticos/bg-neblina.jpg',           jogo: null },
    { id: 'bg_praca',   nome: 'Praça Iluminada',   desc: 'Fonte e varal de luzes.',   preco: 110, slot: 'bg', tipo: 'bg', preview: '/img/cosmeticos/bg-praca.jpg',   jogo: null },
    { id: 'bg_lago',    nome: 'Lago ao Entardecer', desc: 'Píer no pôr do sol.',       preco: 120, slot: 'bg', tipo: 'bg', preview: '/img/cosmeticos/bg-lago.jpg',    jogo: null },
    { id: 'bg_estacao', nome: 'Estação à Noite',    desc: 'Maria-fumaça chegando.',    preco: 150, slot: 'bg', tipo: 'bg', preview: '/img/cosmeticos/bg-estacao.jpg', jogo: null },
    { id: 'bg_feira',   nome: 'Noite de Quermesse', desc: 'Roda-gigante e barracas.',  preco: 170, slot: 'bg', tipo: 'bg', preview: '/img/cosmeticos/bg-feira.jpg',   jogo: null },
    { id: 'bg_estadio',           nome: 'Campinho do Bairro',      desc: 'Pôr do sol no campo de terra.',  preco: 90,  slot: 'bg', tipo: 'bg', preview: '/img/cosmeticos/bg-estadio.jpg',           jogo: null },
    { id: 'bg_milho',             nome: 'Milharal',                desc: 'Neblina sobre a lavoura.',       preco: 100, slot: 'bg', tipo: 'bg', preview: '/img/cosmeticos/bg-milho.jpg',             jogo: null },
    { id: 'bg_igreja_chuva',      nome: 'Chuva na Matriz',         desc: 'Noite de chuva na praça.',       preco: 120, slot: 'bg', tipo: 'bg', preview: '/img/cosmeticos/bg-igreja-chuva.jpg',      jogo: null },
    { id: 'bg_igreja_tempestade', nome: 'Tempestade na Matriz',    desc: 'Nuvens pesadas sobre a torre.',  preco: 140, slot: 'bg', tipo: 'bg', preview: '/img/cosmeticos/bg-igreja-tempestade.jpg', jogo: null },
    { id: 'bg_rua_estrelada',     nome: 'Rua das Estrelas',        desc: 'Via Láctea sobre o centro.',     preco: 160, slot: 'bg', tipo: 'bg', preview: '/img/cosmeticos/bg-rua-estrelada.jpg',     jogo: null },
    { id: 'bg_igreja_estrelada',  nome: 'Matriz sob a Via Láctea', desc: 'Céu roxo e janelas acesas.',     preco: 180, slot: 'bg', tipo: 'bg', preview: '/img/cosmeticos/bg-igreja-estrelada.jpg',  jogo: null },
    { id: 'bg_festa_junina',      nome: 'Festa Junina',            desc: 'Fogueira e bandeirinhas.',       preco: 200, slot: 'bg', tipo: 'bg', preview: '/img/cosmeticos/bg-festa-junina.jpg',      jogo: null },
    { id: 'bg_neon2',             nome: 'Beco Neon',               desc: 'Corujas de neon na viela.',      preco: 220, slot: 'bg', tipo: 'bg', preview: '/img/cosmeticos/bg-neon2.jpg',             jogo: null },

    // Cards (moldura do perfil)
    { id: 'card_padrao', nome: 'Card Simples', desc: 'Moldura padrão do seu perfil.', preco: 0,   slot: 'card', tipo: 'card', preview: null, jogo: null },
    { id: 'card_ouro',   nome: 'Card Dourado', desc: 'Moldura dourada de destaque.',  preco: 150, slot: 'card', tipo: 'card', preview: null, jogo: null },
    { id: 'card_pixel',  nome: 'Card Pixel',   desc: 'Moldura em estilo 8-bit.',      preco: 120, slot: 'card', tipo: 'card', preview: null, jogo: null },
    // Cards com MOLDURA POR IMAGEM: preview = PNG/WebP com o centro transparente
    // (ver _perfilCardEstilo). 'fatia' = border-image-slice (cantos que NÃO esticam,
    // "vertical horizontal"): mede a espessura da moldura na imagem — se trocar o
    // arquivo por outro de proporção/espessura diferente, ajuste esse valor.
    { id: 'card_madeira',         nome: 'Madeira Entalhada', desc: 'Corujas esculpidas à mão.',     preco: 130, slot: 'card', tipo: 'card', preview: '/img/cosmeticos/card-madeira.webp',         fatia: '19% 20%', jogo: null },
    { id: 'card_pixel_pro',       nome: 'Pixel Pro',         desc: '8-bit em roxo e dourado.',      preco: 150, slot: 'card', tipo: 'card', preview: '/img/cosmeticos/card-pixel-pro.webp',       fatia: '20% 12%', jogo: null },
    { id: 'card_coruja_classica', nome: 'Coruja Clássica',   desc: 'Roxo e ouro, com coruja.',      preco: 160, slot: 'card', tipo: 'card', preview: '/img/cosmeticos/card-coruja-classica.webp', fatia: '17% 17%', jogo: null },
    { id: 'card_estrelas',        nome: 'Constelações',      desc: 'Azul-noite com estrelas.',      preco: 180, slot: 'card', tipo: 'card', preview: '/img/cosmeticos/card-estrelas.webp',        fatia: '16% 16%', jogo: null },
    { id: 'card_tech_verde',      nome: 'Tech Verde',        desc: 'Circuitos verdes brilhantes.',  preco: 190, slot: 'card', tipo: 'card', preview: '/img/cosmeticos/card-tech-verde.webp',      fatia: '17% 10%', jogo: null },
    { id: 'card_neon_roxo',       nome: 'Neon Roxo',         desc: 'Corujas cibernéticas.',         preco: 200, slot: 'card', tipo: 'card', preview: '/img/cosmeticos/card-neon-roxo.webp',       fatia: '18% 12%', jogo: null },
    { id: 'card_fogo',            nome: 'Fogo Ardente',      desc: 'Moldura em chamas.',            preco: 220, slot: 'card', tipo: 'card', preview: '/img/cosmeticos/card-fogo.webp',            fatia: '13% 13%', jogo: null },
    { id: 'card_holografico',     nome: 'Holográfico',       desc: 'Reflexos de arco-íris.',        preco: 230, slot: 'card', tipo: 'card', preview: '/img/cosmeticos/card-holografico.webp',     fatia: '11% 11%', jogo: null },
    { id: 'card_ouro_premium',    nome: 'Ouro Premium',      desc: 'Corujas de ouro nos cantos.',   preco: 250, slot: 'card', tipo: 'card', preview: '/img/cosmeticos/card-ouro-premium.webp',    fatia: '16% 16%', jogo: null }
    ,{ id: 'card_gelo',     nome: 'Gelo Esculpido', desc: 'Corujas de gelo nos cantos.', preco: 210, slot: 'card', tipo: 'card', preview: '/img/cosmeticos/card-gelo.webp',     fatia: '23% 18%', jogo: null },
    { id: 'card_floresta', nome: 'Cipó e Flores',  desc: 'Moldura viva da mata.',       preco: 170, slot: 'card', tipo: 'card', preview: '/img/cosmeticos/card-floresta.webp', fatia: '23% 18%', jogo: null }
  ];

  var LOJA_TIPO_ICO = { skin: '🦉', badge: '🎖️', bg: '🖼️', card: '🪪' };
  // Skins não têm aba aqui: são vendidas dentro de cada jogo (lojaJogoAbrir).
  var LOJA_ABAS = [
    { tipo: 'badge', label: 'Badges',           ico: '🎖️' },
    { tipo: 'bg',    label: 'Planos de fundo',  ico: '🖼️' },
    { tipo: 'card',  label: 'Cards',            ico: '🪪' }
  ];
  var _lojaAbaAtual = 'badge';

  function _lojaItemPorId(id) {
    for (var i = 0; i < LOJA_CATALOGO.length; i++) { if (LOJA_CATALOGO[i].id === id) return LOJA_CATALOGO[i]; }
    return null;
  }

  // ── Moedas ──────────────────────────────────────────────────────
  function _moedasLer() {
    try { return Math.max(0, Math.floor(Number(localStorage.getItem(LOJA_KEY_MOEDAS)) || 0)); }
    catch (e) { return 0; }
  }
  function _moedasSalvar(v) {
    try { localStorage.setItem(LOJA_KEY_MOEDAS, String(Math.max(0, Math.floor(v)))); } catch (e) {}
    _nuvemAgendar();
  }
  // Ganho do dia no aparelho: { dia: 'YYYY-MM-DD' (local), ganho: N }.
  function _diaLocal() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function _ganhoDiaLer() {
    var hoje = _diaLocal();
    try {
      var o = JSON.parse(localStorage.getItem(LOJA_KEY_MOEDAS_DIA) || 'null');
      if (o && o.dia === hoje) return { dia: hoje, ganho: Math.max(0, Math.floor(Number(o.ganho) || 0)) };
    } catch (e) {}
    return { dia: hoje, ganho: 0 };   // dia mudou (ou sem registro): zera
  }
  function _ganhoDiaSalvar(o) {
    try { localStorage.setItem(LOJA_KEY_MOEDAS_DIA, JSON.stringify(o)); } catch (e) {}
  }
  // Soma (ou subtrai) moedas do saldo; nunca deixa negativo. Retorna o novo saldo.
  // Ganhos (qtd > 0) respeitam TETO_DIARIO_MOEDAS (ver comentário no topo do bloco).
  function _moedasAdd(qtd, motivo) {
    qtd = Math.floor(Number(qtd) || 0);
    var bonusEvento = 0;
    if (qtd > 0 && !TETO_MOTIVOS_ISENTOS[motivo]) {
      // Evento de moedas (Remote Config, moedas_multiplicador — ver
      // AngatubaConfig em app.js): multiplica o GANHO de partida na hora
      // de creditar; o teto do dia acompanha o multiplicador pra o evento
      // valer de verdade. Nada muda no armazenamento (continua 100% local),
      // e prêmio da Corujinha / resgate diário (isentos) ficam de fora.
      var C = window.AngatubaConfig;
      var mult = (C && typeof C.multiplicadorMoedas === 'function') ? C.multiplicadorMoedas() : 1;
      var base = qtd;
      if (mult > 1) qtd = Math.floor(qtd * mult);
      if (TETO_MOTIVOS_SEM_TETO[motivo]) {
        bonusEvento = Math.max(0, qtd - base);
      } else {
        var dia = _ganhoDiaLer();
        var efetivo = Math.min(qtd, Math.floor(TETO_DIARIO_MOEDAS * mult) - dia.ganho);
        if (efetivo <= 0) {
          if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[loja] teto diário atingido — +' + qtd + ' (' + (motivo || '?') + ') não creditado');
          return _moedasLer();
        }
        dia.ganho += efetivo;
        _ganhoDiaSalvar(dia);
        qtd = efetivo;
        bonusEvento = Math.max(0, efetivo - base);
      }
    }
    var novo = Math.max(0, _moedasLer() + qtd);
    if (qtd !== 0) {
      _moedasSalvar(novo);
      _lojaAtualizarSaldoUI();
      // Ganhou moedas: "ding" logo depois do jingle de fim (o baú do
      // resgate diário e o prêmio da Corujinha têm som próprio).
      if (qtd > 0 && motivo !== 'diario' && motivo !== 'corujinha-premio') setTimeout(function () { _somHub('moeda', 0.7); }, 450);
      if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[loja] moedas +' + qtd + ' (' + (motivo || '?') + ') → ' + novo);
    }
    // A tela de fim de cada jogo mostra o ganho BASE (calculado lá); o
    // extra do evento aparece aqui, sem precisar mexer em cada jogo.
    if (bonusEvento > 0 && typeof showToastSimples === 'function') {
      showToastSimples('Bônus do evento: +' + bonusEvento + ' 🪙', '/Jogos/assets/hub/bonus-moedas.webp');
    }
    return novo;
  }

  // ── Resgate diário (100 moedas, 1x por dia civil local) ─────────
  // Grava o dia ANTES de creditar e confere a gravação: com localStorage
  // bloqueado/cheio, não credita (senão daria pra resgatar sem limite).
  // Além do dia do APARELHO, vale o dia da CONTA (LOJA_KEY_DIARIO_CONTA,
  // que viaja no save na nuvem): apagar os dados do navegador não rende
  // um 2º resgate no mesmo dia. Enquanto a 1ª sincronia de um aparelho
  // sem marca não volta, o botão espera (é ela que traz o dia da conta).
  function _moedasDiarioDisponivel() {
    if (_nuvemPuxando && _nuvemUidLogado()) return false;
    try {
      var hoje = _diaLocal();
      return localStorage.getItem(LOJA_KEY_DAILY_CLAIM) !== hoje &&
             localStorage.getItem(LOJA_KEY_DIARIO_CONTA) !== hoje;
    }
    catch (e) { return false; }
  }
  function _moedasResgatarDiario() {
    if (!_moedasDiarioDisponivel()) return { ok: false, msg: 'Já resgatou hoje' };
    var hoje = _diaLocal();
    try {
      localStorage.setItem(LOJA_KEY_DAILY_CLAIM, hoje);
      if (localStorage.getItem(LOJA_KEY_DAILY_CLAIM) !== hoje) return { ok: false, msg: 'Não foi possível salvar' };
      localStorage.setItem(LOJA_KEY_DIARIO_CONTA, hoje);
    } catch (e) { return { ok: false, msg: 'Não foi possível salvar' }; }
    var novoSaldo = _moedasAdd(MOEDAS_DIARIO_QTD, 'diario');
    return { ok: true, saldo: novoSaldo };
  }
  // Botão do resgate (Loja da Coruja, Meu Perfil e loja dentro do jogo).
  function _moedasDiarioBtnHtml() {
    var disp = _moedasDiarioDisponivel();
    return '<button type="button" class="moedas-diario-btn' + (disp ? '' : ' moedas-diario-feito') + '"' +
             (disp ? ' onclick="_moedasDiarioUI()"' : ' disabled') + '>' +
             (disp ? '🎁 Resgatar ' + MOEDAS_DIARIO_QTD + ' 🪙' : '✓ Resgatado hoje') +
           '</button>';
  }
  function _moedasDiarioUI() {
    var r = _moedasResgatarDiario();
    var S = window.AngatubaGames && window.AngatubaGames.som;
    if (S) { if (r.ok) { if (!_somHub('bau-abrir', 0.8)) S.bonus(); } else S.erro(); }
    // Re-renderiza o que mostra saldo/CTAs (o saldo dos heróis já foi
    // atualizado por _moedasAdd → _lojaAtualizarSaldoUI).
    _lojaRenderCorpo();
    _lojaJogoRender();
    var telaPerfil = document.getElementById('jogo-perfil');
    if (telaPerfil && telaPerfil.classList.contains('perfil-open') && _perfilModo === 'eu') _perfilRender();
    // Feedback curto no próprio botão (já re-renderizado como "resgatado").
    var btns = document.querySelectorAll('.moedas-diario-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].textContent = r.ok ? '+' + MOEDAS_DIARIO_QTD + ' 🪙 na carteira!' : (r.msg || 'Tente de novo');
      if (r.ok) btns[i].classList.add('moedas-diario-pop');
    }
    setTimeout(function () {
      var bs = document.querySelectorAll('.moedas-diario-btn');
      for (var j = 0; j < bs.length; j++) {
        bs[j].classList.remove('moedas-diario-pop');
        if (bs[j].disabled) bs[j].textContent = '✓ Resgatado hoje';
      }
    }, 1800);
    return r;
  }
  window._moedasDiarioUI = _moedasDiarioUI;

  // ── Inventário ──────────────────────────────────────────────────
  function _invLer() {
    try {
      var arr = JSON.parse(localStorage.getItem(LOJA_KEY_INVENTARIO) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function _invSalvar(arr) {
    try { localStorage.setItem(LOJA_KEY_INVENTARIO, JSON.stringify(arr)); } catch (e) {}
    _nuvemAgendar();
    // A contagem da coleção é pública (perfil de amigo) — reflete a compra.
    if (typeof _perfilPublicoSyncDebounced === 'function') _perfilPublicoSyncDebounced();
  }
  function _temItem(id) { return _invLer().indexOf(id) !== -1; }

  // ── Equipado ────────────────────────────────────────────────────
  function _equipadoLer() {
    var padrao = _equipadoPadrao();
    try {
      var raw = localStorage.getItem(LOJA_KEY_EQUIPADO);
      var obj = raw ? JSON.parse(raw) : {};
      if (!obj || typeof obj !== 'object') obj = {};
      var eq = {
        voo_owl: obj.voo_owl || padrao.voo_owl,
        badge:   (obj.badge !== undefined) ? obj.badge : padrao.badge,
        bg:      obj.bg || padrao.bg,
        card:    obj.card || padrao.card
      };
      // Slots de skin dos jogos: id inválido/sumido do catálogo cai no
      // clássico do slot (salvo antes desta versão = sem a chave = clássico).
      for (var s = 4; s < LOJA_SLOTS.length; s++) {
        var slot = LOJA_SLOTS[s], it = obj[slot] ? _lojaItemPorId(obj[slot]) : null;
        eq[slot] = (it && it.slot === slot) ? obj[slot] : padrao[slot];
      }
      return eq;
    } catch (e) { return padrao; }
  }
  function _equipadoSalvar(obj) {
    try { localStorage.setItem(LOJA_KEY_EQUIPADO, JSON.stringify(obj)); } catch (e) {}
    _nuvemAgendar();
  }

  // Compra um item do catálogo: precisa existir, não ter ainda, e ter saldo.
  function _comprarItem(id) {
    var item = _lojaItemPorId(id);
    if (!item) return { ok: false, motivo: 'item_invalido' };
    if (_temItem(id)) return { ok: false, motivo: 'ja_possui' };
    var saldo = _moedasLer();
    if (saldo < item.preco) return { ok: false, motivo: 'saldo_insuficiente' };
    _moedasSalvar(saldo - item.preco);
    var inv = _invLer();
    inv.push(id);
    _invSalvar(inv);
    _lojaAtualizarSaldoUI();
    _lojaRenderCorpo();
    _somHub(item.tipo === 'badge' ? 'insignia' : 'comprar', 0.8);
    return { ok: true };
  }

  // Equipa (ou desequipa, com id null) um item num slot — só se o item
  // pertence ao slot e já está no inventário.
  function _equiparItem(slot, id) {
    if (LOJA_SLOTS.indexOf(slot) === -1) return { ok: false, motivo: 'slot_invalido' };
    if (id !== null && id !== undefined) {
      var item = _lojaItemPorId(id);
      if (!item || item.slot !== slot) return { ok: false, motivo: 'item_invalido' };
      if (!_temItem(id)) return { ok: false, motivo: 'nao_possui' };
    } else {
      id = null;
    }
    var eq = _equipadoLer();
    eq[slot] = id;
    _equipadoSalvar(eq);
    _lojaRenderCorpo();
    // Avisa o jogo aberto (ex.: voo.js aplica a skin na hora, sem reabrir).
    try { window.dispatchEvent(new CustomEvent('angatuba:equipado', { detail: { slot: slot, id: id } })); } catch (e) {}
    // Reflete o novo equipado no perfil público (Camada 3) — no-op se
    // deslogado ou se a ponte ainda não carregou essa parte do arquivo.
    if (typeof _perfilPublicoSyncDebounced === 'function') _perfilPublicoSyncDebounced();
    return { ok: true };
  }

  // Garante que os itens grátis (preço 0) já nascem no inventário — e que
  // existe um "equipado" salvo desde a primeira visita. Idempotente: pode
  // rodar em toda carga do hub sem custo (só grava se faltar algo).
  function _lojaInit() {
    var inv = _invLer();
    var mudou = false;
    LOJA_CATALOGO.forEach(function (item) {
      if (item.preco === 0 && inv.indexOf(item.id) === -1) { inv.push(item.id); mudou = true; }
    });
    if (mudou) _invSalvar(inv);
    var jaTemEquipado = false;
    try { jaTemEquipado = !!localStorage.getItem(LOJA_KEY_EQUIPADO); } catch (e) {}
    if (!jaTemEquipado) _equipadoSalvar(_equipadoPadrao());
  }

  // ── Stats locais por jogo (preparado pro perfil estilo Steam) ────
  function _statsLer() {
    try {
      var obj = JSON.parse(localStorage.getItem(LOJA_KEY_STATS) || '{}');
      return (obj && typeof obj === 'object') ? obj : {};
    } catch (e) { return {}; }
  }
  function _statsSalvar(obj) {
    try { localStorage.setItem(LOJA_KEY_STATS, JSON.stringify(obj)); } catch (e) {}
    _nuvemAgendar();
  }
  function _statsJogo(jogoKey) {
    var s = _statsLer()[jogoKey];
    return { partidas: (s && s.partidas) || 0, segundos: (s && s.segundos) || 0, recorde: (s && s.recorde) || 0 };
  }
  // Incrementa partidas, soma segundos, e atualiza recorde se score > atual.
  function _statsRegistrarPartida(jogoKey, dados) {
    if (!jogoKey) return;
    dados = dados || {};
    var todos = _statsLer();
    var s = todos[jogoKey] || { partidas: 0, segundos: 0, recorde: 0 };
    // P2-4: se as stats ainda não têm recorde (ex. jogo já jogado antes
    // da Camada 4 existir), semeia com o recorde local já existente pra
    // o perfil não divergir do ranking sem motivo.
    if (!s.recorde) s.recorde = _rankRecordeLocal(jogoKey);
    s.partidas = (s.partidas || 0) + 1;
    s.segundos = (s.segundos || 0) + Math.max(0, Math.round(Number(dados.segundos) || 0));
    var score = Number(dados.score);
    var bateuRecorde = !isNaN(score) && score > (s.recorde || 0);
    if (bateuRecorde) s.recorde = score;
    todos[jogoKey] = s;
    _statsSalvar(todos);
    // Histórico das últimas partidas: os jogos solo não têm vitória/
    // derrota, então o "resultado" marca só o recorde batido.
    _histRegistrar(jogoKey, {
      resultado: dados.resultado || (bateuRecorde ? 'recorde' : ''),
      score: score,
      segundos: dados.segundos
    }, true);
    // Reflete as stats atualizadas no perfil público (Camada 3).
    if (typeof _perfilPublicoSyncDebounced === 'function') _perfilPublicoSyncDebounced();
  }

  /* ══════════════════════════════════════════════════════════════
     HISTÓRICO DE PARTIDAS (Fase 1, item 2)
     Lista leve das últimas HIST_MAX partidas, de TODOS os jogos juntos
     (mais nova primeiro), em angatuba_historico_jogos. Mesmo esquema
     das stats: vive no localStorage (é progresso desta conta neste
     aparelho — entra no pacote de _progressoGarantirDono) e é
     publicada em perfis/{uid}.historico pelo _perfilPublicoSync.
     Por que uma lista única e não "N por jogo": é o que o perfil mostra
     ("Últimas partidas"), cabe num array curto com tamanho FIXO no doc
     (as regras validam item a item até 15 — teto escolhido pelo limite
     de 1.000 expressões por request das regras) e não cresce com o
     número de jogos do hub.
     Cada item: { jogo, resultado, score, segundos, em, placar? }
       resultado: 'vitoria' | 'derrota' | 'empate' | 'recorde' | ''
       em: Date.now() do fim da partida (ms)
     Entradas:
       · _statsRegistrarPartida (jogos solo com stats) — automático;
       · AngatubaGames.historicoRegistrar (jogos 1x1: Ping Pong,
         Tanques, Hóquei) — que não têm stats, mas têm vencedor.
  ══════════════════════════════════════════════════════════════ */
  var HIST_MAX = 15;            // guardadas no aparelho (próprio perfil)
  var HIST_PUBLICO = 5;         // publicadas no perfil público = teto de firestore.rules (historicoValido)
  var HIST_RESULTADOS = { vitoria: 1, derrota: 1, empate: 1, recorde: 1 };

  // Normaliza um item (do localStorage OU do Firestore de outra pessoa):
  // devolve null se não serve. Mesmos tetos de historicoItemValido.
  function _histNormalizar(h) {
    if (!h || typeof h !== 'object') return null;
    var jogo = String(h.jogo || '').slice(0, 20);
    if (!/^[a-z0-9_]+$/.test(jogo)) return null;
    var em = Math.round(Number(h.em) || 0);
    if (!(em > 0)) return null;
    var out = {
      jogo: jogo,
      resultado: HIST_RESULTADOS[h.resultado] ? h.resultado : '',
      score: Math.max(0, Math.min(1000000, Math.round(Number(h.score) || 0))),
      segundos: Math.max(0, Math.min(86400, Math.round(Number(h.segundos) || 0))),
      em: em
    };
    var placar = String(h.placar || '').slice(0, 12);
    if (placar) out.placar = placar;
    return out;
  }
  function _histLer() {
    try {
      var arr = JSON.parse(localStorage.getItem(HIST_KEY) || '[]');
      if (!Array.isArray(arr)) return [];
      return arr.map(_histNormalizar).filter(Boolean).slice(0, HIST_MAX);
    } catch (e) { return []; }
  }
  function _histSalvar(arr) {
    try { localStorage.setItem(HIST_KEY, JSON.stringify(arr.slice(0, HIST_MAX))); } catch (e) {}
  }
  // semSync: _statsRegistrarPartida já dispara o sync do perfil logo depois.
  function _histRegistrar(jogoKey, dados, semSync) {
    dados = dados || {};
    var item = _histNormalizar({
      jogo: jogoKey, resultado: dados.resultado, score: dados.score,
      segundos: dados.segundos, placar: dados.placar, em: Date.now()
    });
    if (!item) return false;
    var arr = _histLer();
    arr.unshift(item);
    _histSalvar(arr);
    if (!semSync && typeof _perfilPublicoSyncDebounced === 'function') _perfilPublicoSyncDebounced();
    return true;
  }
  // Junta dois históricos (local + o publicado por OUTRO aparelho da
  // mesma conta): sem repetir a mesma partida, mais nova primeiro.
  function _histMesclar(a, b) {
    var vistos = {}, out = [];
    (a || []).concat(b || []).forEach(function (h) {
      var n = _histNormalizar(h);
      if (!n) return;
      var chave = n.jogo + '|' + n.em;
      if (vistos[chave]) return;
      vistos[chave] = true;
      out.push(n);
    });
    out.sort(function (x, y) { return y.em - x.em; });
    return out.slice(0, HIST_MAX);
  }

  // "há 5 min", "há 3 h", "ontem", "12/10" — data relativa curta.
  function _histQuando(em) {
    var dif = Math.max(0, Date.now() - em);
    var min = Math.floor(dif / 60000);
    if (min < 1) return 'agora';
    if (min < 60) return 'há ' + min + ' min';
    var h = Math.floor(min / 60);
    if (h < 24) return 'há ' + h + ' h';
    var d = new Date(em), hoje = new Date();
    var ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1);
    if (d.getFullYear() === ontem.getFullYear() && d.getMonth() === ontem.getMonth() && d.getDate() === ontem.getDate()) return 'ontem';
    return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2);
  }
  // Valor da partida na unidade de cada jogo (fase, metros, pontos). O Voo
  // conta altura em metros desde o HUD novo (dez/2026).
  function _histValor(h) {
    if (h.placar) return h.placar;
    if (h.jogo === 'blocos' || h.jogo === 'doces') return 'Fase ' + h.score;
    if (h.jogo === 'corrida' || h.jogo === 'voo') return h.score + ' m';
    return h.score + ' pts';
  }
  var HIST_RES_ROTULO = { vitoria: 'Vitória', derrota: 'Derrota', empate: 'Empate', recorde: 'Recorde' };

  // Seção "Últimas partidas" do perfil (próprio ou público). Mostra 6 e
  // o resto atrás de um "Ver todas" (só CSS: a classe abre a lista).
  // '' quando não há partida nenhuma — a seção "Jogos" já tem o vazio.
  function _histHtml(lista) {
    lista = (lista || []).map(_histNormalizar).filter(Boolean).slice(0, HIST_MAX);
    if (!lista.length) return '';
    var VISIVEIS = 6;
    var html = '';
    lista.forEach(function (h, i) {
      var res = h.resultado ? '<span class="perfil-hist-res perfil-hist-res-' + h.resultado + '">' + HIST_RES_ROTULO[h.resultado] + '</span>' : '';
      var tempo = h.segundos ? ' · ' + _perfilFormatarTempo(h.segundos) : '';
      html += '<div class="perfil-stat-row perfil-hist-row' + (i >= VISIVEIS ? ' perfil-hist-extra' : '') + '">' +
                '<span class="perfil-stat-ico" aria-hidden="true">' + _perfilIcoJogo(h.jogo) + '</span>' +
                '<span class="perfil-hist-txt">' +
                  '<span class="perfil-stat-nome">' + _rankEsc(_perfilLabelJogo(h.jogo)) + '</span>' +
                  '<span class="perfil-hist-quando">' + _rankEsc(_histQuando(h.em) + tempo) + '</span>' +
                '</span>' +
                res +
                '<span class="perfil-stat-valor">' + _rankEsc(_histValor(h)) + '</span>' +
              '</div>';
    });
    if (lista.length > VISIVEIS) {
      html += '<button type="button" class="perfil-hist-mais" ' +
        'onclick="this.parentNode.classList.add(\'perfil-hist-aberto\'); this.remove();">' +
        'Ver todas (' + lista.length + ')</button>';
    }
    return '<div class="perfil-secao">' +
        '<div class="perfil-secao-titulo">Últimas partidas</div>' +
        '<div class="perfil-hist">' + html + '</div>' +
      '</div>';
  }

  /* ── Loja da Coruja — tela cheia dentro do hub (mesmo esquema do
     Ranking: hero → abas → grade de itens rolável). ────────────── */
  function _lojaCatalogo() { return LOJA_CATALOGO.slice(); }

  function _lojaAtualizarSaldoUI() {
    var saldo = _moedasLer();
    var a = document.getElementById('loja-hero-saldo');
    if (a) a.textContent = '🪙 ' + saldo;
    var b = document.getElementById('loja-abrir-saldo');
    // Moeda de arte no cabeçalho do hub (as outras telas seguem com o emoji)
    if (b) b.innerHTML = '<img class="gh-ico" src="/Jogos/assets/corujinha/sim-moeda-v2.webp" alt="" width="18" height="18" decoding="async">' + saldo;
    var c = document.getElementById('lojajogo-saldo');
    if (c) c.textContent = '🪙 ' + saldo;
  }

  function _lojaRenderAbas() {
    var wrap = document.getElementById('loja-abas');
    if (!wrap) return;
    var html = '';
    LOJA_ABAS.forEach(function (aba) {
      var ativa = (aba.tipo === _lojaAbaAtual) ? ' rank-aba-ativa' : '';
      html += '<button class="rank-aba' + ativa + '" onclick="_lojaTrocarAba(\'' + aba.tipo + '\')">' +
                '<span class="rank-aba-ico" aria-hidden="true">' + aba.ico + '</span>' +
                '<span class="rank-aba-txt">' + _rankEsc(aba.label) + '</span>' +
              '</button>';
    });
    wrap.innerHTML = html;
  }

  function _lojaTrocarAba(tipo) {
    _lojaAbaAtual = tipo;
    _lojaRenderAbas();
    _lojaRenderCorpo();
  }
  window._lojaTrocarAba = _lojaTrocarAba;

  function _lojaRenderCorpo() {
    var corpo = document.getElementById('loja-corpo');
    if (!corpo) return;
    var itens = LOJA_CATALOGO.filter(function (it) { return it.tipo === _lojaAbaAtual && !it.jogo; });
    var saldo = _moedasLer();
    var eq = _equipadoLer();
    // Atalho pro mini-jogo Corujinha (ganhar moedas/cosméticos) — fica no
    // topo do corpo rolável, em todas as abas.
    var html = _moedasDiarioBtnHtml() + _nuvemAvisoHtml() +
               (!_corujinhaLiberada() ? '' :
               '<button type="button" class="loja-corujinha-btn" onclick="corujinhaAbrir()">' +
                 '<span class="loja-abrir-ico">🎰</span>' +
                 '<span class="loja-corujinha-txt"><span class="loja-corujinha-tit">Jogar Corujinha</span>' +
                 '<span class="loja-corujinha-sub">Gire e ganhe cosméticos ou moedas</span></span>' +
                 '<i class="fa fa-chevron-right rank-abrir-seta"></i>' +
               '</button>');
    html += '<div class="loja-grid">';
    itens.forEach(function (item) {
      var tem = _temItem(item.id);
      var equipadoAgora = (eq[item.slot] === item.id);
      var cta, ctaClasse, ctaAtributos;
      if (equipadoAgora) {
        // P2-3: badge equipado tinha só "Equipado" desabilitado, sem
        // caminho pra tirar. Demais slots (skin, fundo, card) sempre têm
        // algo equipado por padrão, então continuam só mostrando o
        // estado; badge é o único opcional (pode ficar sem nenhum).
        if (item.slot === 'badge') {
          cta = 'Remover'; ctaClasse = 'loja-cta-remover';
          ctaAtributos = ' onclick="_lojaEquiparUI(\'badge\', null)"';
        } else {
          cta = 'Equipado'; ctaClasse = 'loja-cta-equipado'; ctaAtributos = ' disabled';
        }
      } else if (tem) {
        cta = 'Equipar'; ctaClasse = 'loja-cta-equipar';
        ctaAtributos = ' onclick="_lojaEquiparUI(\'' + item.slot + '\',\'' + item.id + '\')"';
      } else if (saldo >= item.preco) {
        cta = 'Comprar · ' + item.preco; ctaClasse = 'loja-cta-comprar';
        ctaAtributos = ' onclick="_lojaComprarUI(\'' + item.id + '\')"';
      } else {
        cta = 'Faltam ' + (item.preco - saldo); ctaClasse = 'loja-cta-bloqueado'; ctaAtributos = ' disabled';
      }
      // P1-3: 'bg_neon' não tem preview de imagem (preview: null), então
      // sem isso caía no mesmo emoji-placeholder dos outros fundos sem
      // imagem — a loja não mostrava nada do que a pessoa ia comprar.
      // Mostra a miniatura do gradiente de verdade (mesma cor de
      // _perfilBgEstilo), em vez do placeholder morto.
      // Cards com moldura por imagem: miniatura = o próprio card (mesma
      // moldura 9-slice do perfil) com avatar/linhas de mentira, pra a
      // pessoa ver como vai ficar. Fundos com foto: miniatura larga (cover).
      var previewClasse = '';
      var previewHtml;
      if (item.tipo === 'card' && _perfilCardItemImg(item.id)) {
        previewClasse = ' loja-item-preview-card';
        previewHtml = '<div class="perfil-identidade perfil-card-img loja-mini-card" style="' + _perfilCardEstilo(item.id) + '">' +
                        '<span class="loja-mini-avatar" aria-hidden="true">🦉</span>' +
                        '<span class="loja-mini-linhas" aria-hidden="true"><i></i><i></i></span>' +
                      '</div>';
      } else if (item.preview) {
        if (item.tipo === 'bg') previewClasse = ' loja-item-preview-bg';
        previewHtml = '<img src="' + _rankEsc(item.preview) + '" alt=""' + (item.filtroCss ? ' style="filter:' + item.filtroCss + '"' : '') + ' loading="lazy" onerror="this.style.display=\'none\'">';
      } else if (item.id === 'bg_neon') {
        previewHtml = '<span class="loja-item-preview-neon" aria-hidden="true"></span>';
      } else {
        previewHtml = '<span class="loja-item-ph" aria-hidden="true">' + (LOJA_TIPO_ICO[item.tipo] || '🦉') + '</span>';
      }
      html += '<div class="loja-item' + (equipadoAgora ? ' loja-item-equipado' : '') + '">' +
                '<div class="loja-item-preview' + previewClasse + '">' + previewHtml + '</div>' +
                '<div class="loja-item-nome">' + _rankEsc(item.nome) + '</div>' +
                '<div class="loja-item-desc">' + _rankEsc(item.desc) + '</div>' +
                '<button type="button" class="loja-item-cta ' + ctaClasse + '"' + ctaAtributos + '>' + _rankEsc(cta) + '</button>' +
              '</div>';
    });
    html += '</div>';
    corpo.innerHTML = itens.length ? html :
      '<div class="rank-vazio"><div class="rank-vazio-tit">Nada por aqui ainda</div></div>';
  }

  function _lojaComprarUI(id) {
    var r = _comprarItem(id);
    if (!r.ok && window.AngatubaGames && window.AngatubaGames.som) window.AngatubaGames.som.erro();
  }
  function _lojaEquiparUI(slot, id) {
    var r = _equiparItem(slot, id);
    if (r && r.ok) _somHub('equipar', 0.8);
  }
  window._lojaComprarUI = _lojaComprarUI;
  window._lojaEquiparUI = _lojaEquiparUI;

  function lojaAbrir() {
    var tela = document.getElementById('jogo-loja');
    if (!tela) return;
    // Chamado de fora do hub (ponte/deep link): abre o hub antes.
    if (typeof _gamesHubAberto === 'function' && !_gamesHubAberto()) {
      if (typeof _abrirGamesHub === 'function') _abrirGamesHub();
    }
    if (typeof _pararJogosExternos === 'function') _pararJogosExternos();

    // Esconde o menu e as outras telas; só a loja fica visível.
    var menu = document.getElementById('games-menu');
    if (menu) menu.style.display = 'none';
    var telas = document.querySelectorAll('.jogo-tela');
    for (var i = 0; i < telas.length; i++) telas[i].style.display = 'none';
    tela.style.display = 'flex';
    tela.classList.add('loja-open');

    // Mesmo estado das telas de jogo/ranking: esconde cabeçalho e afins.
    var hubEl = document.getElementById('games-hub');
    if (hubEl) hubEl.classList.add('jogo-ativo');

    _lojaAtualizarSaldoUI();
    _lojaRenderAbas();
    _lojaRenderCorpo();

    if (history.state && history.state.modal !== 'loja') history.pushState({ modal: 'loja' }, '');
    else if (!history.state) history.pushState({ modal: 'loja' }, '');
  }

  function lojaFechar(viaPopstate) {
    var tela = document.getElementById('jogo-loja');
    if (tela) tela.classList.remove('loja-open');
    // Volta pro menu de jogos (esconde todas as .jogo-tela, incl. esta).
    if (typeof _voltarAoMenu === 'function') _voltarAoMenu();
    if (!viaPopstate && history.state?.modal === 'loja') { _popstateNosso = true; history.back(); }
  }
  window.lojaAbrir  = lojaAbrir;
  window.lojaFechar = lojaFechar;

  /* ── Loja de skins DENTRO do jogo (genérica; 1º uso: Voo) ─────────
     Overlay montado sob demanda dentro de #jogo-<jogoId> (não sai pro
     hub): saldo no topo + grade só dos itens com item.jogo === jogoId.
     Compra/equipa pelas mesmas _comprarItem/_equiparItem da Loja da
     Coruja; o jogo escuta 'angatuba:equipado' e aplica a skin na hora.
     Histórico: empilha {modal:'lojajogo'} SOBRE o {modal:'jogo'}; o
     "voltar" do Android cai em _voltarAoMenu (handler de popstate do
     app.js), que fecha só a loja — ver o guarda no topo de _voltarAoMenu. */
  var _lojaJogoAtual = null;        // jogoId com a loja aberta (null = fechada)
  var _lojaJogoEmpilhou = false;    // true se esta abertura fez pushState

  /* Miniatura de skin SEM imagem: desenha o que a skin muda dentro do
     jogo (nota do Ritmo, coruja-botão da Sequência, doce, peça, azulejo,
     raquete, tanque), com a mesma receita de cor/forma que o próprio jogo
     usa — em vez de só quadradinhos de cor. Ao mexer no visual de um jogo,
     conferir aqui. Jogo sem desenho próprio cai na grade de cores. */
  var _LJ_T48_CLASSICA = ['#eee4da', '#ede0c8', '#f2b179', '#f59563', '#f67c5f', '#f65e3b', '#edcf72', '#edcc61', '#edc850', '#edc53f', '#fbbf24', '#64748b'];
  var _LJ_PIANO_CLASSICA = { tecla: '#e3354f', tocada: '33,166,123', onda: '#8ffdd6', fundo: '#0d1420' };
  var _LJ_BB_TEX = ['roxo', 'azul', 'verde', 'amarelo', 'rosa', 'ciano'];
  var _LJ_DC_TEX = ['vermelho', 'roxo', 'verde', 'amarelo', 'azul'];
  function _ljN(v) { return Math.round(v * 100) / 100; }
  // Mistura um #rrggbb com branco (alvo 255) ou preto (alvo 0).
  function _ljMix(cor, alvo, k) {
    var n = parseInt(String(cor).slice(1), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
    return 'rgb(' + Math.round(r + (alvo - r) * k) + ',' + Math.round(g + (alvo - g) * k) + ',' + Math.round(b + (alvo - b) * k) + ')';
  }
  function _ljCirc(x, y, r, fill, extra) {
    return '<circle cx="' + _ljN(x) + '" cy="' + _ljN(y) + '" r="' + _ljN(r) + '" fill="' + fill + '"' + (extra || '') + '/>';
  }
  function _ljSvg(corpo) {
    return '<svg class="ljm" viewBox="0 0 88 64" aria-hidden="true">' + corpo + '</svg>';
  }
  // Nota do Ritmo — espelha _rtDesenharNota (Jogos/ritmo.js).
  function _ljNota(x, y, r, cor, estilo, uid) {
    if (estilo === 'flat') {
      return _ljCirc(x, y, r, cor) + _ljCirc(x, y, r * 0.92, 'none', ' stroke="rgba(0,0,0,.28)" stroke-width="' + _ljN(Math.max(1.5, r * 0.1)) + '"');
    }
    if (estilo === 'olho') {
      return _ljCirc(x, y, r, '#1c1206') +
        '<radialGradient id="' + uid + '" gradientUnits="userSpaceOnUse" cx="' + x + '" cy="' + y + '" r="' + _ljN(r * 0.88) + '">' +
          '<stop offset=".23" stop-color="#fde68a"/><stop offset="1" stop-color="' + cor + '"/></radialGradient>' +
        _ljCirc(x, y, r * 0.86, 'url(#' + uid + ')') + _ljCirc(x, y, r * 0.4, '#0b0b0b') +
        _ljCirc(x, y, r * 0.14, 'rgba(255,255,255,.9)') + _ljCirc(x - r * 0.22, y - r * 0.24, r * 0.12, '#fff');
    }
    if (estilo === 'neon') {
      return _ljCirc(x, y, r * 1.3, cor, ' opacity=".22"') + _ljCirc(x, y, r, 'rgba(8,4,20,.85)') +
        _ljCirc(x, y, r * 0.8, 'none', ' stroke="' + cor + '" stroke-width="' + _ljN(Math.max(2.5, r * 0.2)) + '"') +
        _ljCirc(x, y, r * 0.22, cor);
    }
    if (estilo === 'ouro') {
      var pts = [], sr = r * 0.42;
      for (var i = 0; i < 8; i++) {
        var rr = i % 2 ? sr * 0.28 : sr, ai = i * Math.PI / 4;
        pts.push(_ljN(Math.cos(ai) * rr) + ',' + _ljN(Math.sin(ai) * rr));
      }
      return '<radialGradient id="' + uid + '" gradientUnits="userSpaceOnUse" cx="' + x + '" cy="' + y + '" r="' + r + '" fx="' + _ljN(x - r * 0.35) + '" fy="' + _ljN(y - r * 0.35) + '">' +
          '<stop offset=".1" stop-color="#fffbeb"/><stop offset=".45" stop-color="' + cor + '"/><stop offset="1" stop-color="#78350f"/></radialGradient>' +
        _ljCirc(x, y, r, 'url(#' + uid + ')') +
        _ljCirc(x, y, r * 0.93, 'none', ' stroke="#fde68a" stroke-width="' + _ljN(Math.max(1.5, r * 0.09)) + '"') +
        '<g transform="translate(' + _ljN(x + r * 0.28) + ' ' + _ljN(y - r * 0.3) + ')"><polygon points="' + pts.join(' ') + '" fill="rgba(255,255,255,.85)">' +
          '<animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="3.77s" repeatCount="indefinite"/></polygon></g>';
    }
    // gema (padrão)
    return _ljCirc(x, y, r, cor) + _ljCirc(x, y, r * 0.66, 'rgba(12,8,28,.55)') + _ljCirc(x, y, r * 0.42, cor) +
      _ljCirc(x, y, r * 0.42, 'rgba(255,255,255,.55)') + _ljCirc(x - r * 0.3, y - r * 0.35, r * 0.22, 'rgba(255,255,255,.7)');
  }
  // Doce de tema com paleta — espelha _dcSpriteDoce (Jogos/doces.js).
  function _ljDoce(m, n, R, cor, forma, uid) {
    var claro = _ljMix(cor, 255, 0.6), escuro = _ljMix(cor, 0, 0.4), k, ang, raio, p = [], shape;
    switch (forma % 5) {
      case 0: shape = '<circle cx="' + m + '" cy="' + n + '" r="' + R + '"'; break;
      case 1: shape = '<polygon points="' + m + ',' + _ljN(n - R * 1.05) + ' ' + _ljN(m + R * 0.9) + ',' + n + ' ' + m + ',' + _ljN(n + R * 1.05) + ' ' + _ljN(m - R * 0.9) + ',' + n + '"'; break;
      case 2: var q = R * 0.86;
              shape = '<rect x="' + _ljN(m - q) + '" y="' + _ljN(n - q) + '" width="' + _ljN(q * 2) + '" height="' + _ljN(q * 2) + '" rx="' + _ljN(R * 0.36) + '"'; break;
      case 3: for (k = 0; k < 10; k++) {
                ang = -Math.PI / 2 + k * Math.PI / 5; raio = (k % 2) ? R * 0.52 : R * 1.04;
                p.push(_ljN(m + Math.cos(ang) * raio) + ',' + _ljN(n + Math.sin(ang) * raio));
              }
              shape = '<polygon points="' + p.join(' ') + '"'; break;
      default: for (k = 0; k < 6; k++) {
                ang = Math.PI / 6 + k * Math.PI / 3;
                p.push(_ljN(m + Math.cos(ang) * R) + ',' + _ljN(n + Math.sin(ang) * R));
              }
              shape = '<polygon points="' + p.join(' ') + '"';
    }
    return '<radialGradient id="' + uid + '" gradientUnits="userSpaceOnUse" cx="' + m + '" cy="' + n + '" r="' + _ljN(R * 1.15) + '" fx="' + _ljN(m - R * 0.35) + '" fy="' + _ljN(n - R * 0.4) + '">' +
        '<stop offset=".07" stop-color="' + claro + '"/><stop offset=".45" stop-color="' + cor + '"/><stop offset="1" stop-color="' + escuro + '"/></radialGradient>' +
      shape + ' fill="url(#' + uid + ')" stroke="' + escuro + '" stroke-width="' + _ljN(R * 0.083) + '" stroke-linejoin="round"/>' +
      '<ellipse cx="' + _ljN(m - R * 0.3) + '" cy="' + _ljN(n - R * 0.42) + '" rx="' + _ljN(R * 0.3) + '" ry="' + _ljN(R * 0.15) + '" fill="rgba(255,255,255,.5)" transform="rotate(-28.6 ' + _ljN(m - R * 0.3) + ' ' + _ljN(n - R * 0.42) + ')"/>';
  }
  function _lojaJogoMiniHtml(item) {
    var uid = 'lj-' + item.id, cores = item.paleta || item.amostra || [], h = '', i;
    var jogo = item.jogo;
    if (jogo === 'ritmo') {
      // 3 pistas com as notas descendo, linha de acerto embaixo. Itens de
      // fundo (rt_fundo) mostram a arte atrás; itens de pista (rt_pista)
      // pintam as faixas/linhas — nesses dois, as notas são as clássicas.
      var nt = (item.nota && item.nota.cores) ? item.nota : { estilo: 'gema', cores: ['#a78bfa', '#fbbf24', '#5eead4'] };
      var pt = item.pista || { faixa: ['rgba(255,255,255,0)', 'rgba(255,255,255,.03)'], linha: 'rgba(255,255,255,.07)', acerto: 'rgba(255,255,255,.22)' };
      var nc = nt.cores, xs = [17.3, 44, 70.7], ys = [42, 15, 29];
      h = '<clipPath id="' + uid + '-c"><rect x="4" y="0" width="80" height="64" rx="8"/></clipPath>' +
          '<g clip-path="url(#' + uid + '-c)">' +
          '<rect x="4" y="0" width="80" height="64" fill="rgba(6,8,20,.7)"/>' +
          (item.preview ? '<image href="' + _rankEsc(item.preview) + '" x="4" y="-32" width="80" height="143" preserveAspectRatio="xMidYMid slice"/>' +
                          '<rect x="4" y="0" width="80" height="64" fill="rgba(4,5,12,.22)"/>' : '') +
          '<rect x="4" y="0" width="26.7" height="64" fill="' + pt.faixa[0] + '"/>' +
          '<rect x="30.7" y="0" width="26.6" height="64" fill="' + pt.faixa[1] + '"/>' +
          '<rect x="57.3" y="0" width="26.7" height="64" fill="' + pt.faixa[0] + '"/>' +
          (pt.brilho ? '<path d="M30.7 0V64M57.3 0V64M4 55H84" stroke="' + pt.brilho + '" stroke-width="4"/>' : '') +
          '<path d="M30.7 0V64M57.3 0V64" stroke="' + pt.linha + '"/>' +
          '<path d="M6 55H82" stroke="' + pt.acerto + '" stroke-width="1.5"/></g>';
      for (i = 0; i < 3; i++) h += _ljNota(xs[i], ys[i], 9.5, nc[i % nc.length], nt.estilo, uid + '-' + i);
      return _ljSvg(h);
    }
    if (jogo === 'sequencia' && cores.length) {
      // Grade de corujas-botão (como no jogo), uma acesa.
      for (i = 0; i < 6; i++) {
        h += '<i' + (i === 1 ? ' class="ljm-on"' : '') + ' style="--sqc:' + _rankEsc(cores[i % cores.length]) + '">' +
             '<img src="/webp/owl-portrait.webp" alt="" loading="lazy" onerror="this.style.display=\'none\'"></i>';
      }
      return '<span class="ljm ljm-sq" aria-hidden="true">' + h + '</span>';
    }
    if (jogo === 'doces' && cores.length) {
      // 3×2 casas do tabuleiro; clássico usa as texturas do jogo.
      var cx = [18, 44, 70], cy = [18, 46];
      for (i = 0; i < 6; i++) {
        var m = cx[i % 3], n = cy[i < 3 ? 0 : 1], ci = i % 5;
        h += '<rect x="' + (m - 12.5) + '" y="' + (n - 12.5) + '" width="25" height="25" rx="5" fill="rgba(255,255,255,.06)"/>';
        h += item.paleta
          ? _ljDoce(m, n, 10, item.paleta[ci % item.paleta.length], ci, uid + '-' + i)
          : '<image href="/Jogos/assets/doces/doce-' + _LJ_DC_TEX[ci] + '-v2.webp" x="' + (m - 12) + '" y="' + (n - 12) + '" width="24" height="24"/>';
      }
      return _ljSvg(h);
    }
    if (jogo === 'blocos' && cores.length) {
      // Pedaço do tabuleiro 7×5 com peças encaixadas.
      var mapa = '000..11' + '0..2.11' + '...2...' + '3332.4.' + '.3.2544';
      for (i = 0; i < mapa.length; i++) {
        var d = mapa.charAt(i);
        if (d === '.') { h += '<i></i>'; continue; }
        var k = +d, bg = item.paleta
          ? 'background:' + _rankEsc(item.paleta[k % item.paleta.length]) + ' linear-gradient(145deg,rgba(255,255,255,.32),rgba(255,255,255,0) 45%,rgba(0,0,0,.22))'
          : 'background:' + _rankEsc(cores[k % cores.length]) + ' url(/Jogos/assets/blocos/bloco-' + _LJ_BB_TEX[k] + '.webp) center/cover';
        h += '<i class="ljm-cheio" style="' + bg + '"></i>';
      }
      return '<span class="ljm ljm-bb" aria-hidden="true">' + h + '</span>';
    }
    if (jogo === '2048') {
      // Peças 2…2048 na paleta do tema (texto claro/escuro como no jogo).
      var pal = item.paleta || _LJ_T48_CLASSICA, vals = [2, 8, 32, 128, 512, 2048];
      for (i = 0; i < 6; i++) {
        var idx = i * 2, cor = pal[idx], tx;
        if (item.paleta) {
          var nn = parseInt(cor.slice(1), 16);
          tx = (0.299 * (nn >> 16 & 255) + 0.587 * (nn >> 8 & 255) + 0.114 * (nn & 255)) / 255 > 0.62 ? '#3a2e24' : '#fff';
        } else {
          tx = idx < 2 ? '#6b6055' : (idx === 10 ? '#3a2410' : '#fff7ee');
        }
        h += '<i style="background:' + _rankEsc(cor) + ';color:' + tx + (vals[i] > 999 ? ';font-size:8px' : '') + '">' + vals[i] + '</i>';
      }
      return '<span class="ljm ljm-48" aria-hidden="true">' + h + '</span>';
    }
    if (jogo === 'piano') {
      // Pista com azulejos caindo: alvo com contorno, um já tocado + onda.
      var pc = item.cores || _LJ_PIANO_CLASSICA;
      h = '<rect width="88" height="64" rx="8" fill="' + pc.fundo + '"/>' +
          '<path d="M22 0V64M44 0V64M66 0V64" stroke="rgba(255,255,255,.08)"/>' +
          '<rect x="1.5" y="-6" width="19" height="22" rx="3" fill="' + pc.tecla + '"/>' +
          '<rect x="45.5" y="17" width="19" height="22" rx="3" fill="' + pc.tecla + '" stroke="rgba(255,255,255,.85)" stroke-width="1.5"/>' +
          '<rect x="67.5" y="-14" width="19" height="22" rx="3" fill="' + pc.tecla + '"/>' +
          '<rect x="23.5" y="40" width="19" height="22" rx="3" fill="rgba(' + pc.tocada + ',.55)"/>' +
          _ljCirc(33, 51, 10, 'none', ' stroke="' + pc.onda + '" stroke-width="1.5" opacity=".6"');
      return _ljSvg(h);
    }
    if (jogo === 'pingpong') {
      // Mesa em perspectiva + raquete e bola nas cores da skin.
      var rq = item.corRaquete || '#38bdf8', bl = item.corBola || '#fff';
      h = '<linearGradient id="' + uid + '-m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#123863"/><stop offset="1" stop-color="#2f7fe0"/></linearGradient>' +
          '<radialGradient id="' + uid + '-b" cx=".35" cy=".35" r=".8"><stop offset="0" stop-color="rgba(255,255,255,.4)"/><stop offset="1" stop-color="rgba(255,255,255,0)"/></radialGradient>' +
          '<polygon points="6,60 82,60 66,12 22,12" fill="url(#' + uid + '-m)" stroke="rgba(255,255,255,.92)" stroke-width="1.5" stroke-linejoin="round"/>' +
          '<path d="M44 60V12" stroke="rgba(255,255,255,.6)"/>' +
          '<rect x="13" y="30" width="62" height="4" fill="rgba(255,255,255,.3)"/><path d="M13 30H75" stroke="#fff" stroke-width="1.2"/>' +
          _ljCirc(58, 21, 6, bl, ' opacity=".35"') + _ljCirc(58, 21, 3.5, bl) +
          '<rect x="27.5" y="52" width="5" height="10" rx="2.5" fill="#3a2a1a"/>' +
          '<ellipse cx="30" cy="45" rx="16" ry="13.5" fill="' + rq + '" opacity=".3"/>' +
          '<ellipse cx="30" cy="45" rx="13" ry="10.7" fill="' + rq + '" stroke="rgba(255,255,255,.55)" stroke-width="1.2"/>' +
          '<ellipse cx="30" cy="45" rx="13" ry="10.7" fill="url(#' + uid + '-b)"/>';
      return _ljSvg(h);
    }
    if (jogo === 'tanques') {
      // O próprio sprite do tanque, com a tinta da skin por cima (mesmo
      // "source-atop" do jogo, aqui via máscara CSS).
      var tk = '/Jogos/assets/tanques/tank-azul-v2.webp';
      return '<span class="ljm ljm-tq" aria-hidden="true"><img src="' + tk + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' +
        (item.tinta ? '<i style="background:' + _rankEsc(item.tinta) + ';-webkit-mask-image:url(' + tk + ');mask-image:url(' + tk + ')"></i>' : '') + '</span>';
    }
    // Fallback: grade de quadradinhos das cores.
    if (!cores.length) return '';
    var nc2 = cores.length, cols = nc2 <= 3 ? nc2 : (nc2 <= 6 ? 3 : 4);
    h = '<span class="lojajogo-amostra" style="grid-template-columns:repeat(' + cols + ',1fr)" aria-hidden="true">';
    for (i = 0; i < nc2; i++) h += '<i style="background:' + _rankEsc(cores[i]) + '"></i>';
    return h + '</span>';
  }

  function _lojaJogoItemHtml(item, saldo, eq) {
    var tem = _temItem(item.id);
    var equipadoAgora = (eq[item.slot] === item.id);
    var cta, ctaClasse, ctaAtributos = '';
    if (equipadoAgora) {
      cta = 'Equipado'; ctaClasse = 'loja-cta-equipado'; ctaAtributos = ' disabled';
    } else if (tem) {
      cta = 'Equipar'; ctaClasse = 'loja-cta-equipar';
      ctaAtributos = ' onclick="_lojaJogoEquiparUI(\'' + item.slot + '\',\'' + item.id + '\')"';
    } else if (saldo >= item.preco) {
      cta = 'Comprar'; ctaClasse = 'loja-cta-comprar';
      ctaAtributos = ' onclick="_lojaJogoComprarUI(\'' + item.id + '\')"';
    } else {
      cta = 'Faltam ' + (item.preco - saldo); ctaClasse = 'loja-cta-bloqueado'; ctaAtributos = ' disabled';
    }
    var estilo = (item.filtroCss ? 'filter:' + item.filtroCss + ';' : '') + (item.pixelado ? 'image-rendering:pixelated;' : '');
    var preco = tem ? '<span class="lojajogo-preco lojajogo-preco-tem">✓ Na coleção</span>'
                    : '<span class="lojajogo-preco">🪙 ' + item.preco + '</span>';
    // Skin sem imagem (paleta/cores): miniatura do que muda no jogo. No
    // Ritmo, até o fundo com imagem vira miniatura (arte atrás das pistas).
    var amostraHtml = (item.preview && item.jogo !== 'ritmo') ? '' : _lojaJogoMiniHtml(item);
    return '<div class="loja-item' + (equipadoAgora ? ' loja-item-equipado' : '') + '">' +
             '<div class="loja-item-preview">' +
               (amostraHtml ? amostraHtml : item.preview
                 ? '<img src="' + _rankEsc(item.preview) + '" alt=""' + (item.animado === 'arcoiris' ? ' class="skin-arcoiris-anim"' : '') +
                   (estilo ? ' style="' + estilo + '"' : '') + ' loading="lazy" onerror="this.style.display=\'none\'">'
                 : '<span class="loja-item-ph" aria-hidden="true">' + (LOJA_TIPO_ICO[item.tipo] || '🦉') + '</span>') +
             '</div>' +
             '<div class="loja-item-nome">' + _rankEsc(item.nome) + '</div>' +
             (item.desc ? '<div class="lojajogo-desc">' + _rankEsc(item.desc) + '</div>' : '') +
             preco +
             '<button type="button" class="loja-item-cta ' + ctaClasse + '"' + ctaAtributos + '>' + _rankEsc(cta) + '</button>' +
           '</div>';
  }

  function _lojaJogoRender() {
    if (!_lojaJogoAtual) return;
    var corpo = document.getElementById('lojajogo-corpo');
    if (!corpo) return;
    var jogoId = _lojaJogoAtual;
    var itens = LOJA_CATALOGO.filter(function (it) { return it.jogo === jogoId; });
    var saldo = _moedasLer();
    var eq = _equipadoLer();
    // Jogo com mais de um slot (Ritmo: notas, fundo, pista): uma seção
    // com título por slot, na ordem do catálogo. Um slot só: grade única.
    var slots = [];
    itens.forEach(function (item) { if (slots.indexOf(item.slot) === -1) slots.push(item.slot); });
    var html = _moedasDiarioBtnHtml() + _nuvemAvisoHtml();
    slots.forEach(function (slot) {
      if (slots.length > 1) html += '<div class="perfil-secao"><div class="perfil-secao-titulo">' + _rankEsc(LOJA_SLOT_ROTULO[slot] || slot) + '</div>';
      html += '<div class="loja-grid">';
      itens.forEach(function (item) { if (item.slot === slot) html += _lojaJogoItemHtml(item, saldo, eq); });
      html += '</div>' + (slots.length > 1 ? '</div>' : '');
    });
    corpo.innerHTML = itens.length ? html :
      '<div class="rank-vazio"><div class="rank-vazio-tit">Nada por aqui ainda</div></div>';
    _lojaAtualizarSaldoUI();
  }

  function _lojaJogoComprarUI(id) {
    var r = _comprarItem(id);
    var S = window.AngatubaGames && window.AngatubaGames.som;
    if (!r.ok) { if (S) S.erro(); _lojaJogoRender(); return; }
    // (o som da compra sai do próprio _comprarItem)
    // Comprou → já veste (é pra isso que a pessoa comprou).
    var item = _lojaItemPorId(id);
    if (item) _equiparItem(item.slot, id);
    _lojaJogoRender();
  }
  function _lojaJogoEquiparUI(slot, id) {
    var r = _equiparItem(slot, id);
    if (!r.ok && window.AngatubaGames && window.AngatubaGames.som) window.AngatubaGames.som.erro();
    if (r.ok) _somHub('equipar', 0.8);
    _lojaJogoRender();
  }
  window._lojaJogoComprarUI = _lojaJogoComprarUI;
  window._lojaJogoEquiparUI = _lojaJogoEquiparUI;

  function lojaJogoAbrir(jogoId) {
    jogoId = String(jogoId || '');
    var temItens = LOJA_CATALOGO.some(function (it) { return it.jogo === jogoId; });
    if (!temItens) return false;
    // Hex Arena não tem tela própria: roda dentro da Party (#jogo-party).
    var tela = document.getElementById('jogo-' + jogoId) ||
      (jogoId === 'hexarena' ? document.getElementById('jogo-party') : null) || document.body;
    var ov = document.getElementById('lojajogo-overlay');
    if (ov && ov.parentNode !== tela) { ov.parentNode.removeChild(ov); ov = null; }
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'lojajogo-overlay';
      ov.className = 'lojajogo-overlay';
      ov.setAttribute('role', 'dialog');
      ov.setAttribute('aria-modal', 'true');
      ov.setAttribute('aria-label', 'Loja de skins');
      ov.innerHTML =
        '<div class="lojajogo-caixa">' +
          '<div class="lojajogo-topo">' +
            '<div class="lojajogo-titulo">🎨 Skins</div>' +
            '<div class="loja-hero-saldo" id="lojajogo-saldo">🪙 0</div>' +
            '<button type="button" class="lojajogo-fechar" onclick="lojaJogoFechar()" aria-label="Fechar">✕</button>' +
          '</div>' +
          '<div class="lojajogo-corpo" id="lojajogo-corpo"></div>' +
        '</div>';
      // Toque no fundo escuro (fora da caixa) fecha.
      ov.addEventListener('click', function (e) { if (e.target === ov) lojaJogoFechar(); });
      tela.appendChild(ov);
    }
    _lojaJogoAtual = jogoId;
    ov.style.display = 'flex';
    _lojaJogoRender();
    // Só empilha quando o topo é a entrada do jogo (layout previsível pro
    // "voltar"); fora disso, o "voltar" segue o fluxo normal do jogo.
    _lojaJogoEmpilhou = false;
    if (history.state && history.state.modal === 'jogo') {
      history.pushState({ modal: 'lojajogo' }, '');
      _lojaJogoEmpilhou = true;
    }
    return true;
  }

  // semHistorico=true: já veio do "voltar" (a entrada foi consumida) ou
  // quem chama cuida do histórico (_voltarAoMenu).
  function lojaJogoFechar(semHistorico) {
    var ov = document.getElementById('lojajogo-overlay');
    if (ov) ov.style.display = 'none';
    var estava = !!_lojaJogoAtual;
    _lojaJogoAtual = null;
    if (estava && !semHistorico && _lojaJogoEmpilhou && history.state && history.state.modal === 'lojajogo') {
      _popstateNosso = true; history.back();
    }
    _lojaJogoEmpilhou = false;
  }
  window.lojaJogoAbrir  = lojaJogoAbrir;
  window.lojaJogoFechar = lojaJogoFechar;

  /* ══════════════════════════════════════════════════════════════
     COLEÇÃO — tudo o que existe na loja (itens pagos), agrupado por jogo,
     estilo coleção de skins: cada item tem RARIDADE pelo preço (Comum,
     Rara, Épica, Lendária), carta com a cor da raridade e, ao tocar,
     uma janela com o item grande (equipar / comprar / ‹ › entre itens).
     Abre do perfil ("Minha coleção") e do prêmio do ovo dourado da
     Corujinha, que já abre a janela do item ganho. 100% local: lê o
     mesmo inventário/equipado da loja.
  ══════════════════════════════════════════════════════════════ */
  var COLECAO_GRUPO_PERFIL = { badge: 'Badges do perfil', bg: 'Fundos do perfil', card: 'Cards do perfil' };
  var COLECAO_ICO_PERFIL = { badge: '🎖️', bg: '🖼️', card: '🪪' };
  var COLECAO_RARIDADES = [
    { id: 'comum',    nome: 'Comum',    ate: 90 },
    { id: 'rara',     nome: 'Rara',     ate: 140 },
    { id: 'epica',    nome: 'Épica',    ate: 190 },
    { id: 'lendaria', nome: 'Lendária', ate: Infinity }
  ];
  var _colecaoFiltro = 'todas';   // 'todas' | 'tenho' | 'faltam'
  var _colecaoDestaque = '';
  var _colecaoLista = [];         // ordem visível (pra ‹ › da janela)
  var _colecaoAberto = '';        // id na janela de detalhe

  function _colecaoRaridade(item) {
    var p = (item && item.preco) || 0;
    for (var i = 0; i < COLECAO_RARIDADES.length; i++) if (p <= COLECAO_RARIDADES[i].ate) return COLECAO_RARIDADES[i];
    return COLECAO_RARIDADES[0];
  }
  // Itens que contam pra coleção: os pagos (os grátis todo mundo tem).
  function _colecaoItens() {
    return _lojaCatalogo().filter(function (it) { return it.preco > 0; });
  }
  function _colecaoResumo() {
    var itens = _colecaoItens(), tem = 0;
    itens.forEach(function (it) { if (_temItem(it.id)) tem++; });
    return { tem: tem, total: itens.length };
  }
  // Rótulo de onde o item vale: "Skin · Piano da Coruja", "Badge do perfil"...
  function _colecaoOnde(item) {
    if (!item) return '';
    if (item.jogo) return (item.tipo === 'bg' ? 'Cenário · ' : 'Skin · ') + _perfilLabelJogo(item.jogo);
    return COLECAO_GRUPO_PERFIL[item.tipo] ? COLECAO_GRUPO_PERFIL[item.tipo].replace('s do perfil', ' do perfil') : 'Loja';
  }
  // Miniatura do item (a mesma lógica da loja): imagem quando tem preview,
  // miniatura de cores pros temas de paleta, ícone no resto.
  function _colecaoPreviewHtml(item) {
    if (!item) return '';
    var estilo = (item.filtroCss ? 'filter:' + item.filtroCss + ';' : '') + (item.pixelado ? 'image-rendering:pixelated;' : '');
    if (item.preview && item.jogo !== 'ritmo') {
      return '<img src="' + _rankEsc(item.preview) + '" alt=""' + (item.animado === 'arcoiris' ? ' class="skin-arcoiris-anim"' : '') +
        (estilo ? ' style="' + estilo + '"' : '') + ' loading="lazy" onerror="this.style.display=\'none\'">';
    }
    if (item.jogo) return _lojaJogoMiniHtml(item);
    if (item.tipo === 'bg' && typeof _perfilBgEstilo === 'function') {
      return '<span class="colecao-bg-mini" style="' + _rankEsc(_perfilBgEstilo(item.id)) + '"></span>';
    }
    return '<span class="loja-item-ph" aria-hidden="true">' + (LOJA_TIPO_ICO[item.tipo] || '🦉') + '</span>';
  }

  function _colecaoMontar() {
    var parent = (document.getElementById('jogo-perfil') || {}).parentNode || document.body;
    var ov = document.getElementById('colecao-overlay');
    if (ov && ov.parentNode !== parent) { ov.parentNode.removeChild(ov); ov = null; }
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'colecao-overlay';
    ov.className = 'colecao-overlay';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', 'Minha coleção');
    ov.innerHTML =
      '<div class="colecao-caixa">' +
        '<div class="colecao-topo">' +
          '<div class="colecao-titulo"><span class="colecao-titulo-sub">Minha</span>Coleção</div>' +
          '<button type="button" class="colecao-x" onclick="colecaoFechar()" aria-label="Fechar">✕</button>' +
        '</div>' +
        '<div class="colecao-resumo" id="colecao-resumo"></div>' +
        '<div class="colecao-filtros" role="group" aria-label="Filtrar">' +
          '<button type="button" data-colecao-filtro="todas">Todas</button>' +
          '<button type="button" data-colecao-filtro="tenho">Tenho</button>' +
          '<button type="button" data-colecao-filtro="faltam">Faltam</button>' +
        '</div>' +
        '<div class="colecao-corpo" id="colecao-corpo"></div>' +
        '<div class="colecao-detalhe" id="colecao-detalhe" aria-hidden="true"></div>' +
      '</div>';
    ov.addEventListener('click', function (e) {
      var alvo = e.target;
      if (alvo === ov) { colecaoFechar(); return; }
      var t = alvo.closest ? alvo : null;
      if (!t) return;
      var f = t.closest('[data-colecao-filtro]');
      if (f) { _colecaoFiltro = f.getAttribute('data-colecao-filtro'); _colecaoRender(); return; }
      var ac = t.closest('[data-colecao-acao]');
      if (ac) { _colecaoAcao(ac.getAttribute('data-colecao-acao')); return; }
      if (alvo.id === 'colecao-detalhe') { _colecaoDetalheFechar(); return; }
      var card = t.closest('[data-colecao-abrir]');
      if (card) _colecaoDetalheAbrir(card.getAttribute('data-colecao-abrir'));
    });
    parent.appendChild(ov);
    return ov;
  }

  function _colecaoRender() {
    var corpo = document.getElementById('colecao-corpo');
    var resumoEl = document.getElementById('colecao-resumo');
    if (!corpo) return;
    var r = _colecaoResumo();
    var pct = r.total ? Math.round(r.tem * 100 / r.total) : 0;
    // Quantos de cada raridade (tem / existem).
    var porRar = {};
    _colecaoItens().forEach(function (it) {
      var rr = _colecaoRaridade(it).id;
      porRar[rr] = porRar[rr] || { tem: 0, total: 0 };
      porRar[rr].total++; if (_temItem(it.id)) porRar[rr].tem++;
    });
    if (resumoEl) resumoEl.innerHTML =
      '<div class="colecao-resumo-linha">' +
        '<div class="colecao-resumo-num"><b>' + r.tem + '</b><span>/' + r.total + '</span></div>' +
        '<div class="colecao-resumo-txt">' + (r.tem >= r.total ? 'Coleção completa! 🎉' : pct + '% completa · faltam ' + (r.total - r.tem)) +
          '<div class="colecao-barra"><i style="width:' + pct + '%"></i></div></div>' +
      '</div>' +
      '<div class="colecao-rars">' + COLECAO_RARIDADES.map(function (rr) {
        var c = porRar[rr.id] || { tem: 0, total: 0 };
        return '<span class="colecao-rar r-' + rr.id + '"><i></i>' + rr.nome + ' <b>' + c.tem + '/' + c.total + '</b></span>';
      }).join('') + '</div>';
    var fb = document.querySelectorAll('#colecao-overlay [data-colecao-filtro]');
    for (var k = 0; k < fb.length; k++) fb[k].classList.toggle('on', fb[k].getAttribute('data-colecao-filtro') === _colecaoFiltro);

    // Grupos: perfil (badge/fundo/card) primeiro, depois cada jogo pelo nome.
    var grupos = {}, ordem = [];
    _colecaoItens().forEach(function (it) {
      var chave = it.jogo ? 'j:' + it.jogo : 'p:' + it.tipo;
      if (!grupos[chave]) {
        grupos[chave] = { itens: [], tem: 0,
          nome: it.jogo ? _perfilLabelJogo(it.jogo) : (COLECAO_GRUPO_PERFIL[it.tipo] || 'Perfil'),
          ico: it.jogo ? _perfilIcoJogo(it.jogo) : (COLECAO_ICO_PERFIL[it.tipo] || '🦉') };
        ordem.push(chave);
      }
      grupos[chave].itens.push(it);
      if (_temItem(it.id)) grupos[chave].tem++;
    });
    ordem.sort(function (a, b) {
      if (a.charAt(0) !== b.charAt(0)) return a.charAt(0) === 'p' ? -1 : 1;
      return grupos[a].nome.localeCompare(grupos[b].nome, 'pt-BR');
    });
    var eq = _equipadoLer(), html = '';
    _colecaoLista = [];
    ordem.forEach(function (chave) {
      var g = grupos[chave];
      var lista = g.itens.filter(function (it) {
        var tem = _temItem(it.id);
        return _colecaoFiltro === 'todas' || (_colecaoFiltro === 'tenho' ? tem : !tem);
      }).sort(function (a, b) { return a.preco - b.preco; });
      if (!lista.length) return;
      var completo = g.tem >= g.itens.length;
      var gp = Math.round(g.tem * 100 / g.itens.length);
      html += '<section class="colecao-grupo' + (completo ? ' completo' : '') + '">' +
        '<div class="colecao-grupo-topo"><span class="colecao-grupo-ico" aria-hidden="true">' + g.ico + '</span>' +
          '<span class="colecao-grupo-nome">' + _rankEsc(g.nome) + '</span>' +
          '<span class="colecao-grupo-qtd">' + (completo ? '★ ' : '') + g.tem + '/' + g.itens.length + '</span></div>' +
        '<div class="colecao-grupo-barra"><i style="width:' + gp + '%"></i></div>' +
        '<div class="colecao-grade">';
      lista.forEach(function (it) {
        _colecaoLista.push(it.id);
        var tem = _temItem(it.id), emUso = (eq[it.slot] === it.id), rar = _colecaoRaridade(it);
        html += '<button type="button" class="colecao-carta r-' + rar.id + (tem ? ' tem' : ' falta') + (emUso ? ' em-uso' : '') +
              (it.id === _colecaoDestaque ? ' destaque' : '') + '" data-colecao-abrir="' + _rankEsc(it.id) + '" aria-label="' + _rankEsc(it.nome) + '">' +
            '<span class="colecao-carta-arte">' + _colecaoPreviewHtml(it) +
              (tem ? '' : '<span class="colecao-cadeado" aria-hidden="true">🔒</span>') +
              (emUso ? '<span class="colecao-tag-uso">EM USO</span>' : '') +
              (it.id === _colecaoDestaque ? '<span class="colecao-tag-novo">NOVO</span>' : '') +
            '</span>' +
            '<span class="colecao-carta-rar">' + rar.nome + '</span>' +
            '<span class="colecao-carta-nome">' + _rankEsc(it.nome) + '</span>' +
            (tem ? '' : '<span class="colecao-carta-preco">🪙 ' + it.preco + '</span>') +
          '</button>';
      });
      html += '</div></section>';
    });
    corpo.innerHTML = html || '<div class="colecao-vazio">' +
      (_colecaoFiltro === 'tenho' ? 'Você ainda não tem nenhum item. Jogue pra ganhar moedas e tente o ovo dourado na Corujinha!' : 'Você já tem tudo por aqui! 🎉') + '</div>';
    if (_colecaoAberto) _colecaoDetalheRender();
  }

  // ── Janela do item ────────────────────────────────────────────
  function _colecaoDetalheAbrir(id) {
    var it = _lojaItemPorId(id);
    var el = document.getElementById('colecao-detalhe');
    if (!it || !el) return;
    _colecaoAberto = id;
    _colecaoDetalheRender();
    el.classList.add('on');
    el.setAttribute('aria-hidden', 'false');
  }
  function _colecaoDetalheFechar() {
    var el = document.getElementById('colecao-detalhe');
    if (el) { el.classList.remove('on'); el.setAttribute('aria-hidden', 'true'); }
    _colecaoAberto = '';
  }
  function _colecaoDetalheRender() {
    var el = document.getElementById('colecao-detalhe');
    var it = _lojaItemPorId(_colecaoAberto);
    if (!el || !it) return;
    var tem = _temItem(it.id), eq = _equipadoLer(), emUso = (eq[it.slot] === it.id);
    var rar = _colecaoRaridade(it), saldo = _moedasLer();
    var pos = _colecaoLista.indexOf(it.id), n = _colecaoLista.length;
    var acao;
    if (emUso) {
      acao = (it.slot === 'badge')
        ? '<button type="button" class="colecao-det-btn sec" data-colecao-acao="remover">Tirar badge</button>'
        : '<button type="button" class="colecao-det-btn ok" disabled>✓ Em uso</button>';
    } else if (tem) {
      acao = '<button type="button" class="colecao-det-btn" data-colecao-acao="equipar">Equipar</button>';
    } else if (saldo >= it.preco) {
      acao = '<button type="button" class="colecao-det-btn" data-colecao-acao="comprar">Comprar · 🪙 ' + it.preco + '</button>';
    } else {
      acao = '<button type="button" class="colecao-det-btn sec" disabled>Faltam 🪙 ' + (it.preco - saldo) + '</button>';
    }
    el.innerHTML =
      '<div class="colecao-det r-' + rar.id + (tem ? ' tem' : ' falta') + '">' +
        '<button type="button" class="colecao-x colecao-det-x" data-colecao-acao="fechar" aria-label="Fechar">✕</button>' +
        '<div class="colecao-det-palco">' +
          '<span class="colecao-det-raios" aria-hidden="true"></span>' +
          '<span class="colecao-det-arte">' + _colecaoPreviewHtml(it) + '</span>' +
          (n > 1 ? '<button type="button" class="colecao-det-nav ant" data-colecao-acao="ant" aria-label="Anterior">‹</button>' +
                   '<button type="button" class="colecao-det-nav prox" data-colecao-acao="prox" aria-label="Próximo">›</button>' : '') +
        '</div>' +
        '<span class="colecao-det-rar">' + rar.nome + '</span>' +
        '<div class="colecao-det-nome">' + _rankEsc(it.nome) + '</div>' +
        '<div class="colecao-det-onde">' + _rankEsc(_colecaoOnde(it)) + '</div>' +
        (it.desc ? '<div class="colecao-det-desc">' + _rankEsc(it.desc) + '</div>' : '') +
        '<div class="colecao-det-status">' + (tem ? (emUso ? 'Equipado agora' : 'Na sua coleção') : '🔒 Ainda não é seu · 🪙 ' + it.preco) + '</div>' +
        acao +
        (n > 1 ? '<div class="colecao-det-pos">' + (pos + 1) + ' de ' + n + '</div>' : '') +
      '</div>';
  }
  function _colecaoAcao(a) {
    var it = _lojaItemPorId(_colecaoAberto);
    if (a === 'fechar') { _colecaoDetalheFechar(); return; }
    if (a === 'ant' || a === 'prox') {
      var n = _colecaoLista.length; if (!n) return;
      var i = _colecaoLista.indexOf(_colecaoAberto);
      i = (i + (a === 'prox' ? 1 : -1) + n) % n;
      _colecaoAberto = _colecaoLista[i];
      _colecaoDetalheRender();
      return;
    }
    if (!it) return;
    if (a === 'equipar') { if (_equiparItem(it.slot, it.id).ok) _somHub('equipar', 0.8); }
    else if (a === 'remover') _equiparItem('badge', null);
    else if (a === 'comprar') {
      var res = _comprarItem(it.id);
      if (res && res.ok && typeof showToastSimples === 'function') showToastSimples('Novo na coleção: ' + it.nome + ' ✨', '/Jogos/assets/hub/bonus-moedas.webp');
    }
    _colecaoRender();
  }

  // destaqueId (opcional): item pra realçar e já abrir na janela (prêmio novo).
  function colecaoAbrir(destaqueId) {
    _colecaoDestaque = destaqueId ? String(destaqueId) : '';
    if (_colecaoDestaque) _colecaoFiltro = 'todas';
    _colecaoAberto = '';
    var ov = _colecaoMontar();
    ov.style.display = 'flex';
    _colecaoDetalheFechar();
    _colecaoRender();
    if (_colecaoDestaque) {
      var el = ov.querySelector('[data-colecao-abrir="' + _colecaoDestaque.replace(/"/g, '') + '"]');
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' });
      _colecaoDetalheAbrir(_colecaoDestaque);
    }
    return true;
  }
  function colecaoFechar() {
    var ov = document.getElementById('colecao-overlay');
    if (ov) ov.style.display = 'none';
    _colecaoDetalheFechar();
    _colecaoDestaque = '';
    // O perfil mostra a contagem; reflete o que mudou (compra/equipar).
    var tela = document.getElementById('jogo-perfil');
    if (tela && tela.style.display !== 'none' && _perfilModo === 'eu') _perfilRender();
  }
  window.colecaoAbrir = colecaoAbrir;
  window.colecaoFechar = colecaoFechar;

  /* ── Corujinha (slot 3×3) — o jogo mora em Jogos/corujinha.js (módulo
     sob demanda, ver JOGOS_EXTERNOS). Aqui só as portas de entrada: card
     do menu, atalho da Loja e a ponte. Vindo da Loja, SUBSTITUI a entrada
     'loja' do histórico pela do jogo (em vez de empilhar), pra o "voltar"
     levar ao menu sem deixar entrada órfã. Não conta ofensiva (ver
     _abrirJogo). */
  // Remote Config (mostrar_corujinha): sem a API, liberada (padrão de sempre).
  function _corujinhaLiberada() {
    var C = window.AngatubaConfig;
    return !(C && typeof C.corujinhaLiberada === 'function') || C.corujinhaLiberada();
  }
  function corujinhaAbrir() {
    if (!_corujinhaLiberada()) {
      if (typeof showToastSimples === 'function') showToastSimples('A Corujinha está descansando agora. Volte mais tarde! 🦉', '/webp/owl-sleeping.webp');
      return;
    }
    if (typeof _gamesHubAberto === 'function' && !_gamesHubAberto()) {
      if (typeof _abrirGamesHub === 'function') _abrirGamesHub();
    }
    if (history.state && history.state.modal === 'loja') history.replaceState({ modal: 'jogo' }, '');
    _abrirJogo('corujinha');
  }
  function corujinhaFechar() {
    if (typeof _voltarAoMenu === 'function') _voltarAoMenu();
  }
  window.corujinhaAbrir  = corujinhaAbrir;
  window.corujinhaFechar = corujinhaFechar;

  /* ══════════════════════════════════════════════════════════════
     MEU PERFIL — TELA ESTILO STEAM (Camada 2)
     Só o próprio perfil (sem ver perfil de outros, sem Firestore de
     perfil ainda) — lê exclusivamente o que a Camada 1 já grava
     (angatuba_equipado / angatuba_stats_jogos / angatuba_moedas) e a
     identidade do cliente (cliNomeExibicao/_cliUser, já usados pelo
     Ranking). BG e card vêm do catálogo da loja — nunca upload.
  ══════════════════════════════════════════════════════════════ */

  // Medalha pequena (HTML <img>) pro cantinho do avatar, o título e a
  // vitrine — mesmas artes de /Jogos/assets/medalhas/ usadas nas
  // conquistas (_titulosIcone). O CSS .medalha-ico mede em em, então ela
  // herda o tamanho do emoji que ocupava o lugar.
  function _medalhaImg(nome) {
    return '<img class="medalha-ico" src="/Jogos/assets/medalhas/' + nome + '.webp" alt="" decoding="async">';
  }
  var PERFIL_BADGE_ICO = { badge_estrela: _medalhaImg('estrela'), badge_fogo: _medalhaImg('fogo'), badge_coroa: _medalhaImg('coroa') };
  ['raio', 'pena', 'coracao', 'musica', 'estrela-verde', 'lua', 'sol', 'diamante', 'coruja-dourada'].forEach(function (n) {
    PERFIL_BADGE_ICO['badge_' + n.replace(/-/g, '_')] = _medalhaImg('badge-' + n);
  });

  // 'eu' = tela mostrando o próprio perfil local; 'outro' = visitando o
  // perfil público (Firestore) de outro jogador (Camada 3). Controla só
  // a renderização — nunca a leitura/escrita dos dados locais.
  var _perfilModo = 'eu';
  // uid do perfil alheio sendo carregado/exibido no momento (null fora
  // do modo 'outro') — usado pra descartar uma leitura atrasada do
  // Firestore se a pessoa já trocou de tela ou abriu outro perfil.
  var _perfilUidVisitado = null;
  // Timer do debounce de _perfilPublicoSyncDebounced (ver Camada 3).
  var _perfilSyncTimer = null;
  // uid cujo histórico remoto já foi mesclado no local nesta sessão.
  var _histMescladoUid = null;

  function _perfilLabelJogo(jogoKey) {
    var info = RANK_INFO[jogoKey];
    return (info && info.label) || JOGO_NOMES[jogoKey] || jogoKey;
  }
  function _perfilIcoJogo(jogoKey) {
    var info = RANK_INFO[jogoKey];
    return (info && info.ico) || JOGO_ICOS[jogoKey] || '🎮';
  }
  // Segundos → texto curto ("45 s", "12 min", "1h 05"). Sem asset novo,
  // só formatação — mesmo dado bruto de _statsJogo.
  function _perfilFormatarTempo(seg) {
    seg = Math.max(0, Math.round(Number(seg) || 0));
    if (seg < 60) return seg + ' s';
    var min = Math.floor(seg / 60);
    if (min < 60) return min + ' min';
    var h = Math.floor(min / 60), resto = min % 60;
    return h + 'h' + (resto ? ' ' + (resto < 10 ? '0' : '') + resto : '');
  }

  // Gradiente roxo/neon do 'bg_neon' — mesma string usada aqui (herói do
  // perfil) e na miniatura da loja (.loja-item-preview-neon em
  // styles.css), pra ficar idêntico nos dois lugares.
  var BG_NEON_GRADIENTE = 'linear-gradient(135deg, #2e1065 0%, #86198f 45%, #c026d3 70%, #22d3ee 100%)';

  // Estilo inline do herói com o BG equipado. 'bg_neon' não tem imagem
  // (preview: null no catálogo) — antes isso caía no gradiente padrão do
  // CSS e o item mais caro da loja não mudava nada no perfil; agora usa
  // um gradiente roxo/neon próprio, sem depender de imagem externa. Sem
  // preview de verdade (bg_padrao, ou nada equipado ainda) cai no
  // gradiente padrão já definido em CSS pra .perfil-hero.
  function _perfilBgEstilo(bgId) {
    if (bgId === 'bg_neon') {
      return 'background-image:linear-gradient(180deg, rgba(11,15,23,.15), rgba(11,15,23,.85)), ' + BG_NEON_GRADIENTE + ';' +
             'background-size:cover; background-position:center;';
    }
    var item = bgId ? _lojaItemPorId(bgId) : null;
    if (!item || !item.preview) return '';
    return 'background-image:linear-gradient(180deg, rgba(11,15,23,.25), rgba(11,15,23,.92)), url(\'' + item.preview + '\');' +
           'background-size:cover; background-position:center;';
  }

  // Moldura do card conforme o item equipado. card_ouro/card_pixel (e o
  // padrão) seguem CSS puro; item do catálogo COM preview (caminho de
  // imagem) vira moldura por imagem → classe .perfil-card-img + o estilo
  // inline de _perfilCardEstilo(). Só lê o catálogo hardcoded (nunca uma
  // URL vinda do Firestore), então um perfil alheio não injeta imagem.
  function _perfilCardItemImg(cardId) {
    var item = cardId ? _lojaItemPorId(cardId) : null;
    return (item && item.slot === 'card' && item.preview) ? item : null;
  }
  function _perfilCardClasse(cardId) {
    if (cardId === 'card_ouro')  return 'perfil-card-ouro';
    if (cardId === 'card_pixel') return 'perfil-card-pixel';
    return _perfilCardItemImg(cardId) ? 'perfil-card-img' : '';
  }
  // Variáveis CSS da moldura por imagem (consumidas por .perfil-card-img
  // em styles.css via border-image 9-slice: cantos intactos, bordas esticam).
  // String já pronta pra style="..." (vazia se o card não usa imagem).
  function _perfilCardEstilo(cardId) {
    var item = _perfilCardItemImg(cardId);
    if (!item) return '';
    return '--card-img:url(\'' + item.preview + '\');--card-fatia:' + (item.fatia || '20% 20%') + ';';
  }

  function _perfilChipsEquipados(eq) {
    var linhas = [
      { rotulo: 'Skin',  id: eq.voo_owl },
      { rotulo: 'Badge', id: eq.badge },
      { rotulo: 'Fundo', id: eq.bg },
      { rotulo: 'Card',  id: eq.card }
    ];
    var html = '';
    linhas.forEach(function (l) {
      var item = l.id ? _lojaItemPorId(l.id) : null;
      html += '<div class="perfil-chip">' +
                '<span class="perfil-chip-rotulo">' + l.rotulo + '</span>' +
                '<span class="perfil-chip-valor">' + _rankEsc(item ? item.nome : 'Nenhum') + '</span>' +
              '</div>';
    });
    return html;
  }

  // Chaves de stats (só quem tem partidas > 0) ordenadas por tempo
  // jogado — o que melhor mostra "dedicação" estilo Steam — com
  // partidas como critério de desempate. Compartilhada entre a lista
  // de jogos e a grade de resumo (pra achar o "mais jogado" dos dois).
  function _perfilStatsChavesOrdenadas(todos) {
    todos = (todos && typeof todos === 'object') ? todos : {};
    var chaves = Object.keys(todos).filter(function (k) { return todos[k] && todos[k].partidas > 0; });
    chaves.sort(function (a, b) {
      var difSeg = (todos[b].segundos || 0) - (todos[a].segundos || 0);
      if (difSeg !== 0) return difSeg;
      return (todos[b].partidas || 0) - (todos[a].partidas || 0);
    });
    return chaves;
  }

  /* Nível do jogador (só apresentação): XP = 20 por partida + 5 por
     minuto jogado, somando todos os jogos. Cada nível custa 100 + 50 por
     nível a mais. Sai das mesmas stats do perfil — funciona igual no
     próprio perfil e no de outro jogador (stats públicas). */
  function _perfilNivel(stats) {
    var xp = 0;
    Object.keys(stats || {}).forEach(function (k) {
      var st = stats[k] || {};
      xp += (Number(st.partidas) || 0) * 20 + Math.floor((Number(st.segundos) || 0) / 60) * 5;
    });
    var nivel = 1, custo = 100, resto = xp;
    while (resto >= custo && nivel < 999) { resto -= custo; nivel++; custo = 100 + 50 * (nivel - 1); }
    return { nivel: nivel, xp: resto, prox: custo, pct: Math.round(resto * 100 / custo) };
  }
  function _perfilNivelHtml(stats) {
    var n = _perfilNivel(stats);
    return '<div class="perfil-nivel" title="XP: 20 por partida + 5 por minuto jogado">' +
        '<span class="perfil-nivel-num"><small>NV</small>' + n.nivel + '</span>' +
        '<span class="perfil-nivel-barra"><i style="width:' + n.pct + '%"></i></span>' +
        '<span class="perfil-nivel-xp">' + n.xp + '/' + n.prox + ' XP</span>' +
      '</div>';
  }
  // Vitrine "Equipado agora": os cosméticos em uso em cartas de raridade
  // (mesmo visual da Coleção). Toque abre o item na Coleção — no perfil
  // de outra pessoa isso vira "gostei, quero essa" (comprar/equipar).
  function _perfilEquipadosHtml(eq, proprio) {
    var slots = [['voo_owl', 'Voo'], ['card', 'Card'], ['bg', 'Fundo'], ['badge', 'Badge']];
    var html = '';
    slots.forEach(function (sl) {
      var it = eq && eq[sl[0]] ? _lojaItemPorId(eq[sl[0]]) : null;
      if (!it || !(it.preco > 0)) return;
      var rar = _colecaoRaridade(it);
      html += '<button type="button" class="colecao-carta perfil-eq-carta tem r-' + rar.id + '" onclick="colecaoAbrir(\'' + _rankEsc(it.id) + '\')" aria-label="' + _rankEsc(it.nome) + '">' +
          '<span class="colecao-carta-arte">' + _colecaoPreviewHtml(it) + '<span class="perfil-eq-slot">' + sl[1] + '</span></span>' +
          '<span class="colecao-carta-rar">' + rar.nome + '</span>' +
          '<span class="colecao-carta-nome">' + _rankEsc(it.nome) + '</span>' +
        '</button>';
    });
    if (!html) {
      return proprio ? '<div class="perfil-secao"><div class="perfil-secao-titulo">Equipado agora</div>' +
        '<div class="perfil-stats-vazio">Só itens clássicos por enquanto. Ganhe moedas jogando e personalize na Loja! 🎨</div></div>' : '';
    }
    return '<div class="perfil-secao"><div class="perfil-secao-titulo">Equipado agora' +
        (proprio ? '' : ' <span class="perfil-secao-dica">toque pra ver</span>') + '</div>' +
      '<div class="perfil-eq-grade">' + html + '</div></div>';
  }
  // Coleção em destaque no próprio perfil (substitui o botão simples).
  // Sem argumentos = a própria coleção (abre a tela). Com (resumo, nome)
  // = a de outro jogador: só mostra, e o toque abre a SUA pra comparar.
  function _perfilColecaoHtml(resumo, nomeOutro) {
    var r = resumo || _colecaoResumo(), pct = r.total ? Math.min(100, Math.round(r.tem * 100 / r.total)) : 0;
    var titulo = nomeOutro ? 'Coleção de ' + _rankEsc(String(nomeOutro).split(' ')[0]) : 'Minha coleção';
    var sub = nomeOutro
      ? pct + '% completa · a sua: ' + _colecaoResumo().tem + '/' + _colecaoResumo().total
      : pct + '% completa · faltam ' + (r.total - r.tem);
    return '<button type="button" class="perfil-col-card' + (nomeOutro ? ' perfil-col-outro' : '') + '" onclick="colecaoAbrir()">' +
        '<span class="perfil-col-ico" aria-hidden="true">🏆</span>' +
        '<span class="perfil-col-txt"><b>' + titulo + '</b><small>' + sub + '</small>' +
          '<span class="perfil-col-barra"><i style="width:' + pct + '%"></i></span></span>' +
        '<span class="perfil-col-num"' + (nomeOutro ? '' : ' id="perfil-colecao-qtd"') + '>' + r.tem + '/' + r.total + '</span>' +
      '</button>';
  }

  function _perfilStatsHtml() {
    return _perfilStatsHtmlDe(_statsLer(), false);
  }
  // Mesma renderização, mas a partir de um objeto de stats já em mãos —
  // usado tanto pro próprio perfil (localStorage) quanto pro perfil
  // público de outro jogador (dados vindos do Firestore em _perfilRenderPublico).
  function _perfilStatsHtmlDe(todos, visitante) {
    todos = (todos && typeof todos === 'object') ? todos : {};
    var chaves = _perfilStatsChavesOrdenadas(todos);
    if (!chaves.length) {
      if (visitante) {
        return '<div class="perfil-stats-vazio">Esse jogador ainda não tem atividade registrada.</div>';
      }
      // Próprio perfil sem partidas: convite pra jogar, com um link
      // discreto que só fecha o perfil e volta ao menu de jogos.
      return '<div class="perfil-stats-vazio">Nenhuma partida ainda.<br>' +
        'Jogue pra encher seu perfil — as horas aparecem aqui. 🦉<br>' +
        '<button type="button" class="perfil-stats-vazio-btn" onclick="perfilFechar()">Ver jogos</button>' +
      '</div>';
    }
    var html = '';
    var maxSeg = Math.max(1, (todos[chaves[0]] && todos[chaves[0]].segundos) || 1);
    chaves.forEach(function (k, i) {
      var s = todos[k];
      var maisJogado = (i === 0); // primeiro da lista = mais tempo jogado
      var pct = Math.max(4, Math.round((s.segundos || 0) * 100 / maxSeg));
      html += '<div class="perfil-stat-row perfil-jogo-row' + (maisJogado ? ' perfil-stat-row-top' : '') + '">' +
                '<span class="perfil-stat-ico" aria-hidden="true">' + _perfilIcoJogo(k) + '</span>' +
                '<span class="perfil-jogo-info">' +
                  '<span class="perfil-stat-nome">' + _rankEsc(_perfilLabelJogo(k)) +
                    (maisJogado ? ' <span class="perfil-stat-top-tag">Mais jogado</span>' : '') + '</span>' +
                  '<span class="perfil-jogo-barra"><i style="width:' + pct + '%"></i></span>' +
                  '<span class="perfil-stat-valor">' + _perfilFormatarTempo(s.segundos) +
                    ' · ' + s.partidas + (s.partidas === 1 ? ' partida' : ' partidas') + '</span>' +
                '</span>' +
                (s.recorde ? '<span class="perfil-jogo-rec"><small>Recorde</small>' + _rankEsc(String(s.recorde)) + '</span>' : '') +
              '</div>';
    });
    return html;
  }

  // Título sob o nome (estilo Steam): o badge equipado vira texto, não
  // só um emoji no canto do avatar. '' quando não há badge equipado.
  function _perfilTituloHtml(eq) {
    var badgeItem = (eq && eq.badge) ? _lojaItemPorId(eq.badge) : null;
    if (!badgeItem) return '';
    var ico = PERFIL_BADGE_ICO[eq.badge] || '★';
    return '<div class="perfil-titulo">' + ico + ' ' + _rankEsc(badgeItem.nome) + '</div>';
  }

  // Grade de resumo estilo Steam (2×2, ou 3 cards quando o chamador
  // não manda o 4º item): número grande + rótulo pequeno. itens é
  // [{ rotulo, valor }, ...] — valor já vem pronto pra exibir (número,
  // texto formatado ou emoji), sem HTML embutido.
  function _perfilGradeHtml(itens) {
    var html = '<div class="perfil-grade">';
    itens.forEach(function (it) {
      // Sem dado ainda (0 partidas, "—") — card mais discreto, não grita zero.
      var vazio = (it.valor === 0 || it.valor === '0' || it.valor === '—');
      html += '<div class="perfil-grade-item' + (vazio ? ' perfil-grade-item-vazio' : '') + (it.cor ? ' pg-' + it.cor : '') + '">' +
                (it.ico ? '<div class="perfil-grade-ico" aria-hidden="true">' + it.ico + '</div>' : '') +
                '<div class="perfil-grade-num">' + _rankEsc(String(it.valor)) + '</div>' +
                '<div class="perfil-grade-label">' + _rankEsc(it.rotulo) + '</div>' +
              '</div>';
    });
    return html + '</div>';
  }

  // Vitrine horizontal de insígnias — não é um grid de slots, é só uma
  // fileira dos badges que a pessoa TEM (badgeIds), com destaque no
  // equipado. '' (nada renderizado) quando a lista está vazia: no
  // próprio perfil sem badge nenhum comprado, ou no de outro jogador
  // sem badge equipado — nunca fingimos conhecer o inventário alheio.
  function _perfilVitrineHtml(badgeIds, badgeEquipadoId) {
    if (!badgeIds || !badgeIds.length) return '';
    var html = '';
    badgeIds.forEach(function (id) {
      var item = _lojaItemPorId(id);
      if (!item) return;
      var ico = PERFIL_BADGE_ICO[id] || '★';
      var equipada = (id === badgeEquipadoId);
      html += '<div class="perfil-vitrine-item' + (equipada ? ' perfil-vitrine-item-equipada' : '') + '" title="' + _rankEsc(item.nome) + '">' +
                '<span class="perfil-vitrine-ico" aria-hidden="true">' + ico + '</span>' +
                '<span class="perfil-vitrine-nome">' + _rankEsc(item.nome) + '</span>' +
              '</div>';
    });
    if (!html) return '';
    return '<div class="perfil-secao">' +
        '<div class="perfil-secao-titulo">Insígnias</div>' +
        '<div class="perfil-vitrine">' + html + '</div>' +
      '</div>';
  }

  // Corpo do perfil (grade de resumo + vitrine de insígnias + lista de
  // jogos) — mesma estrutura pro próprio perfil e pro de outro jogador;
  // só muda o que cada chamador passa (fonte dos badges, 4º item da
  // grade, e o texto de empty state via "visitante").
  function _perfilCorpoHtml(stats, badgeIds, badgeEquipadoId, quartoItem, visitante, historico, conquistasHtml, topoHtml) {
    stats = (stats && typeof stats === 'object') ? stats : {};
    var chaves = _perfilStatsChavesOrdenadas(stats);
    var totalSeg = 0;
    chaves.forEach(function (k) { totalSeg += (stats[k].segundos || 0); });

    var gradeItens = [
      { rotulo: 'Jogos', valor: chaves.length, ico: '🎮', cor: 'azul' },
      { rotulo: 'Tempo', valor: chaves.length ? _perfilFormatarTempo(totalSeg) : '—', ico: '⏱️', cor: 'verde' },
      { rotulo: 'Insígnias', valor: badgeIds.length, ico: '🎖️', cor: 'roxo' }
    ];
    if (quartoItem) gradeItens.push(quartoItem);

    return _perfilGradeHtml(gradeItens) +
      (topoHtml || '') +
      (conquistasHtml || '') +
      // Visitante: a única insígnia conhecida já aparece em "Equipado agora".
      (visitante ? '' : _perfilVitrineHtml(badgeIds, badgeEquipadoId)) +
      _histHtml(historico) +
      '<div class="perfil-secao">' +
        '<div class="perfil-secao-titulo">Jogos</div>' +
        _perfilStatsHtmlDe(stats, visitante) +
      '</div>';
  }

  // Mesmo convite de login do Ranking (rankPedirLogin), só com o texto
  // voltado pro perfil — reusa o mesmo cuidado de sair da tela cheia
  // antes de abrir o modal (senão o modal nasce por trás).
  function _perfilPedirLogin() {
    var estavaFs = (typeof _fsAtivo === 'function' && _fsAtivo());
    if (typeof _sairTelaCheia === 'function') _sairTelaCheia();
    var abrir = function () {
      if (typeof cliAbrirLogin === 'function') cliAbrirLogin('Entre pra mostrar seu nome no ranking e no seu perfil!');
    };
    if (estavaFs) setTimeout(abrir, 220); else abrir();
  }
  window._perfilPedirLogin = _perfilPedirLogin;

  function _perfilRender() {
    var heroEl = document.getElementById('perfil-hero');
    var corpo = document.getElementById('perfil-corpo');
    if (!heroEl || !corpo) return;

    var eq = _equipadoLer();
    var saldo = _moedasLer();
    var logado = (typeof _cliUser !== 'undefined' && !!_cliUser);
    var nome = (typeof cliNomeExibicao === 'function' && cliNomeExibicao()) || (logado ? 'Jogador' : 'Visitante');

    // Reusa o mesmo avatar do Ranking (foto se logado, senão iniciais
    // com cor derivada do uid) — mesma identidade visual em todo hub.
    var avatarHtml = (typeof _rankAvatar === 'function')
      ? _rankAvatar({ uid: logado ? _cliUser.uid : '', nome: nome, photoURL: logado ? _cliUser.photoURL : '' }, 'perfil-avatar')
      : '<span class="perfil-avatar">' + _rankEsc(nome.charAt(0) || '?') + '</span>';

    var badgeIco = eq.badge ? (PERFIL_BADGE_ICO[eq.badge] || '') : '';
    var badgeItem = eq.badge ? _lojaItemPorId(eq.badge) : null;

    // Hero fixo no topo (BG equipado) — irmão do corpo rolável, mesmo
    // esquema do herói do Ranking (não rola junto com o resto).
    heroEl.innerHTML =
      '<div class="perfil-hero" style="' + _perfilBgEstilo(eq.bg) + '">' +
        '<div class="perfil-identidade ' + _perfilCardClasse(eq.card) + '" style="' + _perfilCardEstilo(eq.card) + '">' +
          '<div class="perfil-avatar-wrap">' +
            avatarHtml +
            (badgeIco ? '<span class="perfil-badge" title="' + _rankEsc(badgeItem ? badgeItem.nome : '') + '">' + badgeIco + '</span>' : '') +
          '</div>' +
          '<div class="perfil-identidade-txt">' +
            '<div class="perfil-nome">' + _rankEsc(nome) + '</div>' +
            _perfilTituloHtml(eq) +
            _perfilTitulosHeroHtml(_titulosDestaqueLer(), _titulosEquipadosLer()) +
            _perfilNivelHtml(_statsLer()) +
            '<div class="loja-hero-saldo perfil-saldo">🪙 ' + saldo + '</div>' +
          '</div>' +
        '</div>' +
        _moedasDiarioBtnHtml() +
        // Atalho secundário pra loja (complementa o CTA do rodapé, ver
        // .perfil-ir-loja abaixo) — mesma ação, outro ponto de entrada.
        '<div class="perfil-acoes">' +
          '<button type="button" class="perfil-acao" onclick="lojaAbrir()"><span aria-hidden="true">🎨</span>Cosméticos</button>' +
          '<button type="button" class="perfil-acao" onclick="_titulosAbrirSeletor()"><span aria-hidden="true">🏅</span>Títulos</button>' +
          '<button type="button" class="perfil-acao" onclick="colecaoAbrir()"><span aria-hidden="true">🏆</span>Coleção</button>' +
        '</div>' +
        (!logado ? '<button type="button" class="perfil-login-cta" onclick="_perfilPedirLogin()">Entrar pra salvar suas moedas e aparecer no ranking</button>' : '') +
      '</div>';

    // Corpo rolável: grade de resumo + vitrine de insígnias + lista de
    // jogos + "Ir à Loja" — nada de grid de slots equipados aqui (isso
    // já aparece no hero: BG, moldura do card e título; a skin do Voo
    // só aparece dentro do próprio jogo). Moedas NÃO se repete aqui —
    // já está no hero; o 4º item vira Ofensiva (dado real, já gravado
    // pelo streak diário — nada inventado).
    var badgesInv = LOJA_CATALOGO.filter(function (it) { return it.tipo === 'badge' && _temItem(it.id); })
      .map(function (it) { return it.id; });
    var streak = (typeof _streakLer === 'function') ? _streakLer() : { dias: 0 };
    corpo.innerHTML =
      _perfilCorpoHtml(_statsLer(), badgesInv, eq.badge,
        { rotulo: 'Ofensiva', valor: streak.dias + (streak.dias === 1 ? ' dia' : ' dias'), ico: '🔥', cor: 'laranja' }, false, _histLer(),
        _perfilConquistasHtml(_titulosDesbloqueadosLer(), _titulosDestaqueLer(), true),
        _perfilSyncErroHtml() + _perfilColecaoHtml() + _perfilEquipadosHtml(eq, true)) +
      '<button type="button" class="perfil-ir-loja" onclick="lojaAbrir()">Ir à Loja</button>';
  }

  function perfilAbrir() {
    var tela = document.getElementById('jogo-perfil');
    if (!tela) return;
    // Chamado de fora do hub (ponte/deep link): abre o hub antes.
    if (typeof _gamesHubAberto === 'function' && !_gamesHubAberto()) {
      if (typeof _abrirGamesHub === 'function') _abrirGamesHub();
    }
    if (typeof _pararJogosExternos === 'function') _pararJogosExternos();

    // Esconde o menu e as outras telas; só o perfil fica visível.
    var menu = document.getElementById('games-menu');
    if (menu) menu.style.display = 'none';
    var telas = document.querySelectorAll('.jogo-tela');
    for (var i = 0; i < telas.length; i++) telas[i].style.display = 'none';
    tela.style.display = 'flex';
    tela.classList.add('perfil-open');

    var hubEl = document.getElementById('games-hub');
    if (hubEl) hubEl.classList.add('jogo-ativo');

    _perfilModo = 'eu';
    _perfilUidVisitado = null;
    _perfilRender();

    // Reavalia títulos (ranking por jogo/geral + stats locais) ao abrir
    // o próprio perfil — reusa o cache de tops (ver _titulosAtualizar,
    // Polimento B). Só re-renderiza se algo novo desbloqueou.
    if (typeof _titulosAtualizar === 'function') {
      _titulosAtualizar().then(function (mudou) {
        if (mudou && _perfilModo === 'eu') _perfilRender();
      });
    }

    // Sincroniza o perfil público (Firestore) com o estado local mais
    // recente ao abrir o próprio perfil — debounce leve, ver Camada 3.
    if (typeof _cliUser !== 'undefined' && _cliUser && typeof _perfilPublicoSyncDebounced === 'function') {
      _perfilPublicoSyncDebounced();
    }

    if (history.state && history.state.modal !== 'perfil') history.pushState({ modal: 'perfil' }, '');
    else if (!history.state) history.pushState({ modal: 'perfil' }, '');
  }

  function perfilFechar(viaPopstate) {
    var tela = document.getElementById('jogo-perfil');
    if (tela) tela.classList.remove('perfil-open');
    if (typeof _titulosFecharSeletor === 'function') _titulosFecharSeletor();
    _perfilModo = 'eu';
    _perfilUidVisitado = null;
    // Volta pro menu de jogos (esconde todas as .jogo-tela, incl. esta).
    if (typeof _voltarAoMenu === 'function') _voltarAoMenu();
    if (!viaPopstate && history.state?.modal === 'perfil') { _popstateNosso = true; history.back(); }
  }
  window.perfilAbrir  = perfilAbrir;
  window.perfilFechar = perfilFechar;

  /* ── Perfil público de outro jogador (Camada 3) ─────────────────
     Reusa a mesma tela (#jogo-perfil) em modo somente-leitura: busca
     perfis/{uid} uma vez no Firestore e renderiza com _perfilRenderPublico.
     Nunca lê/escreve localStorage do visitante — é só uma "vitrine". */

  function _perfilRenderCarregando() {
    var heroEl = document.getElementById('perfil-hero');
    var corpo = document.getElementById('perfil-corpo');
    if (!heroEl || !corpo) return;
    heroEl.innerHTML = '<div class="perfil-hero"></div>';
    corpo.innerHTML = '<div class="perfil-carregando"><span class="rank-spin"></span>Carregando perfil…</div>';
  }

  function _perfilRenderVazio() {
    var heroEl = document.getElementById('perfil-hero');
    var corpo = document.getElementById('perfil-corpo');
    if (!heroEl || !corpo) return;
    heroEl.innerHTML = '<div class="perfil-hero"></div>';
    corpo.innerHTML =
      '<div class="perfil-vazio">' +
        '<img src="/webp/owl-search.webp" alt="" class="perfil-vazio-owl" onerror="this.style.display=\'none\'">' +
        '<div class="perfil-vazio-tit">Esse jogador ainda não montou o perfil 🦉</div>' +
      '</div>';
  }

  // Presença (online/ausente) no perfil de outro jogador — opcional e
  // best-effort: window.AngatubaPresenca só existe em app.js, que hub.js
  // nunca importa; se não estiver no escopo global (ou se qualquer coisa
  // der errado), a tag estática "Perfil de jogador" já deixada no HTML
  // continua valendo, sem quebrar nada. É uma leitura pontual (observa
  // uma vez e cancela a inscrição), não um listener vivo — a vitrine de
  // presença não precisa atualizar em tempo real.
  function _perfilAtualizarPresenca(uid) {
    if (!uid) return;
    if (typeof window === 'undefined' || !window.AngatubaPresenca ||
        typeof window.AngatubaPresenca.observar !== 'function') return;
    var uidAlvo = uid; // snapshot — descarta se o visitante já trocou de perfil
    var unsub = null;
    var recebeu = false; // true assim que o callback rodar (síncrono ou não)
    try {
      unsub = window.AngatubaPresenca.observar(uid, function (info) {
        recebeu = true;
        // Se observar() já tinha retornado quando o callback rodou, 'unsub'
        // já existe aqui e cancela na hora. Se o callback rodou de forma
        // SÍNCRONA (antes de observar() retornar), 'unsub' ainda é null
        // neste ponto — o cancelamento acontece logo abaixo, depois que
        // observar() retorna e 'unsub' passa a existir.
        if (typeof unsub === 'function') { try { unsub(); } catch (e) {} }
        if (_perfilModo !== 'outro' || _perfilUidVisitado !== uidAlvo) return;
        var tagEl = document.getElementById('perfil-presenca-tag');
        if (!tagEl || !info) return;
        var texto = 'Perfil de jogador', classe = '';
        // Presença rica: "Jogando Voo da Coruja" / "Na Biblioteca" (rótulo
        // único de app.js); sem a função nova, cai no online/ausente antigo.
        var rot = (typeof window.AngatubaPresenca.rotulo === 'function') ? window.AngatubaPresenca.rotulo(info) : null;
        if (rot) {
          texto = rot.texto;
          classe = ' perfil-presenca-' + ({ online: 'online', jogando: 'jogando', ausente: 'away', offline: 'offline' }[rot.estado] || 'offline');
        }
        else if (info.state === 'online') { texto = 'Online'; classe = ' perfil-presenca-online'; }
        else if (info.state === 'away') { texto = 'Ausente'; classe = ' perfil-presenca-away'; }
        else if (info.state === 'offline') { texto = 'Offline'; classe = ' perfil-presenca-offline'; }
        tagEl.textContent = texto;
        tagEl.className = 'perfil-visitando-tag' + classe;
      });
      // Cobre o caso do callback síncrono: nesse instante 'unsub' já existe
      // e 'recebeu' já é true, então cancela agora (dentro do callback a
      // checagem acima não conseguiu, pois 'unsub' ainda não tinha sido
      // atribuído). Se o callback ainda não rodou (caso assíncrono normal),
      // 'recebeu' é false e nada acontece aqui — o cancelamento fica por
      // conta do próprio callback quando ele rodar.
      if (recebeu && typeof unsub === 'function') { try { unsub(); } catch (e) {} }
    } catch (e) {
      if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[perfil] presença indisponível, mantendo a tag padrão:', e && e.message);
    }
  }

  /* ── Adicionar amigo pelo perfil de outro jogador (via Ranking) ──
     Usa a MESMA API da lista de amigos (window.AngatubaAmigos, em
     app.js): pedir() com o código longo "AON-<uid>" — que ela já
     aceita e resolve sem tocar no banco — então não há regra nem
     backend novo. Estados do botão:
       · sem login          → "Entrar pra adicionar" (abre o login)
       · padrão             → "Adicionar amigo"
       · já são amigos      → "Amigos" (só informativo)
       · pedido enviado     → "Pedido enviado" (desabilitado)
       · ele já me pediu    → "Aceitar pedido" (aceita na hora)
     Amigos/pedidos recebidos são lidos UMA vez (observa e cancela),
     como a presença; pedido enviado só existe na memória desta sessão
     (ele mora no ramo de quem recebe, que não dá pra ler daqui). */
  var _perfilPedidosEnviados = {};

  function _perfilAmigoSlot(uid) {
    if (_perfilModo !== 'outro' || _perfilUidVisitado !== uid) return null;
    return document.getElementById('perfil-amigo-slot');
  }

  function _perfilAmigoBtn(uid, estado) {
    var el = _perfilAmigoSlot(uid);
    if (!el) return;
    var u = _rankEsc(uid);
    var b = {
      deslogado: '<button type="button" class="perfil-amigo-btn" onclick="_perfilPedirLogin()"><i class="fa fa-user-plus" aria-hidden="true"></i> Entrar pra adicionar</button>',
      padrao:    '<button type="button" class="perfil-amigo-btn" onclick="perfilAmigoPedir(\'' + u + '\')"><i class="fa fa-user-plus" aria-hidden="true"></i> Adicionar amigo</button>',
      enviando:  '<button type="button" class="perfil-amigo-btn" disabled><i class="fa fa-user-plus" aria-hidden="true"></i> Enviando…</button>',
      enviado:   '<button type="button" class="perfil-amigo-btn perfil-amigo-feito" disabled><i class="fa fa-paper-plane" aria-hidden="true"></i> Pedido enviado</button>',
      // Já são amigos: o selo + o atalho pro chat 1x1 (Fase 2, cliAbrirChat em app.js).
      amigos:    '<button type="button" class="perfil-amigo-btn perfil-amigo-ok" disabled><i class="fa fa-user-check" aria-hidden="true"></i> Amigos</button>' +
                 (typeof window.cliAbrirChat === 'function'
                   ? '<button type="button" class="perfil-amigo-btn perfil-amigo-msg" onclick="perfilAbrirChat(\'' + u + '\')"><i class="fa fa-comment" aria-hidden="true"></i> Mensagem</button>'
                   : ''),
      aceitar:   '<button type="button" class="perfil-amigo-btn" onclick="perfilAmigoAceitar(\'' + u + '\')"><i class="fa fa-user-check" aria-hidden="true"></i> Aceitar pedido</button>'
    };
    el.innerHTML = b[estado] || '';
  }

  // Lê uma lista de AngatubaAmigos uma única vez e cancela a escuta —
  // mesmo cuidado de _perfilAtualizarPresenca com callback síncrono.
  function _perfilAmigoUmaVez(metodo, cb) {
    var unsub = null, recebeu = false;
    try {
      unsub = window.AngatubaAmigos[metodo](function (lista) {
        if (recebeu) return;
        recebeu = true;
        if (typeof unsub === 'function') { try { unsub(); } catch (e) {} }
        cb(lista || []);
      });
      if (recebeu && typeof unsub === 'function') { try { unsub(); } catch (e) {} }
    } catch (e) {}
  }

  function _perfilAmigoRender(uid) {
    var el = _perfilAmigoSlot(uid);
    if (!el) return;
    var logado = (typeof _cliUser !== 'undefined' && !!_cliUser &&
                  typeof _cliContaReal === 'function' && _cliContaReal(_cliUser));
    if (!uid) return;
    if (!logado) { _perfilAmigoBtn(uid, 'deslogado'); return; }
    if (!window.AngatubaAmigos) return; // sem a API (app.js) não oferece o botão
    if (_perfilPedidosEnviados[uid]) { _perfilAmigoBtn(uid, 'enviado'); return; }
    _perfilAmigoBtn(uid, 'padrao');
    _perfilAmigoUmaVez('observarAmigos', function (amigos) {
      if (amigos.some(function (a) { return a.uid === uid; })) { _perfilAmigoBtn(uid, 'amigos'); return; }
      _perfilAmigoUmaVez('observarPedidos', function (pedidos) {
        if (pedidos.some(function (p) { return p.uid === uid; })) _perfilAmigoBtn(uid, 'aceitar');
      });
    });
  }

  function _perfilAmigoToast(msg, ok) {
    if (typeof showToastSimples === 'function') showToastSimples(msg, ok ? '/webp/owl-thumbsup.webp' : '/webp/owl-idea.webp');
  }

  function perfilAmigoPedir(uid) {
    if (!uid || !window.AngatubaAmigos) return;
    _perfilAmigoBtn(uid, 'enviando');
    window.AngatubaAmigos.pedir('AON-' + uid).then(function () {
      _perfilPedidosEnviados[uid] = true;
      _perfilAmigoBtn(uid, 'enviado');
      _perfilAmigoToast('Pedido enviado! Agora é só a pessoa aceitar.', true);
    }).catch(function (err) {
      var msg = (err && err.message) || 'Não deu pra enviar o pedido.';
      if (/já são amigos/i.test(msg)) { _perfilAmigoBtn(uid, 'amigos'); return; }
      _perfilAmigoBtn(uid, 'padrao');
      _perfilAmigoToast(msg, false);
    });
  }
  function perfilAmigoAceitar(uid) {
    if (!uid || !window.AngatubaAmigos) return;
    _perfilAmigoBtn(uid, 'enviando');
    window.AngatubaAmigos.aceitar(uid).then(function () {
      _perfilAmigoBtn(uid, 'amigos');
      _perfilAmigoToast('Amizade confirmada!', true);
    }).catch(function (err) {
      _perfilAmigoBtn(uid, 'aceitar');
      _perfilAmigoToast((err && err.message) || 'Não deu pra aceitar.', false);
    });
  }
  window.perfilAmigoPedir = perfilAmigoPedir;
  window.perfilAmigoAceitar = perfilAmigoAceitar;

  // Chat 1x1 a partir do perfil do amigo: leva nome e foto do doc
  // público já carregado (a conversa abre com o nome certo de cara).
  var _perfilDadosVisitado = null;
  function perfilAbrirChat(uid) {
    if (!uid || typeof window.cliAbrirChat !== 'function') return;
    var d = (_perfilDadosVisitado && _perfilDadosVisitado.uid === uid) ? _perfilDadosVisitado : {};
    window.cliAbrirChat(uid, d.nome || '', d.photoURL || '');
  }
  window.perfilAbrirChat = perfilAbrirChat;

  // Mesma estrutura visual de _perfilRender(), mas a partir do doc
  // público (Firestore) de OUTRO jogador: sem saldo de moedas, sem
  // botão "Ir à Loja" e sem convite de login (Camada 3 — regra: nunca
  // expor moedas/inventário completo de quem quer que seja).
  function _perfilRenderPublico(dados) {
    var heroEl = document.getElementById('perfil-hero');
    var corpo = document.getElementById('perfil-corpo');
    if (!heroEl || !corpo || !dados) return;

    var eq = (dados.equipado && typeof dados.equipado === 'object') ? dados.equipado : {};
    var nome = (dados.nome && String(dados.nome)) || 'Jogador';
    _perfilDadosVisitado = { uid: dados.uid || _perfilUidVisitado, nome: nome, photoURL: dados.photoURL || '' };

    var avatarHtml = (typeof _rankAvatar === 'function')
      ? _rankAvatar({ uid: dados.uid || '', nome: nome, photoURL: dados.photoURL || '' }, 'perfil-avatar')
      : '<span class="perfil-avatar">' + _rankEsc(nome.charAt(0) || '?') + '</span>';

    var badgeIco = eq.badge ? (PERFIL_BADGE_ICO[eq.badge] || '') : '';
    var badgeItem = eq.badge ? _lojaItemPorId(eq.badge) : null;

    heroEl.innerHTML =
      '<div class="perfil-hero" style="' + _perfilBgEstilo(eq.bg) + '">' +
        '<div class="perfil-identidade ' + _perfilCardClasse(eq.card) + '" style="' + _perfilCardEstilo(eq.card) + '">' +
          '<div class="perfil-avatar-wrap">' +
            avatarHtml +
            (badgeIco ? '<span class="perfil-badge" title="' + _rankEsc(badgeItem ? badgeItem.nome : '') + '">' + badgeIco + '</span>' : '') +
          '</div>' +
          '<div class="perfil-identidade-txt">' +
            '<div class="perfil-nome">' + _rankEsc(nome) + '</div>' +
            _perfilTituloHtml(eq) +
            _perfilTitulosHeroHtml(_titulosPromover([String(dados.tituloDestaque || '')], _titulosConquistasDeString(dados.conquistas))[0] || '',
                                   _titulosPromover(Array.isArray(dados.titulos) ? dados.titulos : [], _titulosConquistasDeString(dados.conquistas))) +
            _perfilNivelHtml((dados.stats && typeof dados.stats === 'object') ? dados.stats : {}) +
            '<div class="perfil-visitando-tag" id="perfil-presenca-tag">Perfil de jogador</div>' +
          '</div>' +
        '</div>' +
        '<div class="perfil-amigo-slot" id="perfil-amigo-slot"></div>' +
      '</div>';

    // Botão de amizade (pedido / aceitar / já são amigos) — ver _perfilAmigoRender.
    _perfilAmigoRender(dados.uid || _perfilUidVisitado);

    // Presença é opcional (só existe em app.js) — tenta upgradar a tag
    // estática acima pra "Online"/"Ausente" sem bloquear o render nem
    // quebrar nada se a API não estiver disponível (ver função abaixo).
    _perfilAtualizarPresenca(dados.uid);

    // Grade + insígnias + lista de jogos — sem saldo, sem "Ir à Loja",
    // sem grid de slots (são dados pessoais; o que é público já aparece
    // no hero acima). Insígnias mostra só o badge EQUIPADO (o doc
    // público não guarda o inventário completo — nunca fingimos saber
    // o que mais essa pessoa comprou). 4º item da grade é o recorde do
    // jogo mais jogado, quando há pelo menos uma partida registrada.
    var stats = (dados.stats && typeof dados.stats === 'object') ? dados.stats : {};
    var badgesEquipados = eq.badge ? [eq.badge] : [];
    var maisJogadoKey = _perfilStatsChavesOrdenadas(stats)[0];
    var quartoItem = maisJogadoKey ? { rotulo: 'Recorde', valor: (stats[maisJogadoKey].recorde || 0), ico: '🏆', cor: 'ouro' } : null;
    var historico = Array.isArray(dados.historico) ? dados.historico : [];
    var conqVisitado = _titulosConquistasDeString(dados.conquistas);
    var conquistasHtml = _perfilConquistasHtml(conqVisitado, _titulosPromover([String(dados.tituloDestaque || '')], conqVisitado)[0] || '', false);
    var col = (dados.colecao && typeof dados.colecao === 'object') ? dados.colecao : null;
    var colHtml = (col && Number(col.total) > 0) ? _perfilColecaoHtml({ tem: Number(col.tem) || 0, total: Number(col.total) }, nome) : '';
    corpo.innerHTML = _perfilCorpoHtml(stats, badgesEquipados, eq.badge, quartoItem, true, historico, conquistasHtml, colHtml + _perfilEquipadosHtml(eq, false));
  }

  // Busca o doc público perfis/{uid} uma única vez (sem listener — a
  // vitrine não precisa atualizar ao vivo). null se não existe, se o
  // Firestore está indisponível (offline) ou se o uid é inválido.
  function _perfilPublicoLer(uid) {
    if (!uid) return Promise.resolve(null);
    // P0-2: espera o SDK (sessão fria via Amigos) — enquanto isso a tela
    // continua em "Carregando perfil…" (_perfilRenderCarregando).
    return _rankDbPronto()
      .then(function (db) { return db.collection('perfis').doc(uid).get(); })
      .then(function (doc) {
        if (!doc || !doc.exists) return null;
        var d = doc.data();
        return (d && typeof d === 'object') ? d : null;
      })
      .catch(function (err) {
        if (typeof DEBUG !== 'undefined' && DEBUG) console.log('[perfil] erro ao ler perfil público:', err && err.message);
        return null;
      });
  }

  // Abre o perfil de um uid: se for o próprio usuário logado, é
  // simplesmente perfilAbrir(); se for outro jogador, abre a mesma tela
  // em modo visitante (leitura única do Firestore, sem tocar em nada
  // local). Chamado a partir do Ranking (pódio + lista).
  function perfilAbrirUid(uid) {
    if (!uid) return;
    var souEu = (typeof _cliUser !== 'undefined' && _cliUser && uid === _cliUser.uid);
    if (souEu) { perfilAbrir(); return; }

    var tela = document.getElementById('jogo-perfil');
    if (!tela) return;
    if (typeof _gamesHubAberto === 'function' && !_gamesHubAberto()) {
      if (typeof _abrirGamesHub === 'function') _abrirGamesHub();
    }
    if (typeof _pararJogosExternos === 'function') _pararJogosExternos();

    var menu = document.getElementById('games-menu');
    if (menu) menu.style.display = 'none';
    var telas = document.querySelectorAll('.jogo-tela');
    for (var i = 0; i < telas.length; i++) telas[i].style.display = 'none';
    tela.style.display = 'flex';
    tela.classList.add('perfil-open');

    var hubEl = document.getElementById('games-hub');
    if (hubEl) hubEl.classList.add('jogo-ativo');

    _perfilModo = 'outro';
    _perfilUidVisitado = uid;
    _perfilRenderCarregando();

    if (history.state && history.state.modal !== 'perfil') history.pushState({ modal: 'perfil' }, '');
    else if (!history.state) history.pushState({ modal: 'perfil' }, '');

    _perfilPublicoLer(uid).then(function (dados) {
      // Descarta se, enquanto carregava, a pessoa já fechou a tela ou
      // abriu outro perfil (evita pisar num render mais novo).
      if (_perfilModo !== 'outro' || _perfilUidVisitado !== uid) return;
      if (!dados) { _perfilRenderVazio(); return; }
      _perfilRenderPublico(dados);
    });
  }
  window.perfilAbrirUid = perfilAbrirUid;

  // Publica (merge) o estado LOCAL do próprio usuário em perfis/{uid} —
  // só o que é público por natureza: nome, foto, cosméticos equipados
  // (não os itens comprados, só os equipados) e stats por jogo. Nunca
  // grava moedas nem inventário completo (ver firestore.rules).
  // Jogos aceitos em stats pelas firestore.rules (statsValido). Chave fora
  // desta lista derrubava a gravação INTEIRA do perfil — agora é filtrada.
  var PERFIL_STATS_PUBLICOS = ['pegacoruja', 'pegacoruja_surv', 'relampago', 'sequencia',
    'voo', 'corrida', 'piano', 'blocos', 'doces', '2048', 'ritmo'];
  var _perfilRemotoStats = null;   // stats que já estavam publicados (lidos 1x por sessão)
  var _perfilHistRuins = {};       // partidas que as regras recusaram (jogo|em) — puladas na sessão
  function _perfilHistSig(h) { return (h && h.jogo) + '|' + (h && h.em); }
  var _perfilPublicando = false;

  // Publica o estado do próprio usuário em perfis/{uid} — só o que é
  // público por natureza: nome, foto, cosméticos EQUIPADOS, stats,
  // títulos, conquistas, coleção (tem/total) e as últimas partidas.
  //   - Espera a 1ª sincronia com a nuvem da sessão (pra este aparelho
  //     já ter o progresso dos outros), mas publica mesmo se ela falhar.
  //   - Os números NUNCA descem: cada jogo fica com o maior valor entre o
  //     local e o que já estava publicado. Era o bug do perfil congelado
  //     num aparelho velho (2 jogos / 5 min por cima de 8 jogos / 2h).
  //   - Recusado pelas regras: regrava o doc do zero (sem merge) e, se
  //     ainda falhar, descobre qual campo é o culpado e mostra no perfil.
  function _perfilPublicoSync(forcar) {
    if (typeof _cliUser === 'undefined' || !_cliUser) return Promise.resolve(false);
    if (!_progressoGarantirDono()) { _perfilSyncStatus('erro', 'progresso deste aparelho é de outra conta'); return Promise.resolve(false); }
    var uid = _cliUser.uid;
    if (_perfilPublicando && !forcar) return Promise.resolve(false);
    _perfilPublicando = true;
    var nuvem = (_nuvemPuxadoUid === uid) ? Promise.resolve(true)
      : _nuvemSincronizar().then(function (ok) { return !!ok; }, function () { return false; });
    return nuvem.then(function () {
      return _rankDbPronto();
    }).then(function (db) {
      if (typeof _cliUser === 'undefined' || !_cliUser || _cliUser.uid !== uid) return false;
      var ref = db.collection('perfis').doc(uid);
      var prep = (_histMescladoUid === uid && _perfilRemotoStats)
        ? Promise.resolve(true)
        : ref.get().then(function (doc) {
            var d = (doc && doc.exists) ? (doc.data() || {}) : {};
            var antes = _histLer().length;
            _histSalvar(_histMesclar(_histLer(), Array.isArray(d.historico) ? d.historico : []));
            _histMescladoUid = uid;
            _perfilRemotoStats = (d.stats && typeof d.stats === 'object') ? d.stats : {};
            var tela = document.getElementById('jogo-perfil');
            if (_histLer().length !== antes && _perfilModo === 'eu' && tela && tela.classList.contains('perfil-open')) _perfilRender();
            return true;
          }).catch(function () { return false; });
      return prep.then(function (comRemoto) {
        if (typeof _cliUser === 'undefined' || !_cliUser || _cliUser.uid !== uid) return false;
        var doc = _perfilPublicoMontar(uid, comRemoto);
        return ref.set(doc, { merge: true }).catch(function (err) {
          if (!err || err.code !== 'permission-denied') throw err;
          // Doc antigo com campo que as regras de hoje não aceitam (o merge
          // carrega ele junto): regrava do zero.
          return ref.set(doc).catch(function (err2) {
            if (!err2 || err2.code !== 'permission-denied') throw err2;
            return _perfilPublicoAcharCulpado(ref, doc);
          });
        }).then(function (culpado) {
          if (culpado) { _perfilSyncStatus('erro', 'regras do Firebase recusam o campo "' + culpado + '" (republique o firestore.rules)'); return false; }
          // Nota da partida recusada só some quando nada mais é pulado.
          if (!Object.keys(_perfilHistRuins).length) _perfilSyncNota('');
          _perfilSyncStatus('ok');
          return true;
        });
      });
    }).catch(function (err) {
      _perfilSyncStatus('erro', (err && (err.code || err.message)) || 'erro');
      console.warn('[perfil] perfil público não atualizou:', err && (err.code || err.message));
      return false;
    }).then(function (r) { _perfilPublicando = false; return r; });
  }

  function _perfilPublicoMontar(uid, comRemoto) {
    var nome = (typeof cliNomeExibicao === 'function' && cliNomeExibicao()) || 'Jogador';
    nome = String(nome).trim().slice(0, 20);
    if (nome.length < 2) nome = 'Jogador';
    var foto = String(_cliUser.photoURL || '');
    if (foto.length >= 300 || !/^https:\/\/(lh3\.googleusercontent\.com|res\.cloudinary\.com)\//.test(foto)) foto = '';

    // Só ids do catálogo (mesma whitelist de equipadoValido).
    var eqLocal = _equipadoLer();
    function _eqOk(slot, id, padrao) {
      var it = id ? _lojaItemPorId(id) : null;
      return (it && it.slot === slot) ? id : padrao;
    }
    var equipado = {
      voo_owl: _eqOk('voo_owl', eqLocal.voo_owl, 'voo_skin_classica'),
      badge:   _eqOk('badge',   eqLocal.badge,   ''),
      bg:      _eqOk('bg',      eqLocal.bg,      'bg_padrao'),
      card:    _eqOk('card',    eqLocal.card,    'card_padrao')
    };

    // Stats: só jogos aceitos, inteiros, e o MAIOR entre local e publicado.
    var local = _statsLer(), remoto = comRemoto ? (_perfilRemotoStats || {}) : {}, stats = {};
    function _int(v, max) { v = Math.round(Number(v) || 0); return Math.max(0, Math.min(max, v)); }
    PERFIL_STATS_PUBLICOS.forEach(function (k) {
      var a = local[k] || {}, b = remoto[k] || {};
      var e = {
        partidas: Math.max(_int(a.partidas, 100000), _int(b.partidas, 100000)),
        segundos: Math.max(_int(a.segundos, 20000000), _int(b.segundos, 20000000)),
        recorde:  Math.max(_int(a.recorde, 1000000), _int(b.recorde, 1000000))
      };
      if (e.partidas > 0) stats[k] = e;
    });

    var titulos = ((typeof _titulosEquipadosLer === 'function') ? _titulosEquipadosLer() : [])
      .filter(function (t) { return typeof t === 'string' && t.length <= 40; }).slice(0, 2);
    var destaque = (typeof _titulosDestaqueLer === 'function') ? String(_titulosDestaqueLer() || '') : '';
    if (!/^[a-z0-9_]{0,40}$/.test(destaque)) destaque = '';
    var conq = (typeof _titulosConquistasString === 'function') ? String(_titulosConquistasString(_titulosDesbloqueadosLer()) || '') : '';
    if (conq.length > 1500 || !/^[a-z0-9_,]*$/.test(conq)) conq = '';

    var doc = {
      uid: uid, nome: nome, photoURL: foto, equipado: equipado, stats: stats,
      titulos: titulos, tituloDestaque: destaque, conquistas: conq,
      atualizadoEm: firebase.firestore.FieldValue.serverTimestamp()
    };
    // Público: só as últimas HIST_PUBLICO partidas.
    if (comRemoto) doc.historico = _histLer().filter(function (h) { return !_perfilHistRuins[_perfilHistSig(h)]; }).slice(0, HIST_PUBLICO);
    var r = _colecaoResumo();
    doc.colecao = { tem: Math.min(r.tem, r.total), total: r.total };
    return doc;
  }

  // Última tentativa: grava só o essencial e vai somando os campos
  // opcionais um a um. Devolve o nome do 1º campo recusado ('' = gravou
  // tudo). O essencial recusado também é reportado.
  function _perfilPublicoAcharCulpado(ref, doc) {
    var base = { uid: doc.uid, nome: doc.nome, photoURL: doc.photoURL, equipado: doc.equipado,
                 stats: doc.stats, atualizadoEm: doc.atualizadoEm };
    var opcionais = ['titulos', 'tituloDestaque', 'conquistas', 'historico', 'colecao'];
    var culpado = '';
    function tentar(d) { return ref.set(d).then(function () { return true; }, function () { return false; }); }
    return tentar(base).then(function (ok) {
      if (!ok) {
        // Essencial recusado: testa cada parte pra dizer qual.
        var partes = ['equipado', 'stats', 'photoURL', 'nome'];
        var p = Promise.resolve('');
        partes.forEach(function (campo) {
          p = p.then(function (achou) {
            if (achou) return achou;
            var d = JSON.parse(JSON.stringify(base)); d.atualizadoEm = base.atualizadoEm;
            if (campo === 'equipado') d.equipado = { voo_owl: 'voo_skin_classica', badge: '', bg: 'bg_padrao', card: 'card_padrao' };
            if (campo === 'stats') d.stats = {};
            if (campo === 'photoURL') d.photoURL = '';
            if (campo === 'nome') d.nome = 'Jogador';
            return tentar(d).then(function (ok2) { return ok2 ? campo : ''; });
          });
        });
        return p.then(function (achou) { return achou || 'perfil (todos)'; });
      }
      var atual = base, p2 = Promise.resolve();
      function com(campo, valor) { var d = {}; Object.keys(atual).forEach(function (k) { d[k] = atual[k]; }); d[campo] = valor; return d; }
      opcionais.forEach(function (campo) {
        if (!(campo in doc)) return;
        p2 = p2.then(function () {
          var d = com(campo, doc[campo]);
          return tentar(d).then(function (ok3) {
            if (ok3) { atual = d; return; }
            if (campo !== 'historico' || !Array.isArray(doc.historico)) { if (!culpado) culpado = campo; return; }
            // Histórico recusado: testa partida por partida, pula as que as
            // regras não aceitam (e guarda a 1ª pra mostrar no perfil) e
            // publica o resto.
            var boas = [], ruim = null, q = Promise.resolve();
            doc.historico.forEach(function (h) {
              q = q.then(function () {
                return tentar(com('historico', [h])).then(function (ok4) {
                  if (ok4) boas.push(h);
                  else { _perfilHistRuins[_perfilHistSig(h)] = true; if (!ruim) ruim = h; }
                });
              });
            });
            return q.then(function () {
              if (ruim) _perfilSyncNota('Uma partida do histórico foi recusada pelas regras: ' + JSON.stringify(ruim));
              // Junta as boas (se a lista inteira ainda falhar, vai encurtando).
              function juntar(n) {
                if (n <= 0) { if (!ruim) culpado = 'historico (lista)'; return Promise.resolve(); }
                var d2 = com('historico', boas.slice(0, n));
                return tentar(d2).then(function (ok5) { if (ok5) atual = d2; else return juntar(n - 1); });
              }
              return juntar(boas.length);
            });
          });
        });
      });
      return p2.then(function () { return culpado; });
    });
  }

  var PERFIL_SYNC_ERRO_KEY = 'angatuba_perfil_sync_erro';
  var PERFIL_SYNC_OK_KEY = 'angatuba_perfil_sync_ok';
  function _perfilSyncStatus(tipo, msg) {
    try {
      var antes = (localStorage.getItem(PERFIL_SYNC_ERRO_KEY) || '') + '|' + (localStorage.getItem(PERFIL_SYNC_OK_KEY) || '');
      if (tipo === 'ok') { localStorage.removeItem(PERFIL_SYNC_ERRO_KEY); localStorage.setItem(PERFIL_SYNC_OK_KEY, String(Date.now())); }
      else localStorage.setItem(PERFIL_SYNC_ERRO_KEY, String(msg || 'erro').slice(0, 120));
      var depois = (localStorage.getItem(PERFIL_SYNC_ERRO_KEY) || '') + '|' + (localStorage.getItem(PERFIL_SYNC_OK_KEY) || '');
      if (antes !== depois && _perfilModo === 'eu') {
        var tela = document.getElementById('jogo-perfil');
        if (tela && tela.style.display !== 'none') _perfilRender();
      }
    } catch (e) {}
  }
  var PERFIL_SYNC_NOTA_KEY = 'angatuba_perfil_sync_nota';
  function _perfilSyncNota(msg) {
    try { if (msg) localStorage.setItem(PERFIL_SYNC_NOTA_KEY, String(msg).slice(0, 300)); else localStorage.removeItem(PERFIL_SYNC_NOTA_KEY); } catch (e) {}
  }
  function _perfilSyncErroSalvar(msg) { if (msg) _perfilSyncStatus('erro', msg); else _perfilSyncStatus('ok'); }
  // Linha de status no próprio perfil: quando o perfil público (o que os
  // amigos veem) foi atualizado, ou por que não foi — e botão pra forçar.
  function _perfilSyncErroHtml() {
    if (typeof _cliUser === 'undefined' || !_cliUser) return '';
    var e = '', ok = 0;
    try { e = localStorage.getItem(PERFIL_SYNC_ERRO_KEY) || ''; ok = Number(localStorage.getItem(PERFIL_SYNC_OK_KEY)) || 0; } catch (x) {}
    var btn = '<button type="button" class="perfil-sync-btn" onclick="_perfilSyncAgora(this)">Atualizar agora</button>';
    if (e) {
      return '<div class="perfil-sync perfil-sync-erro">⚠️ Seu perfil público (o que os amigos veem) não atualizou. Motivo: <b>' +
        _rankEsc(e) + '</b>' + btn + '</div>';
    }
    var quando = ok ? new Date(ok) : null;
    var txt = quando
      ? ('🌐 Perfil público atualizado ' + (Date.now() - ok < 86400000 ? 'às ' : 'em ' + quando.toLocaleDateString('pt-BR') + ' às ') +
         quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }))
      : '🌐 Perfil público ainda não atualizado neste aparelho';
    var nota = '';
    try { nota = localStorage.getItem(PERFIL_SYNC_NOTA_KEY) || ''; } catch (x) {}
    return '<div class="perfil-sync perfil-sync-ok">' + txt + btn +
      (nota ? '<div class="perfil-sync-nota">' + _rankEsc(nota) + '</div>' : '') + '</div>';
  }
  function _perfilSyncAgora(btn) {
    if (btn) { btn.disabled = true; btn.textContent = 'Atualizando…'; }
    _perfilPublicoSync(true).then(function () {
      if (_perfilModo === 'eu') _perfilRender();
    });
  }
  window._perfilSyncAgora = _perfilSyncAgora;

  // Debounce leve (~1.5s): equipar vários itens em sequência, ou
  // registrar várias partidas rápidas, não deve disparar uma gravação
  // por chamada — só a última, depois de a poeira baixar.
  var _perfilColecaoRecusada = false;
  function _perfilPublicoSyncDebounced() {
    if (typeof _cliUser === 'undefined' || !_cliUser) return;
    if (_perfilSyncTimer) clearTimeout(_perfilSyncTimer);
    _perfilSyncTimer = setTimeout(function () {
      _perfilSyncTimer = null;
      _perfilPublicoSync();
    }, 1500);
  }

  /* ══════════════════════════════════════════════════════════════
     TÍTULOS DO PERFIL — conquistas (Polimento B)
     Além do badge cosmético da loja (comprado com moedas), o perfil
     ganha "títulos" de CONQUISTA: ranking por jogo, ranking geral,
     stats locais (partidas/tempo/ofensiva) e "Main" de um jogo.
     100% local: angatuba_titulos_desbloqueados (tudo que já foi
     conquistado, nunca removido — é histórico) e
     angatuba_titulos_equipados (até 2 ids, ordem de exibição).
     NÃO cria coleção nova no Firestore nem muda rankLerGeral/
     _rankGeralPontos — só reusa o que essas funções já devolvem
     pra decidir se o uid logado está numa posição de destaque.
  ══════════════════════════════════════════════════════════════ */
  var TITULOS_KEY_DESBLOQUEADOS = 'angatuba_titulos_desbloqueados';
  var TITULOS_KEY_EQUIPADOS     = 'angatuba_titulos_equipados';
  var TITULOS_MAX_EQUIPADOS = 2;
  // Fase 2: UM título em destaque (o grandão sob o nome, estilo Steam).
  // Independe dos 2 equipados (chips) — pode ou não ser um deles.
  var TITULOS_KEY_DESTAQUE      = 'angatuba_titulo_destaque';
  // Teto do campo `conquistas` em perfis/{uid} (string "id,id,...") —
  // = conquistasValido em firestore.rules.
  var TITULOS_CONQUISTAS_MAX_CHARS = 1500;

  function _titulosDesbloqueadosLer() {
    try {
      var arr = JSON.parse(localStorage.getItem(TITULOS_KEY_DESBLOQUEADOS) || '[]');
      return Array.isArray(arr) ? arr.filter(function (id) { return typeof id === 'string'; }) : [];
    } catch (e) { return []; }
  }
  function _titulosDesbloqueadosSalvar(arr) {
    try { localStorage.setItem(TITULOS_KEY_DESBLOQUEADOS, JSON.stringify(arr)); } catch (e) {}
    _nuvemAgendar();
  }
  function _titulosEquipadosLer() {
    try {
      var arr = JSON.parse(localStorage.getItem(TITULOS_KEY_EQUIPADOS) || '[]');
      if (!Array.isArray(arr)) return [];
      return _titulosPromover(arr.filter(function (id) { return typeof id === 'string'; }), _titulosDesbloqueadosLer())
        .slice(0, TITULOS_MAX_EQUIPADOS);
    } catch (e) { return []; }
  }
  function _titulosEquipadosSalvar(arr) {
    try { localStorage.setItem(TITULOS_KEY_EQUIPADOS, JSON.stringify((arr || []).slice(0, TITULOS_MAX_EQUIPADOS))); } catch (e) {}
  }
  // Destaque: só vale se ainda estiver entre os desbloqueados.
  function _titulosDestaqueLer() {
    var id = '';
    try { id = String(localStorage.getItem(TITULOS_KEY_DESTAQUE) || ''); } catch (e) {}
    var desbloq = _titulosDesbloqueadosLer();
    return (id && desbloq.indexOf(id) !== -1) ? _titulosPromover([id], desbloq)[0] : '';
  }
  function _titulosDestaqueSalvar(id) {
    try {
      if (id) localStorage.setItem(TITULOS_KEY_DESTAQUE, id);
      else localStorage.removeItem(TITULOS_KEY_DESTAQUE);
    } catch (e) {}
  }
  // Toque na estrela do seletor: escolhe (ou tira) o destaque.
  function _titulosDefinirDestaque(id) {
    if (!id || _titulosDesbloqueadosLer().indexOf(id) === -1) return { ok: false };
    var novo = (_titulosDestaqueLer() === id) ? '' : id;
    _titulosDestaqueSalvar(novo);
    return { ok: true, destaque: novo };
  }

  /* Ícone e "raridade" de cada conquista — só apresentação (vitrine e
     destaque). Peso maior = mais difícil = aparece primeiro. */
  function _titulosIcone(id) {
    if (/^rank_geral_top1$/.test(id)) return _medalhaImg('coroa');
    if (/^rank_geral_/.test(id)) return _medalhaImg('trofeu');
    if (/^rank_top1_/.test(id)) return _medalhaImg('ouro');
    if (/^rank_top3_/.test(id)) return _medalhaImg('prata');
    if (/^rank_top10_/.test(id)) return _medalhaImg('bronze');
    if (/^main_/.test(id)) return _medalhaImg('estrela');
    if (/^ofensiva_/.test(id)) return _medalhaImg('fogo');
    if (/^stats_tempo_/.test(id)) return _medalhaImg('raio');
    return _medalhaImg('escudo-coruja');
  }
  var TITULOS_PESO = {
    rank_geral_top1: 100, rank_geral_top3: 90, rank_geral_top10: 80,
    ofensiva_30: 36, stats_partidas_100: 35, stats_tempo_300: 34,
    ofensiva_7: 26, stats_partidas_50: 25, stats_tempo_60: 24,
    ofensiva_3: 16, stats_partidas_10: 15
  };
  function _titulosPeso(id) {
    if (TITULOS_PESO[id]) return TITULOS_PESO[id];
    if (/^rank_top1_/.test(id)) return 70;
    if (/^rank_top3_/.test(id)) return 60;
    if (/^rank_top10_/.test(id)) return 50;
    if (/^main_/.test(id)) return 40;
    return 1;
  }
  /* Família de um título: degraus da MESMA conquista (Top 1/3/10 do
     mesmo jogo, Ofensiva 3/7/30, Veterano 10/50/100...). Quem tem o
     degrau maior não precisa ver os menores — a vitrine, o seletor e o
     campo público mostram só o melhor de cada família. O histórico
     local (angatuba_titulos_desbloqueados) continua guardando todos. */
  function _titulosFamilia(id) {
    var m = /^rank_top(?:1|3|10)_(.+)$/.exec(id);
    if (m) return 'rank_' + m[1];
    if (/^rank_geral_top/.test(id)) return 'rank_geral';
    m = /^(stats_partidas|stats_tempo|ofensiva)_\d+$/.exec(id);
    if (m) return m[1];
    return id;   // main_<jogo> e afins: cada um é único
  }
  // Mantém só o de maior peso de cada família (ordem de entrada preservada).
  function _titulosMelhoresPorFamilia(ids) {
    var melhor = {};
    (ids || []).forEach(function (id) {
      if (typeof id !== 'string') return;
      var f = _titulosFamilia(id);
      if (!melhor[f] || _titulosPeso(id) > _titulosPeso(melhor[f])) melhor[f] = id;
    });
    var vistos = {};
    return (ids || []).filter(function (id) {
      if (typeof id !== 'string' || vistos[id] || melhor[_titulosFamilia(id)] !== id) return false;
      vistos[id] = true;
      return true;
    });
  }
  // Troca cada id escolhido (equipado/destaque) pelo melhor degrau da
  // família que a pessoa já tem — quem equipou "Top 3" e depois fez
  // "Top 1" passa a mostrar o Top 1, sem repetir a mesma família.
  function _titulosPromover(escolhidos, desbloqueados) {
    var melhores = _titulosMelhoresPorFamilia(desbloqueados);
    var porFamilia = {};
    melhores.forEach(function (id) { porFamilia[_titulosFamilia(id)] = id; });
    var out = [];
    (escolhidos || []).forEach(function (id) {
      if (typeof id !== 'string' || !id) return;
      var novo = porFamilia[_titulosFamilia(id)] || id;
      if (out.indexOf(novo) === -1) out.push(novo);
    });
    return out;
  }
  // Ids válidos e conhecidos, só o melhor de cada família, do mais raro
  // pro mais comum.
  function _titulosOrdenarPorRaridade(ids) {
    var vistos = {};
    return _titulosMelhoresPorFamilia(ids).filter(function (id) {
      if (vistos[id] || !/^[a-z0-9_]{1,40}$/.test(id) || !_titulosLabelDe(id)) return false;
      vistos[id] = true;
      return true;
    }).sort(function (a, b) { return _titulosPeso(b) - _titulosPeso(a); });
  }
  // Campo público `conquistas`: "id,id,..." (string única de propósito —
  // as regras validam com UM regex, sem item a item). Se passar do teto,
  // os mais comuns saem primeiro.
  function _titulosConquistasString(ids) {
    var out = '';
    _titulosOrdenarPorRaridade(ids).forEach(function (id) {
      var prox = out ? out + ',' + id : id;
      if (prox.length <= TITULOS_CONQUISTAS_MAX_CHARS) out = prox;
    });
    return out;
  }
  function _titulosConquistasDeString(str) {
    return _titulosOrdenarPorRaridade(String(str || '').split(','));
  }

  // Junta novos ids aos já desbloqueados — nunca remove (conquista é
  // histórica: cair de posição no ranking depois não tira o título).
  // Retorna true se algum id novo entrou (pra saber se vale re-renderizar).
  function _titulosDesbloquear(ids) {
    if (!ids || !ids.length) return false;
    var atuais = _titulosDesbloqueadosLer();
    var mudou = false;
    ids.forEach(function (id) {
      if (id && atuais.indexOf(id) === -1) { atuais.push(id); mudou = true; }
    });
    if (mudou) _titulosDesbloqueadosSalvar(atuais);
    return mudou;
  }

  // Resolve o id de um título pro rótulo curto exibido (estilo Steam).
  // Usado tanto no próprio perfil quanto no de visitante — id que não
  // bate com nenhum padrão conhecido (ou jogo que não existe mais em
  // RANK_INFO) devolve null, e quem chama simplesmente esconde o chip.
  var TITULOS_STATS_LABEL = {
    stats_partidas_10:  'Veterano · 10 partidas',
    stats_partidas_50:  'Veterano · 50 partidas',
    stats_partidas_100: 'Veterano · 100 partidas',
    stats_tempo_60:     'Dedicado · 1h jogada',
    stats_tempo_300:    'Dedicado · 5h jogadas',
    ofensiva_3:         'Ofensiva · 3 dias',
    ofensiva_7:         'Ofensiva · 7 dias',
    ofensiva_30:        'Ofensiva · 30 dias'
  };
  function _titulosLabelDe(id) {
    if (!id || typeof id !== 'string') return null;
    if (id === 'rank_geral_top1')  return 'Top 1 · Angatuba';
    if (id === 'rank_geral_top3')  return 'Top 3 · Angatuba';
    if (id === 'rank_geral_top10') return 'Top 10 · Angatuba';
    if (TITULOS_STATS_LABEL[id]) return TITULOS_STATS_LABEL[id];

    var m = /^rank_top(1|3|10)_(.+)$/.exec(id);
    if (m) {
      var info = RANK_INFO[m[2]];
      if (!info) return null;
      return 'Top ' + m[1] + ' · ' + info.label + (info.sub ? ' · ' + info.sub : '');
    }
    m = /^main_(.+)$/.exec(id);
    if (m) {
      var infoM = RANK_INFO[m[1]];
      if (!infoM) return null;
      return 'Main · ' + infoM.label + (infoM.sub ? ' · ' + infoM.sub : '');
    }
    return null;
  }

  // Avalia os títulos de RANKING (por jogo + geral) a partir das MESMAS
  // listas que o painel de Ranking já usa (_rankTopsTodosJogos/
  // rankLerGeral) — sem leitura extra, sem fórmula nova. Só roda se
  // houver uid logado (sem login não há como saber a posição).
  function _titulosAvaliarRank(listasTops, listaGeral, uid) {
    var novos = [];
    (listasTops || []).forEach(function (entry) {
      var top = entry.top || [];
      var pos = -1;
      for (var i = 0; i < top.length; i++) { if (top[i].uid === uid) { pos = i + 1; break; } }
      if (pos === -1) return;
      if (pos === 1) novos.push('rank_top1_' + entry.jogo);
      if (pos <= 3)  novos.push('rank_top3_' + entry.jogo);
      if (pos <= 10 && top.length >= 10) novos.push('rank_top10_' + entry.jogo);
    });
    if (listaGeral && listaGeral.length) {
      var posG = -1;
      for (var j = 0; j < listaGeral.length; j++) { if (listaGeral[j].uid === uid) { posG = j + 1; break; } }
      if (posG !== -1) {
        if (posG === 1) novos.push('rank_geral_top1');
        if (posG <= 3)  novos.push('rank_geral_top3');
        if (posG <= 10 && listaGeral.length >= 10) novos.push('rank_geral_top10');
      }
    }
    return novos;
  }

  // Avalia os títulos LOCAIS (stats/ofensiva/main) — sem rede, sempre
  // disponível mesmo deslogado.
  function _titulosAvaliarStats() {
    var novos = [];
    var todos = _statsLer();
    var totalPartidas = 0, totalSeg = 0;
    Object.keys(todos).forEach(function (k) {
      totalPartidas += (todos[k].partidas || 0);
      totalSeg += (todos[k].segundos || 0);
    });
    if (totalPartidas >= 10)  novos.push('stats_partidas_10');
    if (totalPartidas >= 50)  novos.push('stats_partidas_50');
    if (totalPartidas >= 100) novos.push('stats_partidas_100');
    if (totalSeg >= 3600)  novos.push('stats_tempo_60');   // 60 min
    if (totalSeg >= 18000) novos.push('stats_tempo_300');  // 300 min

    if (typeof _streakLer === 'function') {
      var dias = _streakLer().dias || 0;
      if (dias >= 3)  novos.push('ofensiva_3');
      if (dias >= 7)  novos.push('ofensiva_7');
      if (dias >= 30) novos.push('ofensiva_30');
    }

    // Main: jogo #1 em tempo jogado, com pelo menos 5 partidas nele.
    var principal = _perfilStatsChavesOrdenadas(todos)[0];
    if (principal && todos[principal] && todos[principal].partidas >= 5) {
      novos.push('main_' + principal);
    }
    return novos;
  }

  // Roda ao abrir o próprio perfil (e, opcionalmente, ao fechar o
  // Ranking): reavalia e faz merge dos títulos desbloqueados. Reusa o
  // cache de 60s de _rankTopsTodosJogos — não dispara leitura extra
  // toda vez que o perfil abre. Retorna Promise<boolean> (se algo novo
  // desbloqueou, pra quem chamou decidir se re-renderiza).
  function _titulosAtualizar() {
    var mudouLocal = _titulosDesbloquear(_titulosAvaliarStats());
    var logado = (typeof _cliUser !== 'undefined' && !!_cliUser);
    if (!logado || typeof _rankTopsTodosJogos !== 'function' || typeof rankLerGeral !== 'function') {
      return Promise.resolve(mudouLocal);
    }
    var uid = _cliUser.uid;
    return Promise.all([_rankTopsTodosJogos(), rankLerGeral(20)]).then(function (res) {
      var mudouRank = _titulosDesbloquear(_titulosAvaliarRank(res[0], res[1], uid));
      return mudouLocal || mudouRank;
    }).catch(function () { return mudouLocal; });
  }

  // Equipa/desequipa (toggle) um título — precisa estar desbloqueado.
  // Trocar um dos 2 slots exige desequipar um antes (evita substituir
  // a escolha da pessoa sem avisar).
  function _titulosEquipar(id) {
    if (_titulosDesbloqueadosLer().indexOf(id) === -1) return { ok: false, motivo: 'nao_desbloqueado' };
    var eq = _titulosEquipadosLer();
    var idx = eq.indexOf(id);
    if (idx !== -1) {
      eq.splice(idx, 1);
    } else {
      if (eq.length >= TITULOS_MAX_EQUIPADOS) return { ok: false, motivo: 'maximo' };
      eq.push(id);
    }
    _titulosEquipadosSalvar(eq);
    return { ok: true, equipados: eq };
  }

  // Linha de chips dos títulos EQUIPADOS, sob o nome — separada do
  // badge cosmético da loja (_perfilTituloHtml). ids desconhecidos (ex.:
  // visitante vendo um título de um jogo que não existe mais) são
  // ignorados silenciosamente; '' (nada) se não sobrar nenhum válido.
  // Fase 2: título em DESTAQUE (faixa dourada sob o nome) + os chips
  // dos equipados, sem repetir o que já está no destaque. Usado no
  // próprio perfil, no perfil público e no painel de conta (app.js).
  function _perfilTitulosHeroHtml(destaque, equipados) {
    var lbl = destaque ? _titulosLabelDe(destaque) : null;
    var html = lbl
      ? '<div class="perfil-destaque" title="Título em destaque">' +
          '<span class="perfil-destaque-ico" aria-hidden="true">' + _titulosIcone(destaque) + '</span>' +
          '<span class="perfil-destaque-txt">' + _rankEsc(lbl) + '</span>' +
        '</div>'
      : '';
    var chips = (equipados || []).filter(function (id) { return !lbl || id !== destaque; });
    return html + _perfilTitulosConquistaHtml(chips);
  }

  // Vitrine "Conquistas" (estilo Steam): todas as desbloqueadas, da mais
  // rara pra mais comum; 6 visíveis + "Ver todas". '' sem nenhuma.
  function _perfilConquistasHtml(ids, destaque, proprio) {
    var lista = _titulosOrdenarPorRaridade(ids);
    if (!lista.length) {
      return proprio
        ? '<div class="perfil-secao"><div class="perfil-secao-titulo">Conquistas</div>' +
            '<div class="perfil-stats-vazio">Nenhuma conquista ainda. Jogue, mantenha a ofensiva e apareça no ranking pra desbloquear! 🦉</div></div>'
        : '';
    }
    var VISIVEIS = 6;
    var html = lista.map(function (id, i) {
      return '<div class="perfil-conq' + (id === destaque ? ' perfil-conq-destaque' : '') + (i >= VISIVEIS ? ' perfil-conq-extra' : '') + '">' +
          '<span class="perfil-conq-ico" aria-hidden="true">' + _titulosIcone(id) + '</span>' +
          '<span class="perfil-conq-txt">' + _rankEsc(_titulosLabelDe(id)) + '</span>' +
          (id === destaque ? '<span class="perfil-conq-tag">Destaque</span>' : '') +
        '</div>';
    }).join('');
    if (lista.length > VISIVEIS) {
      html += '<button type="button" class="perfil-hist-mais perfil-conq-mais" ' +
        'onclick="this.parentNode.classList.add(\'perfil-conq-aberto\'); this.remove();">' +
        'Ver todas (' + lista.length + ')</button>';
    }
    return '<div class="perfil-secao">' +
        '<div class="perfil-secao-titulo">Conquistas · ' + lista.length + '</div>' +
        '<div class="perfil-conq-grade">' + html + '</div>' +
        (proprio ? '<button type="button" class="perfil-conq-escolher" onclick="_titulosAbrirSeletor()"><i class="fa fa-star" aria-hidden="true"></i> Escolher destaque e títulos</button>' : '') +
      '</div>';
  }

  function _perfilTitulosConquistaHtml(ids) {
    if (!ids || !ids.length) return '';
    var html = '';
    ids.forEach(function (id) {
      var label = _titulosLabelDe(id);
      if (!label) return;
      html += '<span class="perfil-titulo-conquista">' + _rankEsc(label) + '</span>';
    });
    if (!html) return '';
    return '<div class="perfil-titulos-conquista">' + html + '</div>';
  }

  /* ── Seletor de títulos (só o próprio perfil) ────────────────────
     Bottom-sheet leve (mesmo padrão visual do filtro de bairro),
     criado sob demanda no primeiro uso — nada disso precisa existir
     no index.html. */
  var TITULOS_SHEET_ID = 'titulos-sheet-overlay';

  function _titulosGarantirSheet() {
    if (document.getElementById(TITULOS_SHEET_ID)) return;
    var overlay = document.createElement('div');
    overlay.id = TITULOS_SHEET_ID;
    overlay.className = 'titulos-sheet-overlay';
    overlay.innerHTML =
      '<div class="titulos-sheet">' +
        '<div class="titulos-sheet-grabber"></div>' +
        '<div class="titulos-sheet-head">' +
          '<div class="titulos-sheet-title"><i class="fa fa-award" aria-hidden="true"></i> Títulos <span class="titulos-sheet-count" id="titulos-sheet-count"></span></div>' +
          '<button type="button" class="titulos-sheet-close" onclick="_titulosFecharSeletor()" aria-label="Fechar"><i class="fa fa-times"></i></button>' +
        '</div>' +
        '<div class="titulos-sheet-lista" id="titulos-sheet-lista"></div>' +
      '</div>';
    overlay.addEventListener('click', function (ev) {
      if (ev.target === overlay) _titulosFecharSeletor();
    });
    document.body.appendChild(overlay);
  }

  function _titulosRenderSheet() {
    var lista = document.getElementById('titulos-sheet-lista');
    var contagem = document.getElementById('titulos-sheet-count');
    if (!lista) return;
    var desbloq = _titulosMelhoresPorFamilia(_titulosDesbloqueadosLer());
    var equipados = _titulosEquipadosLer();
    var destaque = _titulosDestaqueLer();
    if (contagem) contagem.textContent = '(' + equipados.length + '/' + TITULOS_MAX_EQUIPADOS + ')';
    if (!desbloq.length) {
      lista.innerHTML = '<div class="titulos-sheet-vazio">Nenhum título ainda. Jogue e apareça no ranking pra desbloquear! 🦉</div>';
      return;
    }
    // Equipados primeiro (mais fácil desequipar), resto na ordem em que foram conquistados.
    var ordenados = desbloq.slice().sort(function (a, b) {
      var ea = equipados.indexOf(a) !== -1, eb = equipados.indexOf(b) !== -1;
      if (ea && !eb) return -1;
      if (!ea && eb) return 1;
      return 0;
    });
    // Fase 2: cada linha = o título (toque equipa/desequipa, como antes)
    // + a estrela que escolhe o DESTAQUE (um só, faixa grande no perfil).
    lista.innerHTML =
      '<div class="titulos-sheet-dica">Toque pra mostrar até ' + TITULOS_MAX_EQUIPADOS + ' sob o nome · <i class="fa fa-star" aria-hidden="true"></i> = destaque do perfil</div>' +
      ordenados.map(function (id) {
      var label = _titulosLabelDe(id) || id;
      var equipado = equipados.indexOf(id) !== -1;
      var ehDestaque = (id === destaque);
      var idEsc = _rankEsc(id);
      return '<div class="titulos-linha">' +
          '<button type="button" class="titulos-item' + (equipado ? ' titulos-item-equipado' : '') + '" onclick="_titulosToggleUI(\'' + idEsc + '\')">' +
            '<span class="titulos-item-txt">' + _titulosIcone(id) + ' ' + _rankEsc(label) + '</span>' +
            (equipado ? '<span class="titulos-item-check"><i class="fa fa-check"></i></span>' : '') +
          '</button>' +
          '<button type="button" class="titulos-destaque-btn' + (ehDestaque ? ' on' : '') + '" ' +
            'onclick="_titulosDestaqueUI(\'' + idEsc + '\')" aria-pressed="' + (ehDestaque ? 'true' : 'false') + '" ' +
            'aria-label="' + (ehDestaque ? 'Tirar do destaque' : 'Pôr em destaque') + '" title="Destaque do perfil">' +
            '<i class="fa' + (ehDestaque ? ' fa-solid' : ' fa-regular') + ' fa-star"></i></button>' +
        '</div>';
    }).join('');
  }

  function _titulosAbrirSeletor() {
    _titulosGarantirSheet();
    _titulosRenderSheet();
    var overlay = document.getElementById(TITULOS_SHEET_ID);
    if (overlay) requestAnimationFrame(function () { overlay.classList.add('open'); });
  }
  function _titulosFecharSeletor() {
    var overlay = document.getElementById(TITULOS_SHEET_ID);
    if (overlay) overlay.classList.remove('open');
  }
  function _titulosToggleUI(id) {
    var r = _titulosEquipar(id);
    if (!r.ok && window.AngatubaGames && window.AngatubaGames.som) window.AngatubaGames.som.erro();
    _titulosRenderSheet();
    if (typeof _perfilRender === 'function' && _perfilModo === 'eu') _perfilRender();
    if (typeof _perfilPublicoSyncDebounced === 'function') _perfilPublicoSyncDebounced();
  }
  window._titulosAbrirSeletor = _titulosAbrirSeletor;
  window._titulosFecharSeletor = _titulosFecharSeletor;
  window._titulosToggleUI = _titulosToggleUI;
  function _titulosDestaqueUI(id) {
    _titulosDefinirDestaque(id);
    _titulosRenderSheet();
    if (typeof _perfilRender === 'function' && _perfilModo === 'eu') _perfilRender();
    if (typeof _cliContaHeroCosmeticos === 'function') _cliContaHeroCosmeticos();
    if (typeof _perfilPublicoSyncDebounced === 'function') _perfilPublicoSyncDebounced();
  }
  window._titulosDestaqueUI = _titulosDestaqueUI;

  /* ══════════════════════════════════════════════════════════════
     PONTE DE JOGOS — window.AngatubaGames
     Contrato único entre o app principal e os módulos de jogos que
     serão carregados sob demanda (lazy load) a partir de /jogos/.
     Um módulo externo NÃO acessa variáveis internas do app; fala só
     com esta ponte. Assim o app não precisa conhecer os jogos, e os
     jogos só conhecem este objeto — o que permite, no futuro, mover
     tudo pra um subdomínio sem reescrever os jogos.
  ══════════════════════════════════════════════════════════════ */
  window.AngatubaGames = {
    // Versão do contrato (bump se mudar a forma da ponte).
    versao: 1,

    // ── Rank (Firestore) ────────────────────────────────────
    // Submete uma pontuação (silencioso se deslogado; o Firestore
    // aplica recorde/teto). jogoKey deve existir em RANK_COLECOES.
    rankSubmeter: function (jogoKey, score) {
      if (typeof rankSubmeter === 'function') return rankSubmeter(jogoKey, score);
    },
    // Preenche o mini-rank no fim de jogo (top 5 ou convite de login).
    rankFimDeJogo: function (jogoKey, slotId, score) {
      if (typeof rankFimDeJogo === 'function') return rankFimDeJogo(jogoKey, slotId, score);
    },
    // Abre o painel de ranking completo (abas).
    rankAbrirPainel: function (jogoKey) {
      if (typeof rankAbrirPainel === 'function') return rankAbrirPainel(jogoKey);
    },
    // Ranking por mapa (Ritmo da Coruja): ver rankMapaSubmeter/rankMapaPosicao.
    rankMapaSubmeter: function (mapa, score) { return rankMapaSubmeter(mapa, score); },
    rankMapaPosicao: function (mapa, lista) { return rankMapaPosicao(mapa, lista); },

    // ── Sessão do cliente ───────────────────────────────────
    // true se há usuário logado (pra decidir convite de login etc.).
    estaLogado: function () {
      return (typeof _cliUser !== 'undefined' && !!_cliUser);
    },
    // Apelido de exibição atual, ou null quando não há CONTA NOMEADA.
    // Delegado a cliNomeExibicao() (app.js) de propósito: numa sessão
    // só anônima (entrou em sala por código, sem conta) isto precisa
    // devolver null, pra sala não rotular o convidado com um apelido
    // que sobrou de um login anterior no mesmo aparelho.
    apelido: function () {
      if (typeof cliNomeExibicao === 'function') return cliNomeExibicao();
      return null;
    },
    // Abre o modal de login sob demanda, com uma mensagem opcional.
    abrirLogin: function (motivo) {
      if (typeof cliAbrirLogin === 'function') return cliAbrirLogin(motivo);
    },

    // ── Ofensiva (streak diário) ────────────────────────────
    // Registra atividade do dia (qualquer jogo conta). Retorna true
    // se a ofensiva aumentou nesta chamada.
    registrarOfensiva: function () {
      if (typeof _streakRegistrar === 'function') return _streakRegistrar();
      return false;
    },

    // ── Navegação do hub ────────────────────────────────────
    // Volta ao menu de jogos (para timers/loops do jogo atual).
    voltarAoMenu: function () {
      if (typeof _voltarAoMenu === 'function') return _voltarAoMenu();
    },
    // Menu unificado dentro da partida (⏸ → Continuar · Som · Voltar aos
    // jogos). Mesmo objeto de window.AngatubaJogoMenu — ver o bloco
    // "MENU UNIFICADO DENTRO DOS JOGOS" acima.
    menu: window.AngatubaJogoMenu,
    // Caminho base dos assets de jogos (imagens, sons).
    assetsBase: '/Jogos/assets/',

    // ── Som (Web Audio sintetizado) ─────────────────────────
    // Fachada segura: se o módulo de som ainda não carregou (ou
    // o usuário deixou mudo), cada chamada vira no-op. Assim os
    // jogos chamam som.acerto() etc. sem checar existência.
    som: (function () {
      function chamar(m, args) {
        var S = window.AngatubaSom;
        if (S && typeof S[m] === 'function') { try { return S[m].apply(S, args); } catch (e) {} }
      }
      return {
        toque:   function ()   { return chamar('toque', []); },
        acerto:  function ()   { return chamar('acerto', []); },
        combo:   function (n)  { return chamar('combo', [n]); },
        bonus:   function ()   { return chamar('bonus', []); },
        erro:    function ()   { return chamar('erro', []); },
        dano:    function ()   { return chamar('dano', []); },
        nota:    function (i)  { return chamar('nota', [i]); },
        nivelUp: function ()   { return chamar('nivelUp', []); },
        pulo:    function ()   { return chamar('pulo', []); },
        mola:    function ()   { return chamar('mola', []); },
        fim:     function (v)  { return chamar('fim', [v]); },
        // sons gravados (ver som.js): tocar(nome, reserva, vol, rate),
        // voz(nome), loop(nome, vol) → {parar, volume}, precarregar([...])
        tocar:   function (n, r, v, t) { return chamar('tocar', [n, r, v, t]); },
        voz:     function (n, v)   { return chamar('voz', [n, v]); },
        loop:    function (n, v)   { return chamar('loop', [n, v]) || { parar: function () {}, volume: function () {} }; },
        precarregar: function (l)  { return chamar('precarregar', [l]); },
        moeda:   function ()   { return chamar('moeda', []); },
        ativo:   function ()   { var S = window.AngatubaSom; return S ? S.ativo() : false; }
      };
    })(),

    // ── Efeitos visuais (partículas em canvas) ──────────────
    // Mesma fachada segura: no-op se o módulo não carregou.
    efeitos: {
      confete:  function (alvo, qtd, opcoes) { var E = window.AngatubaEfeitos; if (E) { try { E.confete(alvo, qtd, opcoes); } catch (e) {} } },
      estrelas: function (x, y, qtd, opcoes) { var E = window.AngatubaEfeitos; if (E) { try { E.estrelas(x, y, qtd, opcoes); } catch (e) {} } },
      brilho:   function (alvo)      { var E = window.AngatubaEfeitos; if (E) { try { E.brilho(alvo); } catch (e) {} } },
      // Repassa pro efeitos.js de verdade; sem ele (ainda não carregou,
      // ou falhou), resolve com lista vazia — quem chama já trata isso
      // como "sem sprite" e cai no círculo colorido padrão.
      carregarSprites: function (urls) {
        var E = window.AngatubaEfeitos;
        if (E && E.carregarSprites) return E.carregarSprites(urls);
        return Promise.resolve([]);
      },
      // Efeitos leves (Doces, Blocos, Piano): menos animação e partícula.
      // 'angatuba_fx_leve' = '1' (a pessoa ligou), '0' (desligou) ou '2'
      // (ligado sozinho porque o aparelho engasgou — ver medir). Sem valor
      // = completos. "Reduzir movimento" do sistema também conta como leve.
      leves: function () {
        try {
          if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
          var v = localStorage.getItem('angatuba_fx_leve');
          return v === '1' || v === '2';
        } catch (e) { return false; }
      },
      levesAutomatico: function () { try { return localStorage.getItem('angatuba_fx_leve') === '2'; } catch (e) { return false; } },
      definirLeves: function (on) { try { localStorage.setItem('angatuba_fx_leve', on ? '1' : '0'); } catch (e) {} },
      // Mede ~3 s de quadros; abaixo de ~40 fps liga o modo leve sozinho
      // (só se a pessoa nunca escolheu). aoLigar() é chamado se ligou.
      medir: function (aoLigar) {
        var v; try { v = localStorage.getItem('angatuba_fx_leve'); } catch (e) { return; }
        if (v !== null || !window.requestAnimationFrame) return;
        var n = 0, t0 = 0, ult = 0, soma = 0;
        (function q(t) {
          if (document.hidden) { t0 = 0; ult = 0; requestAnimationFrame(q); return; }   // aba oculta não conta
          if (!t0) { t0 = t; ult = t; requestAnimationFrame(q); return; }
          soma += Math.min(100, t - ult); ult = t; n++;
          if (t - t0 < 3000) { requestAnimationFrame(q); return; }
          if (n >= 6 && soma / n > 25) {   // aparelho bem lento dá poucos quadros em 3 s
            try { localStorage.setItem('angatuba_fx_leve', '2'); } catch (e) {}
            if (typeof aoLigar === 'function') { try { aoLigar(); } catch (e) {} }
          }
        })(0);
      }
    },

    // ── Coruja Party ─────────────────────────────────────────
    // Fachada segura sobre window.AngatubaParty (Jogos/party.js), usada
    // pelos jogos da pool em modo "tela" (speedtap/sequencia/piano) pra
    // saber se estão rodando dentro de uma rodada de Party e reportar o
    // resultado pra lá em vez de seguir o fluxo solo normal. Se o Party
    // ainda não carregou (jogo aberto fora de uma Party), ativo() é
    // sempre false e o jogo segue o fluxo solo de sempre.
    party: {
      ativo: function () { var P = window.AngatubaParty; return !!(P && P.ativo()); },
      reportarResultado: function (score) { var P = window.AngatubaParty; if (P) { try { P.reportarResultado(score); } catch (e) {} } }
    },

    // ── Economia — moedas, inventário e loja da Coruja (Camada 1) ──
    // 100% local (localStorage); ver bloco "ECONOMIA" acima.
    moedasSaldo: function () { return _moedasLer(); },
    moedasAdd: function (qtd, motivo) { return _moedasAdd(qtd, motivo); },
    // Resgate diário: { ok:true, saldo } ou { ok:false, msg:'Já resgatou hoje' }.
    moedasResgatarDiario: function () { return _moedasResgatarDiario(); },
    moedasDiarioDisponivel: function () { return _moedasDiarioDisponivel(); },
    inventario: function () { return _invLer(); },
    temItem: function (id) { return _temItem(id); },
    equipado: function (slot) { return _equipadoLer()[slot] || null; },
    // Item do catálogo equipado no slot (já com fallback pro clássico) —
    // os jogos leem paleta/cores/filtroCss/tinta direto daqui.
    skinEquipada: function (slot) {
      var id = _equipadoLer()[slot];
      return (id && _lojaItemPorId(id)) || null;
    },
    comprarItem: function (id) { return _comprarItem(id); },
    // Dá um item do catálogo de graça (prêmio — ex.: ovo dourado da Corujinha).
    // Só ids do catálogo; não equipa. Retorna false se o id não existe.
    ganharItem: function (id) {
      if (!_lojaItemPorId(id)) return false;
      var inv = _invLer();
      if (inv.indexOf(id) === -1) { inv.push(id); _invSalvar(inv); }
      return true;
    },
    equiparItem: function (slot, id) { return _equiparItem(slot, id); },
    statsJogo: function (jogoKey) { return _statsJogo(jogoKey); },
    statsRegistrarPartida: function (jogoKey, dados) { return _statsRegistrarPartida(jogoKey, dados); },
    // Histórico de partidas pros jogos SEM stats (1x1: Ping Pong, Tanques,
    // Hóquei). dados: { resultado: 'vitoria'|'derrota'|'empate', score,
    // segundos?, placar? ('3 x 1') }. Jogos com stats NÃO chamam isto —
    // statsRegistrarPartida já registra no histórico.
    historicoRegistrar: function (jogoKey, dados) { return _histRegistrar(jogoKey, dados); },
    lojaCatalogo: function () { return _lojaCatalogo(); },
    lojaAbrir: function () { return lojaAbrir(); },
    lojaFechar: function () { return lojaFechar(); },
    // Loja de skins dentro do jogo (só itens com item.jogo === jogoId).
    lojaJogoAbrir: function (jogoId) { return lojaJogoAbrir(jogoId); },
    lojaJogoFechar: function () { return lojaJogoFechar(); },
    // Coleção (todas as skins/itens, quantos tem e quantos faltam).
    colecaoAbrir: function (destaqueId) { return colecaoAbrir(destaqueId); },
    colecaoResumo: function () { return _colecaoResumo(); },
    // "Skin · Piano", "Badge do perfil"... e a miniatura do item (HTML).
    itemOnde: function (id) { return _colecaoOnde(_lojaItemPorId(id)); },
    itemPreviewHtml: function (id) { return _colecaoPreviewHtml(_lojaItemPorId(id)); },
    corujinhaAbrir: function () { return corujinhaAbrir(); },
    corujinhaFechar: function () { return corujinhaFechar(); },

    // ── Meu perfil (Camada 2) ────────────────────────────────
    perfilAbrir: function () { return perfilAbrir(); },
    perfilFechar: function () { return perfilFechar(); },

    // ── Perfil público de outro jogador (Camada 3) ───────────
    perfilAbrirUid: function (uid) { return perfilAbrirUid(uid); }
  };

  // Semeia os itens grátis no inventário e garante um "equipado" salvo
  // desde a primeira visita — roda uma vez, aqui, ao carregar o hub.
  // Antes, confere o dono do progresso local (hub carregado depois do
  // login — ver _progressoGarantirDono; o login com o hub já aberto é
  // coberto por app.js, no onAuthStateChanged).
  _progressoGarantirDono();
  _lojaInit();
  // Mostra o saldo no card da loja assim que o hub abre (sem precisar
  // entrar na loja primeiro) — o mesmo elemento é atualizado de novo a
  // cada moedasAdd/comprarItem.
  _lojaAtualizarSaldoUI();