// Painel do lojista: recorte da foto, cartaz com QR e sugestão de feriados.
// Loja de mentira: nenhuma resposta vem do Apps Script nem do Cloudinary.
import { test, expect } from "@playwright/test";
import fs from "node:fs";

test.use({ serviceWorkers: "block" });

const LOJA = {
  nome: "Lanchonete Teste", ramo: "Lanches", categoria: "lanches", wpp: "5500000000001", plano: "PRO", statusLoja: "",
  logo: "/icons/icon-192.png", foto: "", diasFechados: "2027-01-01", tags: "", endereco: "Rua das Corujas, 10"
};
let pedidos;

test.beforeEach(async ({ page }) => {
  pedidos = [];
  await page.clock.setFixedTime(new Date("2026-12-28T10:00:00-03:00"));
  await page.route(url => url.hostname !== "localhost", async rota => {
    const r = rota.request(), url = r.url();
    if (url.includes("cloudinary.com")) {
      pedidos.push({ action: "envio", corpo: r.postDataBuffer() });
      return rota.fulfill({ json: { secure_url: "https://res.cloudinary.com/teste/logo.jpg" } });
    }
    if (!url.includes("script.google.com")) return rota.abort();
    if (r.method() === "GET") return rota.fulfill({ json: { status: "ok", data: [{ id: "t1", ...LOJA, cardapio: [{ id: "i1", nome: "X-Burger", preco: "18.00" }] }] } });
    const p = JSON.parse(new URLSearchParams(r.postData()).get("payload"));
    pedidos.push(p);
    const data = {
      lojaDados: LOJA, lojaAtualizarDiasFechados: { diasFechados: p.datas },
      cloudinaryAssinar: { cloud: "teste", apiKey: "k", timestamp: 1, folder: "f", signature: "s" }
    }[p.action] || {};
    return rota.fulfill({ json: { status: "ok", data } });
  });
  await page.addInitScript(loja => {
    localStorage.setItem("angatuba_cliente_onboarded_v3", "1");
    localStorage.setItem("angatuba_onboarded_v3_" + loja.wpp, "1");
    localStorage.setItem("angatuba_loja_token", "token-de-teste");
    localStorage.setItem("angatuba_loja_nome", loja.nome);
    localStorage.setItem("angatuba_loja_wpp", loja.wpp);
    localStorage.setItem("angatuba_loja_dados", JSON.stringify(loja));
  }, LOJA);
  await page.goto("/");
  await expect(page.locator("#store-list .store-card")).toHaveCount(1);
  await expect(page.locator("#splash-screen")).toBeHidden({ timeout: 15000 }); // a tela de abertura cobre os toques
  await page.evaluate(() => abrirMinhaLoja());
  await expect(page.locator("#modal-minha-loja")).toHaveClass(/open/);
});

test("sugere os próximos feriados e um toque marca", async ({ page }) => {
  const sug = page.locator("#ml-fechados-sugestoes button");
  await expect(sug).toHaveText(["+ 09/02 Carnaval", "+ 11/03 Aniversário de Angatuba"]); // 1º de janeiro já está marcado
  if (process.env.GUARDAR) { await sug.first().scrollIntoViewIfNeeded(); await page.screenshot({ path: process.env.GUARDAR + "/feriados.png" }); }
  await sug.first().click();
  await expect(page.locator("#ml-fechados-lista")).toContainText("09/02");
  await expect(sug).toHaveText(["+ 11/03 Aniversário de Angatuba"]);
  expect(pedidos.find(p => p.action === "lojaAtualizarDiasFechados").datas).toBe("2027-01-01,2027-02-09");
});

test("feriados que mudam de data caem no dia certo", async ({ page }) => {
  const datas = await page.evaluate(() => [2026, 2027, 2028].map(a => _mlFeriados(a).filter(f => /Carnaval|Santa|Corpus/.test(f.nome)).map(f => f.data)));
  expect(datas).toEqual([
    ["2026-02-17", "2026-04-03", "2026-06-04"], ["2027-02-09", "2027-03-26", "2027-05-27"], ["2028-02-29", "2028-04-14", "2028-06-15"]
  ]);
});

// Foto larga: metade esquerda vermelha, metade direita azul
const fotoLarga = page => page.evaluate(() => {
  const c = document.createElement("canvas"); c.width = 800; c.height = 400;
  const g = c.getContext("2d"); g.fillStyle = "#f00"; g.fillRect(0, 0, 400, 400); g.fillStyle = "#00f"; g.fillRect(400, 0, 400, 400);
  return c.toDataURL("image/png").split(",")[1];
});
const escolherLogo = async page => page.locator("#ml-up-logo-file").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: Buffer.from(await fotoLarga(page), "base64") });

test("logo é recortado quadrado, com a parte que a pessoa arrastou", async ({ page }) => {
  await escolherLogo(page);
  const quadro = page.locator("#ml-recorte [data-quadro]");
  const b = await quadro.boundingBox();
  if (process.env.GUARDAR) await page.screenshot({ path: process.env.GUARDAR + "/recorte.png" });
  await page.mouse.move(b.x + 40, b.y + 100);
  await page.mouse.down();
  await page.mouse.move(b.x + 40 + b.width, b.y + 100, { steps: 5 }); // puxa para a direita: mostra só o vermelho
  await page.mouse.up();
  await page.locator("#ml-recorte [data-acao=ok]").click();
  await expect(page.locator("#ml-recorte")).toHaveCount(0);
  await expect.poll(() => pedidos.some(p => p.action === "lojaAtualizarImagem" && p.campo === "logoUrl")).toBe(true);
  const corpo = pedidos.find(p => p.action === "envio").corpo;
  const ini = corpo.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
  const cores = await page.evaluate(async b64 => {
    const im = new Image(); im.src = "data:image/jpeg;base64," + b64; await im.decode();
    const c = document.createElement("canvas"); c.width = im.width; c.height = im.height;
    const g = c.getContext("2d"); g.drawImage(im, 0, 0);
    const cor = x => { const d = g.getImageData(x, im.height / 2, 1, 1).data; return d[0] > 200 ? "vermelho" : "azul"; };
    return [im.width, im.height, cor(5), cor(im.width - 5)];
  }, corpo.subarray(ini).toString("base64"));
  expect(cores).toEqual([400, 400, "vermelho", "vermelho"]);
});

test("cancelar o recorte não envia nada", async ({ page }) => {
  await escolherLogo(page);
  await page.locator("#ml-recorte [data-acao=cancelar]").click();
  await expect(page.locator("#ml-recorte")).toHaveCount(0);
  expect(pedidos.some(p => p.action === "envio" || p.action === "cloudinaryAssinar")).toBe(false);
});

test("o cartaz com QR baixa com o nome da loja", async ({ page }) => {
  await page.evaluate(() => mlSwitchTab("loja"));
  const [baixado] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => mlBaixarQR())]);
  expect(baixado.suggestedFilename()).toBe("qr-lanchonete-teste.png");
  const arq = await baixado.path();
  expect(fs.statSync(arq).size).toBeGreaterThan(20000);
  if (process.env.GUARDAR) fs.copyFileSync(arq, process.env.GUARDAR + "/qr.png");
});
