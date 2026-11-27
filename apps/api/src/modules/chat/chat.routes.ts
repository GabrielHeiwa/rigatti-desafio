import { Router } from "express";
import { z } from "zod";
import { env } from "../../config/env.js";
import { authorize } from "../../middlewares/authorize.js";
import { getCtx } from "../../shared/context.js";
import { createRateLimiter, minutesLabel } from "../../shared/rateLimit.js";
import { parse } from "../../shared/validation.js";
import { chatService } from "./chat.service.js";
import { replyWithAgent } from "./respond.js";
import type { LlmClient } from "./llm/index.js";
import { AUDIT_CHAT_PREVIEW_LENGTH, CHAT_MESSAGE_MAX_LENGTH } from "../../shared/constants.js";
import { audit } from "../audit/audit.service.js";
import { transaction } from "../../db/transaction.js";

const chatSchema = z.object({ message: z.string().trim().min(1, "Mensagem vazia").max(CHAT_MESSAGE_MAX_LENGTH) });

/**
 * POST /chat
 *  - Padrão: responde JSON { reply, products, toolCalls } quando o agente termina.
 *  - Com header "Accept: text/event-stream" (ou ?stream=true): streaming via SSE com eventos
 *      tool_call -> o agente está consultando o catálogo (a UI mostra "buscando...")
 *      text      -> pedaço da resposta (delta)
 *      done      -> resultado final (mesmo formato do JSON)
 *      error     -> falha no meio do stream
 */
export function chatRoutes(llm: LlmClient | null): Router {
  const router = Router();
  const service = chatService(llm);
  router.use(authorize("use", "Chat"));

  // Cada pergunta custa dinheiro (tokens). Limite por USUÁRIO, não por IP.
  const chatLimiter = createRateLimiter({
    max: env.CHAT_RATE_LIMIT_MAX,
    windowMin: env.CHAT_RATE_LIMIT_WINDOW_MIN,
    keyGenerator: (req) => getCtx(req).userId,
    message: `Muitas mensagens. Aguarde ${minutesLabel(env.CHAT_RATE_LIMIT_WINDOW_MIN)}.`,
  });

  router.get("/history", async (req, res) => {
    res.json({ data: await service.history(getCtx(req)) });
  });

  router.delete("/history", async (req, res) => {
    await transaction(async () => {
      await service.clear(getCtx(req));
      await audit(req, { action: "chat.clear" });
    });
    res.status(204).end();
  });

  router.post("/", chatLimiter, async (req, res) => {
    const ctx = getCtx(req);
    const { message } = parse(chatSchema, req.body);
    service.ensureAvailable(); // 503 antes de abrir o stream
    // Guarda só o começo da pergunta (a resposta do modelo não vai para o log). Fora de transação:
    // a chamada ao LLM é longa e não pode ser repetida; o log é gravado antes, e se falhar a pergunta não sai
    await audit(req, { action: "chat.message", metadata: { preview: message.slice(0, AUDIT_CHAT_PREVIEW_LENGTH), length: message.length } });

    await replyWithAgent(req, res, (events) => service.send(ctx, message, events));
  });

  return router;
}
