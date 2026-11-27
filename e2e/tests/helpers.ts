import { expect, type Page } from "@playwright/test";

export const API_URL = process.env.E2E_API_URL ?? "http://localhost:3333";

export type DemoRole = "Proprietário" | "Admin" | "Usuário";

/** Entra com um dos botões de conta de demonstração da tela de login */
export async function loginAs(page: Page, company: "Café Aroma" | "TechNova", role: DemoRole) {
  // Começa sem sessão: com o cookie de refresh, /login logado redireciona direto para Produtos
  await page.context().clearCookies();
  await page.goto("/login");
  await page.locator("button", { hasText: company }).filter({ hasText: role }).click();
  await expect(page.getByRole("heading", { name: "Produtos" })).toBeVisible();
}

/** Nome único por execução, para os testes não colidirem com dados existentes */
export const uniqueName = (prefix: string) => `${prefix} ${Date.now().toString(36)}`;

interface FakeProduct {
  id: string;
  name: string;
  description: string;
  priceCents: number;
  category: string;
  imageUrl: string | null;
}

/**
 * Simula o agente: responde a próxima pergunta com um SSE roteirizado
 * (tool_call → texto → done), no mesmo formato que a API manda.
 */
export async function mockAgent(page: Page, urlPattern: string, reply: string, products: FakeProduct[] = []) {
  await page.route(urlPattern, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const events = [
      ["tool_call", { name: "search_products", input: { query: "café" } }],
      ["text", { delta: reply }],
      ["done", { reply, products, toolCalls: [{ name: "search_products", input: { query: "café" } }] }],
    ];
    await route.fulfill({
      status: 200,
      headers: { "Content-Type": "text/event-stream; charset=utf-8", "Access-Control-Allow-Origin": "*" },
      body: events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join(""),
    });
  });
}

export const fakeProduct = (overrides: Partial<FakeProduct> = {}): FakeProduct => ({
  id: "000000000000000000000001",
  name: "Café de Teste Roteirizado",
  description: "Produto devolvido pelo agente simulado.",
  priceCents: 4990,
  category: "Cafés",
  imageUrl: null,
  ...overrides,
});
