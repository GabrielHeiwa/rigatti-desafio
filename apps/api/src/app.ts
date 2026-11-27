import cors from "cors";
import express, { Router } from "express";
import helmet from "helmet";
import mongoose from "mongoose";
import { pinoHttp } from "pino-http";
import { env } from "./config/env.js";
import { authenticate } from "./middlewares/authenticate.js";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler.js";
import { resolveTenant } from "./middlewares/resolveTenant.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { chatRoutes } from "./modules/chat/chat.routes.js";
import type { LlmClient } from "./modules/chat/llm/index.js";
import { productRoutes, UPLOAD_DIR } from "./modules/products/product.routes.js";
import { usersRoutes } from "./modules/users/users.routes.js";
import { logger } from "./shared/logger.js";

export interface AppDeps {
  /** null = sem chave de API; o chat responde 503 e o resto funciona. */
  llm: LlmClient | null;
}

/**
 * Monta o app sem abrir porta nem conectar no banco. Dependências entram por parâmetro
 * (o LLM, principalmente), então os testes sobem o app com um LLM falso.
 */
export function createApp({ llm }: AppDeps) {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } })); // imagens servidas para o front
  app.use(cors({ origin: env.CORS_ORIGIN.split(",").map((o) => o.trim()) }));
  app.use(express.json({ limit: "100kb" }));
  if (env.NODE_ENV !== "test") app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === "/health" } }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", db: mongoose.connection.readyState === 1 ? "up" : "down", llm: llm ? "configured" : "missing" });
  });
  app.use("/uploads", express.static(UPLOAD_DIR, { maxAge: "7d", fallthrough: false }));

  // Rotas públicas
  app.use("/auth", authRoutes());

  // Rotas protegidas: autentica (JWT) -> resolve o tenant (req.ctx) -> rota
  const protectedRoutes = Router();
  protectedRoutes.use(authenticate, resolveTenant);
  protectedRoutes.use("/products", productRoutes());
  protectedRoutes.use("/users", usersRoutes());
  protectedRoutes.use("/chat", chatRoutes(llm));
  app.use(protectedRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
