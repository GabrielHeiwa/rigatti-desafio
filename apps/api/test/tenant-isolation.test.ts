import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { TenantGuardError } from "../src/db/tenantGuard.js";
import { CompanyModel } from "../src/modules/companies/company.model.js";
import { ProductModel, type ProductDoc } from "../src/modules/products/product.model.js";
import { appWithoutLlm, auth, login, useTestDatabase } from "./helpers.js";

/**
 * O requisito mais importante do desafio: Empresa A NUNCA vê dados da Empresa B.
 * Admin A tenta ler, editar e apagar produtos de B por todos os caminhos.
 */
describe("isolamento multi-tenant", () => {
  useTestDatabase();
  const app = appWithoutLlm();
  let adminA: string;
  let productOfB: ProductDoc;

  beforeEach(async () => {
    adminA = await login(app, "admin@cafearoma.com");
    const companyB = await CompanyModel.findOne({ name: "TechNova Eletrônicos" });
    productOfB = (await ProductModel.findOne({ companyId: companyB!._id }))!;
  });

  it("listagem só traz produtos da própria empresa", async () => {
    const res = await request(app).get("/products").set(auth(adminA));
    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(12);
    const names: string[] = res.body.data.map((p: { name: string }) => p.name);
    expect(names.every((n) => !n.includes("Fone") && !n.includes("Teclado"))).toBe(true);
  });

  it("busca pelo nome exato de um produto de B não retorna nada", async () => {
    const res = await request(app).get("/products").query({ search: productOfB.name }).set(auth(adminA));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });

  it("GET, PATCH e DELETE em produto de outra empresa respondem 404 (não 403)", async () => {
    const id = String(productOfB._id);
    expect((await request(app).get(`/products/${id}`).set(auth(adminA))).status).toBe(404);
    expect((await request(app).patch(`/products/${id}`).set(auth(adminA)).send({ name: "hackeado" })).status).toBe(404);
    expect((await request(app).delete(`/products/${id}`).set(auth(adminA))).status).toBe(404);

    const untouched = await ProductModel.findOne({ _id: id, companyId: productOfB.companyId });
    expect(untouched?.name).toBe(productOfB.name);
  });

  it("companyId enviado no body é ignorado: o produto é criado na empresa do token", async () => {
    const companyB = await CompanyModel.findOne({ name: "TechNova Eletrônicos" });
    const res = await request(app)
      .post("/products")
      .set(auth(adminA))
      .send({ name: "Produto Intruso", priceCents: 1000, category: "Teste", companyId: String(companyB!._id) });
    expect(res.status).toBe(201);

    const companyA = await CompanyModel.findOne({ name: "Café Aroma" });
    const created = await ProductModel.findOne({ _id: res.body.data.id, companyId: companyA!._id });
    expect(created).not.toBeNull();
  });

  it("PATCH parcial altera só o campo enviado (não apaga descrição nem imagem)", async () => {
    const created = await request(app)
      .post("/products")
      .set(auth(adminA))
      .send({ name: "Produto Completo", description: "Descrição original", priceCents: 1000, category: "Teste", imageUrl: "https://exemplo.com/img.png" });
    expect(created.status).toBe(201);

    const patched = await request(app).patch(`/products/${created.body.data.id}`).set(auth(adminA)).send({ priceCents: 999 });
    expect(patched.status).toBe(200);
    expect(patched.body.data).toMatchObject({
      name: "Produto Completo",
      description: "Descrição original",
      priceCents: 999,
      imageUrl: "https://exemplo.com/img.png",
    });

    const cleared = await request(app).patch(`/products/${created.body.data.id}`).set(auth(adminA)).send({ imageUrl: "" });
    expect(cleared.body.data.imageUrl).toBeNull();
  });

  it("busca ignora acento e casa pelo início da palavra", async () => {
    const adminB = await login(app, "admin@technova.com");
    const fone = await request(app).get("/products").query({ search: "fone" }).set(auth(adminB));
    expect(fone.body.data.map((p: { name: string }) => p.name)).toEqual(["Fone Bluetooth NovaBuds Pro"]); // não traz "microfone"

    const cafe = await request(app).get("/products").query({ search: "cafe especial" }).set(auth(adminA));
    expect(cafe.body.data.map((p: { name: string }) => p.name)).toContain("Café Especial Bourbon Amarelo 250g");
  });

  it("categorias são calculadas só com os produtos da empresa", async () => {
    const res = await request(app).get("/products/categories").set(auth(adminA));
    const categories = res.body.data.map((c: { category: string }) => c.category);
    expect(categories).toContain("Cafés");
    expect(categories).not.toContain("Áudio");
  });

  it("id malformado responde 404 em vez de 500", async () => {
    expect((await request(app).get("/products/nao-e-um-id").set(auth(adminA))).status).toBe(404);
  });
});

describe("tenantGuard (defesa em profundidade no Mongoose)", () => {
  useTestDatabase();

  it("bloqueia query em coleção multi-tenant sem companyId no filtro", async () => {
    await expect(ProductModel.find({})).rejects.toThrow(TenantGuardError);
    await expect(ProductModel.updateMany({}, { name: "x" })).rejects.toThrow(TenantGuardError);
    await expect(ProductModel.deleteMany({ category: "Cafés" })).rejects.toThrow(TenantGuardError);
  });

  it("bloqueia companyId com operador (ex.: { $exists: true })", async () => {
    await expect(ProductModel.find({ companyId: { $exists: true } })).rejects.toThrow(TenantGuardError);
  });

  it("bloqueia aggregate que não começa com $match por companyId", async () => {
    await expect(ProductModel.aggregate([{ $group: { _id: "$category" } }])).rejects.toThrow(TenantGuardError);
  });

  it("permite a query com companyId e o escape explícito skipTenantGuard", async () => {
    const company = await CompanyModel.findOne({ name: "Café Aroma" });
    expect(await ProductModel.countDocuments({ companyId: company!._id })).toBe(12);
    expect(await ProductModel.countDocuments({}).setOptions({ skipTenantGuard: true })).toBe(24);
  });
});
