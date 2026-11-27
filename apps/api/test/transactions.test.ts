import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuditLogModel } from "../src/modules/audit/audit.model.js";
import { ConversationModel } from "../src/modules/chat/conversation.model.js";
import { CompanyModel } from "../src/modules/companies/company.model.js";
import { ProductModel } from "../src/modules/products/product.model.js";
import { UserModel } from "../src/modules/users/user.model.js";
import { appWithoutLlm, auth, login, useTestDatabase } from "./helpers.js";

/**
 * Ação + log de auditoria na mesma transação: os dois gravam, ou nenhum.
 * Aqui o log falha de propósito no meio da ação, e nada pode ficar pela metade.
 */
describe("transações: ação e log juntos", () => {
  useTestDatabase();
  const app = appWithoutLlm();
  const all = { skipTenantGuard: true };
  const auditFails = () => vi.spyOn(AuditLogModel, "create").mockRejectedValueOnce(new Error("disco cheio (simulado)"));
  afterEach(() => vi.restoreAllMocks());

  it("log falhou ao remover produto: o produto continua lá", async () => {
    const admin = await login(app, "admin@cafearoma.com");
    const product = (await request(app).get("/products").set(auth(admin))).body.data[0];
    const logsBefore = await AuditLogModel.countDocuments({}).setOptions(all);

    auditFails();
    expect((await request(app).delete(`/products/${product.id}`).set(auth(admin))).status).toBe(500);

    expect(await ProductModel.exists({ _id: product.id }).setOptions(all)).not.toBeNull();
    expect(await AuditLogModel.countDocuments({}).setOptions(all)).toBe(logsBefore);
  });

  it("log falhou ao criar ou editar produto: nada muda", async () => {
    const admin = await login(app, "admin@cafearoma.com");
    const before = await ProductModel.countDocuments({}).setOptions(all);
    auditFails();
    expect((await request(app).post("/products").set(auth(admin)).send({ name: "Não deveria existir", priceCents: 100, category: "Teste" })).status).toBe(500);
    expect(await ProductModel.countDocuments({}).setOptions(all)).toBe(before);

    const product = (await request(app).get("/products").set(auth(admin))).body.data[0];
    auditFails();
    expect((await request(app).patch(`/products/${product.id}`).set(auth(admin)).send({ priceCents: 1 })).status).toBe(500);
    expect((await request(app).get(`/products/${product.id}`).set(auth(admin))).body.data.priceCents).toBe(product.priceCents);
  });

  it("log falhou ao remover pessoa: a pessoa, as conversas e as sessões dela ficam", async () => {
    const owner = await login(app, "owner@cafearoma.com");
    const userToken = await login(app, "user@cafearoma.com");
    const user = (await UserModel.findOne({ email: "user@cafearoma.com" }))!;
    await ConversationModel.create({ companyId: user.companyId, userId: user._id, messages: [{ role: "user", content: "oi" }] });

    auditFails();
    expect((await request(app).delete(`/users/${user._id}`).set(auth(owner))).status).toBe(500);

    expect(await UserModel.exists({ _id: user._id })).not.toBeNull();
    expect(await ConversationModel.countDocuments({ companyId: user.companyId, userId: user._id })).toBe(1);
    expect((await request(app).get("/products").set(auth(userToken))).status).toBe(200); // segue logado
  });

  it("registro que falha no meio não deixa empresa órfã (sem compensação manual)", async () => {
    const companiesBefore = await CompanyModel.countDocuments();
    vi.spyOn(UserModel, "create").mockRejectedValueOnce(new Error("falha simulada ao criar o usuário"));
    const res = await request(app).post("/auth/register").send({ companyName: "Loja Órfã", name: "Fulano", email: "orfa@loja.com", password: "SenhaForte@1" });
    expect(res.status).toBe(500);
    expect(await CompanyModel.countDocuments()).toBe(companiesBefore);
    expect(await CompanyModel.exists({ name: "Loja Órfã" })).toBeNull();
  });

  it("quando dá certo, ação e log são gravados juntos", async () => {
    const admin = await login(app, "admin@cafearoma.com");
    const product = (await request(app).get("/products").set(auth(admin))).body.data[0];
    expect((await request(app).delete(`/products/${product.id}`).set(auth(admin))).status).toBe(204);
    expect(await ProductModel.exists({ _id: product.id }).setOptions(all)).toBeNull();
    expect(await AuditLogModel.exists({ action: "product.delete", "target.id": product.id }).setOptions(all)).not.toBeNull();
  });
});

describe("transações: concorrência entre proprietários", () => {
  useTestDatabase();
  const app = appWithoutLlm();

  it("dois proprietários se rebaixando ao mesmo tempo: um consegue, o outro leva 409", async () => {
    const owner = await login(app, "owner@cafearoma.com");
    const adminId = String((await UserModel.findOne({ email: "admin@cafearoma.com" }))!._id);
    await request(app).patch(`/users/${adminId}`).set(auth(owner)).send({ role: "owner" });
    const secondOwner = await login(app, "admin@cafearoma.com");
    const ownerId = String((await UserModel.findOne({ email: "owner@cafearoma.com" }))!._id);

    // cada um rebaixa o OUTRO, exatamente ao mesmo tempo
    const [a, b] = await Promise.all([
      request(app).patch(`/users/${adminId}`).set(auth(owner)).send({ role: "admin" }),
      request(app).patch(`/users/${ownerId}`).set(auth(secondOwner)).send({ role: "admin" }),
    ]);

    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const company = (await UserModel.findById(ownerId))!.companyId;
    expect(await UserModel.countDocuments({ companyId: company, role: "owner" })).toBe(1);
  });
});
