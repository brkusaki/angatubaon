/* ═══════════════════════════════════════════════════════════════
   QUIZ DA CORUJA (v2, dez/2026) — módulo de jogo, lazy-loaded
   Carregado sob demanda pelo hub (_jogoLoader('quiz')). Fala com o app
   SÓ pela ponte window.AngatubaGames. Monta tudo em #quiz-root e expõe
   window.QuizGame = { preparar, parar }.

   O LAÇO DO JOGO
   - SHOW NA PRAÇA: até 12 perguntas. Antes de cada uma a pessoa escolhe
     entre 2 temas, ou para e leva o pote. A cada 4 acertos tem um NINHO:
     dali pra baixo as moedas estão garantidas. Um coração segura o 1º erro.
   - OVOS: quem chega num ninho ganha um ovo (4 = comum, 8 = pintado,
     12 = dourado). O ovo choca com o TEMPO REAL (5 min / 30 min / 2 h) e
     vira uma das 64 corujas do álbum. O ninho tem 4 vagas.
   - CORUJA PARCEIRA: a coruja escolhida no álbum ajuda na partida
     (cada turma tem um dom — ver DOM). Repetida sobe o nível do dom.
   - SINO DA MATRIZ: 1 pergunta por hora cheia (7h às 22h), igual pra todo
     mundo. Passou a hora, perdeu.
   - DESAFIO DO DIA: 5 perguntas iguais pra cidade toda, sequência de dias.
   - LIGA DA SEMANA: você contra 7 corujas da praça (personagens, com
     pontuação calculada pela semana) + aba com as pessoas da cidade.
   - RELÂMPAGO (8 s por pergunta, ranking da cidade) e TREINO por tema.

   PERGUNTAS: /Jogos/assets/quiz/perguntas-v1.txt (uma por linha, formato
   explicado no topo do arquivo). As perguntas NOVAS que entrarem na
   planilha do app também aparecem aqui — ver bancoExtra().

   SAVES (localStorage, vão junto no save da nuvem — hub.js):
     angatuba_quiz_prog  → álbum, XP, totais   (junta pelo maior valor)
     angatuba_quiz_ninho → ovos, sino, dia, liga, parceira, opções
   O hub lê angatuba_quiz_ninho.ovos[].p pra avisar "ovo pronto": se mudar
   esse formato, mude também _quizOvosProntos() em hub.js e o aviso do
   botão Jogos em app.js.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var TELA = 'jogo-quiz';
  var A = '/Jogos/assets/', AQ = A + 'quiz/';
  var BANCO_URL = AQ + 'perguntas-v1.txt';
  var K_PROG = 'angatuba_quiz_prog', K_NINHO = 'angatuba_quiz_ninho';
  var K_VISTAS = 'angatuba_quiz_vistas', K_EXTRA = 'angatuba_quiz_extra';
  var K_REC = 'angatuba_relampago_rec';          // recorde do Relâmpago (o hub usa no ranking)
  var MIN = 60000;

  /* ══════════════════════════════════════════════════════════════
     TABELAS (mexer no equilíbrio do jogo é mexer aqui)
  ══════════════════════════════════════════════════════════════ */
  var CATS = {
    mundo:    { nome: 'Mundo',       cor: '#8b5cf6', ico: A + 'voo/d-balao-coruja.webp',            fundo: A + 'voo/ceu-2-por-do-sol.webp' },
    historia: { nome: 'História',    cor: '#c8692f', ico: A + 'negocios/obj-escritura-v2.webp',     fundo: A + 'blocos/cenario-5.webp' },
    ciencia:  { nome: 'Ciência',     cor: '#3b82f6', ico: A + 'voo/d-foguete-azul.webp',            fundo: A + 'voo/ceu-4-espaco.webp' },
    arte:     { nome: 'Música e arte', cor: '#f2553b', ico: A + 'medalhas/badge-musica.webp',       fundo: A + 'piano/palco-jazz.webp' },
    telinha:  { nome: 'Telinha',     cor: '#e79a00', ico: A + 'corujinha/sim-estrela-v2.webp',      fundo: A + 'piano/sala-concerto.webp' },
    esporte:  { nome: 'Esporte',     cor: '#0f9b96', ico: A + 'medalhas/trofeu.webp',               fundo: A + 'pingpong/cenario-arena.webp' },
    roca:     { nome: 'Roça',        cor: '#6d9a1f', ico: A + 'corujinha/sim-milho-v2.webp',        fundo: '/img/cosmeticos/bg-festa-junina.jpg' },
    angatuba: { nome: 'Angatuba',    cor: '#e05c88', ico: A + 'corujinha/sim-igreja-v2.webp',       fundo: A + 'piano/palco-praca.webp' }
  };
  var ORDEM = ['mundo', 'historia', 'ciencia', 'arte', 'telinha', 'esporte', 'roca', 'angatuba'];

  // Show: quanto cada acerto soma no pote e os ninhos. Garantido: 7 no 1º
  // ninho, 23 no 2º, 60 no fim. Simulado com 40 mil partidas: jogador médio
  // leva ~12 moedas em ~2 min; craque, ~26 em 3 min (o hub limita o dia).
  var DEGRAUS = [1, 1, 2, 3, 3, 3, 4, 6, 6, 8, 10, 13];
  var TOTAL = DEGRAUS.length, PASSO = 4;         // ninho a cada 4 acertos
  var PONTOS = [0, 10, 20, 35];                  // pontos da liga por nível
  var TEMPO = [0, 20, 25, 30];                   // segundos por nível
  var T_RELAMPAGO = 8, MAX_RELAMPAGO = 20;
  var P_OURO = 0.16;                             // carta dourada: dobra o ganho da pergunta

  var VAGAS = 4;
  var OVOS = {
    comum:   { nome: 'Ovo comum',   min: 5,   p: [80, 18, 2, 0],  troco: 5 },
    pintado: { nome: 'Ovo pintado', min: 30,  p: [45, 40, 13, 2], troco: 15 },
    dourado: { nome: 'Ovo dourado', min: 120, p: [0, 50, 35, 15], troco: 40 }
  };
  var VALE = { comum: 1, pintado: 2, dourado: 3 };
  var RAR = {
    c: { nome: 'Comum',    cor: '#8fa3b8', n: 1 },
    r: { nome: 'Rara',     cor: '#3b9cf0', n: 2 },
    e: { nome: 'Épica',    cor: '#b35cf0', n: 3 },
    l: { nome: 'Lendária', cor: '#f5a800', n: 4 }
  };
  var RAR_ORDEM = ['c', 'r', 'e', 'l'];
  var COPIAS = [3, 6];                           // cópias que sobem o nível do dom

  // Dom da parceira por turma. n = nível (1 a 5).
  var AJ = [null, [0, 1], [1, 0], [1, 1], [2, 0], [2, 1]];   // [no começo, no 1º ninho]
  function ajTxt(n, nome) {
    var a = AJ[n], p = [];
    if (a[0]) p.push('+' + a[0] + ' ' + nome + ' no começo');
    if (a[1]) p.push('+1 ' + nome + ' no 1º ninho');
    return p.join(' e ');
  }
  var DOM = {
    mundo:    { v: [0, 2, 3, 4, 6, 8],      txt: function (n) { return '+' + this.v[n] + ' segundos no relógio'; } },
    historia: { aj: 'corta',                txt: function (n) { return ajTxt(n, 'Corta 2'); } },
    ciencia:  { v: [0, 10, 20, 30, 40, 50], txt: function (n) { return 'Ovos chocam ' + this.v[n] + '% mais rápido'; } },
    arte:     { aj: 'pular',                txt: function (n) { return ajTxt(n, 'Pular'); } },
    telinha:  { aj: 'plateia',              txt: function (n) { return ajTxt(n, 'Plateia'); } },
    esporte:  { v: [0, 15, 30, 45, 60, 80], txt: function (n) { return '+' + this.v[n] + '% de pontos na liga'; } },
    roca:     { v: [0, 15, 30, 45, 60, 80], txt: function (n) { return '+' + this.v[n] + '% de moedas no Show'; } },
    angatuba: { v: [0, 3, 5, 7, 9, 12],     txt: function (n) { return 'Mais um coração até a pergunta ' + this.v[n]; } }
  };

  var LIGAS = [
    { nome: 'Bronze',   ico: A + 'medalhas/bronze.webp',         mult: 1,   cor: '#d08a4e' },
    { nome: 'Prata',    ico: A + 'medalhas/prata.webp',          mult: 1.6, cor: '#b9c4d0' },
    { nome: 'Ouro',     ico: A + 'medalhas/ouro.webp',           mult: 2.4, cor: '#f5b921' },
    { nome: 'Diamante', ico: A + 'medalhas/badge-diamante.webp', mult: 3.4, cor: '#58c8f0' },
    { nome: 'Lendária', ico: A + 'medalhas/coroa.webp',          mult: 4.5, cor: '#c77dff' }
  ];
  var LIGA_BASE = [150, 300, 500, 750, 1050, 1400, 1900];
  var LIGA_PREMIO = [{ m: 60, o: 'dourado' }, { m: 40, o: 'pintado' }, { m: 25, o: 'comum' }];

  // Turma completa: moedas + badge que já existe na Loja (a lista de ids
  // aceitos no perfil público mora nas regras do Firestore).
  var TURMA_MOEDAS = 80;
  var TURMA_BADGE = { mundo: 'badge_pena', historia: 'badge_coroa', ciencia: 'badge_diamante', arte: 'badge_musica', telinha: 'badge_raio', esporte: 'badge_fogo', roca: 'badge_sol', angatuba: 'badge_coruja_dourada' };

  // Álbum: id (= arquivo em quiz/corujas), turma, raridade, nome, o que faz, frase.
  var CORUJAS = [
    ['entregador', 'mundo', 'c', 'Binho', 'Entregador', 'Conheço todo atalho, menos o do GPS.'],
    ['motorista', 'mundo', 'c', 'Seu Nonô', 'Motorista', 'Próxima parada: a resposta certa.'],
    ['sushiman', 'mundo', 'c', 'Kenji', 'Sushiman', 'Corto peixe e dúvida no mesmo golpe.'],
    ['italiana', 'mundo', 'c', 'Nonna Pina', 'Cozinheira', 'Mapa bom é o que acaba em macarrão.'],
    ['mochileira', 'mundo', 'r', 'Luma', 'Mochileira', 'Já dormi em 14 rodoviárias. Recomendo 3.'],
    ['pirata', 'mundo', 'r', 'Capitã Bicuda', 'Pirata', 'O X marca o lugar. Só não lembro qual X.'],
    ['cauboi', 'mundo', 'e', 'Zeca Poeira', 'Caubói', 'Meu cavalo tem mais carimbo no passaporte que você.'],
    ['polar', 'mundo', 'l', 'Aurora', 'Coruja do gelo', 'Aqui faz sol seis meses por ano. Nos outros seis eu leio.'],

    ['advogada', 'historia', 'c', 'Dra. Norma', 'Advogada', 'Protesto! Essa eu sabia.'],
    ['corretor', 'historia', 'c', 'Edmar', 'Corretor', 'Casa antiga não tem defeito, tem história.'],
    ['chaveiro', 'historia', 'c', 'Tio Molho', 'Chaveiro', 'Abro porta, portão e caso encerrado.'],
    ['contadora', 'historia', 'c', 'Dirce', 'Contadora', '1822, 1888, 1889... número é comigo.'],
    ['detetive', 'historia', 'r', 'Inspetor Pena', 'Detetive', 'Elementar. A pista estava na pergunta.'],
    ['mosqueteiro', 'historia', 'r', 'Florêncio', 'Mosqueteiro', 'Um por todos, e todos pela dica.'],
    ['baronesa', 'historia', 'e', 'Dona Leopolda', 'Baronesa', 'No meu tempo, quiz era por carta.'],
    ['rei', 'historia', 'l', 'Dom Corujão\u00a0I', 'Imperador', 'Independência ou sorte!'],

    ['farmaceutica', 'ciencia', 'c', 'Bia', 'Farmacêutica', 'Curiosidade: tomar três vezes ao dia.'],
    ['veterinaria', 'ciencia', 'c', 'Dra. Filó', 'Veterinária', 'Paciente que late eu também atendo.'],
    ['medico', 'ciencia', 'c', 'Dr. Plínio', 'Médico', 'Respira fundo e responde.'],
    ['oculista', 'ciencia', 'c', 'Íris', 'Oculista', 'Melhor assim... ou assim?'],
    ['cientista', 'ciencia', 'r', 'Professor Tubaína', 'Cientista', 'Se explodiu, foi experimento.'],
    ['ufologa', 'ciencia', 'r', 'Dona Zuleica', 'Ufóloga', 'Eles existem. E erraram a de geografia.'],
    ['astronauta', 'ciencia', 'e', 'Cosma', 'Astronauta', 'Daqui de cima dá pra ver a Raposo Tavares.'],
    ['galaxia', 'ciencia', 'l', 'Via Láctea', 'Coruja das estrelas', 'Sou feita de estrelas. Você também.'],

    ['pintora', 'arte', 'c', 'Aquarela', 'Pintora', 'Parede branca é quadro esperando.'],
    ['costureira', 'arte', 'c', 'Dona Linha', 'Costureira', 'Rima e bainha eu faço na hora.'],
    ['fotografo', 'arte', 'c', 'Flash', 'Fotógrafo', 'Olha o passarinho! Digo, a coruja.'],
    ['grafico', 'arte', 'c', 'Nando', 'Gráfico', 'Ciano, magenta, amarelo e talento.'],
    ['tatuadora', 'arte', 'r', 'Nanquim', 'Tatuadora', 'Erro meu fica pra sempre. Por isso não erro.'],
    ['leitora', 'arte', 'r', 'Clarinha', 'Leitora', 'Só mais um capítulo. Falei isso às 2h.'],
    ['roqueira', 'arte', 'e', 'Rita Riff', 'Roqueira', 'Aumenta que isso aí é pergunta boa.'],
    ['fantasma', 'arte', 'l', 'Fantasma do Coreto', 'Assombração musical', 'Toco piano na praça quando todo mundo dorme.'],

    ['nerd', 'telinha', 'c', 'Byte', 'Gamer', 'Já zerei. Duas vezes. Sem tutorial.'],
    ['disfarcada', 'telinha', 'c', 'Agente Bigode', 'Espiã', 'Que coruja? Sou um senhor de óculos.'],
    ['festeira', 'telinha', 'c', 'Balão', 'Festeira', 'Cinema bom tem pipoca e balão.'],
    ['tecnica', 'telinha', 'c', 'Wi-Fina', 'Técnica', 'Já tentou desligar e ligar de novo?'],
    ['coringa', 'telinha', 'r', 'Pirueta', 'Palhaça', 'Gira a roda e finge que sabia.'],
    ['bruxa', 'telinha', 'r', 'Morgana', 'Bruxa', 'Vi o final na bola de cristal. É bom.'],
    ['heroina', 'telinha', 'e', 'Rubra', 'Heroína', 'Identidade secreta: todo mundo sabe.'],
    ['supercoruja', 'telinha', 'l', 'Super Coruja', 'Super-heroína', 'Mais rápida que spoiler em grupo de família.'],

    ['personal', 'esporte', 'c', 'Max', 'Personal', 'Só mais uma! Pergunta também conta.'],
    ['ciclista', 'esporte', 'c', 'Pedal', 'Ciclista', 'Subida da Raposo? Aquecimento.'],
    ['nutricionista', 'esporte', 'c', 'Verdinha', 'Nutricionista', 'Cabeça também precisa de fruta.'],
    ['caminhante', 'esporte', 'c', 'Seu Passos', 'Caminhante', 'Dez mil passos até o portão e volta.'],
    ['mesatenista', 'esporte', 'r', 'Ping', 'Mesatenista', 'Respondo de efeito.'],
    ['piloto', 'esporte', 'r', 'Curva', 'Piloto', 'Freio é pra quem não sabe a resposta.'],
    ['campea', 'esporte', 'e', 'Vitória', 'Campeã', 'Treinei a vida toda pra esta pergunta.'],
    ['chama', 'esporte', 'l', 'Chama Olímpica', 'Coruja de fogo', 'Não me apague. Sério.'],

    ['feirante', 'roca', 'c', 'Lurdinha', 'Feirante', 'Olha o tomate! Olha a pergunta!'],
    ['padeira', 'roca', 'c', 'Nena', 'Padeira', 'Acordo às 3h. O pão e eu já sabemos de tudo.'],
    ['jardineira', 'roca', 'c', 'Jacinta', 'Jardineira', 'Converso com as plantas. Elas acertam mais.'],
    ['pizzaiolo', 'roca', 'c', 'Pepe', 'Pizzaiolo', 'Metade certeza, metade calabresa.'],
    ['sitiante', 'roca', 'r', 'Tonico', 'Sitiante', 'Choveu? Planto. Não choveu? Prosa.'],
    ['barista', 'roca', 'r', 'Dona Cida', 'Cafeteira', 'Café passado na hora e fofoca de ontem.'],
    ['caipira', 'roca', 'e', 'Jeca Penoso', 'Caipira', 'Ô trem difícil, sô! Mas eu sei.'],
    ['dourada', 'roca', 'l', 'Espiga de Ouro', 'Coruja da colheita', 'Dizem que apareço na melhor safra.'],

    ['professora', 'angatuba', 'c', 'Profª Marli', 'Professora', 'Estudou? Então não precisa rezar.'],
    ['pedreiro', 'angatuba', 'c', 'Tião', 'Pedreiro', 'Fiz metade da cidade. A outra metade eu reformei.'],
    ['cabeleireira', 'angatuba', 'c', 'Soninha', 'Cabeleireira', 'Sei tudo de todos. E corto a franja.'],
    ['lojista', 'angatuba', 'c', 'Nair', 'Lojista', 'Tá aberto! Olha no AngatubaON.'],
    ['florista', 'angatuba', 'r', 'Rosa', 'Florista', 'Flor pra todo santo dia.'],
    ['eletricista', 'angatuba', 'r', 'Faísca', 'Eletricista', 'Fui eu que pendurei o varal de luzes.'],
    ['formanda', 'angatuba', 'e', 'Júlia', 'Formanda', 'Canudo na mão e sono atrasado.'],
    ['rainha', 'angatuba', 'l', 'Rainha da Praça', 'Dona do banco da praça', 'A praça é minha. Mas pode sentar.']
  ].map(function (c) { return { id: c[0], c: c[1], r: c[2], nome: c[3], tit: c[4], fala: c[5] }; });
  var POR_ID = {};
  CORUJAS.forEach(function (c) { POR_ID[c.id] = c; });

  /* ══════════════════════════════════════════════════════════════
     UTILITÁRIOS
  ══════════════════════════════════════════════════════════════ */
  function G() { return window.AngatubaGames || null; }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function rnd(n) { return Math.floor(Math.random() * n); }
  function um(l) { return l[rnd(l.length)]; }
  function minus(s) { return s.charAt(0).toLowerCase() + s.slice(1); }
  function dd(n) { return (n < 10 ? '0' : '') + n; }
  function mil(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function moedasTxt(n) { return mil(n) + (n === 1 ? ' moeda' : ' moedas'); }
  function leve() { var g = G(); return !!(g && g.efeitos && g.efeitos.leves()); }
  function vibrar(p) { if (navigator.vibrate) { try { navigator.vibrate(p); } catch (e) {} } }
  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  // Sorteio com semente: o mesmo resultado em todo aparelho (sino, desafio, liga).
  function gerador(sem) {
    return function () {
      sem = (sem + 0x6D2B79F5) | 0;
      var t = Math.imul(sem ^ (sem >>> 15), 1 | sem);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function embaralhar(a, r) {
    a = a.slice(); r = r || Math.random;
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  // Datas sempre no horário do aparelho (o dia vira à meia-noite daqui).
  function diaChave(d) { return d.getFullYear() + '-' + dd(d.getMonth() + 1) + '-' + dd(d.getDate()); }
  function diaNum(d) { return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); }
  function semanaChave(d) {                      // semana ISO (vira na segunda)
    var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
    var a = t.getUTCFullYear();
    return a + '-w' + dd(Math.ceil(((t - Date.UTC(a, 0, 1)) / 864e5 + 1) / 7));
  }
  function relogioTxt(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    if (s >= 3600) return Math.floor(s / 3600) + 'h' + dd(Math.floor(s % 3600 / 60));
    return Math.floor(s / 60) + ':' + dd(s % 60);
  }

  // Som: gravado quando existe, sintetizado de reserva (ver Jogos/assets/som.js).
  function som(nome, reserva, vol, rate) { var g = G(); if (g && g.som) g.som.tocar(nome, reserva, vol, rate); }
  function efeito(nome, v) { var g = G(); if (g && g.som && typeof g.som[nome] === 'function') g.som[nome](v); }
  function clique() { som('card-abrir', 'toque', 0.35, 1.25); }

  // Timers do módulo: todos morrem no parar() e ao trocar de tela.
  var _timers = [];
  function depois(ms, fn) {
    var id = setTimeout(function () { var i = _timers.indexOf(id); if (i >= 0) _timers.splice(i, 1); fn(); }, ms);
    _timers.push(id);
    return id;
  }
  function timersLimpar() { _timers.forEach(clearTimeout); _timers = []; }

  /* ══════════════════════════════════════════════════════════════
     SAVES — sempre lê, muda e grava no mesmo passo (mexer), porque o
     save da nuvem pode trocar o localStorage com o jogo aberto.
  ══════════════════════════════════════════════════════════════ */
  var prog = null, ninho = null;
  function jsonLer(k) {
    try { var o = JSON.parse(localStorage.getItem(k) || 'null'); return o && typeof o === 'object' ? o : null; }
    catch (e) { return null; }
  }
  function obj(o) { return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; }
  function num(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function carregar() {
    var p = obj(jsonLer(K_PROG)), n = obj(jsonLer(K_NINHO));
    prog = { v: 1, album: obj(p.album), xp: obj(p.xp), tot: obj(p.tot), sets: obj(p.sets) };
    var s = obj(n.sino), d = obj(n.dia), o = obj(n.op);
    ninho = {
      v: 1,
      ovos: (Array.isArray(n.ovos) ? n.ovos : []).filter(function (x) { return x && OVOS[x.k] && CATS[x.c] && num(x.p) > 0; }).slice(0, VAGAS),
      penas: num(n.penas), azar: num(n.azar),
      par: POR_ID[n.par] && num(prog.album[n.par]) > 0 ? n.par : '',
      nova: POR_ID[n.nova] ? n.nova : '',
      sino: { h: String(s.h || ''), n: num(s.n) },
      dia: { d: String(d.d || ''), r: String(d.r || ''), seq: num(d.seq), ult: String(d.ult || '') },
      liga: n.liga && typeof n.liga === 'object' ? n.liga : null,
      op: { relogio: o.relogio === 0 ? 0 : 1 }
    };
  }
  function gravar() {
    try { localStorage.setItem(K_PROG, JSON.stringify(prog)); localStorage.setItem(K_NINHO, JSON.stringify(ninho)); } catch (e) {}
  }
  function mexer(fn) { carregar(); var r = fn(); gravar(); return r; }
  function somar(campo, n) { prog.tot[campo] = num(prog.tot[campo]) + n; }
  function maior(campo, n) { prog.tot[campo] = Math.max(num(prog.tot[campo]), n); }

  function tenho(id) { return num(prog.album[id]) > 0; }
  function quantas(cat) { return CORUJAS.filter(function (c) { return (!cat || c.c === cat) && tenho(c.id); }).length; }
  function domNivel(id) {
    var c = POR_ID[id], n = num(prog.album[id]);
    if (!c || !n) return 0;
    return RAR[c.r].n + (n >= COPIAS[0] ? 1 : 0) + (n >= COPIAS[1] && c.r !== 'l' ? 1 : 0);
  }
  // Valor do dom da parceira, se ela for da turma pedida (0 se não for).
  function dom(cat) {
    var p = POR_ID[ninho.par];
    return p && p.c === cat ? (DOM[cat].v ? DOM[cat].v[domNivel(p.id)] : domNivel(p.id)) : 0;
  }
  function parImg() { return ninho.par ? AQ + 'corujas/' + ninho.par + '.webp' : '/webp/owl-idea.webp'; }
  function corujaImg(id) { return AQ + 'corujas/' + id + '.webp'; }
  function ovoImg(o) { return AQ + 'ovos/' + (o.k === 'dourado' ? 'dourado' : o.k + '-' + o.c) + '.webp'; }

  function xpNivel(xp) { return Math.floor(Math.sqrt(num(xp) / 50)) + 1; }
  function xpBase(n) { return (n - 1) * (n - 1) * 50; }
  // Soma XP do tema; subiu de nível → moedas (devolve quanto, 0 se não subiu).
  function xpSomar(cat, n) {
    var a = xpNivel(prog.xp[cat]);
    prog.xp[cat] = num(prog.xp[cat]) + n;
    var b = xpNivel(prog.xp[cat]);
    return b > a ? { cat: cat, nivel: b, moedas: Math.min(30, 5 * b) } : null;
  }

  /* ══════════════════════════════════════════════════════════════
     PERGUNTAS
  ══════════════════════════════════════════════════════════════ */
  var BANCO = [], _pBanco = null;
  function perguntaNova(cat, nivel, q, alts, x) {
    var vf = alts.length === 2;
    return { id: hash(q.toLowerCase().replace(/\s+/g, ' ')).toString(36), c: cat, n: nivel, q: q, a: alts, x: x || '', vf: vf };
  }
  function bancoLer(txt) {
    var cat = '', l = [];
    txt.split('\n').forEach(function (linha) {
      linha = linha.trim();
      if (!linha || linha.charAt(0) === '#') return;
      var m = /^\[(\w+)\]$/.exec(linha);
      if (m) { cat = CATS[m[1]] ? m[1] : ''; return; }
      var f = linha.split('|').map(function (s) { return s.trim(); });
      if (!cat || (f.length !== 5 && f.length !== 7)) return;
      l.push(perguntaNova(cat, Math.min(3, Math.max(1, num(f[0]) || 1)), f[1], f.slice(2, -1), f[f.length - 1]));
    });
    return l;
  }
  function bancoCarregar() {
    if (BANCO.length) return Promise.resolve();
    if (_pBanco) return _pBanco;
    _pBanco = fetch(BANCO_URL)
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.text(); })
      .then(function (t) {
        BANCO = bancoLer(t);
        if (BANCO.length < 50) throw new Error('banco vazio');
        bancoExtra();
      })
      .catch(function (e) { _pBanco = null; BANCO = []; throw e; });
    return _pBanco;
  }
  // Perguntas novas da planilha do app (GAS quizCoruja). As que já estavam lá
  // em dez/2026 foram reescritas no arquivo: pula as N primeiras de cada tema
  // e só aproveita o que for acrescentado depois. Guarda ~1 dia no aparelho.
  var PLANILHA = { angatuba: ['angatuba', 30], futebol: ['esporte', 15], musica: ['arte', 15], series_filmes: ['telinha', 15] };
  function bancoExtra() {
    function entrar(dados) {
      Object.keys(PLANILHA).forEach(function (t) {
        (Array.isArray(dados[t]) ? dados[t] : []).forEach(function (p) {
          var i = 'ABC'.indexOf(p && p.correta);
          if (i < 0 || !p.pergunta || !Array.isArray(p.opcoes) || p.opcoes.length !== 3) return;
          var alts = [p.opcoes[i]].concat(p.opcoes.filter(function (o, j) { return j !== i; })).map(String);
          var q = perguntaNova(PLANILHA[t][0], 2, String(p.pergunta), alts, '');
          if (!BANCO.some(function (b) { return b.id === q.id; })) BANCO.push(q);
        });
      });
    }
    var c = obj(jsonLer(K_EXTRA));
    if (c.d) entrar(c.d);
    if (num(c.em) > Date.now() - 22 * 3600e3 || typeof APPS_SCRIPT_URL === 'undefined') return;
    var novo = {};
    Promise.all(Object.keys(PLANILHA).map(function (t) {
      var corpo = new URLSearchParams();
      corpo.append('payload', JSON.stringify({ action: 'quizCoruja', tema: t }));
      return fetch(APPS_SCRIPT_URL, { method: 'POST', body: corpo }).then(function (r) { return r.json(); })
        .then(function (j) { novo[t] = (j && j.status === 'ok' && Array.isArray(j.data) ? j.data : []).slice(PLANILHA[t][1]); });
    })).then(function () {
      try { localStorage.setItem(K_EXTRA, JSON.stringify({ em: Date.now(), d: novo })); } catch (e) {}
      entrar(novo);
    }).catch(function () {});
  }

  // Ids já vistos, do mais antigo pro mais novo (só neste aparelho).
  function vistasLer() { var v = jsonLer(K_VISTAS); return Array.isArray(v) ? v : []; }
  function vistaMarcar(id) {
    var v = vistasLer().filter(function (x) { return x !== id; });
    v.push(id);
    try { localStorage.setItem(K_VISTAS, JSON.stringify(v.slice(-460))); } catch (e) {}
  }
  // Pergunta nova primeiro; se já viu todas, uma das mais antigas.
  function pegar(cat, nivel, usadas, filtro) {
    var ordem = [nivel, nivel === 1 ? 2 : nivel - 1, nivel === 3 ? 1 : 3], l = [];
    for (var k = 0; k < 3 && !l.length; k++) {
      l = BANCO.filter(function (q) { return (!cat || q.c === cat) && q.n === ordem[k] && !usadas[q.id] && (!filtro || filtro(q)); });
    }
    if (!l.length) return null;
    var pos = {};
    vistasLer().forEach(function (id, i) { pos[id] = i + 1; });
    var novas = l.filter(function (q) { return !pos[q.id]; });
    if (novas.length) return um(novas);
    l.sort(function (a, b) { return pos[a.id] - pos[b.id]; });
    return l[rnd(Math.max(1, Math.ceil(l.length / 3)))];
  }
  // Ordem das alternativas na tela: sorteada, menos quando são números do
  // mesmo tipo, que ficam em ordem crescente (mais fácil de ler).
  function alternativas(q) {
    if (q.vf) return ['Verdade', 'Mentira'];
    var n = q.a.map(function (a) { return /^([\d.]+)(.*)$/.exec(a); });
    if (n.every(function (m) { return m && m[2] === n[0][2]; })) {
      return q.a.slice().sort(function (a, b) { return parseInt(a.replace(/\./g, ''), 10) - parseInt(b.replace(/\./g, ''), 10); });
    }
    return embaralhar(q.a);
  }
  // A mesma pra cidade inteira: lista fixa, embaralhada com semente fixa.
  function daCidade(filtro, semente, i) {
    var l = embaralhar(BANCO.filter(filtro), gerador(semente));
    return l.length ? l[((i % l.length) + l.length) % l.length] : null;
  }

  /* ══════════════════════════════════════════════════════════════
     OVOS E ÁLBUM
  ══════════════════════════════════════════════════════════════ */
  // Põe um ovo no ninho (dentro de mexer). Ninho cheio: o ovo novo só entra
  // se valer mais que o pior do ninho; o que sobra vira moedas.
  function ovoPor(k, cat) {
    var agora = Date.now(), seg = OVOS[k].min * 60;
    // os dois primeiros ovos da vida chocam rápido, pra pessoa ver o que sai
    if (num(prog.tot.ovos) + ninho.ovos.length < 2) seg = 60;
    seg = Math.round(seg * (1 - dom('ciencia') / 100));
    var novo = { k: k, c: cat, n: agora, p: agora + seg * 1000 };
    if (ninho.ovos.length < VAGAS) { ninho.ovos.push(novo); return { ovo: novo }; }
    var pior = -1;
    ninho.ovos.forEach(function (o, i) {
      if (VALE[o.k] < VALE[k] && (pior < 0 || VALE[o.k] < VALE[ninho.ovos[pior].k] || (o.k === ninho.ovos[pior].k && o.p > ninho.ovos[pior].p))) pior = i;
    });
    if (pior < 0) return { cheio: true, moedas: OVOS[k].troco };
    var sai = ninho.ovos[pior];
    ninho.ovos[pior] = novo;
    return { ovo: novo, saiu: sai, moedas: OVOS[sai.k].troco };
  }
  function ovosProntos() { var t = Date.now(); return ninho.ovos.filter(function (o) { return o.p <= t; }).length; }
  // Choca o ovo i: sorteia e JÁ grava (a animação é só visual).
  function ovoChocar(i) {
    return mexer(function () {
      var o = ninho.ovos[i];
      if (!o || o.p > Date.now()) return null;
      var p = OVOS[o.k].p, x = Math.random() * 100, r = 0;
      while (r < 3 && x >= p[r]) { x -= p[r]; r++; }
      var turma = CORUJAS.filter(function (c) { return c.c === o.c; });
      var l = turma.filter(function (c) { return c.r === RAR_ORDEM[r]; });
      var faltam = l.filter(function (c) { return !tenho(c.id); });
      var sai = faltam.length && Math.random() < 0.6 ? um(faltam) : um(l);
      // 4 repetidas seguidas: a próxima é nova, se ainda faltar alguma desse tipo na turma
      if (tenho(sai.id) && ninho.azar >= 3) {
        var ok = turma.filter(function (c) { return !tenho(c.id) && p[RAR_ORDEM.indexOf(c.r)] > 0; });
        if (ok.length) sai = um(ok);
      }
      var antes = num(prog.album[sai.id]), nivel = domNivel(sai.id), cat = quantas(o.c);
      prog.album[sai.id] = antes + 1;
      ninho.ovos.splice(i, 1);
      ninho.azar = antes ? ninho.azar + 1 : 0;
      ninho.nova = sai.id;
      somar('ovos', 1);
      var res = { ovo: o, c: sai, nova: !antes, copias: antes + 1, subiu: antes && domNivel(sai.id) > nivel, sobra: 0, turma: null };
      if (antes + 1 > COPIAS[1]) res.sobra = 2 * RAR[sai.r].n;       // dom no máximo: a repetida vira moedas
      if (!ninho.par) { ninho.par = sai.id; res.parceira = true; }
      if (!antes && cat === 7 && !prog.sets[o.c]) { prog.sets[o.c] = 1; res.turma = o.c; }
      return res;
    });
  }
  function ovoCusto(o) { return Math.max(2, Math.ceil((o.p - Date.now()) / MIN / 2)); }

  /* ══════════════════════════════════════════════════════════════
     LIGA DA SEMANA
     As 7 rivais são corujas do álbum: total da semana sorteado com a
     semente da semana e distribuído pelas horas em que "estão acordadas"
     (8h às 23h). Sem servidor: todo aparelho calcula a mesma coisa.
  ══════════════════════════════════════════════════════════════ */
  function ligaAndamento(d) {                    // 0 a 1: quanto da semana já passou
    var dia = (d.getDay() + 6) % 7, h = d.getHours() + d.getMinutes() / 60;
    return (dia * 15 + Math.min(15, Math.max(0, h - 8))) / 105;
  }
  function ligaTabela(sem, n, meus, frac) {
    var r = gerador(hash(sem + '|' + n)), quem = embaralhar(CORUJAS, r).slice(0, 7);
    var l = quem.map(function (c, i) {
      var total = LIGA_BASE[i] * LIGAS[n].mult * (0.9 + r() * 0.2), jeito = 0.7 + r() * 0.8;
      return { id: c.id, nome: c.nome, pts: Math.round(total * Math.pow(frac, jeito) / 5) * 5 };
    });
    var g = G();
    l.push({ eu: true, nome: (g && g.apelido()) || 'Você', pts: meus });
    l.sort(function (a, b) { return b.pts - a.pts || (a.eu ? -1 : b.eu ? 1 : 0); });
    l.forEach(function (x, i) { x.pos = i + 1; });
    return l;
  }
  function ligaAgora() { return ligaTabela(ninho.liga.s, ninho.liga.n, ninho.liga.pts, ligaAndamento(new Date())); }
  function ligaMinhaPos() { return ligaAgora().filter(function (x) { return x.eu; })[0].pos; }
  // Virou a semana? Fecha a antiga (sobe, desce, prêmio) e abre a nova.
  function ligaVirar() {
    var sem = semanaChave(new Date()), l = ninho.liga;
    if (!l || !l.s) { ninho.liga = { s: sem, n: 0, pts: 0 }; return; }
    l.n = Math.min(LIGAS.length - 1, Math.max(0, num(l.n))); l.pts = num(l.pts);
    if (l.s === sem) return;
    var pos = ligaTabela(l.s, l.n, l.pts, 1).filter(function (x) { return x.eu; })[0].pos;
    var n = l.n, pr = l.pts > 0 ? LIGA_PREMIO[pos - 1] : null;
    if (l.pts > 0 && pos <= 3) n = Math.min(LIGAS.length - 1, n + 1);
    else if (pos >= 7) n = Math.max(0, n - 1);
    var res = { n: l.n, nova: n, pos: pos, pts: l.pts, moedas: 0 };
    if (pr) {
      res.moedas = pr.m;
      var o = ovoPor(pr.o, um(ORDEM));
      res.ovo = pr.o; if (o.moedas) res.moedas += o.moedas; if (o.cheio) res.ovo = '';
    }
    ninho.liga = { s: sem, n: n, pts: 0, res: res };
  }
  function ligaSomar(pts) {
    var antes = ligaMinhaPos();
    ninho.liga.pts += pts;
    maior('liga', ninho.liga.n + 1);
    return { pts: pts, antes: antes, pos: ligaMinhaPos() };
  }
  // Ranking real da semana: usa o ranking por mapa do Ritmo da Coruja, que
  // já tem regra publicada no Firestore (ranking_ritmo/{id}/scores/{uid}).
  // O id precisa do formato do Ritmo, por isso o final "_normal_4k".
  function ligaMapa() { return 'quiz-' + ninho.liga.s + '_normal_4k'; }
  function ligaEnviar() {
    var g = G();
    if (g && g.rankMapaSubmeter && ninho.liga.pts > 0) { try { g.rankMapaSubmeter(ligaMapa(), ninho.liga.pts); } catch (e) {} }
  }

  /* ══════════════════════════════════════════════════════════════
     SINO E DESAFIO DO DIA
  ══════════════════════════════════════════════════════════════ */
  var SINO_INI = 7, SINO_FIM = 22;
  function horaChave(d) { return diaChave(d) + 'T' + dd(d.getHours()); }
  // { aberto: dá pra responder agora · prox: ms até a próxima badalada }
  function sinoEstado() {
    var d = new Date(), h = d.getHours(), toca = h >= SINO_INI && h <= SINO_FIM;
    var p = new Date(d); p.setMinutes(0, 0, 0); p.setHours(h + 1);
    if (h + 1 > SINO_FIM || h + 1 < SINO_INI) { if (h >= SINO_INI) p.setDate(d.getDate() + 1); p.setHours(SINO_INI); }
    return { aberto: toca && ninho.sino.h !== horaChave(d), prox: p - d, quando: p.getHours() };
  }
  function sinoPergunta(d) {
    return daCidade(function (q) { return q.n < 3 && !q.vf; }, 1908, diaNum(d) * (SINO_FIM - SINO_INI + 1) + d.getHours() - SINO_INI);
  }
  function diaPerguntas(d) {
    var n = diaNum(d), l = [];
    l.push(daCidade(function (q) { return q.n === 1 && q.c !== 'angatuba'; }, 11, n));
    l.push(daCidade(function (q) { return q.n === 2 && q.c !== 'angatuba'; }, 22, n * 2));
    l.push(daCidade(function (q) { return q.c === 'angatuba'; }, 1872, n));
    l.push(daCidade(function (q) { return q.n === 2 && q.c !== 'angatuba'; }, 22, n * 2 + 1));
    l.push(daCidade(function (q) { return q.n === 3 && q.c !== 'angatuba'; }, 33, n));
    return l;
  }
  function diaHoje() {                           // zera o dia; a sequência quebra se pulou um dia
    var h = new Date(), k = diaChave(h), d = ninho.dia;
    if (d.d !== k) { d.d = k; d.r = ''; }
    var o = new Date(h); o.setDate(h.getDate() - 1);
    if (d.ult && d.ult !== k && d.ult !== diaChave(o)) d.seq = 0;
    return d;
  }

  /* ══════════════════════════════════════════════════════════════
     TELAS
     #qz-tela = a tela atual · #qz-capa = o que abre por cima (chocar,
     ficha da coruja, ajuda). Todo toque passa por data-a / data-v (ACOES).
  ══════════════════════════════════════════════════════════════ */
  var raiz = null, elTela = null, elCapa = null, elAviso = null;
  var cena = '', aberto = false, pausado = false;
  var S = null;                                  // a partida em andamento

  function bt(a, v, cls, html, extra) {
    return '<button type="button" class="' + cls + '" data-a="' + a + '"' + (v != null ? ' data-v="' + esc(v) + '"' : '') + (extra || '') + '>' + html + '</button>';
  }
  function img(src, cls, alt) { return '<img src="' + src + '" class="' + (cls || '') + '" alt="' + esc(alt || '') + '" draggable="false">'; }
  var MOEDA = A + 'corujinha/sim-moeda-v2.webp';
  function moedaHtml(n) { return '<span class="qz-din">' + img(MOEDA) + '<b>' + mil(n) + '</b></span>'; }

  function trocar(nome, html) {
    cena = nome;
    raiz.setAttribute('data-cena', nome);
    elTela.innerHTML = html;
    elTela.scrollTop = 0;
    PAD.foco = null;
  }
  function capa(nome, html) {
    elCapa.innerHTML = '<div class="qz-capa-cx qz-cp-' + nome + '">' + html + '</div>';
    elCapa.setAttribute('data-capa', nome);
    elCapa.classList.add('on');
    PAD.foco = null;
  }
  function capaFechar() { elCapa.classList.remove('on'); elCapa.removeAttribute('data-capa'); elCapa.innerHTML = ''; PAD.foco = null; }
  var _tAviso = 0;
  function aviso(msg) {
    elAviso.textContent = msg;
    elAviso.classList.add('on');
    clearTimeout(_tAviso);
    _tAviso = setTimeout(function () { if (elAviso) elAviso.classList.remove('on'); }, 2600);
  }
  function M() { var g = G(); return (g && g.menu) || window.AngatubaJogoMenu || null; }
  function partida(on) { var m = M(); if (m) m.partida(TELA, on); pausado = false; raiz.classList.remove('qz-pausado'); }
  function contar(el, ate, ms) {                 // número subindo até o valor
    if (!el) return;
    if (leve() || ate < 2) { el.textContent = mil(ate); return; }
    var t0 = 0;
    requestAnimationFrame(function f(t) {
      if (!t0) t0 = t;
      var p = Math.min(1, (t - t0) / ms);
      el.textContent = mil(ate * (1 - Math.pow(1 - p, 3)));
      if (p < 1 && el.isConnected) requestAnimationFrame(f);
    });
  }
  function festa(alvo, n) { var g = G(); if (g && g.efeitos && !leve()) g.efeitos.confete(alvo || raiz, n); }
  function estrelas(el, n) {
    var g = G(); if (!el || !g || !g.efeitos || leve()) return;
    var r = el.getBoundingClientRect();
    g.efeitos.estrelas(r.left + r.width / 2, r.top + r.height / 2, n || 14);
  }
  function topo(tit, extra) {
    return '<header class="qz-topo">' + bt('praca', null, 'qz-redondo', '<i class="fa fa-chevron-left"></i>', ' aria-label="Voltar para a praça"') +
      '<h2>' + tit + '</h2>' + (extra || '<span class="qz-redondo qz-nada"></span>') + '</header>';
  }

  /* ── A PRAÇA (início) ─────────────────────────────────────── */
  // [x%, y% dos pés, escala] sobre o calçamento da foto, do lugar mais nobre ao mais discreto
  var LUGARES = [[38, 95.5, 1.1], [56, 93.5, 1.06], [71, 89, 0.98], [24, 88, 1], [47, 82.5, 0.86], [80, 78.5, 0.82], [17, 75.5, 0.8], [63, 81.5, 0.84]];
  var SINO_SVG = '<svg viewBox="0 0 48 52" aria-hidden="true"><path d="M24 3a4 4 0 0 1 4 4v1.6c7 1.7 11 7.800 11 15.400v9l4 6v3H5v-3l4-6v-9c0-7.600 4-13.700 11-15.400V7a4 4 0 0 1 4-4z" fill="#ffc93d" stroke="#7a4a00" stroke-width="2.500" stroke-linejoin="round"/><path d="M14 34v-10c0-5 2-8.500 5.500-10" fill="none" stroke="#fff3c4" stroke-width="3" stroke-linecap="round"/><circle cx="24" cy="45.500" r="4.500" fill="#e09a12" stroke="#7a4a00" stroke-width="2.500"/></svg>';

  function periodo() { var h = new Date().getHours(); return h >= 19 || h < 6 ? 'noite' : h >= 16 ? 'tarde' : 'dia'; }
  function moradores() {
    var l = CORUJAS.filter(function (c) { return tenho(c.id); }).map(function (c) { return c.id; });
    var r = gerador(hash(horaChave(new Date())));         // a turma da praça muda a cada hora
    l = embaralhar(l, r);
    [ninho.nova, ninho.par].forEach(function (id) { if (id && tenho(id)) { l = l.filter(function (x) { return x !== id; }); l.unshift(id); } });
    return l.slice(0, LUGARES.length);
  }
  function moraHtml(id, i, chega) {
    var L = LUGARES[i];
    return bt('mora', id, 'qz-mora' + (id === ninho.par ? ' par' : '') + (chega ? ' chega' : ''), '<i></i>' + img(corujaImg(id), '', POR_ID[id].nome),
      ' style="left:' + L[0] + '%;top:' + L[1] + '%;--e:' + L[2] + ';--d:-' + (i * 0.63 % 3).toFixed(2) + 's;z-index:' + Math.round(L[1]) + '"');
  }
  function sinoHtml() {
    var s = sinoEstado();
    return bt('sino', null, 'qz-sino' + (s.aberto ? ' toca' : ''), SINO_SVG + '<span>' + (s.aberto ? 'Sino!' : s.quando + 'h') + '</span>',
      ' aria-label="Sino da Matriz' + (s.aberto ? ': tem pergunta agora' : ', toca de novo às ' + s.quando + ' horas') + '"');
  }
  function ninhoHtml() {
    var t = Date.now(), h = '';
    for (var i = 0; i < VAGAS; i++) {
      var o = ninho.ovos[i];
      if (!o) { h += bt('vaga', null, 'qz-vaga vazia', img(AQ + 'ovos/ninho.webp') + '<span>vazio</span>', ' aria-label="Vaga vazia no ninho"'); continue; }
      var f = o.p - t;
      h += bt('ovo', i, 'qz-vaga' + (f <= 0 ? ' pronto' : ''), img(ovoImg(o)) + '<span data-p="' + o.p + '">' + (f <= 0 ? 'Chocar!' : relogioTxt(f)) + '</span>',
        ' aria-label="' + OVOS[o.k].nome + ' de ' + CATS[o.c].nome + '"');
    }
    return h;
  }
  function dicaHtml() {
    if (!num(prog.tot.ovos) && ovosProntos()) return '<div class="qz-dica no-ninho">Tem um ovo pronto. Toca nele!</div>';
    if (!num(prog.tot.partidas)) return '<div class="qz-dica no-jogar">Jogue o Show e ganhe outro ovo</div>';
    return '';
  }
  function modo(a, ico, tit, sub, cls) { return bt(a, null, 'qz-modo ' + (cls || ''), img(ico) + '<b>' + tit + '</b><small>' + sub + '</small>'); }

  function praca() {
    timersLimpar(); capaFechar(); S = null; partida(false);
    mexer(function () { ligaVirar(); diaHoje(); });
    var g = G(), d = ninho.dia, pos = ligaMinhaPos(), rec = num(localStorage.getItem(K_REC));
    var feitas = d.r.length, acertos = d.r.replace(/0/g, '').length;
    var cheio = ninho.ovos.length >= VAGAS && !ovosProntos();
    raiz.setAttribute('data-hora', periodo());
    trocar('praca',
      '<div class="qz-cena">' +
        '<div class="qz-quadro"><div class="qz-chao">' + img(A + 'negocios/centro-angatuba.webp', 'qz-foto') + '<i class="qz-luz"></i>' +
          '<div class="qz-postes"><i></i><i></i><i></i><i></i><i></i></div></div>' +
          sinoHtml() + moradores().map(function (id, i) { return moraHtml(id, i, id === _chegou); }).join('') +
          '<div class="qz-balao" id="qz-balao"></div>' +
        '</div>' +
        '<header class="qz-topo qz-topo-praca">' +
          bt('sair', null, 'qz-redondo', '<i class="fa fa-chevron-left"></i>', ' aria-label="Voltar aos jogos"') +
          '<h1><span>Quiz</span> da Coruja</h1>' +
          '<span class="qz-topo-dir">' + moedaHtml(g ? g.moedasSaldo() : 0) + bt('ajuda', null, 'qz-redondo', '<i class="fa fa-question"></i>', ' aria-label="Como funciona"') + '</span>' +
        '</header>' +
      '</div>' +
      '<i class="qz-toldo"></i>' +
      '<div class="qz-painel">' + dicaHtml() +
        '<div class="qz-ninho" id="qz-ninho">' + ninhoHtml() + '</div>' +
        bt('show', null, 'qz-jogar qz-pri', '<b>Show na Praça</b><small>' + (cheio ? 'Ninho cheio: o próximo ovo vira moedas' : '12 perguntas, um pote de moedas e um ovo') + '</small>') +
        '<div class="qz-modos">' +
          modo('dia', A + 'medalhas/fogo.webp', 'Desafio do Dia', feitas >= 5 ? acertos + ' de 5 hoje' : feitas ? 'continuar' : d.seq ? d.seq + (d.seq === 1 ? ' dia seguido' : ' dias seguidos') : '5 perguntas', feitas >= 5 ? 'feito' : 'novo') +
          modo('relampago', A + 'medalhas/raio.webp', 'Relâmpago', rec ? 'recorde ' + mil(rec) : '8 s por pergunta') +
          modo('treino', A + 'corujinha/sim-livro-v2.webp', 'Treino', 'por tema') +
        '</div>' +
        '<div class="qz-modos dois">' +
          modo('album', A + 'corujinha/sim-coruja-v2.webp', 'Álbum', quantas() + ' de ' + CORUJAS.length) +
          modo('liga', LIGAS[ninho.liga.n].ico, 'Liga ' + LIGAS[ninho.liga.n].nome, ninho.liga.pts ? pos + 'º lugar' : 'entre na disputa') +
        '</div>' +
      '</div>');
    _sinoOn = sinoEstado().aberto; _prontos = ovosProntos(); _chegou = '';
    if (ninho.liga.res) ligaResultado();
    else if (ninho.liga.pts > 0) {                         // alguém te passou desde a última vez?
      var vp = num(ninho.liga.vp);
      if (vp && pos > vp) {
        var ac = ligaAgora()[pos - 2];
        depois(900, function () { balao(ninho.par, ac.nome + ' passou você na liga. Vai deixar?'); });
      }
      if (pos !== vp) mexer(function () { if (ninho.liga) ninho.liga.vp = pos; });
    }
  }
  var _sinoOn = false, _prontos = 0, _chegou = '';

  // Fala de uma coruja da praça, em balão acima dela.
  var _tBalao = 0;
  function balao(id, txt) {
    var b = $('qz-balao'), m = id && elTela.querySelector('.qz-mora[data-v="' + id + '"]');
    if (!b || !m) return;
    var x = parseFloat(m.style.left), y = parseFloat(m.style.top), e = parseFloat(m.style.getPropertyValue('--e')) || 1;
    b.className = 'qz-balao on' + (x > 62 ? ' dir' : x < 30 ? ' esq' : '');
    b.style.left = x + '%'; b.style.top = (y - 17.5 * e) + '%';
    b.innerHTML = '<b>' + esc(POR_ID[id].nome) + '</b>' + esc(txt);
    m.classList.remove('pula'); void m.offsetWidth; m.classList.add('pula');
    clearTimeout(_tBalao);
    _tBalao = setTimeout(function () { b.classList.remove('on'); }, 4200);
  }
  var _falou = {};
  function moraToque(id) {
    som('pega-aparece', 'acerto', 0.5, 0.9 + Math.random() * 0.3);
    var c = POR_ID[id], vez = _falou[id] = (_falou[id] || 0) + 1;
    balao(id, vez % 2 ? c.fala : (id === ninho.par ? 'Estou com você: ' : 'Comigo você ganha: ') + minus(DOM[c.c].txt(domNivel(id))) + '.');
  }

  // Atualiza o que muda com o tempo (a cada ~0,5 s).
  function tique() {
    if (cena === 'praca') {
      var l = elTela.querySelectorAll('.qz-vaga span[data-p]'), t = Date.now(), virou = false;
      for (var i = 0; i < l.length; i++) {
        var f = num(l[i].getAttribute('data-p')) - t;
        if (f > 0) l[i].textContent = relogioTxt(f);
        else if (l[i].textContent !== 'Chocar!') virou = true;
      }
      if (virou) {
        carregar(); $('qz-ninho').innerHTML = ninhoHtml();
        som('insignia', 'nivelUp', 0.6);
        if (elCapa.getAttribute('data-capa') === 'ovo') capaFechar();
      }
      var s = sinoEstado().aberto;
      if (s !== _sinoOn) {
        _sinoOn = s;
        var b = elTela.querySelector('.qz-sino');
        if (b) b.outerHTML = sinoHtml();
        if (s) efeito('sino');
      }
    } else if (cena === 'liga') {
      var r = $('qz-liga-falta');
      if (r) r.textContent = ligaFalta();
    }
    var oc = $('qz-ovo-falta');
    if (oc) oc.textContent = relogioTxt(num(oc.getAttribute('data-p')) - Date.now());
  }

  /* ── OVO: ver, acelerar e chocar ──────────────────────────── */
  function ovoVer(i) {
    carregar();
    var o = ninho.ovos[i], g = G();
    if (!o) return;
    if (o.p <= Date.now()) { chocar(i); return; }
    var c = ovoCusto(o), p = OVOS[o.k].p;
    capa('ovo', '<div class="qz-ficha" style="--c:' + CATS[o.c].cor + '">' + img(ovoImg(o), 'qz-ovo-g') +
      '<h3>' + OVOS[o.k].nome + '</h3><p class="qz-sub">Turma: ' + CATS[o.c].nome + '</p>' +
      '<p class="qz-falta">Choca em <b id="qz-ovo-falta" data-p="' + o.p + '">' + relogioTxt(o.p - Date.now()) + '</b></p>' +
      '<div class="qz-chances">' + RAR_ORDEM.map(function (r, k) { return p[k] ? '<span style="--r:' + RAR[r].cor + '">' + RAR[r].nome + ' <b>' + p[k] + '%</b></span>' : ''; }).join('') + '</div>' +
      bt('acelerar', i, 'qz-btn', 'Chocar agora ' + moedaHtml(c), g && g.moedasSaldo() >= c ? '' : ' disabled') +
      bt('fechar', null, 'qz-btn claro qz-pri', 'Esperar') + '</div>');
  }
  function ovoAcelerar(i) {
    var g = G(), ok = mexer(function () {
      var o = ninho.ovos[i];
      if (!o || !g || g.moedasSaldo() < ovoCusto(o)) return 0;
      var c = ovoCusto(o);
      o.p = Date.now();
      return c;
    });
    if (!ok) { aviso('Faltam moedas para isso.'); return; }
    g.moedasAdd(-ok, 'quiz-ovo');
    som('comprar', 'bonus', 0.6);
    chocar(i);
  }

  var C = null;                                  // ovo sendo chocado: { r, toques, pronto }
  var RACHAS = ['M58 62l13-9 9 13 12-11 10 12', 'M102 67l11-10 10 12 14-9', 'M80 66l-5 15 12 9-6 14M112 57l7-15-9-12'];
  function chocar(i) {
    var r = ovoChocar(i), g = G();
    if (!r) return;
    var m = r.sobra + (r.turma ? TURMA_MOEDAS : 0);        // prêmio já creditado: fechar no meio não perde
    if (g && m) g.moedasAdd(m, 'quiz-album');
    if (g && r.turma) g.ganharItem(TURMA_BADGE[r.turma]);
    C = { r: r, toques: 0, pronto: false };
    capa('chocar', '<div class="qz-chocar" data-a="racha" style="--c:' + CATS[r.ovo.c].cor + '"><i class="qz-raios"></i>' +
      '<div class="qz-ovo-g" id="qz-ovo">' + img(ovoImg(r.ovo)) + '<svg viewBox="0 0 200 182" aria-hidden="true">' + RACHAS.map(function (p) { return '<path d="' + p + '"/>'; }).join('') + '</svg></div>' +
      bt('racha', null, 'qz-btn qz-pri', 'Toque no ovo') + '</div>');
    som('pega-aparece', 'toque', 0.6);
  }
  function racha() {
    if (!C || C.pronto) return;
    C.toques++;
    var o = $('qz-ovo');
    if (!o) return;
    o.classList.remove('treme'); void o.offsetWidth; o.classList.add('treme');
    o.setAttribute('data-n', C.toques);
    som('voo-quebra', 'erro', 0.95, 0.85 + C.toques * 0.15);
    vibrar(20 + C.toques * 15);
    if (C.toques < 3) return;
    C.pronto = true;
    elCapa.querySelector('.qz-chocar').classList.add('clarao');
    depois(leve() ? 60 : 420, chocarMostrar);
  }
  function chocarMostrar() {
    var r = C.r, c = r.c, R = RAR[c.r], forte = c.r === 'e' || c.r === 'l', g = G();
    var sel = r.nova ? '<em class="qz-selo">Nova!</em>' : '<em class="qz-selo rep">Repetida: agora são ' + r.copias + '</em>';
    var extra = '';
    if (r.subiu) extra += '<p class="qz-linha-bom">O dom subiu para o nível ' + domNivel(c.id) + '!</p>';
    if (r.sobra) extra += '<p class="qz-linha-bom">Dom no máximo: virou ' + moedasTxt(r.sobra) + '.</p>';
    if (r.turma) extra += '<p class="qz-linha-bom">Turma ' + CATS[r.turma].nome + ' completa! +' + TURMA_MOEDAS + ' moedas e uma badge para o seu perfil.</p>';
    var mais = ovosProntos();
    capa('nasceu', '<div class="qz-nasceu r-' + c.r + '" style="--c:' + CATS[c.c].cor + ';--r:' + R.cor + '"><i class="qz-raios"></i>' +
      '<div class="qz-nasceu-c">' + sel + img(corujaImg(c.id), 'qz-nasc', c.nome) + '</div>' +
      '<span class="qz-rar">' + R.nome + '</span><h3>' + esc(c.nome) + '</h3><p class="qz-sub">' + esc(c.tit) + ' · ' + CATS[c.c].nome + '</p>' +
      '<p class="qz-fala">' + esc(c.fala) + '</p>' + extra +
      '<p class="qz-domtxt"><b>' + (r.parceira ? 'Já vai com você no Show:' : 'Se for com você:') + '</b> ' + minus(DOM[c.c].txt(domNivel(c.id))) + '.</p>' +
      '<div class="qz-btns">' +
        (ninho.par !== c.id ? bt('levar', c.id, 'qz-btn claro', 'Levar comigo') : '') +
        (mais ? bt('proximo', null, 'qz-btn qz-pri', mais > 1 ? 'Próximo ovo (' + mais + ')' : 'Próximo ovo') : bt('pronto', null, 'qz-btn qz-pri', 'Para a praça')) +
      '</div></div>');
    _chegou = c.id;
    som(forte || r.turma ? 'recorde' : r.nova ? 'insignia' : 'pega-pegou', 'nivelUp', 0.8);
    vibrar(forte ? [40, 40, 90] : 40);
    if (forte || r.turma) festa(elCapa); else if (r.nova) estrelas(elCapa.querySelector('.qz-nasc'), 18);
    if (g && typeof g.perfilAbrir === 'function' && r.turma) aviso('Badge nova na Coleção');
    C = null;
  }

  /* ── ÁLBUM ────────────────────────────────────────────────── */
  function estrelinhas(n, max) { var h = ''; for (var i = 0; i < max; i++) h += '<i class="' + (i < n ? 'on' : '') + '"></i>'; return '<span class="qz-pts">' + h + '</span>'; }
  function album(cat) {
    carregar();
    trocar('album', topo('Álbum', '<span class="qz-conta">' + quantas() + '/' + CORUJAS.length + '</span>') +
      '<div class="qz-rolo">' + ORDEM.map(function (k) {
        var n = quantas(k), K = CATS[k];
        return '<section class="qz-turma" id="qz-turma-' + k + '" style="--c:' + K.cor + '"><header>' + img(K.ico) + '<div><h3>' + K.nome + '</h3><small>' + domResumo(k) + '</small></div><b>' + n + '/8</b></header>' +
          '<div class="qz-grade">' + CORUJAS.filter(function (c) { return c.c === k; }).map(function (c) {
            var t = tenho(c.id);
            return bt('ficha', c.id, 'qz-fig r-' + c.r + (t ? '' : ' falta') + (c.id === ninho.par ? ' par' : ''), '<span class="qz-fig-i"><img src="' + corujaImg(c.id) + '" alt="" loading="lazy" draggable="false"></span><b>' + (t ? esc(c.nome) : '???') + '</b>' + (t && num(prog.album[c.id]) > 1 ? '<em>×' + prog.album[c.id] + '</em>' : ''),
              ' style="--r:' + RAR[c.r].cor + '" aria-label="' + (t ? esc(c.nome) : 'Coruja que falta, ' + RAR[c.r].nome) + '"');
          }).join('') + '</div>' +
          (prog.sets[k] ? '<p class="qz-turma-fim ok">Turma completa!</p>' : '<p class="qz-turma-fim">Complete a turma: ' + TURMA_MOEDAS + ' moedas e uma badge</p>') + '</section>';
      }).join('') + '</div>');
    var s = cat && $('qz-turma-' + cat), rolo = elTela.querySelector('.qz-rolo');
    if (s && rolo) rolo.scrollTop = s.offsetTop - 8;
  }
  function domResumo(k) {
    return { mundo: 'Dá mais tempo no relógio', historia: 'Dá mais Corta 2', ciencia: 'Choca ovos mais rápido', arte: 'Dá mais Pular', telinha: 'Dá mais Plateia', esporte: 'Dá mais pontos na liga', roca: 'Dá mais moedas no Show', angatuba: 'Dá um coração a mais' }[k];
  }
  function ficha(id) {
    var c = POR_ID[id], t = tenho(id), n = num(prog.album[id]), R = RAR[c.r], h;
    clique();
    if (!t) {
      var ovo = c.r === 'l' ? 'Só nasce de ovo pintado ou dourado.' : c.r === 'e' ? 'Mais fácil em ovo pintado ou dourado.' : 'Nasce de qualquer ovo da turma.';
      if (c.r === 'c') ovo = 'Nasce de ovo comum ou pintado da turma.';
      h = img(corujaImg(id), 'qz-nasc sombra') + '<span class="qz-rar">' + R.nome + '</span><h3>Quem será?</h3><p class="qz-sub">Turma ' + CATS[c.c].nome + '</p><p class="qz-fala">' + ovo + ' No Show, o ovo é do tema em que você mais acertou.</p>' +
        '<div class="qz-btns">' + bt('fechar', null, 'qz-btn qz-pri', 'Fechar') + '</div>';
    } else {
      var prox = n < COPIAS[0] ? COPIAS[0] : (n < COPIAS[1] && c.r !== 'l') ? COPIAS[1] : 0, nv = domNivel(id);
      h = img(corujaImg(id), 'qz-nasc', c.nome) + '<span class="qz-rar">' + R.nome + '</span><h3>' + esc(c.nome) + '</h3><p class="qz-sub">' + esc(c.tit) + ' · ' + CATS[c.c].nome + '</p>' +
        '<p class="qz-fala">' + esc(c.fala) + '</p>' +
        '<div class="qz-domcx"><small>Dom nível ' + nv + '</small><b>' + DOM[c.c].txt(nv) + '</b>' + (prox ? '<span>' + n + ' de ' + prox + ' cópias para subir</span>' : '<span>Nível máximo</span>') + '</div>' +
        '<div class="qz-btns">' + (ninho.par === id ? bt('fechar', null, 'qz-btn qz-pri', 'Já está com você') : bt('fechar', null, 'qz-btn claro', 'Fechar') + bt('levar', id, 'qz-btn qz-pri', 'Levar comigo')) + '</div>';
    }
    capa('ficha', '<div class="qz-ficha r-' + c.r + '" style="--c:' + CATS[c.c].cor + ';--r:' + R.cor + '">' + h + '</div>');
  }
  function levar(id) {
    mexer(function () { if (tenho(id)) ninho.par = id; });
    som('equipar', 'acerto', 0.7);
    aviso(POR_ID[id].nome + ' vai com você!');
    if (elCapa.getAttribute('data-capa') === 'nasceu') { if (ovosProntos()) proximoOvo(); else praca(); return; }
    capaFechar();
    if (cena === 'album') { var y = elTela.querySelector('.qz-rolo').scrollTop; album(); elTela.querySelector('.qz-rolo').scrollTop = y; }
    else if (cena === 'praca') praca();
  }
  function proximoOvo() {
    carregar();
    var t = Date.now();
    for (var i = 0; i < ninho.ovos.length; i++) if (ninho.ovos[i].p <= t) { chocar(i); return; }
    praca();
  }

  /* ── LIGA ─────────────────────────────────────────────────── */
  function ligaFalta() {
    var d = new Date(), f = new Date(d); f.setHours(0, 0, 0, 0); f.setDate(d.getDate() + 7 - (d.getDay() + 6) % 7);
    var h = Math.floor((f - d) / 3600e3);
    return h >= 48 ? 'Faltam ' + Math.floor(h / 24) + ' dias' : h >= 1 ? 'Faltam ' + h + 'h' : 'Última hora!';
  }
  function liga(aba) {
    mexer(ligaVirar);
    var L = LIGAS[ninho.liga.n], cidade = aba === 'cidade';
    trocar('liga', topo('Liga da semana') +
      '<div class="qz-liga-cab" style="--c:' + L.cor + '">' + img(L.ico) + '<div><b>Liga ' + L.nome + '</b><small id="qz-liga-falta">' + ligaFalta() + '</small></div></div>' +
      '<div class="qz-abas">' + bt('liga-aba', 'praca', cidade ? '' : 'on', 'Corujas da praça') + bt('liga-aba', 'cidade', cidade ? 'on' : '', 'Gente da cidade') + '</div>' +
      '<div class="qz-rolo" id="qz-liga-l">' + (cidade ? '<p class="qz-vazio">Carregando…</p>' : ligaLista()) + '</div>');
    if (cidade) ligaCidade();
  }
  function ligaLista() {
    var n = ninho.liga.n;
    return ligaAgora().map(function (x) {
      var z = x.pos <= 3 ? 'sobe' : x.pos >= 7 && n > 0 ? 'desce' : '';
      return (x.pos === 4 ? '<p class="qz-corte">Os 3 primeiros ' + (n < LIGAS.length - 1 ? 'sobem para a Liga ' + LIGAS[n + 1].nome + ' e ' : '') + 'ganham moedas e ovo</p>' : '') +
        (x.pos === 7 && n > 0 ? '<p class="qz-corte">Daqui pra baixo cai para a Liga ' + LIGAS[n - 1].nome + '</p>' : '') +
        '<div class="qz-pos ' + z + (x.eu ? ' eu' : '') + '"><b>' + x.pos + '</b>' + img(x.eu ? parImg() : corujaImg(x.id)) + '<span>' + esc(x.nome) + (x.eu && x.nome !== 'Você' ? ' <small>(você)</small>' : '') + '</span><em>' + mil(x.pts) + '</em></div>';
    }).join('') + '<p class="qz-nota">As corujas da praça são personagens do jogo e pontuam ao longo do dia. Na aba ao lado estão as pessoas de verdade.</p>';
  }
  function ligaCidade() {
    var g = G(), cx = $('qz-liga-l');
    if (!g || !g.estaLogado()) {
      cx.innerHTML = '<div class="qz-vazio">' + img(A + 'hub/rank-fim.webp') + '<p>Entre na sua conta para disputar a semana com a cidade.</p>' + bt('entrar', null, 'qz-btn qz-pri', 'Entrar') + '</div>';
      return;
    }
    ligaEnviar();
    g.rankMapaPosicao(ligaMapa(), true).then(function (r) {
      if (cena !== 'liga' || !cx.isConnected) return;
      var top = (r && r.top) || [];
      if (!top.length) {
        cx.innerHTML = '<div class="qz-vazio">' + img(A + 'hub/rank-vazio.webp') + '<p>' + (r && r.erro ? 'Não deu para carregar agora. Confira a internet.' : 'Ninguém pontuou esta semana ainda. Faça um Show e saia na frente.') + '</p></div>';
        return;
      }
      cx.innerHTML = top.map(function (x, i) {
        return '<div class="qz-pos' + (i < 3 ? ' sobe' : '') + (r.pos === i + 1 ? ' eu' : '') + '"><b>' + (i + 1) + '</b><i class="qz-letra">' + esc(String(x.nome || '?').charAt(0).toUpperCase()) + '</i><span>' + esc(x.nome) + '</span><em>' + mil(x.score) + '</em></div>';
      }).join('') + (r.meu != null && (!r.pos || r.pos > top.length) ? '<p class="qz-nota">Você: ' + mil(r.meu) + ' pontos' + (r.pos ? ', ' + r.pos + 'º lugar' : '') + '</p>' : '');
    });
  }
  function ligaResultado() {
    var r = ninho.liga.res, L = LIGAS[r.nova], subiu = r.nova > r.n, desceu = r.nova < r.n, g = G();
    mexer(function () { delete ninho.liga.res; });
    if (g && r.moedas) g.moedasAdd(r.moedas, 'quiz-liga');
    capa('liga', '<div class="qz-ficha" style="--c:' + L.cor + '">' + img(L.ico, 'qz-liga-g') +
      '<h3>' + (subiu ? 'Você subiu para a Liga ' + L.nome + '!' : desceu ? 'Você caiu para a Liga ' + L.nome : 'A semana fechou') + '</h3>' +
      '<p class="qz-sub">' + (r.pts ? r.pos + 'º lugar, com ' + mil(r.pts) + ' pontos' : 'Você não pontuou na semana passada') + '</p>' +
      (r.moedas ? '<p class="qz-linha-bom">' + moedasTxt(r.moedas) + (r.ovo ? ' e um ' + OVOS[r.ovo].nome.toLowerCase() + ' no ninho' : '') + '</p>' : '') +
      '<p class="qz-fala">' + (r.pts ? 'Semana nova, placar zerado. Todo mundo sai junto.' : 'O placar zerou. É a sua chance de sair na frente.') + '</p>' +
      bt('fechar-praca', null, 'qz-btn qz-pri', 'Vamos lá') + '</div>');
    if (subiu) { festa(elCapa); som('vitoria', 'nivelUp', 1); } else som('insignia', 'toque', 0.5);
  }

  /* ── TREINO e AJUDA ───────────────────────────────────────── */
  function treino() {
    carregar();
    trocar('treino', topo('Treino por tema') + '<p class="qz-sob">10 perguntas do tema que você quiser. Suba o nível e ganhe moedas.</p><div class="qz-rolo"><div class="qz-temas">' +
      ORDEM.map(function (k) {
        var xp = num(prog.xp[k]), n = xpNivel(xp), p = (xp - xpBase(n)) / (xpBase(n + 1) - xpBase(n));
        return bt('tema', k, 'qz-tema', img(CATS[k].ico) + '<b>' + CATS[k].nome + '</b><small>nível ' + n + '</small><i><u style="width:' + Math.round(p * 100) + '%"></u></i>', ' style="--c:' + CATS[k].cor + '"');
      }).join('') + '</div></div>');
  }
  function ajuda() {
    clique();
    capa('ajuda', '<div class="qz-ficha qz-ajuda"><h3>Como funciona</h3><ul>' +
      '<li>' + img(MOEDA) + '<p><b>Show na Praça.</b> Cada acerto aumenta o pote. Pare e leve, ou arrisque a próxima. Nos ninhos (4, 8 e 12 acertos) as moedas ficam garantidas.</p></li>' +
      '<li>' + img(AQ + 'ovos/comum-angatuba.webp') + '<p><b>Ovos.</b> Chegou num ninho, ganhou um ovo. Ele choca com o tempo e vira uma coruja do álbum: comum em 5 min, pintado em 30 min, dourado em 2 h.</p></li>' +
      '<li>' + img(corujaImg('lojista')) + '<p><b>Coruja parceira.</b> Escolha no álbum quem vai com você. Cada turma ajuda de um jeito, e repetida deixa a ajuda mais forte.</p></li>' +
      '<li>' + img(A + 'corujinha/sim-igreja-v2.webp') + '<p><b>Sino da Matriz.</b> Uma pergunta por hora, das 7h às 22h. Quem não aparece perde.</p></li>' +
      '</ul>' + bt('fechar', null, 'qz-btn qz-pri', 'Entendi') + '</div>');
  }

  /* ══════════════════════════════════════════════════════════════
     A PARTIDA (todos os modos usam a mesma tela de pergunta)
     S.fase: escolha → pergunta → suspense → revelado → … → fim
  ══════════════════════════════════════════════════════════════ */
  var BOAS = ['Boa!', 'Na mosca!', 'Isso!', 'Que cabeça!', 'Sabia que você sabia!', 'Mandou bem!', 'Certinho!'];
  var RUINS = ['Essa doeu.', 'Quase!', 'Agora você sabe.', 'Passou perto.', 'Essa pegou muita gente.'];

  function sessao(modo, total) {
    carregar(); timersLimpar(); capaFechar();
    S = { modo: modo, total: total, i: 0, certas: 0, pts: 0, pote: 0, seguro: 0, ninhoEm: 0, vida: 0, vidaAte: 0, aj: { corta: 0, pular: 0, plateia: 0 }, porCat: {}, xp: {}, ultCats: [], usadas: {}, marcas: [], cortadas: {}, ops: [], ini: Date.now(), fase: 'escolha', q: null };
    if (modo === 'show') {
      S.vida = 1; S.vidaAte = dom('angatuba');
      S.aj = { corta: 1, pular: 1, plateia: 1 };
      ajudaDom(0);
    }
    trocar('jogo',
      '<div class="qz-fundos" id="qz-fundos"></div>' +
      '<div class="qz-barra"><b id="qz-tit"></b><span id="qz-dir"></span></div>' +
      '<div class="qz-varal' + (total < 2 ? ' nada' : '') + '" id="qz-varal"></div>' +
      '<div class="qz-meio"><div class="qz-cartaz" id="qz-cartaz"></div><div class="qz-ops" id="qz-ops"></div></div>' +
      '<div class="qz-pe" id="qz-pe"></div>');
    raiz.setAttribute('data-fase', 'escolha');
    varal();
    partida(true);
  }
  // Ajudas a mais do dom da parceira: j = 0 no começo, 1 no primeiro ninho.
  function ajudaDom(j) {
    var p = POR_ID[ninho.par], D = p && DOM[p.c];
    var n = D && D.aj ? AJ[domNivel(p.id)][j] : 0;
    if (n) S.aj[D.aj] += n;
    return n ? { corta: 'Corta 2', pular: 'Pular', plateia: 'Plateia' }[D.aj] : '';
  }
  function coracoes() { return S.vida + (S.certas < S.vidaAte ? 1 : 0); }
  function coracaoPerder() {                     // gasta primeiro o da parceira, que tem validade
    if (S.certas < S.vidaAte) { S.vidaAte = 0; return true; }
    if (S.vida) { S.vida = 0; return true; }
    return false;
  }

  /* ── peças da tela ── */
  // Varal de luzes = progresso. No Show são 3 vãos de 4 lâmpadas, com um ninho em cada poste.
  function varal() {
    var g = S.modo === 'show' ? PASSO : 5, vaos = Math.ceil(S.total / g), fio = '', h = '';
    for (var a = 0; a < vaos; a++) fio += 'M' + a * 100 + ' 4Q' + (a * 100 + 50) + ' 30 ' + (a + 1) * 100 + ' 4';
    for (var i = 0; i < S.total; i++) {
      var t = 0.15 + 0.7 * (i % g) / (g - 1);      // deixa o poste livre pro ninho
      h += '<i style="left:' + ((Math.floor(i / g) + t) / vaos * 100).toFixed(2) + '%;top:' + (4 + 52 * t * (1 - t)).toFixed(1) + 'px"></i>';
    }
    if (S.modo === 'show') for (a = 1; a <= vaos; a++) h += '<em style="left:' + (a / vaos * 100).toFixed(2) + '%">' + img(AQ + 'ovos/' + (a === 1 ? 'comum-angatuba' : a === 2 ? 'pintado-angatuba' : 'dourado') + '.webp') + '</em>';
    $('qz-varal').innerHTML = '<svg viewBox="0 0 ' + vaos * 100 + ' 34" preserveAspectRatio="none" aria-hidden="true"><path d="' + fio + '"/></svg>' + h;
  }
  function varalPintar() {
    var v = $('qz-varal'), l = v.querySelectorAll('i'), e = v.querySelectorAll('em'), show = S.modo === 'show', agora = show ? S.certas : S.i;
    for (var i = 0; i < l.length; i++) {
      var m = show ? (i < S.certas ? 'ok' : '') : S.marcas[i] === 1 ? 'ok' : S.marcas[i] === 0 ? 'erro' : '';
      l[i].className = m || (i === agora ? 'agora' : '');
    }
    for (i = 0; i < e.length; i++) e[i].className = S.certas >= (i + 1) * PASSO ? 'ok' : '';
  }
  function hud() {
    var t = $('qz-tit'), d = $('qz-dir'), h = '';
    if (S.modo === 'show') {
      t.textContent = 'Pergunta ' + Math.min(TOTAL, S.certas + 1) + ' de ' + TOTAL;
      for (var i = 0; i < Math.max(1, coracoes()); i++) h += img(A + 'medalhas/badge-coracao.webp', 'qz-vida' + (coracoes() ? '' : ' foi'));
      d.innerHTML = h + moedaHtml(S.pote);
    } else if (S.modo === 'relampago') { t.textContent = 'Relâmpago'; d.innerHTML = '<b class="qz-ptsr">' + mil(S.pts) + '</b>'; }
    else {
      t.textContent = S.modo === 'dia' ? 'Desafio do Dia' : S.modo === 'sino' ? 'Sino da Matriz' : 'Treino';
      d.innerHTML = S.total > 1 ? '<b class="qz-ptsr">' + Math.min(S.total, S.i + 1) + '/' + S.total + '</b>' : '';
    }
    varalPintar();
  }
  function fundo(cat) {
    var f = $('qz-fundos');
    raiz.style.setProperty('--cat', CATS[cat].cor);
    if (f.getAttribute('data-c') === cat) return;
    f.setAttribute('data-c', cat);
    var d = document.createElement('div');
    d.style.backgroundImage = 'url("' + CATS[cat].fundo + '")';
    f.appendChild(d);
    while (f.children.length > 2) f.removeChild(f.firstChild);
  }
  function cartazEntrar(cls, html) {
    var c = $('qz-cartaz');
    c.className = 'qz-cartaz ' + cls;
    c.innerHTML = html;
    void c.offsetWidth;
    c.classList.add('entra');
  }
  // Rodapé: a parceira fala, e embaixo vem o que a pessoa faz agora.
  function pe(humor, fala, corpo) {
    $('qz-pe').innerHTML = '<div class="qz-conversa">' + img(parImg(), 'qz-par ' + humor) + '<p class="qz-balaozao">' + fala + '</p></div>' + (corpo || '');
    PAD.foco = null;
  }
  function peAjudas() {
    function b(k, ico, nome) {
      var mudo = !S.aj[k] || (k === 'corta' && (S.q.vf || Object.keys(S.cortadas).length)) || (k === 'plateia' && S.votou);
      return bt('aj', k, 'qz-aj', '<i class="fa ' + ico + '"></i><span>' + nome + '</span><em>' + S.aj[k] + '</em>', mudo ? ' disabled' : '');
    }
    $('qz-pe').innerHTML = '<div class="qz-conversa">' + img(parImg(), 'qz-par') + '<div class="qz-ajudas">' + b('corta', 'fa-scissors', 'Corta 2') + b('pular', 'fa-forward', 'Pular') + b('plateia', 'fa-users', 'Plateia') + '</div></div>';
  }

  /* ── perguntar, responder, revelar ── */
  function perguntar(q, ouro) {
    timersLimpar();
    if (!q) { praca(); return; }
    S.q = q; S.ouro = !!ouro; S.esc = -1; S.cortadas = {}; S.votou = false;
    S.usadas[q.id] = 1; vistaMarcar(q.id);
    S.ops = alternativas(q);
    S.T = S.modo === 'relampago' ? T_RELAMPAGO : ninho.op.relogio ? TEMPO[q.n] + dom('mundo') : 0;
    S.t = S.T; S.tic = 99; S.fase = 'pergunta';
    raiz.setAttribute('data-fase', 'pergunta');      // o CSS do celular deitado troca as colunas por aqui
    var K = CATS[q.c], m = /^(Que filme é este\?)\s*(.+)$/.exec(q.q);
    fundo(q.c); hud();
    cartazEntrar((S.ouro ? 'ouro' : '') + (q.q.length > 64 ? ' longa' : ''),
      '<div class="qz-faixa">' + img(K.ico) + '<b>' + K.nome + '</b><span>' + (S.ouro ? 'vale em dobro' : ['', 'fácil', 'média', 'difícil'][q.n]) + '</span></div>' +
      (q.vf ? '<em class="qz-vf">Verdade ou mentira?</em>' : '') +
      '<p class="qz-q">' + (m ? esc(m[1]) + '<span class="qz-emoji">' + esc(m[2]) + '</span>' : esc(q.q)) + '</p>' +
      (S.T ? '<div class="qz-tempo" id="qz-tempo"><i></i></div>' : ''));
    $('qz-ops').className = 'qz-ops' + (q.vf ? ' vf' : '') + (S.modo === 'relampago' ? ' rapido' : '');
    $('qz-ops').innerHTML = S.ops.map(function (o, i) {
      return bt('op', i, 'qz-op' + (i ? '' : ' qz-pri'), '<b>' + (q.vf ? '<i class="fa ' + (i ? 'fa-xmark' : 'fa-check') + '"></i>' : 'ABCD'.charAt(i)) + '</b><span>' + esc(o) + '</span>', ' style="--i:' + i + '"');
    }).join('');
    if (S.modo === 'show') peAjudas();
    else if (S.modo === 'sino') pe('', '<b>Badalou!</b> Vale 5 moedas e adianta os ovos em 10 minutos.');
    else if (S.modo === 'dia') pe('', S.i ? 'Pergunta ' + (S.i + 1) + '. A cidade toda recebe a mesma.' : '<b>Cinco perguntas,</b> as mesmas para a cidade inteira. Uma chance só.');
    else if (S.modo === 'treino') pe('', S.i ? um(['Pensa com calma.', 'Essa é boa.', 'Vai no que você lembra.', 'Lê de novo antes de marcar.']) : 'Aqui errar não custa nada. Bora treinar!');
    else pe('', S.i ? '<b>' + S.certas + (S.certas === 1 ? ' acerto!' : ' acertos!') + '</b>' : '<b>Valendo!</b> Errou, acabou.');
  }
  function opsBts() { return $('qz-ops').querySelectorAll('.qz-op'); }

  function responder(i) {                        // i = -1: o tempo acabou
    if (!S || S.fase !== 'pergunta' || pausado || S.cortadas[i]) return;
    S.fase = 'suspense'; S.esc = i;
    var l = opsBts(), certa = i >= 0 && S.ops[i] === S.q.a[0];
    for (var k = 0; k < l.length; k++) l[k].disabled = true;
    if (i >= 0 && l[i]) l[i].classList.add('esc');
    var espera = S.modo === 'relampago' ? 0 : i < 0 ? 250 : S.modo === 'show' ? 520 + S.certas * 95 : 420;
    if (leve()) espera = Math.min(espera, 350);
    if (i >= 0 && espera) {
      if (S.modo === 'show' && S.certas >= 3) efeito('rufar', espera / 1000);
      else som('baralho-jogar', 'toque', 0.5);
      vibrar(15);
    }
    if (espera) depois(espera, function () { revelar(certa); }); else revelar(certa);
  }
  function revelar(certa) {
    var q = S.q, l = opsBts(), rapido = S.modo === 'relampago';
    S.fase = 'revelado';
    if (!rapido) raiz.setAttribute('data-fase', 'revelado');
    for (var k = 0; k < l.length; k++) {
      var ok = S.ops[k] === q.a[0];
      l[k].classList.remove('esc', 'cortada', 'votada');
      l[k].classList.add(ok ? 'certa' : k === S.esc ? 'errada' : 'some');
    }
    if (!rapido) depois(230, function () { var s = elTela.querySelectorAll('.qz-op.some'); for (var j = 0; j < s.length; j++) s[j].style.display = 'none'; });
    var tp = $('qz-tempo');
    if (tp) tp.style.visibility = 'hidden';
    if (certa) {
      var resto = S.T ? Math.max(0, S.t / S.T) : 0;
      S.certas++;
      S.porCat[q.c] = (S.porCat[q.c] || 0) + 1; S.ultima = q.c;
      S.xp[q.c] = (S.xp[q.c] || 0) + q.n * 10;
      S.pts += rapido ? 100 + Math.round(100 * resto) : PONTOS[q.n] + Math.round(10 * resto);
      if (rapido) efeito('combo', S.certas);
      else som('quiz-certa', 'acerto', 0.8, 1 + Math.min(12, S.certas) * 0.025);
      if (!rapido) estrelas(elTela.querySelector('.qz-op.certa'), 12);
      vibrar(35);
    } else { som('quiz-errada', 'erro', 0.8); vibrar([60, 40, 60]); }
    S.marcas.push(certa ? 1 : 0); S.i++;
    MODO[S.modo](certa, curiosidade(q, certa));
  }
  // O que a parceira conta depois da resposta.
  function curiosidade(q, certa) {
    var ini = '<b>' + (certa ? um(BOAS) : S.esc < 0 ? 'O tempo acabou.' : um(RUINS)) + '</b> ';
    return ini + (q.x ? esc(q.x) : certa ? '' : 'A resposta era ' + esc(q.a[0]) + '.');
  }
  function botaoSeguir(a, txt) { return '<div class="qz-btns">' + bt(a, null, 'qz-btn qz-pri', txt) + '</div>'; }

  var MODO = {
    show: function (certa, fala) {
      if (!certa) {
        if (coracaoPerder()) {
          hud();
          pe('triste', '<b>O coração segurou!</b> ' + fala.replace(/^<b>.*?<\/b> /, ''), cartas());
        } else {
          S.saida = S.esc < 0 ? 'tempo' : 'errou';
          hud();
          pe('triste', fala, botaoSeguir('show-fim', S.seguro ? 'Levar o que está garantido' : 'Ver resultado'));
        }
        return;
      }
      S.pote += DEGRAUS[S.certas - 1] * (S.ouro ? 2 : 1);
      var nota = '';
      if (S.certas % PASSO === 0) {
        S.seguro = S.pote; S.ninhoEm = S.certas;
        var extra = S.certas === PASSO ? ajudaDom(1) : '';
        nota = '<p class="qz-ninhou">' + img(AQ + 'ovos/' + (S.certas === 12 ? 'dourado' : S.certas === 8 ? 'pintado-' + S.q.c : 'comum-' + S.q.c) + '.webp') + '<span><b>Ninho!</b> ' + moedasTxt(S.seguro) + ' garantidas e um ' + (S.certas === 12 ? 'ovo dourado' : S.certas === 8 ? 'ovo pintado' : 'ovo') + '.' + (extra ? ' A parceira deu mais um ' + extra + '.' : '') + '</span></p>';
        som('quiz-plateia', 'nivelUp', 0.75);
        festa($('qz-varal').parentNode, 46);
      }
      hud();
      var dn = $('qz-dir').querySelector('.qz-din');
      if (dn) dn.classList.add('cresce');
      if (S.certas >= TOTAL) { S.saida = 'zerou'; pe('pula', fala, nota + botaoSeguir('show-fim', 'Pegar o prêmio')); return; }
      pe('pula', fala, nota + cartas());
    },
    dia: function (certa, fala) {
      var fim = S.i >= S.total;
      mexer(function () { diaHoje(); if (ninho.dia.d === S.chave) ninho.dia.r = S.marcas.join(''); });
      hud();
      pe(certa ? 'pula' : 'triste', fala, botaoSeguir(fim ? 'dia-fim' : 'dia-prox', fim ? 'Ver resultado' : 'Próxima'));
    },
    treino: function (certa, fala) {
      var fim = S.i >= S.total;
      hud();
      pe(certa ? 'pula' : 'triste', fala, botaoSeguir(fim ? 'treino-fim' : 'treino-prox', fim ? 'Ver resultado' : 'Próxima'));
    },
    sino: function (certa, fala) {
      var r = { moedas: 0 }, n;
      S.fase = 'fim'; partida(false);
      S.pts = certa ? 30 : 0;
      mexer(function () {
        ligaVirar();
        if (certa) {
          r.moedas = 5; ninho.sino.n++;
          ninho.ovos.forEach(function (o) { o.p -= 10 * MIN; });
          if (ninho.sino.n >= 4) { ninho.sino.n = 0; r.ovo = ovoPor('comum', 'angatuba'); }
          somar('sinos', 1);
        }
        n = r.ovo ? 4 : ninho.sino.n;
        fecharComum(r);
      });
      creditar(r);
      var s = sinoEstado(), h = '';
      for (var i = 0; i < 4; i++) h += '<i class="' + (i < n ? 'on' : '') + '">' + SINO_SVG + '</i>';
      pe(certa ? 'pula' : 'triste', fala,
        '<div class="qz-sinofim"><span class="qz-sinos">' + h + '</span><p>' + (r.ovo ? 'Quatro sinos! ' + ovoFrase(r.ovo, 'comum', 'angatuba') : certa ? '+5 moedas' + (ninho.ovos.length ? ' e 10 minutos a menos em cada ovo.' : '.') + ' Quatro sinos certos dão um ovo da cidade.' : 'Os sinos que você já tem continuam valendo.') + '</p>' +
        '<small>O próximo toca às ' + s.quando + 'h.</small></div>' + botaoSeguir('praca', 'Para a praça'));
      if (r.ovo) festa(raiz);
    },
    relampago: function (certa) {
      hud();
      if (certa && S.certas < S.total) { depois(330, relampagoProx); return; }
      S.fase = 'fim';
      depois(certa ? 500 : 1100, relampagoFim);
    }
  };

  /* ── SHOW ── */
  function showComecar() {
    sessao('show', TOTAL);
    fundo('angatuba'); hud();
    var novato = num(prog.tot.partidas) < 3, rec = num(prog.tot.degrau);
    cartazEntrar('abre', '<div class="qz-faixa"><b>Show na Praça</b></div><p class="qz-q">' + (novato ? 'O pote cresce a cada acerto.' : rec >= TOTAL ? 'Você já zerou. De novo?' : 'Seu recorde é ' + rec + ' de ' + TOTAL + '.') + '</p>' +
      '<div class="qz-premios">' + ['comum', 'pintado', 'dourado'].map(function (k, i) {
        return '<span>' + img(ovoImg({ k: k, c: 'angatuba' })) + '<b>' + (i + 1) * PASSO + ' acertos</b><small>' + OVOS[k].nome.toLowerCase() + '</small></span>';
      }).join('') + '</div>' +
      (novato ? '<ul class="qz-regras"><li>Pare e leve o pote, ou arrisque a próxima.</li><li>Em cada ninho o pote fica garantido.</li><li>O coração segura o primeiro erro.</li></ul>' : ''));
    pe('', POR_ID[ninho.par] ? '<b>' + esc(POR_ID[ninho.par].nome) + ' está com você:</b> ' + minus(DOM[POR_ID[ninho.par].c].txt(domNivel(ninho.par))) + '.' : '<b>Vamos nessa!</b> Por onde a gente começa?', cartas());
    som('quiz-plateia', 'nivelUp', 0.4);
  }
  function showNivel() { return Math.min(3, Math.floor(S.certas / PASSO) + 1); }
  function cartas() {
    S.fase = 'escolha';
    var ult = S.ultCats.slice(-2);
    var l = embaralhar(ORDEM.filter(function (c) { return ult.indexOf(c) < 0 && (c !== 'angatuba' || Math.random() < 0.6); })).slice(0, 2);
    var ouro = S.certas && Math.random() < P_OURO ? rnd(2) : -1, g = DEGRAUS[S.certas];
    S.cartas = l.map(function (c, i) { return { c: c, ouro: i === ouro }; });
    return '<div class="qz-escolha"><small class="qz-esc-tit">' + (S.certas ? 'Arriscar a próxima: escolha o tema' : 'Escolha o tema da primeira') + '</small><div class="qz-cartas">' +
      S.cartas.map(function (x, i) {
        return bt('carta', i, 'qz-carta' + (x.ouro ? ' ouro' : '') + (i ? '' : ' qz-pri'), img(CATS[x.c].ico) + '<b>' + CATS[x.c].nome + '</b><small>' + (x.ouro ? 'em dobro +' + g * 2 : '+' + g) + '</small>', ' style="--c:' + CATS[x.c].cor + '"');
      }).join('') + '</div>' +
      (S.certas ? bt('parar', null, 'qz-parar', 'Parar e levar ' + moedaHtml(S.pote)) : '') + '</div>';
  }
  function cartaToque(i) {
    if (!S || S.fase !== 'escolha' || !S.cartas[i]) return;
    var x = S.cartas[i];
    S.ultCats.push(x.c);
    som(x.ouro ? 'doces-especial' : 'baralho-distribuir', 'toque', 0.6);
    perguntar(pegar(x.c, showNivel(), S.usadas), x.ouro);
  }
  function ajudaUsar(k) {
    if (!S || S.fase !== 'pergunta' || pausado || !S.aj[k]) return;
    var l = opsBts(), q = S.q, i;
    if (k === 'corta') {
      if (q.vf || Object.keys(S.cortadas).length) return;
      var err = [];
      for (i = 0; i < S.ops.length; i++) if (S.ops[i] !== q.a[0]) err.push(i);
      embaralhar(err).slice(0, 2).forEach(function (j) { S.cortadas[j] = 1; l[j].classList.add('cortada'); l[j].disabled = true; });
      som('puff-estoura', 'toque', 0.6);
    } else if (k === 'pular') {
      var n = pegar(q.c, q.n, S.usadas);
      if (!n) return;
      S.aj.pular--;
      som('baralho-distribuir', 'toque', 0.6);
      perguntar(n, S.ouro);
      return;
    } else {
      // Votação: a certa costuma ganhar, mas a praça também erra nas difíceis.
      var vivas = [], p = {}, c = [0, 0.7, 0.56, 0.44][q.n] + (Math.random() - 0.5) * 0.16, soma = 0, resta = 100;
      for (i = 0; i < S.ops.length; i++) if (!S.cortadas[i]) vivas.push(i);
      if (vivas.length === 2) c = Math.min(0.9, c + 0.14);
      vivas.forEach(function (j) { if (S.ops[j] !== q.a[0]) { p[j] = 0.25 + Math.random(); soma += p[j]; } });
      vivas.forEach(function (j) { if (S.ops[j] !== q.a[0]) { p[j] = Math.round(100 * (1 - c) * p[j] / soma); resta -= p[j]; } });
      vivas.forEach(function (j) {
        var v = S.ops[j] === q.a[0] ? resta : p[j];
        l[j].classList.add('votada'); l[j].style.setProperty('--v', v + '%');
        l[j].insertAdjacentHTML('beforeend', '<em class="qz-voto">' + v + '%</em>');
      });
      S.votou = true;
      som('quiz-plateia', 'bonus', 0.45);
    }
    S.aj[k]--;
    peAjudas();
  }

  // Fecha a conta de qualquer modo (dentro de mexer): XP, liga e totais.
  function fecharComum(r) {
    r.niveis = []; r.bonus = 0;
    Object.keys(S.xp).forEach(function (c) { var n = xpSomar(c, S.xp[c]); if (n) { r.niveis.push(n); r.bonus += n.moedas; } });
    var pts = Math.round((S.modo === 'relampago' ? S.certas * 8 : S.pts) * (1 + dom('esporte') / 100));
    r.liga = pts ? ligaSomar(pts) : null;
    somar('partidas', 1); somar('certas', S.certas);
  }
  function creditar(r) {
    var g = G(), t = r.moedas + r.bonus + ((r.ovo && r.ovo.moedas) || 0);
    r.total = t; r.credito = t;
    if (g && t) { var a = g.moedasSaldo(); r.credito = g.moedasAdd(t, 'quiz') - a; }   // o hub limita o ganho do dia
    if (g) g.statsRegistrarPartida('quiz', { segundos: Math.round((Date.now() - S.ini) / 1000), score: S.modo === 'show' ? S.pts : undefined });
    ligaEnviar();
  }
  function showFechar(motivo) {
    var levou = motivo === 'parou' || motivo === 'zerou', deg = levou ? S.certas : S.ninhoEm;
    // o ovo é do tema em que a pessoa mais acertou (empate: o do último acerto)
    var cat = Object.keys(S.porCat).sort(function (a, b) { return S.porCat[b] - S.porCat[a] || (a === S.ultima ? -1 : 1); })[0];
    var k = deg >= 12 ? 'dourado' : deg >= 8 ? 'pintado' : deg >= 4 ? 'comum' : '';
    var r = { motivo: motivo, k: k, cat: cat };
    mexer(function () {
      ligaVirar();
      r.moedas = levou ? S.pote : S.seguro;
      r.extra = Math.round(r.moedas * dom('roca') / 100);
      r.moedas += r.extra;
      if (k) r.ovo = ovoPor(k, cat);
      else if (S.certas) {                       // ficou antes do 1º ninho: pena (3 penas = ovo)
        r.penas = ++ninho.penas;
        if (ninho.penas >= 3) { ninho.penas = 0; r.k = 'comum'; r.ovo = ovoPor('comum', cat); }
      }
      fecharComum(r);
      maior('degrau', S.certas); maior('pote', r.moedas);
    });
    creditar(r);
    return r;
  }
  function tempoPal(ms) {
    var m = Math.round(ms / MIN);
    return m < 2 ? '1 minuto' : m < 60 ? m + ' minutos' : m % 60 ? Math.floor(m / 60) + 'h' + dd(m % 60) : m / 60 === 1 ? '1 hora' : m / 60 + ' horas';
  }
  function ovoFrase(o, k, cat) {
    if (o.cheio) return 'Ninho cheio: o ovo virou ' + moedasTxt(o.moedas) + '.';
    return (o.saiu ? 'Tomou o lugar de um ' + OVOS[o.saiu.k].nome.toLowerCase() + ' (+' + moedasTxt(o.moedas) + '). ' : '') + OVOS[k].nome + ' de ' + CATS[cat].nome + ' no ninho. Choca em ' + tempoPal(o.ovo.p - Date.now()) + '.';
  }
  function ovoBloco(o, k, cat) {
    return '<div class="qz-bloco ovo">' + img(AQ + 'ovos/' + (k === 'dourado' ? 'dourado' : k + '-' + cat) + '.webp') + '<p>' + ovoFrase(o, k, cat) + '</p></div>';
  }
  function ligaBloco(r) {
    if (!r.liga) return '';
    var L = r.liga, s = L.antes - L.pos;
    return '<div class="qz-bloco">' + img(LIGAS[ninho.liga.n].ico) + '<p><b>+' + mil(L.pts) + ' na liga.</b> ' + (s > 0 ? 'Você subiu para ' + L.pos + 'º lugar!' : 'Você está em ' + L.pos + 'º lugar.') + '</p></div>';
  }
  function nivelBloco(r) {
    return r.niveis.map(function (n) { return '<div class="qz-bloco">' + img(CATS[n.cat].ico) + '<p><b>' + CATS[n.cat].nome + ' nível ' + n.nivel + '!</b> +' + moedasTxt(n.moedas) + '</p></div>'; }).join('');
  }
  // Tela de fim, comum a todos os modos.
  function fimTela(o) {
    timersLimpar();
    S.fase = 'fim'; partida(false);
    trocar('fim', '<div class="qz-fundos"><div style="background-image:url(\'' + CATS[o.cat || 'angatuba'].fundo + '\')"></div></div><div class="qz-rolo"><div class="qz-fim"><div class="qz-fim-a">' +
      img(o.img || parImg(), 'qz-fim-c ' + (o.bom ? 'pula' : '')) +
      '<h2>' + o.tit + '</h2><p class="qz-sub">' + o.sub + '</p>' + (o.meio || '') +
      (o.moedas ? '<div class="qz-fim-m">' + img(MOEDA) + '<b id="qz-fim-n">0</b></div>' : '') + '</div><div class="qz-fim-b">' +
      (o.r && o.r.credito < o.r.total ? '<p class="qz-nota">Você chegou no limite de moedas de hoje.</p>' : '') +
      (o.blocos || '') + '<div class="qz-btns">' + o.botoes + '</div>' + (o.pos || '') + '</div></div></div>');
    if (o.moedas) contar($('qz-fim-n'), o.moedas, 700);
    if (o.bom) festa(raiz, 70);
    som(o.bom ? 'vitoria' : 'insignia', 'nivelUp', o.bom ? 1 : 0.7);
  }
  function showFim(motivo) {
    if (!S || S.fase === 'fim') return;
    var r = showFechar(motivo), n = S.certas, seg = S.seguro;
    var tit = motivo === 'zerou' ? 'Você zerou o Show!' : motivo === 'parou' ? 'Levou o pote!' : seg ? 'O ninho segurou!' : n >= 2 ? 'Foi por pouco!' : 'Essa rodada não foi';
    var sub = n === 1 ? '1 acerto' : n + ' acertos';
    if (motivo === 'errou' || motivo === 'tempo') sub += S.pote > seg ? '. ' + moedasTxt(S.pote - seg) + ' do pote ' + (S.pote - seg === 1 ? 'ficou' : 'ficaram') + ' para trás' : '';
    var penas = '';
    if (r.penas) {
      for (var i = 0; i < 3; i++) penas += '<i class="' + (i < r.penas ? 'on' : '') + '">' + img(A + 'medalhas/badge-pena.webp') + '</i>';
      penas = '<div class="qz-bloco"><span class="qz-penas">' + penas + '</span><p>' + (r.ovo ? '<b>Três penas!</b> Viraram um ovo.' : 'Ganhou uma pena. Três penas viram um ovo.') + '</p></div>';
    }
    fimTela({
      tit: tit, sub: sub + '.', cat: r.cat, bom: motivo === 'zerou' || motivo === 'parou' && n >= PASSO, moedas: r.moedas, r: r,
      blocos: (r.extra ? '<p class="qz-linha-bom">' + esc(POR_ID[ninho.par].nome) + ' rendeu +' + moedasTxt(r.extra) + '</p>' : '') + penas + (r.ovo ? ovoBloco(r.ovo, r.k, r.cat) : '') + nivelBloco(r) + ligaBloco(r),
      botoes: bt('show', null, 'qz-btn qz-pri', 'Jogar de novo') + bt('praca', null, 'qz-btn claro', 'Para a praça')
    });
  }

  /* ── DESAFIO DO DIA ── */
  function diaComecar() {
    mexer(diaHoje);
    if (ninho.dia.r.length >= 5) { diaFim(); return; }
    var feitas = ninho.dia.r.split('').filter(Boolean).map(Number), chave = ninho.dia.d;
    sessao('dia', 5);
    S.lista = diaPerguntas(new Date()); S.chave = chave;
    S.marcas = feitas; S.i = feitas.length;
    S.certas = feitas.reduce(function (a, b) { return a + b; }, 0);
    perguntar(S.lista[S.i]);
  }
  function quadrinhos(r) { return r.split('').map(function (x) { return '<i class="' + (x === '1' ? 'ok' : 'erro') + '"><span class="fa ' + (x === '1' ? 'fa-check' : 'fa-xmark') + '"></span></i>'; }).join(''); }
  function diaFim() {
    carregar();
    var d = ninho.dia, n = d.r.replace(/0/g, '').length, r = null, k = '';
    if (S && S.modo === 'dia' && S.i >= 5 && d.ult !== d.d) {                 // acabou de fechar o de hoje
      var novas = S.certas; S.certas = n;
      r = { moedas: 2 * n };
      mexer(function () {
        ligaVirar();
        ninho.dia.seq++; ninho.dia.ult = ninho.dia.d;
        k = ninho.dia.seq % 7 === 0 ? 'dourado' : n === 5 ? 'pintado' : n >= 3 ? 'comum' : '';
        if (k) r.ovo = ovoPor(k, 'angatuba');
        fecharComum(r);
        somar('dias', 1); maior('seqDia', ninho.dia.seq);
      });
      creditar(r);
      S.certas = novas;
    }
    if (!S) S = { modo: 'dia', fase: '' };
    d = ninho.dia;
    fimTela({
      tit: n === 5 ? 'Gabaritou!' : n >= 3 ? 'Mandou bem!' : 'Amanhã tem mais', sub: 'Você acertou ' + n + ' de 5 no Desafio do Dia.', cat: 'angatuba', bom: !!r && n >= 4,
      meio: '<div class="qz-quadros">' + quadrinhos(d.r) + '</div>',
      moedas: r ? r.moedas : 0, r: r,
      blocos: (d.seq ? '<div class="qz-bloco">' + img(A + 'medalhas/fogo.webp') + '<p><b>' + (d.seq === 1 ? '1 dia' : d.seq + ' dias seguidos') + '.</b> ' + (d.seq % 7 === 0 && r ? 'Uma semana inteira! Ovo dourado.' : 'Faltam ' + (7 - d.seq % 7) + ' para o ovo dourado.') + '</p></div>' : '') +
        (r && r.ovo ? ovoBloco(r.ovo, k, 'angatuba') : '') + (r ? nivelBloco(r) + ligaBloco(r) : '<p class="qz-nota">As próximas 5 chegam à meia-noite.</p>'),
      botoes: bt('dia-share', null, 'qz-btn verde', '<i class="fa fa-share-nodes"></i> Desafiar alguém') + bt('praca', null, 'qz-btn qz-pri', 'Para a praça')
    });
  }
  function diaCompartilhar() {
    carregar();
    var d = ninho.dia, n = d.r.replace(/0/g, '').length, p = d.d.split('-');
    var t = 'Desafio do Dia, Quiz da Coruja (' + p[2] + '/' + p[1] + ')\n' + d.r.replace(/1/g, '🟩').replace(/0/g, '🟥') + ' ' + n + ' de 5' + (d.seq > 1 ? ' · ' + d.seq + ' dias seguidos' : '') + '\nFaz melhor? https://angatubaon.com.br';
    if (navigator.share) navigator.share({ text: t }).catch(function () {});
    else window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank', 'noopener');
  }

  /* ── SINO ── */
  function sinoToque() {
    var s = sinoEstado(), d = new Date();
    if (!s.aberto) { aviso('O sino toca de novo às ' + s.quando + 'h.'); clique(); return; }
    var q = sinoPergunta(d);
    if (!q) return;
    mexer(function () { ninho.sino.h = horaChave(d); });      // abriu, valeu: é uma chance por hora
    efeito('sino');
    sessao('sino', 1);
    perguntar(q);
  }

  /* ── TREINO ── */
  function treinoComecar(cat) {
    sessao('treino', 10);
    S.cat = cat;
    var n = xpNivel(prog.xp[cat]);
    S.plano = n < 3 ? [1, 1, 1, 2, 1, 2, 1, 2, 2, 3] : n < 6 ? [1, 2, 1, 2, 3, 1, 2, 3, 2, 3] : [1, 2, 3, 2, 3, 2, 3, 2, 3, 3];
    treinoProx();
  }
  function treinoProx() { perguntar(pegar(S.cat, S.plano[S.i], S.usadas)); }
  function treinoFim() {
    var r = { moedas: Math.floor(S.certas / 2) }, n = S.certas, cat = S.cat;
    mexer(function () { ligaVirar(); fecharComum(r); });
    creditar(r);
    var xp = num(prog.xp[cat]), nv = xpNivel(xp);
    fimTela({
      tit: n >= 9 ? 'Craque em ' + CATS[cat].nome + '!' : n >= 6 ? 'Bom treino!' : 'Treino feito', sub: 'Você acertou ' + n + ' de 10.', cat: cat, bom: n >= 8,
      meio: '<div class="qz-quadros">' + quadrinhos(S.marcas.join('')) + '</div>', moedas: r.moedas, r: r,
      blocos: nivelBloco(r) + '<div class="qz-bloco">' + img(CATS[cat].ico) + '<p><b>Nível ' + nv + '.</b> Faltam ' + mil(xpBase(nv + 1) - xp) + ' pontos para o próximo.</p></div>' + ligaBloco(r),
      botoes: bt('tema', cat, 'qz-btn qz-pri', 'Treinar de novo') + bt('treino', null, 'qz-btn claro', 'Outro tema')
    });
  }

  /* ── RELÂMPAGO ── */
  // Só perguntas curtas: são 8 segundos pra ler e responder.
  function curta(q) { return q.q.length + q.a.join('').length <= 100 && q.q.indexOf('Que filme') !== 0; }
  function relampagoComecar() { sessao('relampago', MAX_RELAMPAGO); relampagoProx(); }
  function relampagoProx() {
    var c = um(ORDEM.filter(function (k) { return k !== S.ultima; })), n = S.i < 8 ? 1 : S.i < 15 ? 2 : 3;
    perguntar(pegar(c, n, S.usadas, curta) || pegar('', n, S.usadas, curta));
  }
  function relampagoGravar() {
    var g = G(), rec = num(localStorage.getItem(K_REC)), r = { moedas: Math.floor(S.certas / 2) };
    r.bateu = S.pts > rec;
    if (r.bateu) { try { localStorage.setItem(K_REC, String(S.pts)); } catch (e) {} }
    mexer(function () { ligaVirar(); fecharComum(r); });
    creditar(r);
    if (g) g.rankSubmeter('relampago', S.pts);
    return r;
  }
  function relampagoFim() {
    var r = relampagoGravar(), n = S.certas, q = S.q, g = G(), pts = S.pts;
    fimTela({
      tit: n >= S.total ? 'Zerou o Relâmpago!' : r.bateu && n ? 'Novo recorde!' : mil(pts) + ' pontos', sub: (n === 1 ? '1 acerto' : n + ' acertos') + (r.bateu && n ? ' e ' + mil(pts) + ' pontos.' : '.'), cat: q.c, bom: r.bateu && n > 2,
      moedas: r.moedas, r: r,
      blocos: (n < S.total ? '<div class="qz-bloco">' + img(CATS[q.c].ico) + '<p>' + esc(q.q) + ' <b>' + esc(q.a[0]) + '.</b></p></div>' : '') + nivelBloco(r) + ligaBloco(r),
      botoes: bt('relampago', null, 'qz-btn qz-pri', 'Jogar de novo') + bt('praca', null, 'qz-btn claro', 'Para a praça'),
      pos: '<div class="rank-slot" id="rl-rank-slot" style="display:none;"></div>'
    });
    if (g) g.rankFimDeJogo('relampago', 'rl-rank-slot', pts);
  }

  /* ══════════════════════════════════════════════════════════════
     TOQUES (data-a → função) e TECLADO
  ══════════════════════════════════════════════════════════════ */
  var ACOES = {
    sair: function () { if (typeof window._voltarAoMenu === 'function') window._voltarAoMenu(); },
    praca: function () { clique(); praca(); },
    show: function () { showComecar(); },
    dia: function () { clique(); diaComecar(); },
    relampago: function () { clique(); relampagoComecar(); },
    treino: function () { clique(); treino(); },
    tema: function (v) { clique(); treinoComecar(v); },
    album: function () { clique(); album(); },
    liga: function () { clique(); liga(); },
    'liga-aba': function (v) { clique(); liga(v); },
    entrar: function () { var g = G(); if (g) g.abrirLogin('Entre para disputar a liga da cidade.'); },
    ajuda: ajuda,
    sino: sinoToque,
    mora: moraToque,
    ovo: function (v) { ovoVer(+v); },
    vaga: function () { aviso('Vaga livre. Chegue a 4 acertos no Show para ganhar um ovo.'); },
    acelerar: function (v) { ovoAcelerar(+v); },
    racha: racha,
    proximo: proximoOvo,
    pronto: praca,
    levar: levar,
    ficha: ficha,
    fechar: function () { clique(); capaFechar(); },
    'fechar-praca': function () { clique(); praca(); },
    carta: function (v) { cartaToque(+v); },
    op: function (v) { responder(+v); },
    aj: ajudaUsar,
    parar: function () { if (S && S.fase === 'escolha' && S.certas) { som('comprar', 'bonus', 0.6); showFim('parou'); } },
    'show-fim': function () { if (S) showFim(S.saida || 'errou'); },
    'dia-prox': function () { if (S && S.fase === 'revelado') perguntar(S.lista[S.i]); },
    'dia-fim': diaFim,
    'dia-share': diaCompartilhar,
    'treino-prox': function () { if (S && S.fase === 'revelado') treinoProx(); },
    'treino-fim': function () { if (S && S.fase === 'revelado') treinoFim(); },
    recarregar: function () { preparar(); }
  };
  function aoTocar(e) {
    var b = e.target.closest && e.target.closest('[data-a]');
    if (b && raiz.contains(b) && !b.disabled) {
      var f = ACOES[b.getAttribute('data-a')];
      if (f) f(b.getAttribute('data-v'));
      return;
    }
    // toque fora do cartão fecha o que é só consulta
    var nome = elCapa.getAttribute('data-capa');
    if (e.target.parentNode === elCapa && (nome === 'ficha' || nome === 'ovo' || nome === 'ajuda')) capaFechar();
  }
  function aoTeclar(e) {
    if (!aberto || pausado || e.ctrlKey || e.metaKey || e.altKey || !S || S.fase !== 'pergunta') return;
    var k = String(e.key).toLowerCase(), i = '1234'.indexOf(k);
    if (i < 0) i = 'abcd'.indexOf(k);
    if (k.length === 1 && i >= 0 && i < S.ops.length) { e.preventDefault(); responder(i); }
  }

  /* ══════════════════════════════════════════════════════════════
     CONTROLE (Gamepad API, layout "standard" — Ipega 9076)
       analógico esq. / D-pad .... movem o foco
       A (0) ..................... escolhe
       B (1) ..................... volta (na pergunta: pausa)
       X / Y / RB (2, 3, 5) ...... Corta 2 / Pular / Plateia
       Start (9) ................. pausa
  ══════════════════════════════════════════════════════════════ */
  var PAD = { on: false, usado: false, antes: {}, ctx: '', foco: null, desde: {}, rep: {} };
  function padLista() {
    var out = [];
    try { var l = navigator.getGamepads ? navigator.getGamepads() : []; for (var i = 0; i < l.length; i++) if (l[i] && l[i].connected !== false) out.push(l[i]); } catch (e) {}
    return out;
  }
  function padBt(gp, b) { var x = gp.buttons && gp.buttons[b]; return !!x && (x.pressed || x.value > 0.5); }
  function padLimpar() { var l = document.querySelectorAll('#' + TELA + ' .qz-foco'); for (var i = 0; i < l.length; i++) l[i].classList.remove('qz-foco'); }
  function padFocar(b) {
    padLimpar(); PAD.foco = b;
    if (!b) return;
    b.classList.add('qz-foco');
    if (b.closest('.qz-rolo, .qz-capa, .qz-painel, .qz-pe')) b.scrollIntoView({ block: 'nearest' });
  }
  function padCaixa() {
    var m = M();
    if (m && m.aberto && m.aberto(TELA)) return document.querySelector('#' + TELA + ' .jm-overlay .jm-caixa');
    return elCapa.classList.contains('on') ? elCapa : elTela;
  }
  function padItens(cx) {
    return Array.prototype.slice.call(cx.querySelectorAll('button')).filter(function (b) { return b.offsetParent !== null && !b.disabled; });
  }
  function padMover(l, atual, n) {
    var r0 = atual.getBoundingClientRect(), cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2;
    var horiz = n === 'dir' || n === 'esq', melhor = null, nota = Infinity, alinhado = false;
    for (var i = 0; i < l.length; i++) {
      if (l[i] === atual) continue;
      var q = l[i].getBoundingClientRect(), dx = q.left + q.width / 2 - cx, dy = q.top + q.height / 2 - cy;
      var frente = n === 'dir' ? dx : n === 'esq' ? -dx : n === 'baixo' ? dy : -dy;
      if (frente <= 4) continue;
      var al = horiz ? (q.top < r0.bottom && q.bottom > r0.top) : (q.left < r0.right && q.right > r0.left);
      if (horiz && !al) continue;
      var v = al ? frente : frente + (horiz ? Math.abs(dy) : Math.abs(dx)) * 2;
      if ((al && !alinhado) || (al === alinhado && v < nota)) { nota = v; melhor = l[i]; alinhado = al; }
    }
    return melhor || atual;
  }
  function padVoltar() {
    var m = M();
    if (m && m.aberto && m.aberto(TELA)) { m.fechar(TELA, true); return; }
    var nome = elCapa.getAttribute('data-capa');
    if (nome === 'ficha' || nome === 'ovo' || nome === 'ajuda') { capaFechar(); return; }
    if (nome) return;
    if (cena === 'praca' || cena === 'carregando') { ACOES.sair(); return; }
    if (cena === 'jogo' && S && S.fase !== 'fim') { if (m && m.abrir) m.abrir(TELA); return; }
    praca();
  }
  function padPoll() {
    var pads = padLista();
    if (!pads.length) { if (PAD.on) { PAD.on = PAD.usado = false; padLimpar(); PAD.foco = null; raiz.classList.remove('qz-pad'); } return; }
    PAD.on = true;
    var st = {};
    pads.forEach(function (gp) {
      var ax = gp.axes || [], x = ax[0] || 0, y = ax[1] || 0;
      [['a', 0], ['b', 1], ['x', 2], ['y', 3], ['rb', 5], ['start', 9]].forEach(function (p) { if (padBt(gp, p[1])) st[p[0]] = true; });
      if (padBt(gp, 12) || y < -0.6) st.cima = true;
      if (padBt(gp, 13) || y > 0.6) st.baixo = true;
      if (padBt(gp, 14) || x < -0.6) st.esq = true;
      if (padBt(gp, 15) || x > 0.6) st.dir = true;
    });
    var an = PAD.antes, cx = padCaixa(), l = cx ? padItens(cx) : [];
    PAD.antes = st;
    if (!PAD.usado) {                            // só mostra o foco depois do 1º botão do controle
      if (!Object.keys(st).length) return;
      PAD.usado = true; raiz.classList.add('qz-pad');
    }
    if (!l.length) return;
    if (!PAD.foco || l.indexOf(PAD.foco) < 0) {
      padFocar(cx.querySelector('.qz-pri:not([disabled]), [data-jm="continuar"]') || l[0]);
      if (st.a) { PAD.antes.a = true; return; }  // o A que trouxe a pessoa até aqui não conta
    }
    var agora = performance.now();
    ['cima', 'baixo', 'esq', 'dir'].forEach(function (n) {
      if (st[n] && !an[n]) { PAD.desde[n] = PAD.rep[n] = agora; padFocar(padMover(l, PAD.foco, n)); }
      else if (st[n] && agora - PAD.desde[n] > 420 && agora - PAD.rep[n] > 130) { PAD.rep[n] = agora; padFocar(padMover(l, PAD.foco, n)); }
    });
    if (st.b && !an.b) { padVoltar(); return; }
    if (st.start && !an.start) {
      var m = M();
      if (m && m.aberto && m.aberto(TELA)) m.fechar(TELA, true);
      else if (S && cena === 'jogo' && S.fase !== 'fim' && m && m.abrir) m.abrir(TELA);
      else if (PAD.foco) PAD.foco.click();
      return;
    }
    if (S && S.modo === 'show' && S.fase === 'pergunta' && !pausado) {
      if (st.x && !an.x) { ajudaUsar('corta'); return; }
      if (st.y && !an.y) { ajudaUsar('pular'); return; }
      if (st.rb && !an.rb) { ajudaUsar('plateia'); return; }
    }
    if (st.a && !an.a && PAD.foco) PAD.foco.click();
  }

  /* ══════════════════════════════════════════════════════════════
     LAÇO, PAUSA, ABRIR E FECHAR
  ══════════════════════════════════════════════════════════════ */
  var _raf = 0, _ult = 0, _meio = 0;
  function laco(t) {
    if (!aberto) return;
    _raf = requestAnimationFrame(laco);
    var dt = Math.min(0.25, Math.max(0, (t - _ult) / 1000)); _ult = t;
    padPoll();
    if (!aberto) return;
    if (S && S.fase === 'pergunta' && S.T && !pausado) {
      S.t -= dt;
      var el = $('qz-tempo'), s = Math.ceil(S.t);
      if (el) { el.firstChild.style.transform = 'scaleX(' + Math.max(0, S.t / S.T).toFixed(4) + ')'; el.classList.toggle('fim', S.t <= 5); }
      if (s !== S.tic) {
        S.tic = s;
        if (S.t > 0 && S.modo !== 'relampago') {
          if (S.t <= 5) som(S.modo === 'show' && S.certas >= PASSO ? 'quiz-coracao' : 'contagem-tick', 'toque', 0.5);
          else if (S.modo === 'show' && S.certas >= PASSO) efeito('pulso', s % 2);   // do 1º ninho em diante o clima aperta
        }
      }
      if (S.t <= 0) responder(-1);
    }
    _meio += dt;
    if (_meio >= 0.5) { _meio = 0; tique(); }
  }

  function pausar() { pausado = true; if (S) S.pausaEm = Date.now(); raiz.classList.add('qz-pausado'); }
  function continuar() {
    pausado = false;
    raiz.classList.remove('qz-pausado');
    // Ficou um tempo fora no meio da pergunta? Troca a pergunta (senão dava pra pesquisar a resposta).
    if (S && S.fase === 'pergunta' && (S.modo === 'show' || S.modo === 'treino') && Date.now() - num(S.pausaEm) > 5000) {
      var q = pegar(S.q.c, S.q.n, S.usadas);
      if (q) { aviso('Trocamos a pergunta enquanto você estava fora.'); perguntar(q, S.ouro); }
    }
  }
  // No Relâmpago não tem pausa: sair do app no meio da pergunta gasta o tempo.
  var _saiuEm = 0;
  function aoOcultar() {
    if (!aberto || !S || S.modo !== 'relampago') return;
    if (document.hidden) _saiuEm = Date.now();
    else if (_saiuEm) { if (S.fase === 'pergunta') S.t -= (Date.now() - _saiuEm) / 1000; _saiuEm = 0; }
  }
  function menuRegistrar() {
    var m = M();
    if (!m) return;
    m.registrar(TELA, {
      podePausar: function () { return !(S && S.modo === 'relampago'); },
      pausar: pausar, continuar: continuar,
      descricao: function () {
        if (!S) return '';
        if (S.modo === 'relampago') return 'O Relâmpago não para: o tempo continua correndo.';
        if (S.modo === 'show') return S.seguro ? 'Se sair agora, você leva as ' + moedasTxt(S.seguro) + ' garantidas e o ovo.' : 'Se sair agora, o pote fica para trás.';
        return S.modo === 'dia' ? 'Pode sair: o desafio continua de onde parou.' : S.modo === 'sino' ? 'Se sair agora, perde a pergunta desta hora.' : '';
      },
      opcoes: function () {
        var on = !!ninho.op.relogio, g = G(), lv = leve();
        return [
          { icone: 'fa-clock', rotulo: on ? 'Relógio ligado' : 'Sem relógio', ativo: on, acao: function () {
            mexer(function () { ninho.op.relogio = on ? 0 : 1; });
            if (on && S && S.fase === 'pergunta' && S.modo !== 'relampago') { S.T = 0; var e = $('qz-tempo'); if (e) e.style.visibility = 'hidden'; }
          } },
          { icone: 'fa-bolt', rotulo: lv ? 'Efeitos leves' : 'Efeitos completos', ativo: !lv, acao: function () { if (g && g.efeitos) g.efeitos.definirLeves(!lv); raiz.classList.toggle('qz-leve', leve()); } }
        ];
      }
    });
  }

  function montar() {
    raiz.className = 'qz';
    raiz.innerHTML = '<div class="qz-tela" id="qz-tela"></div><div class="qz-capa" id="qz-capa"></div><div class="qz-aviso" id="qz-aviso" role="status"></div>';
    elTela = $('qz-tela'); elCapa = $('qz-capa'); elAviso = $('qz-aviso');
    raiz.addEventListener('click', aoTocar);
    raiz.addEventListener('pointerdown', function () { if (PAD.usado) { PAD.usado = false; padLimpar(); PAD.foco = null; raiz.classList.remove('qz-pad'); } });
    document.addEventListener('keydown', aoTeclar);
    document.addEventListener('visibilitychange', aoOcultar);
  }

  function preparar() {
    raiz = $('quiz-root');
    if (!raiz) return;
    if (!elTela) montar();
    aberto = true; pausado = false; S = null; C = null;
    raiz.classList.toggle('qz-leve', leve());
    menuRegistrar();
    var g = G();
    if (g && g.som) g.som.precarregar(['quiz-certa', 'quiz-errada', 'quiz-coracao', 'contagem-tick', 'quiz-plateia', 'voo-quebra', 'insignia', 'pega-pegou', 'card-abrir', 'baralho-jogar', 'baralho-distribuir', 'pega-combo']);
    mexer(function () {
      ligaVirar(); diaHoje();
      if (!num(prog.tot.oi)) {                   // 1ª visita: um ovo da cidade já pronto, de boas-vindas
        prog.tot.oi = 1;
        if (!quantas() && !ninho.ovos.length) ninho.ovos.push({ k: 'comum', c: 'angatuba', n: Date.now(), p: Date.now() });
      }
    });
    trocar('carregando', '<div class="qz-carregando">' + img('/webp/owl-idea.webp') + '<p>Arrumando a praça…</p></div>');
    cancelAnimationFrame(_raf); _ult = performance.now(); _raf = requestAnimationFrame(laco);
    bancoCarregar().then(function () { if (aberto && cena === 'carregando') praca(); }).catch(function () {
      if (!aberto) return;
      trocar('carregando', '<div class="qz-carregando">' + img('/webp/owl-offline.webp') + '<p>As perguntas não chegaram. Confira a internet e tente de novo.</p>' + bt('recarregar', null, 'qz-btn qz-pri', 'Tentar de novo') + bt('sair', null, 'qz-btn claro', 'Voltar aos jogos') + '</div>');
    });
  }

  // Saiu do jogo (botão voltar, hub fechado…). Partida no meio não se perde:
  // o Show paga o que estava garantido e o Relâmpago vale o que já fez.
  function parar() {
    if (!aberto) return;
    aberto = false;
    cancelAnimationFrame(_raf); timersLimpar();
    if (S && S.certas && S.fase && S.fase !== 'fim') {
      if (S.modo === 'show') {
        var r = showFechar('saiu');
        if (r.total && typeof showToastSimples === 'function') showToastSimples('Show na Praça: ' + moedasTxt(r.total) + ' garantidas' + (r.ovo && !r.ovo.cheio ? ' e um ovo no ninho.' : '.'), ovoImg({ k: r.k || 'comum', c: r.cat }));
      } else if (S.modo === 'relampago') relampagoGravar();
    }
    S = null; C = null; pausado = false;
    raiz.classList.remove('qz-pausado');
    capaFechar();
    elTela.innerHTML = ''; cena = '';
  }

  window.QuizGame = { preparar: preparar, parar: parar };
})();
