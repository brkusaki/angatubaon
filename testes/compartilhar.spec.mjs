// Compartilhar da tela da loja (cliente) e cabeçalho em tela estreita.
import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "block" });
const LOJAS = ["Com Página", "Sem Página"].map((nome, i) => ({
  id: "t" + i, nome, categoria: "lanches", plano: "GRATIS", sub: "Lanches", tags: "", wpp: "550000000000" + (i + 1), cardapio: []
}));

test.beforeEach(async ({ page }) => {
  await page.route(url => url.hostname !== "localhost", rota =>
    rota.request().url().includes("script.google.com") ? rota.fulfill({ json: { status: "ok", data: LOJAS } }) : rota.abort());
  await page.route("**/loja/com-pagina--*/", r => r.fulfill({ body: "" }));
  await page.addInitScript(() => {
    localStorage.setItem("angatuba_cliente_onboarded_v3", "1");
    Object.defineProperty(navigator, "share", { configurable: true, value: async d => { window.__share = d; } });
  });
  await page.goto("/");
  await expect(page.locator("#store-list")).toContainText("Com Página");
});

async function compartilhar(page, nome) {
  const resposta = page.waitForResponse(r => r.url().includes("/loja/"));
  const i = await page.evaluate(n => { const k = LOJAS.findIndex(l => l.nome === n); abrirDetalhes(k); return k; }, nome);
  await resposta;
  await page.waitForTimeout(50);
  await page.evaluate(k => detalhesCompartilhar(k), i);
  return page.evaluate(() => window.__share);
}

test("loja com página manda o link que mostra foto na prévia", async ({ page }) => {
  const d = await compartilhar(page, "Com Página");
  expect(d.url).toMatch(/\/loja\/com-pagina--[a-z0-9]+\/\?app$/);
  expect(d.text).toContain(d.url);
});

test("loja sem página continua com o link antigo", async ({ page }) => {
  expect((await compartilhar(page, "Sem Página")).url).toMatch(/\/#sem-pagina--[a-z0-9]+$/);
});

for (const largura of [320, 360, 390]) {
  test(`cabeçalho cabe em ${largura} px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 700 });
    const b = await page.locator("#theme-toggle-btn").boundingBox();
    expect(b.x + b.width).toBeLessThanOrEqual(largura - 12);
  });
}
