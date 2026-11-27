import { expect, test } from "@playwright/test";
import { loginAs, uniqueName } from "./helpers";

test.describe("equipe e logs", () => {
  test("admin não mexe no proprietário e só oferece admin/usuário", async ({ page }) => {
    await loginAs(page, "Café Aroma", "Admin");
    await page.getByRole("link", { name: "Equipe" }).first().click();
    await expect(page.getByRole("img", { name: /Bloqueado/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Editar Proprietário/ })).toHaveCount(0);
    await page.getByRole("button", { name: "Adicionar pessoa" }).click();
    await expect(page.locator("dialog[open] fieldset label")).toHaveText(["Admin", "Usuário"]);
  });

  test("proprietário adiciona e remove uma pessoa, e isso aparece nos logs", async ({ page }) => {
    const name = uniqueName("Pessoa E2E");
    const email = `e2e.${Date.now().toString(36)}@cafearoma.com`;
    await loginAs(page, "Café Aroma", "Proprietário");
    await page.getByRole("link", { name: "Equipe" }).first().click();

    await page.getByRole("button", { name: "Adicionar pessoa" }).click();
    const dialog = page.locator("dialog[open]");
    await dialog.getByLabel("Nome").fill(name);
    await dialog.getByLabel("E-mail").fill(email);
    await dialog.getByLabel("Senha inicial").fill("SenhaE2e@2026");
    await dialog.getByText("Usuário", { exact: true }).click();
    await dialog.getByRole("button", { name: "Adicionar pessoa" }).click();
    await expect(page.getByText(email)).toBeVisible();

    await page.getByRole("button", { name: `Remover ${name}` }).click();
    await page.locator("dialog[open]").getByRole("button", { name: "Remover" }).click();
    await expect(page.getByText(email)).toHaveCount(0);

    await page.getByRole("link", { name: "Logs" }).first().click();
    await expect(page.getByText(`Adicionou pessoa ${name} <${email}>`)).toBeVisible();
    await expect(page.getByText(`Removeu pessoa ${name} <${email}>`)).toBeVisible();

    // filtro por ação vai para a URL
    await page.getByLabel("Filtrar por ação").selectOption("user.delete");
    await expect(page).toHaveURL(/acao=user\.delete/);
    await expect(page.getByText(`Adicionou pessoa ${name}`)).toHaveCount(0);
  });
});
