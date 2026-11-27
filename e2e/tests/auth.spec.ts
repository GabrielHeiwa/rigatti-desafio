import { expect, test } from "@playwright/test";
import { loginAs } from "./helpers";

test.describe("login e sessão", () => {
  test("campos vazios são apontados sem ir à API", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Entrar", exact: true }).last().click();
    await expect(page.getByText("Informe o e-mail")).toBeVisible();
    await expect(page.getByText("Informe a senha")).toBeVisible();
  });

  test("senha errada mostra erro genérico (não revela se o e-mail existe)", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("E-mail").fill("admin@cafearoma.com");
    await page.getByLabel("Senha").fill("senha-errada-e2e");
    await page.getByRole("button", { name: "Entrar", exact: true }).last().click();
    await expect(page.getByRole("alert")).toHaveText("E-mail ou senha inválidos");
  });

  test("a sessão sobrevive ao recarregar (refresh token em cookie) e termina no Sair", async ({ page }) => {
    await loginAs(page, "Café Aroma", "Admin");
    // o access token fica só na memória: nada no localStorage
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k !== "theme" && !k.startsWith("products-")))).toEqual([]);

    await page.reload();
    await expect(page.getByRole("heading", { name: "Produtos" })).toBeVisible();

    await page.getByRole("button", { name: "Sair" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.reload(); // o servidor encerrou a sessão: o cookie não restaura mais
    await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
  });

  test("cada papel vê o menu que pode usar", async ({ page }) => {
    const menu = () => page.locator("aside nav a").allInnerTexts();
    await loginAs(page, "Café Aroma", "Usuário");
    expect(await menu()).toEqual(["Produtos", "Assistente IA"]);
    await loginAs(page, "Café Aroma", "Admin");
    expect(await menu()).toEqual(["Produtos", "Assistente IA", "Equipe"]);
    await loginAs(page, "Café Aroma", "Proprietário");
    expect(await menu()).toEqual(["Produtos", "Assistente IA", "Equipe", "Logs"]);
  });

  test("admin que tenta abrir /logs volta para Produtos", async ({ page }) => {
    await loginAs(page, "Café Aroma", "Admin");
    await page.goto("/logs");
    await expect(page).toHaveURL(/\/products/);
  });
});
