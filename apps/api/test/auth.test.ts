import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { UserModel } from "../src/modules/users/user.model.js";
import { appWithoutLlm, auth, login, useTestDatabase } from "./helpers.js";

describe("autenticação e permissões", () => {
  useTestDatabase();
  const app = appWithoutLlm();

  it("registro cria empresa nova com o usuário como proprietário, isolada das demais", async () => {
    const res = await request(app).post("/auth/register").send({
      companyName: "Nova Loja",
      name: "Maria",
      email: "maria@novaloja.com",
      password: "senhaforte1",
    });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe("owner");
    expect(res.body.user.permissions).toEqual(expect.arrayContaining([expect.objectContaining({ action: "read", subject: "AuditLog" })]));
    expect(res.body.user.companyName).toBe("Nova Loja");

    const products = await request(app).get("/products").set(auth(res.body.token));
    expect(products.body.meta.total).toBe(0);
  });

  it("registro com email já usado responde 409", async () => {
    const res = await request(app)
      .post("/auth/register")
      .send({ companyName: "Outra Loja", name: "Fulano", email: "admin@cafearoma.com", password: "senhaforte1" });
    expect(res.status).toBe(409);
  });

  it("registro valida os campos (400 com detalhes)", async () => {
    const res = await request(app).post("/auth/register").send({ email: "invalido", password: "123" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("login com senha errada ou email inexistente: mesma resposta 401", async () => {
    const wrongPass = await request(app).post("/auth/login").send({ email: "admin@cafearoma.com", password: "errada123" });
    const noUser = await request(app).post("/auth/login").send({ email: "ninguem@x.com", password: "errada123" });
    expect(wrongPass.status).toBe(401);
    expect(noUser.status).toBe(401);
    expect(wrongPass.body).toEqual(noUser.body);
  });

  it("rota protegida sem token, com token adulterado ou com alg none responde 401", async () => {
    expect((await request(app).get("/products")).status).toBe(401);

    const token = await login(app, "user@cafearoma.com");
    const tampered = token.slice(0, -3) + "abc";
    expect((await request(app).get("/products").set(auth(tampered))).status).toBe(401);

    const payload = jwt.decode(token) as jwt.JwtPayload;
    const noneToken = jwt.sign({ ...payload, role: "admin" }, "", { algorithm: "none" });
    expect((await request(app).get("/products").set(auth(noneToken))).status).toBe(401);
  });

  it("user pode listar mas não pode criar, editar nem apagar (403)", async () => {
    const token = await login(app, "user@cafearoma.com");
    const list = await request(app).get("/products").set(auth(token));
    expect(list.status).toBe(200);
    const id = list.body.data[0].id;

    expect((await request(app).post("/products").set(auth(token)).send({ name: "x", priceCents: 1, category: "x" })).status).toBe(403);
    expect((await request(app).patch(`/products/${id}`).set(auth(token)).send({ name: "x" })).status).toBe(403);
    expect((await request(app).delete(`/products/${id}`).set(auth(token))).status).toBe(403);
  });

  it("role vem do banco: user rebaixado/promovido vale na hora, mesmo com token antigo", async () => {
    const adminToken = await login(app, "admin@cafearoma.com");
    await UserModel.updateOne({ email: "admin@cafearoma.com" }, { role: "user" });
    const res = await request(app).post("/products").set(auth(adminToken)).send({ name: "x", priceCents: 1, category: "x" });
    expect(res.status).toBe(403);
  });

  it("token de usuário removido deixa de funcionar", async () => {
    const token = await login(app, "user@cafearoma.com");
    await UserModel.deleteOne({ email: "user@cafearoma.com" });
    expect((await request(app).get("/products").set(auth(token))).status).toBe(401);
  });

  it("admin cria usuário 'user' na própria empresa; user não pode gerenciar equipe", async () => {
    const adminToken = await login(app, "admin@cafearoma.com");
    const created = await request(app)
      .post("/users")
      .set(auth(adminToken))
      .send({ name: "Novo Atendente", email: "atendente@cafearoma.com", password: "senha1234" });
    expect(created.status).toBe(201);
    expect(created.body.data.role).toBe("user");

    const userToken = await login(app, "atendente@cafearoma.com", "senha1234");
    expect((await request(app).get("/users").set(auth(userToken))).status).toBe(403);
  });
});
