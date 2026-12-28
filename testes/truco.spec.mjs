// Truco contra a Coruja: ela pede truco por conta própria e responde ao pedido.
import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "block" });

// Abre a mesa sozinha, com uma sala de mentira no lugar do Firebase.
async function abrirMesa(page, jogo, sorte) {
  await page.route(url => url.hostname !== "localhost", rota => rota.abort());
  await page.goto("/offline.html");
  await page.evaluate(() => { document.body.innerHTML = '<div id="mesa" style="height:100vh"></div>'; });
  await page.addStyleTag({ url: "/styles.min.css" });
  await page.addStyleTag({ url: "/Jogos/truco.css" });
  await page.evaluate(() => {
    window.AngatubaBaralho = { registrarModo: (nome, modo) => { window.__modo = modo; } };
    window.firebase = { database: { ServerValue: { TIMESTAMP: 0 } } };
  });
  await page.addScriptTag({ url: "/Jogos/truco.min.js" });
  await page.evaluate(({ jogo, sorte }) => {
    let ouvinte = null;
    Math.random = () => sorte;
    const acoes = {
      on: (_, cb) => { ouvinte = cb; }, off() {},
      push: a => { setTimeout(() => ouvinte({ val: () => a, key: "k" })); return Promise.resolve(); },
      child: () => ({ remove: () => Promise.resolve() })
    };
    const sala = { maxJogadores: 1, status: "jogando", jogadores: { eu: { nome: "Bruno", seat: 0 } }, game: jogo };
    window.__modo.iniciar({
      uid: "eu", souAnfitriao: true, container: document.getElementById("mesa"),
      salaSnapshot: () => sala, onSala() {},
      salaRef: { child: n => n === "acoes" ? acoes : { set: g => { window.__jogo = JSON.parse(JSON.stringify(g)); return Promise.resolve(); } } }
    });
  }, { jogo, sorte });
}

// Vira 4 de ouros: a manilha é o 5. A Coruja (assento 1) é a primeira a jogar.
const jogoBase = (maoCoruja, extra) => ({
  pontuacao: { A: 3, B: 4 }, maoAtual: 1, historico: [], maos: { eu: ["4C", "6E", "QO"], _bot_coruja: maoCoruja },
  vira: "4O", manilha: "5", rodadaAtual: 0, vez: "_bot_coruja", liderVaza: "_bot_coruja", apostaAtual: 1, timeDaMao: "B", ...extra
});

test("com mão forte a Coruja pede truco, e a mão segue valendo 3 se eu aceitar", async ({ page }) => {
  await abrirMesa(page, jogoBase(["5P", "5C", "3E"]), 0.01);
  await expect(page.locator(".trc-overlay-legenda")).toHaveText(/Coruja.*pediu/);
  if (process.env.GUARDAR) await page.screenshot({ path: process.env.GUARDAR + "/truco.png" });
  await page.locator(".trc-btn-aceitar").click();
  // Depois do aceite ela joga a carta dela
  await page.waitForFunction(() => (window.__jogo.cartasNaMesa || []).length === 1);
  expect(await page.evaluate(() => window.__jogo.apostaAtual)).toBe(3);
});

test("se eu correr, ela ganha só o ponto que já valia", async ({ page }) => {
  await abrirMesa(page, jogoBase(["5P", "5C", "3E"]), 0.01);
  await page.locator(".trc-btn-correr").click();
  await page.waitForFunction(() => window.__jogo.pontuacao.B === 5);
});

test("ela também joga sem pedir", async ({ page }) => {
  await abrirMesa(page, jogoBase(["5P", "5C", "3E"]), 0.99);
  await page.waitForFunction(() => window.__jogo && (window.__jogo.cartasNaMesa || []).length === 1);
  expect(await page.evaluate(() => window.__jogo.pedidoTruco)).toBeFalsy();
});

test("na mão de 11 ela não pode pedir", async ({ page }) => {
  await abrirMesa(page, jogoBase(["5P", "5C", "3E"], { maoEspecial: "onze", apostaAtual: 3, pontuacao: { A: 11, B: 4 } }), 0.01);
  await page.waitForFunction(() => window.__jogo && (window.__jogo.cartasNaMesa || []).length === 1);
  expect(await page.evaluate(() => window.__jogo.pedidoTruco)).toBeFalsy();
});

test("não corre quando correr entrega a partida", async ({ page }) => {
  await abrirMesa(page, jogoBase(["4P", "4E", "6P"], {
    vez: "eu", pontuacao: { A: 9, B: 4 }, apostaAtual: 3, ultimoTimeAumentou: "B",
    pedidoTruco: { de: "eu", time: "A", valor: 6, frase: "SEIS!" }
  }), 0.5);
  await page.waitForFunction(() => window.__jogo && window.__jogo.apostaAtual === 6);
});
