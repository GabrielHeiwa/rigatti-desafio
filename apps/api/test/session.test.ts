import request from "supertest";
import { describe, expect, it } from "vitest";
import { AuditLogModel } from "../src/modules/audit/audit.model.js";
import { RefreshTokenModel } from "../src/modules/auth/refreshToken.model.js";
import { UserModel } from "../src/modules/users/user.model.js";
import { env } from "../src/config/env.js";
import { appWithoutLlm, auth, login, useTestDatabase } from "./helpers.js";

const COOKIE = "balcao_refresh";

/** Extrai o refresh token do Set-Cookie (o corpo da resposta nunca o traz). */
function refreshCookieOf(res: request.Response): string {
  const header = ([] as string[]).concat(res.headers["set-cookie"] ?? []).find((c) => c.startsWith(`${COOKIE}=`));
  if (!header) throw new Error("sem cookie de refresh");
  return header.split(";")[0]!.slice(COOKIE.length + 1);
}
const withCookie = (value: string) => ({ Cookie: `${COOKIE}=${value}` });

describe("sessão: access token curto + refresh token com rotação", () => {
  useTestDatabase();
  const app = appWithoutLlm();
  const loginRes = () => request(app).post("/auth/login").send({ email: "admin@cafearoma.com", password: env.SEED_PASSWORD });

  it("login devolve o JWT no corpo e o refresh token só num cookie httpOnly, Strict, restrito a /auth", async () => {
    const res = await loginRes();
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toContain(refreshCookieOf(res));
    const cookie = ([] as string[]).concat(res.headers["set-cookie"] ?? []).find((c) => c.startsWith(COOKIE))!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/auth/);
    // no banco fica só o hash
    expect(await RefreshTokenModel.exists({ tokenHash: refreshCookieOf(res) })).toBeNull();
  });

  it("renovar troca o refresh token (rotação) e devolve um JWT que funciona", async () => {
    const first = refreshCookieOf(await loginRes());
    const res = await request(app).post("/auth/refresh").set(withCookie(first));
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe("admin@cafearoma.com");
    const second = refreshCookieOf(res);
    expect(second).not.toBe(first);
    expect((await request(app).get("/products").set(auth(res.body.token))).status).toBe(200);
  });

  it("reapresentar um token já trocado (fora da janela) derruba a família inteira e vira log", async () => {
    const first = refreshCookieOf(await loginRes());
    const second = refreshCookieOf(await request(app).post("/auth/refresh").set(withCookie(first)));
    // simula o reuso depois da janela de concorrência entre abas
    await RefreshTokenModel.updateOne({ rotatedAt: { $ne: null } }, { rotatedAt: new Date(Date.now() - 60_000) });

    expect((await request(app).post("/auth/refresh").set(withCookie(first))).status).toBe(401);
    expect((await request(app).post("/auth/refresh").set(withCookie(second))).status).toBe(401); // a legítima também caiu
    expect(await AuditLogModel.countDocuments({ action: "auth.session_reuse" }).setOptions({ skipTenantGuard: true })).toBe(1);
  });

  it("duas abas renovando ao mesmo tempo não derrubam a sessão (janela de concorrência)", async () => {
    const first = refreshCookieOf(await loginRes());
    const [a, b] = await Promise.all([
      request(app).post("/auth/refresh").set(withCookie(first)),
      request(app).post("/auth/refresh").set(withCookie(first)),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect((await request(app).post("/auth/refresh").set(withCookie(refreshCookieOf(b)))).status).toBe(200);
  });

  it("logout encerra a sessão no servidor, apaga o cookie e vira log", async () => {
    const first = refreshCookieOf(await loginRes());
    const out = await request(app).post("/auth/logout").set(withCookie(first));
    expect(out.status).toBe(204);
    expect(([] as string[]).concat(out.headers["set-cookie"] ?? []).join()).toMatch(new RegExp(`${COOKIE}=;`));
    expect((await request(app).post("/auth/refresh").set(withCookie(first))).status).toBe(401);
    expect(await AuditLogModel.countDocuments({ action: "auth.logout" }).setOptions({ skipTenantGuard: true })).toBe(1);
  });

  it("sem cookie: 204 (não há sessão); cookie inventado ou expirado: 401", async () => {
    expect((await request(app).post("/auth/refresh")).status).toBe(204); // sem cookie: só "não há sessão"
    expect((await request(app).post("/auth/refresh").set(withCookie("inventado"))).status).toBe(401);
    const first = refreshCookieOf(await loginRes());
    await RefreshTokenModel.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
    expect((await request(app).post("/auth/refresh").set(withCookie(first))).status).toBe(401);
  });

  it("trocar a senha ou remover a pessoa derruba as sessões dela em todos os aparelhos", async () => {
    const userSession = refreshCookieOf(await request(app).post("/auth/login").send({ email: "user@cafearoma.com", password: env.SEED_PASSWORD }));
    const owner = await login(app, "owner@cafearoma.com");
    const userId = String((await UserModel.findOne({ email: "user@cafearoma.com" }))!._id);

    await request(app).patch(`/users/${userId}`).set(auth(owner)).send({ password: "outrasenha1" });
    expect((await request(app).post("/auth/refresh").set(withCookie(userSession))).status).toBe(401);

    const again = refreshCookieOf(await request(app).post("/auth/login").send({ email: "user@cafearoma.com", password: "outrasenha1" }));
    await request(app).delete(`/users/${userId}`).set(auth(owner));
    expect((await request(app).post("/auth/refresh").set(withCookie(again))).status).toBe(401);
  });
});
