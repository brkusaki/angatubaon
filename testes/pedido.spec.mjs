// Caminho do pedido: buscar um produto, abrir o cardápio, montar o carrinho
// e enviar, com entrega e com retirada. Usa lojas de mentira: nada vai para
// a planilha nem para o WhatsApp de ninguém.
import { test, expect } from "@playwright/test";

const LOJAS_TESTE = [
  {
    id: "t1", nome: "Lanchonete Teste", categoria: "lanches", plano: "PRO", sub: "Lanches e porções",
    tags: "lanche, porção", wpp: "5500000000001", endereco: "Rua das Corujas, 10", fazEntrega: true,
    taxaEntrega: "FIXA:2.00", agendamento: false,
    cardapio: [
      { id: "i1", nome: "X-Burger", preco: "18.00", categoria: "Lanches" },
      { id: "i4", nome: "X-Frango", preco: "20.00", categoria: "Lanches", descricao: "Pão de hambúrguer e frango" },
      { id: "i2", nome: "Fritas", preco: "8.00", categoria: "Porções", descricao: "Batata sequinha" },
      { id: "i3", nome: "Suco de Maracujá", preco: "7.50", categoria: "Bebidas" }
    ]
  },
  {
    id: "t2", nome: "Pizzaria Teste", categoria: "pizzaria", plano: "GRATIS", sub: "Pizzas",
    tags: "pizza", wpp: "5500000000002", fazEntrega: false,
    cardapio: [{
      id: "p1", nome: "Calabresa", preco: "35.00", categoria: "Pizzas",
      grupos: [{ id: "g1", nome: "Tamanho", tipo: "UNICA", min: 1, max: 1, precoModo: "ABSOLUTO",
        opcoes: [{ id: "o1", nome: "Média", preco: "35.00" }, { id: "o2", nome: "Grande", preco: "50.00" }] }]
    }]
  },
  { id: "t3", nome: "Oficina Teste", categoria: "mecanica", plano: "GRATIS", sub: "Mecânica", tags: "carro", wpp: "5500000000003" }
];

// Sem service worker, para o teste conseguir trocar as respostas da rede.
test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page }) => {
  await page.route(url => url.hostname !== "localhost", rota => {
    const r = rota.request();
    if (!r.url().includes("script.google.com")) return rota.abort();
    return rota.fulfill({ json: r.method() === "GET" ? { status: "ok", data: LOJAS_TESTE } : { status: "ok" } });
  });
  await page.addInitScript(() => {
    localStorage.setItem("angatuba_cliente_onboarded_v3", "1");
    window.__abertos = [];
    window.open = url => { window.__abertos.push(String(url)); return null; };
  });
  await page.goto("/");
  await expect(page.locator("#store-list .store-card")).toHaveCount(3);
});

const buscar = (page, termo) => page.locator("#main-search").fill(termo);
const cards = page => page.locator("#store-list .store-card");
const achados = page => page.locator("#store-list .store-item-achado");
const mensagem = async page => {
  await page.waitForFunction(() => window.__abertos.length > 0);
  return decodeURIComponent((await page.evaluate(() => window.__abertos[0])).split("text=")[1]);
};

async function carrinhoComFritas(page) {
  await page.evaluate(() => abrirCardapioCliente(0));
  await page.locator("#cc-card-i2 .cc-item-add").click();
  await page.locator("#cc-cart-head").click();
}

for (const termo of ["x-burguer", "x-burger", "xburguer", "X BURGER"]) {
  test(`buscar "${termo}" acha o X-Burger com preço e loja`, async ({ page }) => {
    await buscar(page, termo);
    await expect(cards(page).filter({ hasText: "Lanchonete Teste" })).toHaveCount(1);
    await expect(achados(page)).toHaveCount(1); // e não o X-Frango, que só cita hambúrguer na descrição
    await expect(achados(page)).toContainText("X-Burger");
    await expect(achados(page)).toContainText("R$ 18,00");
  });
}

test('buscar "fritas" mostra só a loja que vende', async ({ page }) => {
  await buscar(page, "fritas");
  await expect(cards(page)).toHaveCount(1);
  await expect(achados(page)).toHaveCount(1);
  await expect(achados(page)).toContainText("Fritas");
  await expect(achados(page)).toContainText("R$ 8,00");
});

test("a descrição completa a busca, mas não traz item sozinha", async ({ page }) => {
  await buscar(page, "batata frita");
  await expect(achados(page)).toHaveCount(1);
  await expect(achados(page)).toContainText("Fritas");
  await buscar(page, "sequinha");
  await expect(cards(page)).toHaveCount(0);
});

test("a busca ignora acento e avisa quando o preço depende do tamanho", async ({ page }) => {
  await buscar(page, "maracuja");
  await expect(achados(page)).toContainText("Suco de Maracujá");
  await buscar(page, "calabresa");
  await expect(achados(page)).toContainText("a partir de R$ 35,00");
});

test("a busca por loja e por ramo continua igual, e o que não existe não aparece", async ({ page }) => {
  await buscar(page, "oficina");
  await expect(cards(page)).toHaveCount(1);
  await expect(achados(page)).toHaveCount(0);
  await buscar(page, "helicoptero");
  await expect(cards(page)).toHaveCount(0);
  await buscar(page, "");
  await expect(cards(page)).toHaveCount(3);
  await expect(achados(page)).toHaveCount(0);
});

test("tocar no produto achado abre o cardápio nele", async ({ page }) => {
  await buscar(page, "fritas");
  await achados(page).click();
  await expect(page.locator("#modal-cardapio-cliente")).toHaveClass(/open/);
  await expect(page.locator("#modal-detalhes")).not.toHaveClass(/open/);
  await expect(page.locator("#cc-card-i2")).toBeInViewport();
  // A home por baixo não pode andar para o lado
  expect(await page.evaluate(() => document.getElementById("home-carousel-wrap").getBoundingClientRect().left)).toBeGreaterThanOrEqual(0);
});

test("entrega: soma a taxa, exige endereço e manda na mensagem", async ({ page }) => {
  await carrinhoComFritas(page);
  await expect(page.locator("#cc-total")).toHaveText("R$ 10,00");
  await page.locator("#cc-entrega-pagamento").selectOption("PIX");
  await page.getByRole("button", { name: /Enviar pedido/ }).click();
  await expect(page.locator("body")).toContainText("Informe o endereço");
  expect(await page.evaluate(() => window.__abertos.length)).toBe(0);
  await page.locator("#cc-entrega-endereco").fill("Rua A, 1");
  await page.getByRole("button", { name: /Enviar pedido/ }).click();
  const msg = await mensagem(page);
  expect(msg).toContain("Entrega para:* Rua A, 1");
  expect(msg).toContain("Total: R$ 10,00");
});

test("retirada: não soma a taxa, não pede endereço e avisa a loja", async ({ page }) => {
  await carrinhoComFritas(page);
  await page.getByRole("radio", { name: /Retirar/ }).click();
  await expect(page.locator("#cc-total")).toHaveText("R$ 8,00");
  await expect(page.locator("#cc-total-head")).toHaveText("R$ 8,00");
  await expect(page.locator("#cc-entrega-endereco")).toBeHidden();
  await expect(page.locator("#cc-entrega-section")).toContainText("Rua das Corujas, 10");
  await page.locator("#cc-entrega-pagamento").selectOption("PIX");
  await page.getByRole("button", { name: /Enviar pedido/ }).click();
  const msg = await mensagem(page);
  expect(msg).toContain("Vou retirar na loja");
  expect(msg).toContain("Total: R$ 8,00");
  expect(msg).not.toContain("Entrega");
});

test("voltar para entrega soma a taxa de novo, e outro pedido começa em entrega", async ({ page }) => {
  await carrinhoComFritas(page);
  await page.getByRole("radio", { name: /Retirar/ }).click();
  await page.getByRole("radio", { name: /Entregar/ }).click();
  await expect(page.locator("#cc-total")).toHaveText("R$ 10,00");
  await page.getByRole("radio", { name: /Retirar/ }).click();
  await page.evaluate(() => fecharCardapioCliente());
  await carrinhoComFritas(page);
  await expect(page.getByRole("radio", { name: /Entregar/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("#cc-total")).toHaveText("R$ 10,00");
});

test("loja que não entrega continua sem a escolha", async ({ page }) => {
  await page.evaluate(() => abrirCardapioCliente(1));
  await page.locator("#cc-card-p1").click();
  await page.getByRole("button", { name: "Média" }).click();
  await page.locator("#cc-pers-add-btn").click();
  await expect(page.locator("#cc-total")).toHaveText("R$ 35,00");
  await expect(page.locator("#cc-entrega-section")).toBeHidden();
});

// ── Meus pedidos ──────────────────────────────────────────────────
async function pedirFritas(page) {
  await carrinhoComFritas(page);
  await page.getByRole("radio", { name: /Retirar/ }).click();
  await page.locator("#cc-entrega-pagamento").selectOption("PIX");
  await page.locator("#cc-obs-input").fill("sem sal");
  await page.getByRole("button", { name: /Enviar pedido/ }).click();
  await mensagem(page);
  await page.evaluate(() => fecharCardapioCliente());
}
const pedidos = page => page.locator("#cli-pedidos-lista .cli-pedido");

test("quem nunca pediu não vê o atalho; depois do pedido ele aparece e guarda só o necessário", async ({ page }) => {
  await expect(page.locator("#pill-pedidos-btn")).toBeHidden();
  await pedirFritas(page);
  await page.locator("#pill-pedidos-btn").click();
  await expect(pedidos(page)).toHaveCount(1);
  await expect(pedidos(page)).toContainText("Lanchonete Teste");
  await expect(pedidos(page)).toContainText("1× Fritas");
  await expect(pedidos(page)).toContainText("R$ 8,00");
  expect(await page.evaluate(() => localStorage.getItem("angatuba_cli_pedidos"))).not.toMatch(/PIX|Rua/);
  // O "voltar" do Android fecha só esta tela
  await page.goBack();
  await expect(page.locator("#modal-cli-pedidos")).not.toHaveClass(/open/);
  await expect(cards(page)).toHaveCount(3);
});

test("pedir de novo usa o preço de hoje, avisa a mudança e volta com a retirada", async ({ page }) => {
  await pedirFritas(page);
  await page.evaluate(() => { LOJAS[0].cardapio.find(i => i.id === "i2").preco = "9.50"; });
  await page.locator("#pill-pedidos-btn").click();
  await page.getByRole("button", { name: /Pedir de novo/ }).click();
  await expect(page.locator("#modal-cardapio-cliente")).toHaveClass(/open/);
  await expect(page.locator("#cc-total")).toHaveText("R$ 9,50");
  await expect(page.locator("#ml-confirm-overlay")).toContainText("agora R$ 9,50 (era R$ 8,00)");
  await expect(page.getByRole("radio", { name: /Retirar/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("#cc-obs-input")).toHaveValue("sem sal");
});

test("pedir de novo não inclui o que saiu do cardápio, e avisa se a loja sumiu", async ({ page }) => {
  await pedirFritas(page);
  await page.evaluate(() => { LOJAS[0].cardapio = LOJAS[0].cardapio.filter(i => i.id !== "i2"); });
  await page.locator("#pill-pedidos-btn").click();
  await page.getByRole("button", { name: /Pedir de novo/ }).click();
  await expect(page.locator("#ml-confirm-overlay")).toContainText("Fritas: saiu do cardápio");
  await expect(page.locator("#cc-carrinho-bar")).toBeHidden();
  await page.getByRole("button", { name: "Entendi" }).click();
  await page.evaluate(() => { fecharCardapioCliente(); LOJAS[0].cardapio = []; });
  await page.locator("#pill-pedidos-btn").click();
  await page.getByRole("button", { name: /Pedir de novo/ }).click();
  await expect(page.locator("#ml-confirm-overlay")).toContainText("não está recebendo pedidos");
});

test("pedir de novo mantém o tamanho escolhido e não aceita opção que não existe mais", async ({ page }) => {
  await page.evaluate(() => abrirCardapioCliente(1));
  await page.locator("#cc-card-p1").click();
  await page.getByRole("button", { name: "Grande" }).click();
  await page.locator("#cc-pers-add-btn").click();
  await page.getByRole("button", { name: /Enviar pedido/ }).click();
  await mensagem(page);
  await page.evaluate(() => fecharCardapioCliente());
  await page.locator("#pill-pedidos-btn").click();
  await page.getByRole("button", { name: /Pedir de novo/ }).click();
  await expect(page.locator("#modal-cardapio-cliente")).toHaveClass(/open/);
  await expect(page.locator("#cc-total")).toHaveText("R$ 50,00");
  await expect(page.locator("#cc-carrinho-itens")).toContainText("Grande");
  await page.evaluate(() => { fecharCardapioCliente(); LOJAS[1].cardapio[0].grupos[0].opcoes.pop(); });
  await page.locator("#pill-pedidos-btn").click();
  await page.getByRole("button", { name: /Pedir de novo/ }).click();
  await expect(page.locator("#ml-confirm-overlay")).toContainText("escolha de novo");
  await expect(page.locator("#cc-carrinho-bar")).toBeHidden();
});

test("enviar duas vezes o mesmo carrinho conta como um pedido, e dá para apagar tudo", async ({ page }) => {
  await pedirFritas(page);
  await pedirFritas(page);
  await page.locator("#pill-pedidos-btn").click();
  await expect(pedidos(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Apagar meus pedidos" }).click();
  await page.getByRole("button", { name: "Apagar", exact: true }).click();
  await expect(pedidos(page)).toHaveCount(0);
  await expect(page.locator("#cli-pedidos-lista")).toContainText("Nenhum pedido");
  await expect(page.locator("#pill-pedidos-btn")).toBeHidden();
});
