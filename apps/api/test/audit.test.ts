import request from "supertest";
import { describe, expect, it } from "vitest";
import { AuditLogModel } from "../src/modules/audit/audit.model.js";
import { appWithoutLlm, auth, buildTestApp, login, ScriptedLlm, textTurn, useTestDatabase } from "./helpers.js";

type Log = { action: string; actor: { email: string; role: string }; target: { label: string } | null; changes: Record<string, { from: unknown; to: unknown }> | null; metadata: Record<string, unknown> | null };

/** Logs de auditoria: o backend registra as ações de todos; só o proprietário consulta. */
describe("logs de auditoria", () => {
  useTestDatabase();
  const app = appWithoutLlm();
  const logsOf = async (token: string, query = {}) => (await request(app).get("/audit-logs").query(query).set(auth(token))).body.data as Log[];

  it("registra criação, edição (com antes/depois) e remoção de produto, com quem fez", async () => {
    const admin = await login(app, "admin@cafearoma.com");
    const created = await request(app).post("/products").set(auth(admin)).send({ name: "Produto Auditado", priceCents: 1000, category: "Teste" });
    await request(app).patch(`/products/${created.body.data.id}`).set(auth(admin)).send({ priceCents: 1500 });
    await request(app).delete(`/products/${created.body.data.id}`).set(auth(admin));

    const owner = await login(app, "owner@cafearoma.com");
    const logs = await logsOf(owner);
    const [del, upd, crt] = logs.filter((l) => l.action.startsWith("product."));
    expect(crt).toMatchObject({ action: "product.create", actor: { email: "admin@cafearoma.com", role: "admin" }, target: { label: "Produto Auditado" } });
    expect(upd).toMatchObject({ action: "product.update", changes: { priceCents: { from: 1000, to: 1500 } } });
    expect(Object.keys(upd!.changes!)).toEqual(["priceCents"]); // só o que mudou
    expect(del).toMatchObject({ action: "product.delete", target: { label: "Produto Auditado" } });
  });

  it("registra as ações do próprio proprietário, logins e tentativas de senha errada", async () => {
    await request(app).post("/auth/login").send({ email: "user@cafearoma.com", password: "senha-errada" });
    const owner = await login(app, "owner@cafearoma.com");
    await request(app).post("/products").set(auth(owner)).send({ name: "Do Dono", priceCents: 1, category: "x" });

    const logs = await logsOf(owner);
    expect(logs.find((l) => l.action === "auth.login_failed")).toMatchObject({ actor: { email: "user@cafearoma.com" } });
    expect(logs.find((l) => l.action === "product.create")).toMatchObject({ actor: { email: "owner@cafearoma.com", role: "owner" } });
    expect(logs.some((l) => l.action === "auth.login" && l.actor.email === "owner@cafearoma.com")).toBe(true);
  });

  it("edição de usuário mascara a senha e registra a pergunta do chat só como trecho", async () => {
    const owner = await login(app, "owner@cafearoma.com");
    const team = (await request(app).get("/users").set(auth(owner))).body.data as { id: string; email: string }[];
    const user = team.find((u) => u.email === "user@cafearoma.com")!;
    await request(app).patch(`/users/${user.id}`).set(auth(owner)).send({ password: "outrasenha1" });

    const logs = await logsOf(owner, { action: "user.update" });
    expect(logs).toHaveLength(1);
    expect(JSON.stringify(logs[0])).not.toContain("outrasenha1");
    expect(logs[0]!.changes!.password).toEqual({ from: "••••••", to: "••••••" });

    const chatApp = buildTestApp(new ScriptedLlm([() => textTurn("Temos sim!")]));
    const longQuestion = `Vocês têm café? ${"x".repeat(500)}`;
    await request(chatApp).post("/chat").set(auth(owner)).send({ message: longQuestion });
    const [chatLog] = await logsOf(owner, { action: "chat.message" });
    expect(chatLog!.metadata).toEqual({ preview: longQuestion.slice(0, 200), length: longQuestion.length });
    expect(JSON.stringify(chatLog)).not.toContain("Temos sim!"); // a resposta do modelo não vai para o log
  });

  it("só o proprietário vê os logs (admin e user recebem 403)", async () => {
    const admin = await login(app, "admin@cafearoma.com");
    const user = await login(app, "user@cafearoma.com");
    expect((await request(app).get("/audit-logs").set(auth(admin))).status).toBe(403);
    expect((await request(app).get("/audit-logs").set(auth(user))).status).toBe(403);
  });

  it("cada empresa vê só os próprios logs", async () => {
    const adminB = await login(app, "admin@technova.com");
    await request(app).post("/products").set(auth(adminB)).send({ name: "Produto da TechNova", priceCents: 1, category: "x" });

    const ownerA = await login(app, "owner@cafearoma.com");
    const logs = await logsOf(ownerA);
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.every((l) => !l.actor.email.endsWith("@technova.com"))).toBe(true);
    expect(await AuditLogModel.countDocuments({}).setOptions({ skipTenantGuard: true })).toBeGreaterThan(logs.length);
  });

  it("filtra por ação e pagina", async () => {
    const owner = await login(app, "owner@cafearoma.com");
    for (let i = 0; i < 3; i++) await login(app, "user@cafearoma.com");
    const res = await request(app).get("/audit-logs").query({ action: "auth.login", pageSize: 2 }).set(auth(owner));
    expect(res.body.data).toHaveLength(2);
    expect(res.body.meta).toMatchObject({ total: 4, page: 1, pageSize: 2 }); // 3 do user + 1 do owner
    expect((await request(app).get("/audit-logs").query({ action: "nao.existe" }).set(auth(owner))).status).toBe(400);

    // exclude: esconde os logins bem-sucedidos, mantém o resto (inclusive senha errada)
    await request(app).post("/auth/login").send({ email: "user@cafearoma.com", password: "errada123" });
    const semLogins = (await request(app).get("/audit-logs").query({ exclude: "auth.login" }).set(auth(owner))).body.data as Log[];
    expect(semLogins.some((l) => l.action === "auth.login")).toBe(false);
    expect(semLogins.some((l) => l.action === "auth.login_failed")).toBe(true);
    expect((await request(app).get("/audit-logs").query({ exclude: "auth.login,nao.existe" }).set(auth(owner))).status).toBe(400);
  });
});
