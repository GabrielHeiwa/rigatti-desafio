import { expect, test } from "@playwright/test";
import { API_URL, fakeProduct, loginAs, mockAgent } from "./helpers";

test.describe("assistente (LLM simulado)", () => {
  test("mostra a consulta ao catálogo, a resposta e o produto citado", async ({ page }) => {
    await mockAgent(page, `${API_URL}/chat`, "Temos o **Café de Teste Roteirizado** por R$ 49,90.", [fakeProduct()]);
    await loginAs(page, "Café Aroma", "Usuário");
    await page.getByRole("link", { name: "Assistente IA" }).first().click();

    await page.getByRole("button", { name: "Quais produtos temos até R$ 100?" }).click();
    await expect(page.getByText("Buscando produtos")).toBeVisible();
    await expect(page.locator("[class*=rounded-tl-md]").getByText("por R$ 49,90.")).toBeVisible();
    // leitor de tela recebe a resposta inteira de uma vez, não cada pedaço do streaming
    await expect(page.getByRole("status")).toContainText("Resposta do assistente: Temos o");

    await page.getByRole("button", { name: "Ver detalhes de Café de Teste Roteirizado" }).click();
    await expect(page.locator("dialog[open]").getByText("Produto devolvido pelo agente simulado.")).toBeVisible();
  });

  test("“Perguntar ao assistente” leva a pergunta pronta para o chat", async ({ page }) => {
    await loginAs(page, "Café Aroma", "Usuário");
    const name = await page.locator("main h2 button").first().innerText();
    await page.locator("main h2 button").first().click();
    await page.getByRole("link", { name: "Perguntar ao assistente" }).click();
    await expect(page.getByLabel("Mensagem")).toHaveValue(`Me fale mais sobre "${name}"`);
  });

  test("admin vê e copia o link público; só o proprietário tem o interruptor", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await loginAs(page, "Café Aroma", "Admin");
    await page.getByRole("link", { name: "Assistente IA" }).first().click();
    await page.getByRole("button", { name: /Link para clientes/ }).click();
    const dialog = page.locator("dialog[open]");
    await expect(dialog.getByLabel("Link do chat público")).toHaveValue(/\/c\/cafe-aroma$/);
    await expect(dialog.getByRole("switch")).toHaveCount(0);
    await expect(dialog.getByText("Só o proprietário pode ligar ou desligar o link.")).toBeVisible();
    await dialog.getByRole("button", { name: "Copiar" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/c\/cafe-aroma$/);
  });
});

test.describe("chat público (sem login)", () => {
  test("link inexistente mostra que o chat não está disponível", async ({ page }) => {
    await page.goto("/c/loja-que-nao-existe");
    await expect(page.getByRole("heading", { name: "Chat não disponível" })).toBeVisible();
  });

  test("cliente conversa sem conta e a conversa sobrevive ao recarregar", async ({ page }) => {
    await mockAgent(page, `${API_URL}/public/companies/cafe-aroma/chat`, "Olá! Temos cafés a partir de R$ 38,50.");
    await page.goto("/c/cafe-aroma");
    await expect(page.getByRole("heading", { name: "Café Aroma" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Produtos" })).toHaveCount(0); // nada do painel

    await page.getByLabel("Mensagem").fill("Quais cafés vocês têm?");
    await page.getByLabel("Mensagem").press("Enter");
    const bubble = page.locator("[class*=rounded-tl-md]").getByText("Temos cafés a partir de R$ 38,50.");
    await expect(bubble).toBeVisible();

    await page.reload();
    await expect(bubble).toBeVisible();
  });

  test("o proprietário desliga o link e ele deixa de funcionar", async ({ page, browser }) => {
    await loginAs(page, "TechNova", "Proprietário");
    await page.getByRole("link", { name: "Assistente IA" }).first().click();
    await page.getByRole("button", { name: /Link para clientes/ }).click();
    const toggle = page.locator("dialog[open]").getByRole("switch");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");

    const visitor = await (await browser.newContext()).newPage();
    await visitor.goto("/c/technova-eletronicos");
    await expect(visitor.getByRole("heading", { name: "Chat não disponível" })).toBeVisible();

    await toggle.click(); // religa para não afetar outros testes
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await visitor.reload();
    await expect(visitor.getByRole("heading", { name: "TechNova Eletrônicos" })).toBeVisible();
  });
});
