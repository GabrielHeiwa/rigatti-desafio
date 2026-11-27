import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { appWithoutLlm, auth, login, useTestDatabase } from "./helpers.js";

type P = { id: string; name: string; priceCents: number; category: string };

/** Listagem: ordenação no servidor (vale para o catálogo inteiro) e paginação sem repetir nem pular. */
describe("produtos: ordenação, paginação e categoria", () => {
  useTestDatabase();
  const app = appWithoutLlm();
  let admin: string;
  beforeEach(async () => {
    admin = await login(app, "admin@cafearoma.com");
  });
  const list = async (query: Record<string, string | number>) => (await request(app).get("/products").query(query).set(auth(admin))).body;

  it("ordena por preço e por nome (pt-BR, sem diferenciar acento)", async () => {
    const asc = (await list({ sort: "price-asc", pageSize: 100 })).data as P[];
    expect(asc.map((p) => p.priceCents)).toEqual([...asc.map((p) => p.priceCents)].sort((a, b) => a - b));
    const desc = (await list({ sort: "price-desc", pageSize: 100 })).data as P[];
    expect(desc[0]!.priceCents).toBe(Math.max(...asc.map((p) => p.priceCents)));
    const byName = ((await list({ sort: "name", pageSize: 100 })).data as P[]).map((p) => p.name);
    expect(byName).toEqual([...byName].sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" })));
    expect((await request(app).get("/products").query({ sort: "hack" }).set(auth(admin))).status).toBe(400);
  });

  it("paginação percorre o catálogo inteiro sem repetir produto", async () => {
    const seen: string[] = [];
    let total = 0;
    for (let page = 1; page <= 5; page++) {
      const body = await list({ sort: "price-asc", pageSize: 5, page });
      total = body.meta.total;
      seen.push(...(body.data as P[]).map((p) => p.id));
    }
    expect(total).toBe(12);
    expect(seen).toHaveLength(12);
    expect(new Set(seen).size).toBe(12);
  });

  it("categoria digitada diferente reaproveita a que já existe", async () => {
    const created = await request(app).post("/products").set(auth(admin)).send({ name: "Café Teste", priceCents: 100, category: "  CAFES " });
    expect(created.body.data.category).toBe("Cafés");
    const updated = await request(app).patch(`/products/${created.body.data.id}`).set(auth(admin)).send({ category: "acessorios" });
    expect(updated.body.data.category).toBe("Acessórios");
    const brandNew = await request(app).post("/products").set(auth(admin)).send({ name: "Chá Verde", priceCents: 100, category: "Chás" });
    expect(brandNew.body.data.category).toBe("Chás");
  });
});
