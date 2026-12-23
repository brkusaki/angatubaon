// Card do clima com uma resposta no formato da MET Norway (de hora em hora
// por 2 dias e meio e depois de 6 em 6h, sempre em UTC e de agora em diante).
import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "block", timezoneId: "Asia/Tokyo" }); // aparelho em outro fuso

const H = 3600000;
// Temperatura simples: 20° às 5h, 32° às 14h (hora de Angatuba). Chove 1,5 mm
// por hora das 17h às 18h59 de hoje, e 12 mm na tarde do sábado (dia 26).
function resposta(inicio) {
  const t0 = Date.parse(inicio), serie = [];
  const local = t => new Date(t - 3 * H);
  const temp = t => 26 + 6 * Math.sin((local(t).getUTCHours() - 9.5) / 24 * 2 * Math.PI);
  const mm = t => { const l = local(t); return l.getUTCDate() === 23 && [17, 18].includes(l.getUTCHours()) ? 1.5 : 0; };
  const simb = (t, s) => s + (local(t).getUTCHours() >= 6 && local(t).getUTCHours() < 19 ? "_day" : "_night");
  let t = t0;
  for (; t < t0 + 57 * H || new Date(t).getUTCHours() % 6; t += H) {
    serie.push({ time: new Date(t).toISOString().slice(0, 19) + "Z", data: {
      instant: { details: { air_temperature: temp(t), relative_humidity: 55, wind_speed: 5 } },
      next_1_hours: { summary: { symbol_code: mm(t) ? "heavyrain" : simb(t, "fair") }, details: { precipitation_amount: mm(t) } },
      next_6_hours: { summary: { symbol_code: simb(t, "partlycloudy") }, details: { air_temperature_max: 99, air_temperature_min: -9, precipitation_amount: 50 } },
      next_12_hours: { summary: { symbol_code: simb(t, "clearsky") }, details: {} } } });
  }
  for (; t < t0 + 216 * H; t += 6 * H) {
    const sab = local(t).getUTCDate() === 26 && local(t).getUTCHours() === 15;
    serie.push({ time: new Date(t).toISOString().slice(0, 19) + "Z", data: {
      instant: { details: { air_temperature: temp(t), relative_humidity: 70, wind_speed: 2 } },
      next_6_hours: { summary: { symbol_code: sab ? "rainshowersandthunder_day" : "cloudy" }, details: { air_temperature_max: 34.4, air_temperature_min: 18.6, precipitation_amount: sab ? 12 : 0 } },
      next_12_hours: { summary: { symbol_code: local(t).getUTCDate() === 26 ? "rainshowersandthunder_day" : "cloudy" }, details: {} } } });
  }
  return { properties: { timeseries: serie } };
}
async function abrir(page, agora, responder, antes) {
  await page.clock.install({ time: new Date(agora) });
  await page.route(url => url.hostname !== "localhost", rota =>
    rota.request().url().startsWith("https://api.met.no/") && responder ? responder(rota) : rota.abort());
  await page.addInitScript(a => {
    localStorage.setItem("angatuba_cliente_onboarded_v3", "1");
    if (a) for (const k in a) if (!localStorage.getItem(k)) localStorage.setItem(k, a[k]);
  }, antes);
  await page.goto("/");
  await page.evaluate(() => _irParaPaginaHome(1));
}
const json = d => r => r.fulfill({ json: d, headers: { "access-control-allow-origin": "*" } });
const txt = (page, id) => page.locator("#weather-" + id);

test("agora, próximas 24 h, chuva em mm e aviso", async ({ page }) => {
  let url = "";
  await abrir(page, "2026-12-23T14:20:00-03:00", r => { url = r.request().url(); return json(resposta("2026-12-23T17:00:00Z"))(r); });
  await expect(txt(page, "card")).toBeVisible();
  await expect(txt(page, "skeleton")).toBeHidden();
  expect(url).toMatch(/lat=-23\.\d{1,4}&lon=-48\.\d{1,4}$/); // no máximo 4 casas
  await expect(txt(page, "temp")).toHaveText("32°");
  await expect(txt(page, "cond")).toHaveText("Poucas nuvens");
  await expect(txt(page, "max")).toHaveText("32°");
  await expect(txt(page, "min")).toHaveText("20°");
  await expect(txt(page, "rain-prob")).toHaveText("3 mm");
  await expect(txt(page, "humidity")).toHaveText("55%");
  await expect(txt(page, "wind")).toHaveText("18 km/h");
  await expect(txt(page, "alerta-chuva")).toContainText("a partir das 16h");
  await expect(page.locator(".weather-credito")).toContainText("MET Norway");
  await txt(page, "vermais-btn").click();
  await expect(txt(page, "chart-hours")).toHaveText("16h19h22h01h04h07h10h13h");
  await expect(page.locator(".weather-week-day-nome")).toHaveText(["Hoje", "Qui", "Sex", "Sáb", "Dom", "Seg", "Ter"]);
  // Dia em que os horários vêm de 6 em 6h
  await page.locator(".weather-week-day").nth(3).click();
  await expect(txt(page, "cond")).toHaveText("Tempestade");
  await expect(txt(page, "rain-prob")).toHaveText("12 mm");
  await expect(txt(page, "max")).toHaveText("34°");
  await expect(txt(page, "min")).toHaveText("19°");
  await expect(txt(page, "chart-hours")).toHaveText("01h03h09h15h21h");
});

test("à noite, a máxima não encolhe para a temperatura da noite, e o ícone é de lua", async ({ page }) => {
  await abrir(page, "2026-12-23T22:10:00-03:00", json(resposta("2026-12-24T01:00:00Z")));
  await expect(txt(page, "max")).toHaveText("32°");
  await expect(txt(page, "icon")).toHaveClass(/fa-cloud-moon/);
  await expect(txt(page, "rain-prob")).toHaveText("0 mm");
  await expect(txt(page, "alerta-chuva")).toBeHidden();
});

test("resposta guardada de 2 horas atrás começa na hora certa", async ({ page }) => {
  await abrir(page, "2026-12-23T17:30:00-03:00", json(resposta("2026-12-23T18:00:00Z")));
  await expect(txt(page, "cond")).toHaveText("Chuva forte");
});

test("sem previsão nenhuma, o quadro some", async ({ page }) => {
  await abrir(page, "2026-12-23T14:20:00-03:00", null);
  await expect(txt(page, "skeleton")).toBeHidden();
  await expect(txt(page, "card")).toBeHidden();
});

test("resposta vazia também some, sem erro de JavaScript", async ({ page }) => {
  const erros = [];
  page.on("pageerror", e => erros.push(e.message));
  await abrir(page, "2026-12-23T14:20:00-03:00", json({ properties: { timeseries: [] } }));
  await expect(txt(page, "skeleton")).toBeHidden();
  await expect(txt(page, "card")).toBeHidden();
  expect(erros).toEqual([]);
});

test("sem rede: previsão de 2 h atrás aparece com a hora, a de ontem some", async ({ page }) => {
  await abrir(page, "2026-12-23T14:20:00-03:00", json(resposta("2026-12-23T17:00:00Z")));
  await expect(txt(page, "card")).toBeVisible();
  await page.unrouteAll();
  await page.route(url => url.hostname !== "localhost", r => r.abort());
  await page.clock.setSystemTime(new Date("2026-12-23T16:20:00-03:00"));
  await page.reload();
  await page.evaluate(() => _irParaPaginaHome(1));
  await expect(txt(page, "cond")).toContainText("sem conexão");
  await page.evaluate(() => localStorage.setItem("angatuba_weather_cache_v4_ts", String(Date.now() - 20 * 3600000)));
  await page.reload();
  await page.evaluate(() => _irParaPaginaHome(1));
  await expect(txt(page, "card")).toBeHidden();
});
