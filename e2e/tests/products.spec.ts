import { expect, test } from "@playwright/test";
import { loginAs, uniqueName } from "./helpers";

test.describe("catálogo", () => {
  test("admin cria, encontra, edita e remove um produto", async ({ page }) => {
    const name = uniqueName("Produto E2E");
    await loginAs(page, "Café Aroma", "Admin");

    // criar: máscara de moeda ("1234" vira R$ 12,34) e categoria digitada diferente vira a existente
    await page.getByRole("button", { name: "Novo produto" }).click();
    const dialog = page.locator("dialog[open]");
    await dialog.getByLabel("Nome").fill(name);
    await dialog.getByLabel("Preço").pressSequentially("1234");
    // o Intl separa "R$" do valor com espaço não separável
    await expect(dialog.getByLabel("Preço")).toHaveValue(/^R\$\s12,34$/);
    await dialog.getByLabel("Categoria").fill("cafes");
    await dialog.getByLabel("Descrição").fill("Criado pelo teste de ponta a ponta.");
    await dialog.getByRole("button", { name: "Criar produto" }).click();
    await expect(page.getByText("Produto criado")).toBeVisible();

    // encontrar pela busca e abrir o detalhe
    await page.getByLabel("Buscar produtos").fill(name);
    await expect(page).toHaveURL(/busca=/);
    await page.getByRole("button", { name, exact: true }).click();
    const sheet = page.locator("dialog[open]");
    await expect(sheet.getByText("Criado pelo teste de ponta a ponta.")).toBeVisible();
    await expect(sheet.getByText("Cafés", { exact: true })).toBeVisible();

    // editar o preço a partir do detalhe
    await sheet.getByRole("button", { name: "Editar" }).click();
    const edit = page.locator("dialog[open]");
    await edit.getByLabel("Preço").fill("");
    await edit.getByLabel("Preço").pressSequentially("9900");
    await edit.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page.getByText("Produto atualizado")).toBeVisible();
    await expect(page.getByText("R$ 99,00").first()).toBeVisible();

    // remover
    await page.getByRole("button", { name: `Remover ${name}` }).click();
    await page.locator("dialog[open]").getByRole("button", { name: "Remover" }).click();
    await expect(page.getByText("Produto removido")).toBeVisible();
    await expect(page.getByText("Nada encontrado")).toBeVisible();
  });

  test("filtros e ordenação ficam na URL e sobrevivem ao recarregar", async ({ page }) => {
    await loginAs(page, "Café Aroma", "Admin");
    await page.getByRole("button", { name: "Lista" }).click();
    await page.getByLabel("Ordenar por").selectOption("price-desc");
    await page.getByRole("button", { name: /^Cafés/ }).click();
    await expect(page).toHaveURL(/ordem=price-desc/);
    await expect(page).toHaveURL(/categoria=Caf/);
    const before = await page.locator("main ul li h2").allInnerTexts();

    await page.reload();
    await expect(page.getByLabel("Ordenar por")).toHaveValue("price-desc");
    await expect(page.locator("main ul li h2")).toHaveText(before);
  });

  test("usuário comum vê o catálogo em modo leitura", async ({ page }) => {
    await loginAs(page, "Café Aroma", "Usuário");
    await expect(page.getByText("Somente leitura")).toBeVisible();
    await expect(page.getByRole("button", { name: "Novo produto" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Editar / })).toHaveCount(0);
    // mas abre o detalhe para ler a descrição completa
    await page.locator("main h2 button").first().click();
    await expect(page.locator("dialog[open]").getByRole("button", { name: "Editar" })).toHaveCount(0);
  });

  test("selecionar texto e soltar o mouse fora do modal não fecha o modal", async ({ page }) => {
    await loginAs(page, "Café Aroma", "Admin");
    await page.getByRole("button", { name: "Novo produto" }).click();
    const input = page.locator("dialog[open]").getByLabel("Nome");
    await input.fill("texto para selecionar");
    const box = (await input.boundingBox())!;
    await page.mouse.move(box.x + box.width - 4, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(10, 10, { steps: 8 }); // solta no fundo, fora do modal
    await page.mouse.up();
    await expect(page.locator("dialog[open]")).toBeVisible();
    await page.mouse.click(10, 10); // clique de verdade no fundo fecha
    await expect(page.locator("dialog[open]")).toHaveCount(0);
  });
});
