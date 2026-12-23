// Páginas das lojas (/loja/nome--id/): gera com lojas de mentira numa pasta
// temporária e confere o que entra, o que fica de fora e o texto perigoso.
import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const LOJAS = [
  { nome: "Pizzaria do Zé & Cia.", categoria: "pizzaria", sub: "pizzas", wpp: "5500000000001", endereco: "Rua A, 1", fazEntrega: true,
    foto: "https://res.cloudinary.com/x/image/upload/v1/a.jpg", maps: "javascript:alert(1)", horarioTexto: "Seg-Sex 18:00-23:00 | Sáb 18:00-00:00",
    cardapio: [
      { nome: "Calabresa", preco: 35, categoria: "Pizzas", grupos: [{ min: 1 }] },
      { nome: "<script>alert(1)</script>", descricao: '"><img src=x onerror=alert(2)>', preco: "8", categoria: "</ul>" }] },
  { nome: 'Exemplo "</script><b>', categoria: "lanches", wpp: "5500000000002", foto: "http://inseguro.com/a.jpg", cardapio: [] },
  { nome: "Sem Autorização", categoria: "mercado", wpp: "5500000000003", cardapio: [] }
];
let dir;
const gerar = (lista, dados = { status: "ok", data: LOJAS }) => {
  writeFileSync(join(dir, "l.json"), JSON.stringify(lista));
  writeFileSync(join(dir, "d.json"), JSON.stringify(dados));
  return execFileSync("node", ["ferramentas/lojas-paginas.mjs", "--dados", join(dir, "d.json"), "--lista", join(dir, "l.json"), "--saida", dir], { stdio: "pipe" }).toString();
};
const ZE = { nome: "Zé", id: "d7x2eq" }, EX = { nome: "Ex", id: "cxxgpr", exemplo: true };
const pagina = slug => readFileSync(join(dir, "loja", slug, "index.html"), "utf8");
const mapa = () => readFileSync(join(dir, "sitemap.xml"), "utf8");

test.beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "lojas-"));
  writeFileSync(join(dir, "sitemap.xml"), readFileSync("sitemap.xml"));
});
test.afterEach(() => rmSync(dir, { recursive: true }));

test("só entra loja autorizada, e a de exemplo fica fora do Google", () => {
  gerar([ZE, EX]);
  expect(readdirSync(join(dir, "loja")).sort()).toEqual(["exemplo-script-b--cxxgpr", "pizzaria-do-ze-cia--d7x2eq"]);
  expect(pagina("exemplo-script-b--cxxgpr")).toContain('content="noindex"');
  expect(mapa()).toContain("/loja/pizzaria-do-ze-cia--d7x2eq/");
  expect(mapa()).not.toContain("cxxgpr");
  // Rodar de novo não duplica; tirar da lista remove a página e o endereço do mapa
  gerar([ZE, EX]);
  expect(mapa().match(/\/loja\//g)).toHaveLength(1);
  gerar([EX]);
  expect(existsSync(join(dir, "loja", "pizzaria-do-ze-cia--d7x2eq"))).toBe(false);
  expect(mapa()).toBe(readFileSync("sitemap.xml", "utf8").replace(/ {2}<url>\s*<loc>[^<]*\/loja\/[^<]*<\/loc>\s*<\/url>\n/g, ""));
});

test("lista vazia ou com erro não apaga nada", () => {
  gerar([ZE]);
  expect(() => gerar([ZE], { status: "ok", data: [] })).toThrow();
  expect(() => gerar([ZE], { status: "erro" })).toThrow();
  expect(existsSync(join(dir, "loja", "pizzaria-do-ze-cia--d7x2eq", "index.html"))).toBe(true);
});

test("texto do lojista não vira código, e a prévia tem nome e foto", async ({ page }) => {
  gerar([ZE, EX]);
  let alerta = false;
  page.on("dialog", d => { alerta = true; d.dismiss(); });
  await page.route(u => u.hostname !== "localhost", r => r.abort());
  for (const slug of ["exemplo-script-b--cxxgpr", "pizzaria-do-ze-cia--d7x2eq"]) {
    await page.route("**/loja/" + slug + "/", r => r.fulfill({ contentType: "text/html", body: pagina(slug) }));
    await page.goto("/loja/" + slug + "/");
    expect(() => JSON.parse(pagina(slug).split('ld+json">')[1].split("</script>")[0])).not.toThrow();
  }
  expect(alerta).toBe(false);
  await expect(page.locator("h1")).toHaveText("Pizzaria do Zé & Cia.");
  await expect(page.locator("li")).toHaveCount(2);
  await expect(page.locator("li").first()).toContainText("a partir de R$ 35,00");
  await expect(page.locator("a[href^='javascript']")).toHaveCount(0);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "Pizzaria do Zé & Cia.");
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /w_1200,h_630.*a\.jpg$/);
  await expect(page.locator("body")).toContainText("Seg-Sex 18:00-23:00");
  await expect(page.locator("body")).not.toContainText(/aberto agora/i);
  expect(pagina("exemplo-script-b--cxxgpr")).not.toContain("inseguro.com");
});

test("o endereço da página é o mesmo do link do app, e o link compartilhado abre o app", async ({ page }) => {
  gerar([ZE]);
  await page.route(u => u.hostname !== "localhost", r => r.abort());
  await page.goto("/");
  const doApp = await page.evaluate(l => lojaHash(l.nome, l.wpp), LOJAS[0]);
  expect(existsSync(join(dir, "loja", doApp))).toBe(true);
  await page.route("**/loja/" + doApp + "/?app", r => r.fulfill({ contentType: "text/html", body: pagina(doApp) }));
  await page.goto("/loja/" + doApp + "/?app#cardapio");
  await page.waitForURL("/#" + doApp + "/cardapio");
  // Loja sem página: o 404 leva para o app do mesmo jeito
  await page.goto("/loja/outra-loja--abc123/?app");
  await page.waitForURL("/#outra-loja--abc123");
  await page.goto("/nao-existe");
  await expect(page.locator("h1")).toHaveText("Essa página não existe");
});
