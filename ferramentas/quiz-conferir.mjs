#!/usr/bin/env node
/* Confere o banco de perguntas do Quiz da Coruja (formato, repetidas,
   tamanho que cabe na tela). Rode depois de mexer no arquivo:
     node ferramentas/quiz-conferir.mjs
   Sai com erro se alguma linha não puder ser lida pelo jogo. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
// usa o mesmo arquivo que o jogo carrega
const quiz = readFileSync(join(RAIZ, "Jogos", "quiz.js"), "utf8");
const nome = /BANCO_URL = AQ \+ '([^']+)'/.exec(quiz)[1];
const texto = readFileSync(join(RAIZ, "Jogos", "assets", "quiz", nome), "utf8");
const TEMAS = ["mundo", "historia", "ciencia", "arte", "telinha", "esporte", "roca", "angatuba"];

let tema = "", erros = 0, avisos = 0;
const vistas = new Set(), conta = {};
const erro = (n, m) => { erros++; console.error(`✖ linha ${n}: ${m}`); };
const aviso = (n, m) => { avisos++; console.warn(`  ⚠ linha ${n}: ${m}`); };

texto.split(/\r?\n/).forEach((linha, i) => {
  const n = i + 1, l = linha.trim();
  if (!l || l.startsWith("#")) return;
  const m = /^\[(\w+)\]$/.exec(l);
  if (m) { tema = m[1]; if (!TEMAS.includes(tema)) erro(n, `tema desconhecido [${tema}]`); return; }
  const f = l.split("|").map(s => s.trim());
  if (!tema) return erro(n, "pergunta antes do primeiro [tema]");
  if (f.length !== 5 && f.length !== 7) return erro(n, `tem ${f.length} partes; o certo é 7 (4 alternativas) ou 5 (verdadeiro ou mentira)`);
  const [nivel, pergunta] = f, alts = f.slice(2, -1), curiosidade = f.at(-1);
  if (!/^[123]$/.test(nivel)) erro(n, `nível "${nivel}" (use 1, 2 ou 3)`);
  if (f.some(x => !x)) erro(n, "tem uma parte vazia");
  if (new Set(alts.map(a => a.toLowerCase())).size !== alts.length) erro(n, "alternativa repetida");
  if (alts.length === 2 && [...alts].sort().join() !== "Mentira,Verdade") erro(n, "com 2 alternativas, elas têm que ser Verdade e Mentira");
  const chave = pergunta.toLowerCase().replace(/[\s.,;:!?"“”]+/g, "");
  if (vistas.has(chave)) erro(n, `pergunta repetida: ${pergunta}`);
  vistas.add(chave);
  if (pergunta.length > 88) aviso(n, `pergunta com ${pergunta.length} letras (até 88 fica bom)`);
  alts.filter(a => a.length > 36).forEach(a => aviso(n, `alternativa comprida: ${a}`));
  if (curiosidade.length > 92) aviso(n, `curiosidade com ${curiosidade.length} letras (até 92)`);
  conta[tema] ??= [0, 0, 0]; conta[tema][nivel - 1]++;
});

console.log(`${nome}: ${vistas.size} perguntas`);
for (const t of TEMAS) {
  const c = conta[t] || [0, 0, 0];
  console.log(`  ${t.padEnd(9)} ${String(c[0] + c[1] + c[2]).padStart(3)}  (fácil ${c[0]}, média ${c[1]}, difícil ${c[2]})`);
  if (c.some(x => x < 3)) aviso(0, `${t}: menos de 3 perguntas em algum nível, o Show vai repetir`);
}
if (erros) { console.error(`✖ ${erros} erro(s).`); process.exit(1); }
console.log(avisos ? `✔ Sem erros, ${avisos} aviso(s).` : "✔ Tudo certo.");
