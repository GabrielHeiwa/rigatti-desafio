import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { env } from "../../config/env.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { resolveTenant } from "../../middlewares/resolveTenant.js";
import { getCtx } from "../../shared/context.js";
import { parse } from "../../shared/validation.js";
import { UserModel, toPublicUser } from "../users/user.model.js";
import { loginSchema, registerSchema } from "./auth.schemas.js";
import { authService } from "./auth.service.js";

// Freia brute force de senha: 20 tentativas por IP a cada 15 min.
const authLimiter = rateLimit({
  windowMs: 15 * 60_000, limit: 20, standardHeaders: "draft-8", legacyHeaders: false,
  skip: () => env.NODE_ENV === "test",
});

export function authRoutes(): Router {
  const router = Router();

  router.post("/register", authLimiter, async (req, res) => {
    const session = await authService.register(parse(registerSchema, req.body));
    res.status(201).json(session);
  });

  router.post("/login", authLimiter, async (req, res) => {
    res.json(await authService.login(parse(loginSchema, req.body)));
  });

  /** Quem sou eu: usado pelo front para restaurar a sessão ao recarregar a página. */
  router.get("/me", authenticate, resolveTenant, async (req, res) => {
    const ctx = getCtx(req);
    const user = await UserModel.findOne({ _id: ctx.userId, companyId: ctx.companyId });
    res.json({ user: { ...toPublicUser(user!), companyName: ctx.companyName } });
  });

  return router;
}
