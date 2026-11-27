import { defineConfig, devices } from "@playwright/test";

/**
 * Testes de ponta a ponta do front, contra o app rodando (Docker ou npm run dev).
 *
 *   docker compose up --build      # em outro terminal
 *   npm run test:e2e
 *
 * O LLM é simulado dentro do navegador (page.route devolve um SSE roteirizado): os testes não
 * precisam de chave, não gastam tokens e dão sempre o mesmo resultado. Todo o resto é real
 * (API, MongoDB, permissões, cookies de sessão).
 */
export default defineConfig({
  testDir: "./tests",
  // Os testes mexem no mesmo banco (criam e apagam produtos e pessoas): um de cada vez
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5173",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "pt-BR",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 860 } }, testIgnore: /mobile\.spec/ },
    { name: "celular", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec/ },
  ],
});
