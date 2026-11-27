import request from "supertest";
import { describe, expect, it } from "vitest";
import { appWithoutLlm, auth, login, useTestDatabase } from "./helpers.js";

/** O formulário de produto mostra estas mensagens direto ao usuário: precisam estar em pt-BR. */
describe("validação de produto (mensagens em português)", () => {
  useTestDatabase();
  const app = appWithoutLlm();

  const errorsOf = async (body: object) => {
    const token = await login(app, "admin@cafearoma.com");
    const res = await request(app).post("/products").set(auth(token)).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe("Dados inválidos");
    return Object.fromEntries(res.body.error.details.map((d: { path: string; message: string }) => [d.path, d.message]));
  };

  it("campos ausentes", async () => {
    expect(await errorsOf({})).toEqual({ name: "Informe o nome", priceCents: "Informe o preço", category: "Informe a categoria" });
  });

  it("valores fora das regras", async () => {
    expect(await errorsOf({ name: "a", priceCents: 1.5, category: "   ", imageUrl: "ftp://x" })).toEqual({
      name: "O nome precisa ter ao menos 2 caracteres",
      priceCents: "O preço precisa ser em centavos (número inteiro)",
      category: "Informe a categoria",
      imageUrl: "A imagem precisa ser uma URL http(s)",
    });
    expect(await errorsOf({ name: "Ok", priceCents: 100_000_001, category: "x".repeat(61) })).toEqual({
      priceCents: "O preço pode ser no máximo R$ 1.000.000,00",
      category: "A categoria pode ter no máximo 60 caracteres",
    });
  });

  it("schemas sem mensagem própria caem no locale pt-BR do Zod", async () => {
    const res = await request(app).get("/products").query({ pageSize: "500" }).set(auth(await login(app, "admin@cafearoma.com")));
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].message).toMatch(/^Grande demais/);
  });
});
