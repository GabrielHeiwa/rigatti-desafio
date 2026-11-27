import { Router, type Response } from "express";
import { env } from "../../config/env.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { resolveTenant } from "../../middlewares/resolveTenant.js";
import { getCtx } from "../../shared/context.js";
import { createRateLimiter, minutesLabel } from "../../shared/rateLimit.js";
import { parse } from "../../shared/validation.js";
import { UserModel } from "../users/user.model.js";
import { loginSchema, registerSchema } from "./auth.schemas.js";
import { actorOf, authService, sessionUser } from "./auth.service.js";
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from "./auth.cookies.js";
import { createSession, endSession, refreshSession, type Session } from "./session.service.js";
import { recordAudit } from "../audit/audit.service.js";
import { transaction } from "../../db/transaction.js";

// Freia brute force de senha: AUTH_RATE_LIMIT_MAX tentativas ERRADAS por IP a cada AUTH_RATE_LIMIT_WINDOW_MIN.
// Login certo não conta: quem troca de conta (ex.: as contas de demonstração) não fica bloqueado.
const loginLimiter = createRateLimiter({
  max: env.AUTH_RATE_LIMIT_MAX,
  windowMin: env.AUTH_RATE_LIMIT_WINDOW_MIN,
  skipSuccessfulRequests: true,
  message: `Muitas tentativas com senha errada. Tente de novo em ${minutesLabel(env.AUTH_RATE_LIMIT_WINDOW_MIN)}.`,
});
// Registro cria empresa: conta toda requisição, para ninguém criar empresas em massa
const registerLimiter = createRateLimiter({
  max: env.AUTH_RATE_LIMIT_MAX,
  windowMin: env.AUTH_RATE_LIMIT_WINDOW_MIN,
  message: `Muitos cadastros a partir desta rede. Tente de novo em ${minutesLabel(env.AUTH_RATE_LIMIT_WINDOW_MIN)}.`,
});

// Renovação: o token é aleatório (256 bits), mas limita tentativas inválidas mesmo assim
const refreshLimiter = createRateLimiter({
  max: env.AUTH_RATE_LIMIT_MAX,
  windowMin: env.AUTH_RATE_LIMIT_WINDOW_MIN,
  skipSuccessfulRequests: true,
  message: `Muitas tentativas de renovar a sessão. Tente de novo em ${minutesLabel(env.AUTH_RATE_LIMIT_WINDOW_MIN)}.`,
});

/** Abre a sessão: refresh token no cookie httpOnly; access token e usuário no corpo. */
function respondWithSession(res: Response, session: Session, status = 200) {
  setRefreshCookie(res, session.refresh);
  res.status(status).json({ token: session.token, user: session.user });
}

export function authRoutes(): Router {
  const router = Router();

  router.post("/register", registerLimiter, async (req, res) => {
    const input = parse(registerSchema, req.body);
    // Empresa + proprietário + log + sessão: tudo ou nada
    const session = await transaction(async () => {
      const { user, companyName } = await authService.register(input, req.ip);
      return createSession(user, companyName, req.ip);
    });
    respondWithSession(res, session, 201);
  });

  router.post("/login", loginLimiter, async (req, res) => {
    const { user, companyName } = await authService.login(parse(loginSchema, req.body), req.ip);
    const session = await transaction(async () => {
      await recordAudit(user.companyId.toString(), actorOf(user), { action: "auth.login" }, req.ip);
      return createSession(user, companyName, req.ip);
    });
    respondWithSession(res, session);
  });

  /** Troca o refresh token do cookie por um novo + access token novo. O front chama ao abrir e quando o JWT expira. */
  router.post("/refresh", async (req, res, next) => {
    // Sem cookie = não há sessão para restaurar (ex.: abriu a tela de login). Não é erro: 204,
    // sem 401 no console e sem gastar o limite de tentativas, que fica para cookies inválidos.
    if (!readRefreshCookie(req)) return void res.status(204).end();
    next();
  }, refreshLimiter, async (req, res) => {
    try {
      respondWithSession(res, await refreshSession(readRefreshCookie(req), req.ip));
    } catch (err) {
      clearRefreshCookie(res); // cookie inválido não fica tentando de novo
      throw err;
    }
  });

  /** Encerra a sessão no servidor (não só no navegador) e apaga o cookie. */
  router.post("/logout", async (req, res) => {
    await transaction(async () => {
      const user = await endSession(readRefreshCookie(req));
      if (user) await recordAudit(user.companyId.toString(), actorOf(user), { action: "auth.logout" }, req.ip);
    });
    clearRefreshCookie(res);
    res.status(204).end();
  });

  /** Quem sou eu: usado pelo front para restaurar a sessão ao recarregar a página. */
  router.get("/me", authenticate, resolveTenant, async (req, res) => {
    const ctx = getCtx(req);
    const user = await UserModel.findOne({ _id: ctx.userId, companyId: ctx.companyId });
    res.json({ user: sessionUser(user!, ctx.companyName) });
  });

  return router;
}
