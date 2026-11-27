import { expect, test } from "@playwright/test";
import { loginAs } from "./helpers";

test.describe("celular", () => {
  test("catálogo em lista, botão flutuante e menu de conta", async ({ page }) => {
    await loginAs(page, "Café Aroma", "Admin");
    await expect(page.getByRole("button", { name: "Lista" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Novo produto" })).toBeVisible();

    await page.getByRole("button", { name: "Conta e preferências" }).click();
    const sheet = page.locator("dialog[open]");
    await expect(sheet.getByText("admin@cafearoma.com")).toBeVisible();
    await sheet.getByRole("button", { name: "Sair" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("barra de abas leva às páginas", async ({ page }) => {
    await loginAs(page, "Café Aroma", "Proprietário");
    await page.locator("nav[aria-label=Principal]").last().getByRole("link", { name: "Logs" }).click();
    await expect(page.getByRole("heading", { name: "Logs de atividade" })).toBeVisible();
  });
});
