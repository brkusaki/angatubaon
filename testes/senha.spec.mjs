// "Esqueci minha senha": usa um login de mentira, nenhum e-mail é enviado.
import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page }) => {
  await page.route(url => url.hostname !== "localhost", rota => rota.abort());
  await page.addInitScript(() => localStorage.setItem("angatuba_cliente_onboarded_v3", "1"));
  await page.goto("/");
  await page.evaluate(() => {
    window.__envios = [];
    window._cliFirebaseAuth = () => ({
      sendPasswordResetEmail: e => {
        window.__envios.push(e);
        return window.__erro ? Promise.reject({ code: window.__erro }) : Promise.resolve();
      }
    });
    cliAbrirLogin();
    cliLoginStep("login");
  });
});

const esqueci = page => page.getByRole("button", { name: "Esqueci minha senha" });

test("sem endereço digitado, pede o endereço e não envia nada", async ({ page }) => {
  await esqueci(page).click();
  await expect(page.locator("#cli-erro-login")).toContainText("Digite seu e-mail");
  expect(await page.evaluate(() => window.__envios.length)).toBe(0);
});

test("a resposta é igual com e sem conta", async ({ page }) => {
  await page.locator("#cli-email").fill("morador@example.com");
  await esqueci(page).click();
  await expect(page.locator("#cli-ok-login")).toBeVisible();
  const comConta = await page.locator("#cli-ok-login").textContent();
  await page.evaluate(() => { window.__erro = "auth/user-not-found"; });
  await esqueci(page).click();
  await expect.poll(() => page.evaluate(() => window.__envios.length)).toBe(2);
  await expect(page.locator("#cli-ok-login")).toHaveText(comConta);
  await expect(page.locator("#cli-erro-login")).toBeHidden();
});

test("falha de conexão aparece como erro", async ({ page }) => {
  await page.evaluate(() => { window.__erro = "auth/network-request-failed"; });
  await page.locator("#cli-email").fill("morador@example.com");
  await esqueci(page).click();
  await expect(page.locator("#cli-erro-login")).toContainText("Sem conexão");
  await expect(page.locator("#cli-ok-login")).toBeHidden();
});
