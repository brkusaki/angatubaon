// Aprender (inglês e espanhol): regras do conteúdo, uma lição inteira, revisão,
// teste de nível, botão voltar e troca de conta.
import { existsSync, statSync } from "node:fs";
import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "block" });

// n unidades completas + "parcial" lições da seguinte
const QTD = [5, 5, 5, 5, 6, 6, 6, 6, 6, 6];
const estado = (n, parcial = 0, extra = {}) => {
  const units = {};
  QTD.forEach((q, i) => {
    const k = i < n ? q : i === n ? parcial : 0;
    units["u" + (i + 1)] = { completedLessons: Array.from({ length: k }, (_, j) => "l" + (j + 1)), xp: k * 10 };
  });
  const totalXp = Object.values(units).reduce((s, u) => s + u.xp, 0);
  return { en: { totalXp, streak: 0, lastDate: null, placementDone: true, placementLevel: 0, units, ...extra } };
};

async function abrir(page, salvo, semOuvir = false) {
  const erros = [];
  page.on("pageerror", e => erros.push(e.message));
  await page.route(url => url.hostname !== "localhost", r => r.abort());
  await page.addInitScript(({ salvo }) => {
    localStorage.setItem("angatuba_cliente_onboarded_v3", "1");
    if (salvo && !localStorage.getItem("angatuba_aprender")) localStorage.setItem("angatuba_aprender", JSON.stringify(salvo));
    window.__falas = [];
  }, { salvo });
  await page.goto("/");
  await page.evaluate(() => { document.getElementById("splash-screen")?.remove(); window._abrirAprender(); });
  await expect(page.locator("body.aprender-fs-open")).toBeAttached();
  await page.evaluate(semOuvir => { // anota cada fala pedida, no idioma da vez
    const falar = _aprFalar;
    _aprFalar = (t, lento) => { window.__falas.push(_aprIdioma + ":" + t); return falar(t, lento); };
    if (semOuvir) _aprSemOuvir = true;
  }, semOuvir);
  await page.waitForTimeout(350);
  return erros;
}
const tela = page => page.evaluate(() => (_aprenderAberto() ? _aprTela : "fechado"));
const voltar = async page => { await page.evaluate(() => history.back()); await page.waitForTimeout(150); };

const licaoAtual = async page => { await page.click(".apr-no-atual > button"); await page.click("#apr-pop-ir"); };

// Responde o passo atual pela interface. errar = erra de propósito.
async function passo(page, errar = false) {
  const p = await page.evaluate(() => {
    const e = _aprLicaoAtual.passos[_aprLicaoAtual.idx];
    return { tipo: e.tipo, correta: e.correta, partes: e.partes, pares: e.pares };
  });
  if (p.tipo === "ensinarPar") { await page.click("#apr-ensinar-praticar"); return p; }
  if (p.tipo === "escolha" || p.tipo === "ouvir") {
    const opts = page.locator(".apr-ex-opt");
    const textos = await opts.allTextContents();
    await opts.nth(errar ? textos.findIndex(t => t !== p.correta) : textos.indexOf(p.correta)).click();
  } else if (p.tipo === "figura") {
    const figs = page.locator(".apr-fig"), textos = await figs.allTextContents();
    await figs.nth(errar ? textos.findIndex(t => t !== p.correta) : textos.indexOf(p.correta)).click();
  } else if (p.tipo === "formar") {
    for (const t of errar ? p.partes.slice(1) : p.partes) {
      const fichas = page.locator("#apr-formar-banco .apr-formar-chip:not(:disabled)");
      await fichas.nth((await fichas.allTextContents()).indexOf(t)).click();
    }
  } else {
    const item = (lado, t) => page.locator(`#apr-par-${lado} .apr-par-item`).filter({ hasText: new RegExp("^" + t.replace(/[?.!]/g, "\\$&") + "$") });
    if (errar) { await item("esq", p.pares[0][0]).click(); await item("dir", p.pares[1][1]).click(); }
    for (const [i, [pt, en]] of p.pares.entries()) { // alterna o lado que toca primeiro
      if (i % 2) { await item("esq", pt).click(); await item("dir", en).click(); }
      else { await item("dir", en).click(); await item("esq", pt).click(); }
    }
    await expect(page.locator(".apr-feedback-banner")).toBeVisible();
    await page.click("#apr-ex-verificar");
    return p;
  }
  await page.click("#apr-ex-verificar");
  await expect(page.locator(errar ? ".apr-feedback-errada" : ".apr-feedback-certa")).toBeVisible();
  await page.click("#apr-ex-verificar");
  return p;
}
async function ateOFim(page, errarNo = -1) {
  const tipos = [];
  for (let i = 0; i < 40 && await tela(page) === "licao"; i++) tipos.push((await passo(page, i === errarNo)).tipo);
  return tipos;
}

for (const idioma of ["en", "es"]) test(`o conteúdo (${idioma}) segue as regras que o motor espera`, async ({ page }) => {
  await abrir(page, { ...estado(0), es: estado(0).en, idioma });
  await expect(page.locator("#apr-topo-lingua")).toHaveText(idioma === "es" ? "Espanhol" : "Inglês");
  const problemas = await page.evaluate(() => {
    const out = [], en = {}, pt = {}, conteudo = _aprConteudo();
    const texto = (t, onde) => { if (/[<>&]/.test(t)) out.push("HTML em " + onde + ": " + t); };
    if (conteudo.unidades.map(u => u.id).join() !== APR_UNIDADE_IDS.join()) out.push("unidades fora de ordem");
    conteudo.unidades.forEach(u => u.licoes.forEach(l => {
      const onde = u.id + "/" + l.id;
      if (l.blocos.length !== 2) out.push(onde + ": não tem 2 blocos");
      l.blocos.forEach(b => {
        if (b.palavras.length < 2 || b.palavras.length > 3) out.push(onde + ": bloco com " + b.palavras.length);
        texto((b.dica || "") + b.exemplo.en + b.exemplo.pt, onde);
        b.palavras.forEach(p => {
          if (en[p.en]) out.push("en repetido: " + p.en); if (pt[p.pt]) out.push("pt repetido: " + p.pt);
          if (p.en === p.pt) out.push("igual nos dois idiomas: " + p.en);
          en[p.en] = pt[p.pt] = 1; texto(p.en + p.pt, onde);
        });
      });
      ["pt", "en"].forEach(lingua => {
        const f = _aprGerarFormar(l, lingua);
        if (f.partes.length < 2) out.push(onde + ": frase de 1 palavra em " + lingua);
        f.distratores.forEach(d => { if (f.partes.map(x => x.toLowerCase()).includes(d.toLowerCase())) out.push(onde + ": distrator repete a frase: " + d); });
        // "aceitas" tem que dar pra montar com as mesmas fichas
        const ord = a => a.map(x => x.toLowerCase()).sort().join("|");
        f.aceitas.forEach(a => { if (ord(a.split(" ")) !== ord(f.partes)) out.push(onde + ": 'aceitas' com fichas diferentes: " + a); });
      });
    }));
    (conteudo.parecidos || APR_PARECIDOS).flat().forEach(p => { if (!en[p]) out.push("APR_PARECIDOS cita palavra que não existe: " + p); });
    conteudo.placement.forEach(q => {
      if (new Set(q.opcoes).size !== 4 || q.opcoes.some(o => !en[o])) out.push("opção do teste de nível fora do conteúdo: " + q.pergunta); if (!en[q.opcoes[q.correta]] || !pt[q.pergunta]) out.push("teste de nível fora do conteúdo: " + q.pergunta); });
    // Toda palavra gera 4 opções diferentes, com a certa entre elas
    _aprPalavrasGlobais().forEach(x => ["pt-en", "en-pt"].forEach(d => {
      const e = _aprGerarEscolha(x.p, [], d);
      if (new Set(e.opcoes).size !== 4 || !e.opcoes.includes(e.correta)) out.push("opções ruins: " + x.p.en);
    }));
    return out;
  });
  expect(problemas).toEqual([]);
});

test("toda fala tem gravação e toda figura existe", async ({ page }) => {
  await abrir(page, estado(0));
  const { falas, figuras, erradas } = await page.evaluate(async () => {
    await _injetarScript("/Aprender/conteudo-es.js");
    const falas = [], figuras = new Set(), erradas = [];
    for (const id of ["en", "es"]) {
      _aprIdioma = id;
      const textos = new Set(), mapa = _aprConteudo().figuras;
      _aprConteudo().unidades.forEach(u => u.licoes.forEach(l => {
        l.blocos.forEach(b => { b.palavras.forEach(p => textos.add(p.en)); textos.add(b.exemplo.en); });
        textos.add(l.fraseFinal.en);
      }));
      textos.forEach(t => falas.push(_aprUrlFala(t)));
      for (const k in mapa) { if (!textos.has(k)) erradas.push(k); figuras.add("/Aprender/img/figuras/" + mapa[k].replace("*", "") + ".webp"); }
    }
    return { falas, figuras: [...figuras], erradas };
  });
  expect(erradas).toEqual([]);
  expect(falas.length).toBeGreaterThan(700);
  expect([...falas, ...figuras].filter(u => !existsSync("." + u) || statSync("." + u).size < 700)).toEqual([]);
});

test("lição inteira: som, frase nos dois idiomas, próxima lição", async ({ page }) => {
  const erros = await abrir(page, estado(0, 1));
  await licaoAtual(page);
  const tipos = await ateOFim(page);
  expect(tipos.map(t => t === "figura" ? "escolha" : t)).toEqual(["ensinarPar", "escolha", "ensinarPar", "escolha", "parear", "ouvir", "escolha", "formar", "formar"]);
  await expect(page.locator("#apr-tela-resultado")).toContainText("+10");
  await expect(page.locator("#apr-tela-resultado")).toContainText("100%");
  expect(await page.evaluate(() => window.__falas.every(f => f.startsWith("en:")) && window.__falas.length > 0)).toBe(true);
  await page.click("#apr-resultado-seguir");
  expect(await page.evaluate(() => _aprLicaoAtual.licaoId)).toBe("l3");
  expect(erros).toEqual([]);
});

test("errar traz reforço, baixa a nota e volta na revisão", async ({ page }) => {
  await abrir(page, estado(0), true);
  await licaoAtual(page);
  const tipos = await ateOFim(page, 1);
  expect(tipos).not.toContain("ouvir"); // "não posso ouvir agora"
  expect(tipos.length).toBe(10); // 9 + 1 de reforço
  await expect(page.locator("#apr-tela-resultado")).toContainText("86%");
  await expect(page.locator(".apr-resultado-olho")).toBeVisible();
});

test("parear com erro não vale 100%", async ({ page }) => {
  await abrir(page, estado(0), true);
  await licaoAtual(page);
  await ateOFim(page, 4);
  await expect(page.locator("#apr-tela-resultado")).toContainText("86%");
});

test("montar a frase aceita outra ordem certa e fichas iguais", async ({ page }) => {
  await abrir(page, estado(0));
  const r = await page.evaluate(() => {
    const ok = (u, l, lingua, f) => {
      const ex = _aprGerarFormar(_aprLicao(_aprUnidade(u), l), lingua);
      return [ex.partes.join(" ")].concat(ex.aceitas).some(a => _aprFraseCanonica(a.split(" ")) === _aprFraseCanonica(f.split(" ")));
    };
    return [
      ok("u3", "l5", "pt", "para comer aqui ou para viagem"), ok("u9", "l3", "pt", "amanhã me manda uma mensagem"),
      ok("u10", "l1", "pt", "ontem eu fui lá e gostei"), ok("u1", "l4", "en", "please could you repeat"),
      ok("u2", "l1", "pt", "cinco ou quatro por favor"), ok("u7", "l1", "pt", "não amanhã hoje"), ok("u1", "l3", "en", "your what's name")
    ];
  });
  expect(r).toEqual([true, true, true, true, false, false, false]);
});

test("voltar do celular desce um nível e pergunta antes de largar a lição", async ({ page }) => {
  await abrir(page, estado(1, 2));
  await page.click('[data-guia="u2"]'); expect(await tela(page)).toBe("unidade");
  await voltar(page); expect(await tela(page)).toBe("menu");
  await page.click("#apr-topo-lingua"); await expect(page.locator("#apr-folha")).toBeVisible();
  await voltar(page); await expect(page.locator("#apr-folha")).toHaveCount(0); expect(await tela(page)).toBe("menu");
  await licaoAtual(page);
  await voltar(page); expect(await tela(page)).toBe("menu"); // 1ª tela: sai direto
  await licaoAtual(page);
  await passo(page);
  await voltar(page);
  await expect(page.locator("#apr-confirma")).toBeVisible();
  await page.click("#apr-confirma-ficar"); expect(await tela(page)).toBe("licao");
  await voltar(page); await voltar(page); expect(await tela(page)).toBe("menu");
  await voltar(page); expect(await tela(page)).toBe("fechado");
  // Pela tela: o X e a seta do guia deixam o history no mesmo lugar
  await page.evaluate(() => window._abrirAprender());
  await licaoAtual(page); await passo(page);
  await page.click("#apr-tela-licao .apr-fechar"); await page.click("#apr-confirma-sair"); await page.waitForTimeout(150);
  expect(await tela(page)).toBe("menu");
  await page.click('[data-guia="u2"]'); await page.click("#apr-guia-voltar"); await page.waitForTimeout(150);
  expect(await page.evaluate(() => history.state.apr)).toBe(1);
  await voltar(page); expect(await tela(page)).toBe("fechado");
});

test("revisão do dia: marca datas, dá XP e fica em dia", async ({ page }) => {
  await abrir(page, estado(0, 2));
  await expect(page.locator("#apr-hoje-revisar")).toContainText("Revisar 8 palavras");
  await page.click("#apr-hoje-revisar");
  await ateOFim(page);
  await expect(page.locator("#apr-tela-resultado")).toContainText("Revisão concluída");
  await expect(page.locator("#apr-tela-resultado")).toContainText("+5");
  await page.click("#apr-resultado-continuar");
  await expect(page.locator("#apr-hoje-revisar")).toContainText("Revisão em dia");
  await expect(page.locator("#apr-streak-num")).toHaveText("1");
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem("angatuba_aprender")));
  expect(Object.keys(s.rev).length).toBe(8);
  expect(Object.values(s.rev).every(r => r[0] === 2)).toBe(true);
  expect(Object.keys(s.en).sort()).toEqual(["lastDate", "placementDone", "placementLevel", "streak", "totalXp", "units"]); // o que a regra do Firestore aceita
});

test("teste de nível: para cedo, perdoa um erro e pode ser refeito", async ({ page }) => {
  await abrir(page);
  await page.click('.apr-idiomas [data-idioma="en"]');
  const responder = async certo => {
    const q = await page.evaluate(() => { const p = _aprPlacement.perguntas[_aprPlacement.idx]; return { c: p.opcoes[p.correta], u: p.unidade }; });
    await page.locator("#apr-place-opcoes .apr-ex-opt", { hasText: certo ? q.c : "Não sei" }).first().click();
    await page.waitForTimeout(1100);
    return q.u;
  };
  await page.click("#apr-place-iniciar");
  await responder(false); await responder(false);
  await expect(page.locator("#apr-tela-placement")).toContainText("Vamos começar do começo");
  await page.click("#apr-place-ver");
  await page.click("#apr-menu-teste"); await page.click("#apr-place-iniciar");
  await responder(false); await responder(true);
  expect(await responder(true)).toBe("u1"); // desempate
  await responder(true); await responder(true); await responder(false); await responder(false);
  await expect(page.locator("#apr-tela-placement")).toContainText("Comida e bebida");
  expect(await page.evaluate(() => _aprEstado.en.placementLevel)).toBe(2);
});

test("contas no mesmo celular não se misturam e a ofensiva junta certo", async ({ page }) => {
  await abrir(page, { ...estado(2), dono: "ana" });
  const r = await page.evaluate(async () => {
    window.__nuvem = {};
    _carregarFirebaseAprender = () => Promise.resolve();
    window.firebase = { firestore: { FieldValue: { serverTimestamp: () => 0 } } };
    _aprDb = () => ({ collection: () => ({ doc: uid => ({
      get: () => Promise.resolve({ exists: !!window.__nuvem[uid], data: () => window.__nuvem[uid] }),
      set: d => { window.__nuvem[uid] = JSON.parse(JSON.stringify(d)); return Promise.resolve(); } }) }) });
    const entrar = async uid => { _cliUser = { uid }; _aprAoMudarConta(); await new Promise(f => setTimeout(f, 50)); return _aprEstado.en.totalXp; };
    const bia = await entrar("bia"), ana = await entrar("ana");
    const m = (s1, d1, s2, d2) => { const x = _aprMesclarStreak({ streak: s1, lastDate: d1 }, { streak: s2, lastDate: d2 }); return [x.streak, x.lastDate]; };
    return { bia, ana, nuvemBia: window.__nuvem.bia.en.totalXp,
      morta: m(30, "2026-09-01", 1, "2026-12-26"), emenda: m(10, "2026-12-25", 1, "2026-12-26"), vazia: m(0, null, 0, null) };
  });
  expect(r).toEqual({ bia: 0, ana: 100, nuvemBia: 0, morta: [1, "2026-12-26"], emenda: [11, "2026-12-26"], vazia: [0, null] });
});

test("espanhol: escolha na 1ª visita, voz, progresso separado e ofensiva comum", async ({ page }) => {
  const erros = await abrir(page);
  await expect(page.locator("#apr-tela-placement")).toContainText("O que você quer aprender?");
  await page.click('.apr-idiomas [data-idioma="es"]');
  await expect(page.locator("#apr-tela-placement")).toContainText("nível de espanhol");
  await page.click("#apr-place-pular");
  await expect(page.locator("#apr-topo-lingua")).toHaveText("Espanhol");
  await licaoAtual(page);
  expect((await ateOFim(page)).length).toBe(9);
  expect(await page.evaluate(() => window.__falas.length > 0 && window.__falas.every(f => f.startsWith("es:")))).toBe(true);
  await page.click("#apr-resultado-continuar");
  // Inglês começa do zero, com a mesma ofensiva
  await page.click("#apr-topo-lingua");
  await page.click('.apr-idiomas [data-idioma="en"]');
  await page.click("#apr-place-pular");
  await expect(page.locator("#apr-topo-lingua")).toHaveText("Inglês");
  await expect(page.locator("#apr-streak-num")).toHaveText("1");
  await expect(page.locator("#apr-xp-pill")).toHaveText("0");
  await expect(page.locator("#apr-hoje-revisar")).toHaveCount(0);
  // Reabrir o app volta no último idioma
  await page.click("#apr-topo-lingua");
  await page.click('.apr-idiomas [data-idioma="es"]');
  await expect(page.locator("#apr-xp-pill")).toHaveText("10");
  await page.reload();
  await page.evaluate(() => window._abrirAprender());
  await expect(page.locator("#apr-topo-lingua")).toHaveText("Espanhol");
  await expect(page.locator('[data-unidade="u1"] .apr-no > button[aria-label$="concluída"]')).toHaveCount(1);
  expect(erros).toEqual([]);
});

test("regra antiga no Firestore recusa o espanhol sem travar o inglês", async ({ page }) => {
  await abrir(page, { ...estado(1), es: estado(0, 3).en });
  const r = await page.evaluate(async () => {
    window.__nuvem = {}; let recusas = 0;
    _carregarFirebaseAprender = () => Promise.resolve();
    window.firebase = { firestore: { FieldValue: { serverTimestamp: () => 0 } } };
    _aprDb = () => ({ collection: () => ({ doc: () => ({
      get: () => Promise.resolve({ exists: false }),
      set: d => { if (d.es) { recusas++; return Promise.reject(new Error("permission-denied")); } Object.assign(window.__nuvem, d); return Promise.resolve(); } }) }) });
    _cliUser = { uid: "ana" }; _aprAoMudarConta();
    await new Promise(f => setTimeout(f, 80));
    return { en: window.__nuvem.en.totalXp, recusas, es: _aprEstado.es.totalXp };
  });
  expect(r).toEqual({ en: 50, recusas: 1, es: 30 });
});

for (const [w, h, idioma] of [[320, 568, "en"], [360, 640, "en"], [412, 915, "en"], [320, 568, "es"], [360, 640, "es"]]) {
  test(`nada sai da tela nem tapa o botão em ${w}x${h} (${idioma})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await abrir(page, { ...estado(9, 5), es: estado(9, 5).en, idioma });
    await expect(page.locator("#apr-topo-lingua")).toHaveText(idioma === "es" ? "Espanhol" : "Inglês");
    await page.addStyleTag({ content: "#aprender-hub * { animation: none !important; transition: none !important; }" }); // mede a tela já parada
    const ruins = await page.evaluate(async () => {
      const out = [], W = innerWidth, H = innerHeight;
      for (const u of _aprConteudo().unidades) for (const l of u.licoes) {
        _aprAbrirLicao(u.id, l.id);
        // além do roteiro sorteado, toda palavra nos dois sentidos
        _aprPalavrasDaLicao(l).forEach(p => { ["en-pt", "pt-en"].forEach(d => _aprLicaoAtual.passos.push(_aprGerarEscolha(p, [], d))); _aprLicaoAtual.passos.push(_aprGerarFigura(p, [])); });
        for (let i = 0; i < _aprLicaoAtual.passos.length; i++) {
          _aprLicaoAtual.idx = i; _aprRenderPasso();
          const onde = `${u.id}/${l.id} ${_aprLicaoAtual.passos[i].tipo}`;
          document.querySelectorAll("#apr-tela-licao button, #apr-tela-licao .apr-ex-pergunta").forEach(b => {
            const r = b.getBoundingClientRect();
            b.style.overflowWrap = "normal"; // palavra que não cabe na linha aparece como sobra
            if (r.width && (r.right > W + 0.5 || r.left < -0.5 || b.scrollWidth > b.clientWidth + 1)) out.push(onde + " vaza: " + b.textContent);
          });
          const rod = document.getElementById("apr-licao-rodape").getBoundingClientRect();
          if (rod.height && rod.bottom > H + 0.5) out.push(onde + " rodapé fora");
          const bolha = document.getElementById("apr-ex-bolha"), area = document.getElementById("apr-ex-area");
          if (_aprLicaoAtual.passos[i].tipo !== "ensinarPar" && bolha && area.firstElementChild.getBoundingClientRect().top < bolha.getBoundingClientRect().bottom - 0.5) out.push(onde + " sobrepõe a pergunta");
        }
      }
      return out;
    });
    expect([...new Set(ruins)]).toEqual([]);
  });
}
