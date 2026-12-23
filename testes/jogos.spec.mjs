// Hub de jogos: dia da ofensiva (vira à meia-noite de Brasília) e tela acesa.
import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "block" });

async function abrirHub(page, agora, streak) {
  await page.clock.install({ time: new Date(agora) });
  await page.route(url => url.hostname !== "localhost", rota => rota.abort());
  await page.addInitScript(s => {
    localStorage.setItem("angatuba_cliente_onboarded_v3", "1");
    if (s && !localStorage.getItem("angatuba_streak")) localStorage.setItem("angatuba_streak", JSON.stringify(s));
    window.__acesa = 0;
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: {
      request: async () => {
        window.__acesa++;
        const w = new EventTarget();
        w.release = async () => { window.__acesa--; w.dispatchEvent(new Event("release")); };
        window.__soltar = w.release;
        return w;
      }
    } });
  }, streak);
  await page.goto("/");
  await page.addScriptTag({ url: "/Jogos/hub.min.js" });
  await page.waitForFunction(() => !!window.AngatubaGames);
}
const jogar = page => page.evaluate(() => { AngatubaGames.registrarOfensiva(); return JSON.parse(localStorage.getItem("angatuba_streak")).dias; });
const diaUTC = iso => Math.floor(Date.parse(iso) / 86400000);

test("22h e 9h do dia seguinte contam como dois dias", async ({ page }) => {
  await abrirHub(page, "2026-12-23T22:00:00-03:00", null);
  expect(await jogar(page)).toBe(1);
  await page.clock.setSystemTime(new Date("2026-12-23T23:59:00-03:00"));
  expect(await jogar(page)).toBe(1);
  await page.clock.setSystemTime(new Date("2026-12-24T09:00:00-03:00"));
  expect(await jogar(page)).toBe(2);
});

test("20h e 22h do mesmo dia contam como um só", async ({ page }) => {
  await abrirHub(page, "2026-12-23T20:00:00-03:00", null);
  expect(await jogar(page)).toBe(1);
  await page.clock.setSystemTime(new Date("2026-12-23T22:00:00-03:00"));
  expect(await jogar(page)).toBe(1);
});

test("a sequência de quem já tinha continua, e pular um dia ainda zera", async ({ page }) => {
  // Gravado pela versão antiga às 22h do dia 23 (que ela contava como dia 24)
  await abrirHub(page, "2026-12-23T22:30:00-03:00", { dias: 12, ultimoDia: diaUTC("2026-12-23T22:00:00-03:00") });
  expect(await jogar(page)).toBe(12);
  await page.clock.setSystemTime(new Date("2026-12-25T10:00:00-03:00"));
  expect(await jogar(page)).toBe(13);
  await page.clock.setSystemTime(new Date("2026-12-27T10:00:00-03:00"));
  expect(await jogar(page)).toBe(1);
});

test("quem jogou de dia na versão antiga ganha mais um no dia seguinte", async ({ page }) => {
  await abrirHub(page, "2026-12-24T08:00:00-03:00", { dias: 5, ultimoDia: diaUTC("2026-12-23T15:00:00-03:00") });
  expect(await jogar(page)).toBe(6);
});

test("a tela fica acesa só com jogo aberto", async ({ page }) => {
  await abrirHub(page, "2026-12-23T15:00:00-03:00", null);
  const acesa = () => page.evaluate(() => window.__acesa);
  expect(await acesa()).toBe(0);
  await page.evaluate(() => _abrirJogo("cobrinha"));
  await expect.poll(acesa).toBe(1);
  // O sistema soltou (troca de app); ao voltar, pede de novo
  await page.evaluate(() => window.__soltar());
  await expect.poll(acesa).toBe(0);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(acesa).toBe(1);
  await page.evaluate(() => AngatubaGames.voltarAoMenu());
  await expect.poll(acesa).toBe(0);
});
