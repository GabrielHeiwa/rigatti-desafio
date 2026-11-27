import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { UserModel } from "../src/modules/users/user.model.js";
import { usersService } from "../src/modules/users/users.service.js";
import { defineAbilityFor } from "../src/shared/abilities.js";
import { appWithoutLlm, auth, login, useTestDatabase } from "./helpers.js";

/** Gestão de equipe: admin mexe em admin/user; proprietário só o proprietário; sempre ≥ 1 proprietário. */
describe("equipe e proprietário", () => {
  useTestDatabase();
  const app = appWithoutLlm();
  let owner: string;
  let admin: string;
  const idOf = async (email: string) => String((await UserModel.findOne({ email }))!._id);

  beforeEach(async () => {
    owner = await login(app, "owner@cafearoma.com");
    admin = await login(app, "admin@cafearoma.com");
  });

  it("admin edita nome, email, senha e papel de um usuário comum", async () => {
    const id = await idOf("user@cafearoma.com");
    const res = await request(app).patch(`/users/${id}`).set(auth(admin)).send({ name: "Cliente Renomeado", role: "admin", password: "novasenha123" });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ name: "Cliente Renomeado", role: "admin" });
    await login(app, "user@cafearoma.com", "novasenha123"); // senha nova vale
  });

  it("admin remove um usuário comum", async () => {
    const id = await idOf("user@cafearoma.com");
    expect((await request(app).delete(`/users/${id}`).set(auth(admin))).status).toBe(204);
    expect(await UserModel.exists({ email: "user@cafearoma.com" })).toBeNull();
  });

  it("admin não edita, não remove e não cria proprietário (403)", async () => {
    const ownerId = await idOf("owner@cafearoma.com");
    expect((await request(app).patch(`/users/${ownerId}`).set(auth(admin)).send({ name: "Hacker" })).status).toBe(403);
    expect((await request(app).delete(`/users/${ownerId}`).set(auth(admin))).status).toBe(403);
    const created = await request(app).post("/users").set(auth(admin)).send({ name: "Novo Dono", email: "dono@cafearoma.com", password: "senha1234", role: "owner" });
    expect(created.status).toBe(403);
  });

  it("admin não promove ninguém a proprietário (403)", async () => {
    const id = await idOf("user@cafearoma.com");
    const res = await request(app).patch(`/users/${id}`).set(auth(admin)).send({ role: "owner" });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe("Só o proprietário pode tornar alguém proprietário");
  });

  it("proprietário promove outro proprietário e, com dois, um pode deixar de ser", async () => {
    const adminId = await idOf("admin@cafearoma.com");
    expect((await request(app).patch(`/users/${adminId}`).set(auth(owner)).send({ role: "owner" })).body.data.role).toBe("owner");

    // agora o ex-admin (proprietário) rebaixa o proprietário original
    const secondOwner = await login(app, "admin@cafearoma.com");
    const ownerId = await idOf("owner@cafearoma.com");
    expect((await request(app).patch(`/users/${ownerId}`).set(auth(secondOwner)).send({ role: "admin" })).status).toBe(200);
  });

  it("a empresa nunca fica sem proprietário: rebaixar ou remover o último responde 409", async () => {
    // Pelas rotas isso já é barrado antes (admin não toca em proprietário e ninguém mexe no próprio
    // papel). O 409 é a segunda linha: aqui um proprietário "fantasma" (ex.: rebaixado no meio da
    // requisição) age sobre o único proprietário real.
    const ownerDoc = (await UserModel.findOne({ email: "owner@cafearoma.com" }))!;
    const companyId = String(ownerDoc.companyId);
    const ghost = "000000000000000000000000";
    const service = usersService({
      companyId, companyName: "Café Aroma", userId: ghost, userName: "Fantasma", userEmail: "f@x.com", role: "owner",
      ability: defineAbilityFor({ role: "owner", userId: ghost }),
    });

    await expect(service.update(String(ownerDoc._id), { role: "admin" })).rejects.toMatchObject({ status: 409, message: "A empresa precisa de ao menos um proprietário" });
    await expect(service.remove(String(ownerDoc._id))).rejects.toMatchObject({ status: 409 });
    expect(await UserModel.countDocuments({ companyId, role: "owner" })).toBe(1);
  });

  it("não remove a si mesmo nem muda o próprio papel (403)", async () => {
    const adminId = await idOf("admin@cafearoma.com");
    expect((await request(app).delete(`/users/${adminId}`).set(auth(admin))).status).toBe(403);
    expect((await request(app).patch(`/users/${adminId}`).set(auth(admin)).send({ role: "user" })).status).toBe(403);
    expect((await request(app).patch(`/users/${adminId}`).set(auth(admin)).send({ name: "Admin Renomeado" })).status).toBe(200); // o resto pode
  });

  it("usuário de outra empresa responde 404", async () => {
    const otherId = await idOf("user@technova.com");
    expect((await request(app).patch(`/users/${otherId}`).set(auth(owner)).send({ name: "x y" })).status).toBe(404);
    expect((await request(app).delete(`/users/${otherId}`).set(auth(owner))).status).toBe(404);
  });

  it("email já usado responde 409", async () => {
    const id = await idOf("user@cafearoma.com");
    expect((await request(app).patch(`/users/${id}`).set(auth(admin)).send({ email: "admin@technova.com" })).status).toBe(409);
  });
});
