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
import { productRoutes } from "./modules/products/product.routes.js";
import { usersRoutes } from "./modules/users/users.routes.js";
import { auditRoutes } from "./modules/audit/audit.routes.js";
import { companyRoutes } from "./modules/companies/company.routes.js";
import { publicRoutes } from "./modules/public/public.routes.js";
import { logger } from "./shared/logger.js";
import { type FileStorage, LocalDiskStorage } from "./shared/storage/index.js";

export interface AppDeps {
  /** null = sem chave de API; o chat responde 503 e o resto funciona. */
  llm: LlmClient | null;
  /** Onde os uploads são gravados. */
  storage: FileStorage;
  /** Documentos dos produtos (briefing, estoque...): privado, nunca servido direto em /uploads */
  documentStorage: FileStorage;
}

/**
 * Monta o app sem abrir porta nem conectar no banco. Dependências entram por parâmetro
 * (o LLM e o storage), então os testes sobem o app com um LLM falso e storage em memória.
 */
export function createApp({ llm, storage, documentStorage }: AppDeps) {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } })); // imagens servidas para o front
  // credentials: o navegador manda o cookie do refresh token para /auth/refresh e /auth/logout
  app.use(cors({ origin: env.CORS_ORIGIN.split(",").map((o) => o.trim()), credentials: true }));
  app.use(express.json({ limit: env.JSON_BODY_LIMIT }));
  if (env.NODE_ENV !== "test") app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === "/health" } }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", db: mongoose.connection.readyState === 1 ? "up" : "down", llm: llm ? "configured" : "missing" });
  });
  // Arquivos em disco precisam ser servidos pela própria API. Um object storage (S3) serviria direto.
  if (storage instanceof LocalDiskStorage) {
    app.use("/uploads", express.static(storage.rootDir, { maxAge: "7d", fallthrough: false }));
  }

  // Rotas públicas
  app.use("/auth", authRoutes());
  app.use("/public", publicRoutes(llm)); // chat público de cada empresa (/c/<slug> no front)

  // Rotas protegidas: autentica (JWT) -> resolve o tenant (req.ctx) -> rota
  const protectedRoutes = Router();
  protectedRoutes.use(authenticate, resolveTenant);
  protectedRoutes.use("/products", productRoutes(storage, documentStorage, llm));
  protectedRoutes.use("/users", usersRoutes());
  protectedRoutes.use("/audit-logs", auditRoutes());
  protectedRoutes.use("/company", companyRoutes());
  protectedRoutes.use("/chat", chatRoutes(llm));
  app.use(protectedRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
