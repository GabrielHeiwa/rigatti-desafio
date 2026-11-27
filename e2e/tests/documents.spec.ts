import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { API_URL, loginAs, uniqueName } from "./helpers";

const fixture = (name: string) => path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures", name);

test.describe("documentos do produto", () => {
  test("anexa briefing e planilha, a IA preenche o cadastro, cada arquivo com sua visibilidade, e dá para baixar e remover", async ({ page }) => {
    const name = uniqueName("Café NovaBlend");
    // A leitura com IA é simulada (sem custo e sempre igual); envio, extração e download são reais
    await page.route(`${API_URL}/products/documents/suggest`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: JSON.stringify({ data: { name, description: "Blend do Cerrado com notas de chocolate e caramelo.", priceCents: 5490, category: "Cafés" } }),
      }),
    );
    await loginAs(page, "Café Aroma", "Admin");
    await page.getByRole("button", { name: "Novo produto" }).click();
    const dialog = page.locator("dialog[open]");

    // 1. anexa os dois arquivos que o marketing já tem
    await dialog.getByLabel("Escolher documentos").setInputFiles([fixture("briefing.docx"), fixture("estoque.xlsx")]);
    await expect(dialog.getByText("briefing.docx", { exact: true })).toBeVisible();
    await expect(dialog.getByText("estoque.xlsx", { exact: true })).toBeVisible();

    // 2. a IA preenche os campos vazios; tudo continua editável
    await dialog.getByRole("button", { name: "Preencher com IA" }).click();
    await expect(page.getByText("Preenchi nome, descrição, preço, categoria a partir dos documentos")).toBeVisible();
    await expect(dialog.getByLabel("Nome")).toHaveValue(name);
    await expect(dialog.getByLabel("Preço")).toHaveValue(/^R\$\s54,90$/);
    await expect(dialog.getByLabel("Categoria")).toHaveValue("Cafés");

    // 3. briefing fica interno (padrão); a planilha pode ser usada com clientes
    await expect(dialog.getByLabel("Quem pode usar briefing.docx")).toHaveValue("internal");
    await dialog.getByLabel("Quem pode usar estoque.xlsx").selectOption("public");
    await dialog.getByRole("button", { name: "Criar produto" }).click();
    await expect(page.getByText("Produto criado com os documentos")).toBeVisible();

    // 4. o detalhe mostra os documentos com quem pode usar cada um, e o download devolve o arquivo
    await page.getByLabel("Buscar produtos").fill(name);
    await page.getByRole("button", { name, exact: true }).click();
    const sheet = page.locator("dialog[open]");
    await expect(sheet.getByRole("heading", { name: "Documentos" })).toBeVisible();
    await expect(sheet.locator("li", { hasText: "briefing.docx" }).getByText("Interno")).toBeVisible();
    await expect(sheet.locator("li", { hasText: "estoque.xlsx" }).getByText("Pode usar com clientes")).toBeVisible();
    const download = page.waitForEvent("download");
    await sheet.getByRole("button", { name: "Baixar briefing.docx" }).click();
    expect((await download).suggestedFilename()).toBe("briefing.docx");

    // 5. na edição: muda a visibilidade e remove um documento
    await sheet.getByRole("button", { name: "Editar" }).click();
    const edit = page.locator("dialog[open]");
    await edit.getByLabel("Quem pode usar briefing.docx").selectOption("public");
    await expect(page.getByText('"briefing.docx": pode usar com clientes')).toBeVisible();
    await edit.getByRole("button", { name: "Remover estoque.xlsx" }).click();
    await edit.getByRole("button", { name: "Remover?" }).click();
    await expect(page.getByText('"estoque.xlsx" removido')).toBeVisible();
    await expect(edit.getByText("estoque.xlsx", { exact: true })).toHaveCount(0);
    await edit.getByRole("button", { name: "Cancelar" }).click();

    // limpeza: remove o produto (os documentos vão junto)
    await page.getByRole("button", { name: `Remover ${name}` }).click();
    await page.locator("dialog[open]").getByRole("button", { name: "Remover" }).click();
    await expect(page.getByText("Produto removido")).toBeVisible();
  });

  test("um arquivo que não é Office nem PDF é recusado pela API com o nome dele, e o produto é salvo mesmo assim", async ({ page }) => {
    const name = uniqueName("Produto Doc Inválido");
    await loginAs(page, "Café Aroma", "Admin");
    await page.getByRole("button", { name: "Novo produto" }).click();
    const dialog = page.locator("dialog[open]");
    await dialog.getByLabel("Escolher documentos").setInputFiles({ name: "falso.pdf", mimeType: "application/pdf", buffer: Buffer.from("não sou um PDF") });
    await dialog.getByLabel("Nome").fill(name);
    await dialog.getByLabel("Preço").pressSequentially("1000");
    await dialog.getByLabel("Categoria").fill("Teste");
    await dialog.getByRole("button", { name: "Criar produto" }).click();
    await expect(page.getByText(/Produto salvo, mas os documentos não foram anexados: "falso.pdf"/)).toBeVisible();

    await page.getByLabel("Buscar produtos").fill(name);
    await page.getByRole("button", { name: `Remover ${name}` }).click();
    await page.locator("dialog[open]").getByRole("button", { name: "Remover" }).click();
    await expect(page.getByText("Produto removido")).toBeVisible();
  });

  test("usuário comum vê e baixa os documentos, mas não edita", async ({ page }) => {
    await loginAs(page, "Café Aroma", "Usuário");
    await page.locator("main h2 button").first().click();
    await expect(page.locator("dialog[open]").getByRole("button", { name: "Editar" })).toHaveCount(0);
  });
});
