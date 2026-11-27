import { Router } from "express";
import { z } from "zod";
import { env } from "../../config/env.js";
import {
  CHAT_MESSAGE_MAX_LENGTH,
  COMPANY_SLUG_MAX_LENGTH,
  COMPANY_SLUG_PATTERN,
  PUBLIC_CHAT_HISTORY_MAX_MESSAGES,
  PUBLIC_CHAT_HISTORY_MESSAGE_MAX_LENGTH,
  PUBLIC_LOOKUP_RATE_LIMIT_PER_MINUTE,
} from "../../shared/constants.js";
import { notFound } from "../../shared/errors.js";
import { createRateLimiter, minutesLabel } from "../../shared/rateLimit.js";
import { parse } from "../../shared/validation.js";
import { chatService } from "../chat/chat.service.js";
import type { LlmClient } from "../chat/llm/index.js";
import { replyWithAgent } from "../chat/respond.js";
import { findPublicCompany } from "../companies/company.service.js";

const slugSchema = z.string().max(COMPANY_SLUG_MAX_LENGTH).regex(COMPANY_SLUG_PATTERN);

const publicChatSchema = z.object({
  message: z.string().trim().min(1, "Mensagem vazia").max(CHAT_MESSAGE_MAX_LENGTH, `A mensagem pode ter no máximo ${CHAT_MESSAGE_MAX_LENGTH} caracteres`),
  /** Contexto da conversa, guardado só no navegador do visitante. Só texto; o servidor não grava nada. */
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(PUBLIC_CHAT_HISTORY_MESSAGE_MAX_LENGTH) }))
    .max(PUBLIC_CHAT_HISTORY_MAX_MESSAGES)
    .default([]),
});

/** Slug inválido e empresa inexistente/desligada respondem igual (404), sem revelar qual dos dois. */
function companyFrom(slug: unknown) {
  const parsed = slugSchema.safeParse(slug);
  if (!parsed.success) throw notFound("Chat não encontrado");
  return findPublicCompany(parsed.data);
}

/**
 * Chat público de cada empresa: /c/<slug> no front, sem login.
 *
 * Segurança (além de helmet, CORS e limite de body, que valem para a API inteira):
 *  - a empresa vem só do slug da URL; as tools do agente continuam presas a ela;
 *  - rate limit por IP (cada visitante) E por empresa (teto de custo do LLM somando todos);
 *  - mensagem e histórico com tamanho máximo; nada do visitante é gravado;
 *  - o proprietário desliga o link pelo painel, e ele passa a responder 404.
 */
export function publicRoutes(llm: LlmClient | null): Router {
  const router = Router();
  const service = chatService(llm);

  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  const lookupLimiter = createRateLimiter({ max: PUBLIC_LOOKUP_RATE_LIMIT_PER_MINUTE, windowMin: 1, message: "Muitas requisições. Aguarde 1 minuto." });
  const visitorLimiter = createRateLimiter({
    max: env.PUBLIC_CHAT_RATE_LIMIT_MAX,
    windowMin: env.PUBLIC_CHAT_RATE_LIMIT_WINDOW_MIN,
    message: `Muitas mensagens. Aguarde ${minutesLabel(env.PUBLIC_CHAT_RATE_LIMIT_WINDOW_MIN)} e tente de novo.`,
  });
  const companyLimiter = createRateLimiter({
    max: env.PUBLIC_CHAT_COMPANY_LIMIT_MAX,
    windowMin: env.PUBLIC_CHAT_COMPANY_LIMIT_WINDOW_MIN,
    keyGenerator: (req) => `company:${String(req.params.slug)}`,
    message: "O assistente desta loja está muito procurado agora. Tente de novo em alguns minutos.",
  });

  router.get("/companies/:slug", lookupLimiter, async (req, res) => {
    const company = await companyFrom(req.params.slug);
    res.json({ data: { name: company.name, slug: company.slug } });
  });

  router.post("/companies/:slug/chat", visitorLimiter, companyLimiter, async (req, res) => {
    const company = await companyFrom(req.params.slug);
    const { message, history } = parse(publicChatSchema, req.body);
    service.ensureAvailable(); // 503 antes de abrir o stream
    await replyWithAgent(req, res, (events) => service.sendPublic(company, message, history, events));
  });

  return router;
}
