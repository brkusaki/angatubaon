#!/usr/bin/env node
/* ── Uma página por loja: /loja/nome--id/ ────────────────────────────
   Quem roda é o GitHub Actions (.github/workflows/lojas.yml), a cada 6 h
   e quando a lista muda. À mão: npm run lojas:paginas

   Serve para a prévia do WhatsApp (nome e foto da loja) e para o Google.
   Só entra loja que está em ferramentas/lojas-paginas.json, porque a
   página fica aberta na internet e o dono precisa ter concordado:
     { "nome": "...", "id": "..." }                   vai para o Google
     { "nome": "...", "id": "...", "exemplo": true }  fora do Google
   O "id" é o que vem depois de "--" no link de compartilhar da loja.

   O link com ?app no fim mostra a prévia, mas abre direto no app.
   Opções (usadas nos testes): --dados X.json --lista Y.json --saida pasta */

import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const opcao = (nome, padrao) => { const i = process.argv.indexOf("--" + nome); return i < 0 ? padrao : process.argv[i + 1]; };
const SAIDA = opcao("saida", RAIZ);
const LISTA = opcao("lista", join(RAIZ, "ferramentas", "lojas-paginas.json"));
const DADOS = opcao("dados", "");
const SITE = "https://angatubaon.com.br";
// Mesmo endereço público que o app usa para listar as lojas (APPS_SCRIPT_URL).
const API = "https://script.google.com/macros/s/AKfycbwmJMmvb5H6KkMWdXJV441SQ2h18SEfLrb_4-kvUYM0IiVL6Co-EKGGay7f_qvUEi0_cg/exec";

// ── Iguais aos do app (toSlug, lojaLinkId e lojaHash). O teste
//    testes/lojas-paginas.spec.mjs confere que continuam batendo.
const slugDe = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const idDe = wpp => {
  const s = String(wpp || "").replace(/\D/g, "");
  if (!s) return "";
  let h = 0x811c9dc5;
  for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
};

// ── Texto do lojista: sempre cortado e escapado antes de ir para o HTML
const limpo = (s, max) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const urlSegura = u => {
  try {
    const x = new URL(String(u || ""), SITE + "/");
    return u && x.protocol === "https:" ? x.href : "";
  } catch { return ""; }
};
// Prévia no tamanho do WhatsApp, quando a foto está no Cloudinary.
const fotoPrevia = u => u.replace(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)/, "$1c_fill,w_1200,h_630,q_auto,f_jpg/");
const brl = n => "R$ " + n.toFixed(2).replace(".", ",");

const COMIDA = new Set(["pizzaria", "lanches", "restaurante", "sorveteria", "padaria", "doceria", "carnes",
  "cafeteria", "saudavel", "japonesa", "italiana", "marmita"]);

function precoTexto(item) {
  const preco = parseFloat(item.preco) || 0;
  if (!preco) return "Sob consulta";
  const depende = (item.grupos || []).some(g => (g.min || 0) >= 1);
  return (depende ? "a partir de " : "") + brl(preco);
}

function cardapioHTML(loja) {
  const itens = (Array.isArray(loja.cardapio) ? loja.cardapio : []).filter(i => limpo(i?.nome, 80)).slice(0, 300);
  if (!itens.length) return "";
  const grupos = new Map();
  for (const i of itens) {
    const cat = limpo(i.categoria, 60) || "Itens";
    if (!grupos.has(cat)) grupos.set(cat, { ordem: Number(i.catOrdem) || 9999, itens: [] });
    grupos.get(cat).itens.push(i);
  }
  const titulo = COMIDA.has(loja.categoria) ? "Cardápio" : "Produtos e serviços";
  return `<section id="cardapio"><h2>${titulo}</h2>
${[...grupos].sort((a, b) => a[1].ordem - b[1].ordem).map(([cat, g]) => `<h3>${esc(cat)}</h3>
<ul>
${g.itens.map(i => `<li><div><b>${esc(limpo(i.nome, 80))}</b>${limpo(i.descricao, 160) ? `<span>${esc(limpo(i.descricao, 160))}</span>` : ""}</div><em>${precoTexto(i)}</em></li>`).join("\n")}
</ul>`).join("\n")}
<p class="nota">Preços e itens podem mudar. No app aparecem os de agora.</p></section>`;
}

function paginaHTML(loja, slug, exemplo) {
  const nome = limpo(loja.nome, 80);
  const sub = limpo(loja.sub, 120);
  const subFrase = sub ? sub[0].toUpperCase() + sub.slice(1) : "";
  const horario = loja.agendamento ? "Atende com hora marcada" : limpo(loja.horarioTexto, 200);
  const endereco = limpo(loja.endereco, 140);
  const wpp = String(loja.wpp || "").replace(/\D/g, "");
  const capa = urlSegura(loja.foto), logo = urlSegura(loja.logo), mapa = urlSegura(loja.maps);
  const imagem = fotoPrevia(capa || logo) || SITE + "/icons/icon-512.png";
  const url = `${SITE}/loja/${slug}/`;
  const desc = limpo([subFrase, horario && "Horário: " + horario, endereco].filter(Boolean).join(" · ") || "Loja de Angatuba-SP", 200);
  const temCardapio = Array.isArray(loja.cardapio) && loja.cardapio.length > 0;
  const dados = {
    "@context": "https://schema.org", "@type": "LocalBusiness", name: nome, url, image: imagem,
    ...(wpp && { telephone: "+" + wpp }),
    address: { "@type": "PostalAddress", ...(endereco && { streetAddress: endereco }), addressLocality: "Angatuba", addressRegion: "SP", addressCountry: "BR" }
  };
  return `<!DOCTYPE html>
<html lang="pt-br">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="theme-color" content="#0d0d0d" />
<!-- Gerada por ferramentas/lojas-paginas.mjs: não edite à mão. -->
<script>
/* Link compartilhado (?app): a prévia sai desta página, mas quem toca vai direto pro app. */
if (new URLSearchParams(location.search).has("app"))
  location.replace("/#${slug}" + (location.hash === "#cardapio" ? "/cardapio" : ""));
</script>
<title>${esc(nome)} em Angatuba | AngatubaON</title>
<meta name="description" content="${esc(desc)}" />
<meta name="robots" content="${exemplo ? "noindex" : "index, follow, max-image-preview:large"}" />
<link rel="canonical" href="${url}" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="AngatubaON" />
<meta property="og:locale" content="pt_BR" />
<meta property="og:title" content="${esc(nome)}" />
<meta property="og:description" content="${esc(desc)}" />
<meta property="og:url" content="${url}" />
<meta property="og:image" content="${esc(imagem)}" />
<meta name="twitter:card" content="summary_large_image" />
<link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png" />
<script type="application/ld+json">${JSON.stringify(dados).replace(/</g, "\\u003c")}</script>
<style>
@font-face{font-family:Syne;font-weight:800;font-display:swap;src:url(/fonts/syne-800-latin.woff2) format("woff2")}
@font-face{font-family:"DM Sans";font-weight:400;font-display:swap;src:url(/fonts/dm-sans-400-latin.woff2) format("woff2")}
@font-face{font-family:"DM Sans";font-weight:600;font-display:swap;src:url(/fonts/dm-sans-600-latin.woff2) format("woff2")}
*{box-sizing:border-box;margin:0;padding:0}
body{background:#0d0d0d;color:#f0f0f0;font:400 15px/1.5 "DM Sans",system-ui,sans-serif;padding-bottom:88px}
main,.topo{max-width:640px;margin:0 auto}
a{color:inherit;text-decoration:none}
.topo{padding:14px 16px;font:800 17px Syne,sans-serif}.topo i{color:#f44;font-style:normal}
.capa{width:100%;aspect-ratio:16/9;object-fit:cover;display:block;background:#181818}
.cab{display:flex;gap:14px;align-items:center;padding:16px}
.logo{width:64px;height:64px;border-radius:16px;object-fit:cover;flex-shrink:0;background:#181818}
h1{font:800 22px/1.2 Syne,sans-serif;overflow-wrap:anywhere}
.cab p{color:#a3a3a3;font-size:14px;margin-top:2px}
.info{margin:0 16px;padding:14px 16px;border-radius:16px;background:#181818;border:1px solid #2a2a2a;display:grid;gap:10px}
.info b{display:block;font-size:12px;font-weight:600;color:#a3a3a3}
.info a{color:#7db7ff}
section{padding:22px 16px 0}
h2{font:800 18px Syne,sans-serif}
h3{font-size:14px;font-weight:600;color:#a3a3a3;margin:16px 0 6px}
ul{list-style:none}
li{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-bottom:1px solid #242424}
li b{font-weight:600;display:block}li span{color:#a3a3a3;font-size:13px}
li em{font-style:normal;font-weight:600;color:#00d084;white-space:nowrap;font-size:14px}
.nota{color:#a3a3a3;font-size:13px;padding:14px 0}
.barra{position:fixed;left:0;right:0;bottom:0;background:#0d0d0df2;border-top:1px solid #242424;padding:12px 16px calc(12px + env(safe-area-inset-bottom))}
.barra div{max-width:608px;margin:0 auto;display:flex;gap:10px}
.barra a{flex:1;text-align:center;padding:13px;border-radius:13px;font-weight:600;background:#e5322f;color:#fff}
.barra .zap{background:#181818;border:1px solid #2f6b48;color:#4ade80}
</style>
</head>
<body>
<a class="topo" href="/" style="display:block">Angatuba<i>ON</i></a>
<main>
${capa ? `<img class="capa" src="${esc(capa)}" alt="Foto de ${esc(nome)}" onerror="this.remove()" />` : ""}
<div class="cab">
${logo ? `<img class="logo" src="${esc(logo)}" alt="" onerror="this.remove()" />` : ""}
<div><h1>${esc(nome)}</h1>${subFrase ? `<p>${esc(subFrase)}</p>` : ""}</div>
</div>
<div class="info">
${exemplo ? "<div>Loja de exemplo, criada para demonstração.</div>" : ""}
${horario ? `<div><b>Horário</b>${esc(horario).split(" | ").join("<br>")}</div>` : ""}
${endereco ? `<div><b>Endereço</b>${mapa ? `<a href="${esc(mapa)}" rel="noopener nofollow">${esc(endereco)}</a>` : esc(endereco)}</div>` : ""}
<div><b>Entrega</b>${loja.fazEntrega ? "Faz entrega" : "Não informa entrega"}</div>
</div>
${cardapioHTML(loja)}
</main>
<div class="barra"><div>
<a href="/#${slug}${temCardapio ? "/cardapio" : ""}">${temCardapio && COMIDA.has(loja.categoria) ? "Pedir pelo app" : "Abrir no app"}</a>
${wpp ? `<a class="zap" href="https://wa.me/${wpp}?text=${encodeURIComponent("Olá, vi no AngatubaON!")}" rel="noopener nofollow">WhatsApp</a>` : ""}
</div></div>
</body>
</html>
`;
}

// ── Roda ──────────────────────────────────────────────────────────────
const lista = JSON.parse(readFileSync(LISTA, "utf8"));
let resposta;
if (DADOS) resposta = JSON.parse(readFileSync(DADOS, "utf8"));
else {
  const r = await fetch(API, { signal: AbortSignal.timeout(90_000) });
  if (!r.ok) throw new Error("A lista de lojas respondeu " + r.status);
  resposta = await r.json();
}
// Sem lista confiável não mexe em nada: melhor página de ontem que página nenhuma.
if (resposta.status !== "ok" || !Array.isArray(resposta.data) || !resposta.data.length) {
  console.error("✖ A lista de lojas veio vazia ou com erro. Nada foi alterado.");
  process.exit(1);
}

const pasta = join(SAIDA, "loja");
const feitas = new Map(); // slug -> é de exemplo?
for (const aut of lista) {
  const loja = resposta.data.find(l => idDe(l.wpp) === aut.id);
  if (!loja) { console.log(`  ${aut.nome}: não está no app agora, fica sem página.`); continue; }
  const slug = `${slugDe(loja.nome)}--${aut.id}`;
  feitas.set(slug, !!aut.exemplo);
  mkdirSync(join(pasta, slug), { recursive: true });
  const arq = join(pasta, slug, "index.html"), html = paginaHTML(loja, slug, !!aut.exemplo);
  if (existsSync(arq) && readFileSync(arq, "utf8") === html) continue;
  writeFileSync(arq, html);
  console.log(`✔ /loja/${slug}/`);
}
// Loja que saiu do app (ou mudou de nome) perde a página velha.
for (const d of existsSync(pasta) ? readdirSync(pasta) : []) {
  if (!feitas.has(d)) { rmSync(join(pasta, d), { recursive: true }); console.log(`✔ removida /loja/${d}/`); }
}
// Mapa do site: mantém as páginas fixas e troca só as de loja.
const arqMapa = join(SAIDA, "sitemap.xml");
const semLojas = readFileSync(arqMapa, "utf8").replace(/ {2}<url>\s*<loc>[^<]*\/loja\/[^<]*<\/loc>\s*<\/url>\n/g, "");
const novas = [...feitas].filter(([, exemplo]) => !exemplo).map(([s]) => `  <url>\n    <loc>${SITE}/loja/${s}/</loc>\n  </url>\n`).sort().join("");
writeFileSync(arqMapa, semLojas.replace("</urlset>", novas + "</urlset>"));
console.log(`${feitas.size} página(s) de loja, ${[...feitas.values()].filter(e => !e).length} no mapa do site.`);
