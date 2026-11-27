import { Router, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { env } from "../../config/env.js";
import { getCtx } from "../../shared/context.js";
import { AppError } from "../../shared/errors.js";
import { logger } from "../../shared/logger.js";
import { parse } from "../../shared/validation.js";
import { chatService } from "./chat.service.js";
import type { LlmClient } from "./llm/index.js";

const chatSchema = z.object({ message: z.string().trim().min(1, "Mensagem vazia").max(2000) });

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

  // Cada pergunta custa dinheiro (tokens). Limite por USUÁRIO, não por IP.
  const chatLimiter = rateLimit({
    windowMs: 60_000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => getCtx(req).userId,
    skip: () => env.NODE_ENV === "test",
    message: { error: { code: "RATE_LIMITED", message: "Muitas mensagens. Aguarde um minuto." } },
  });

  router.get("/history", async (req, res) => {
    res.json({ data: await service.history(getCtx(req)) });
  });

  router.delete("/history", async (req, res) => {
    await service.clear(getCtx(req));
    res.status(204).end();
  });

  router.post("/", chatLimiter, async (req, res) => {
    const ctx = getCtx(req);
    const { message } = parse(chatSchema, req.body);
    service.ensureAvailable(); // 503 antes de abrir o stream

    const wantsStream = req.query.stream === "true" || req.headers.accept?.includes("text/event-stream");
    if (!wantsStream) {
      const result = await service.send(ctx, message);
      res.json({ data: { reply: result.reply, products: result.products, toolCalls: result.toolCalls } });
      return;
    }

    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no", // desliga buffer em proxy nginx
    });
    res.flushHeaders();

    try {
      const result = await service.send(ctx, message, {
        onText: (delta) => sendEvent(res, "text", { delta }),
        onToolCall: (call) => sendEvent(res, "tool_call", call),
      });
      sendEvent(res, "done", { reply: result.reply, products: result.products, toolCalls: result.toolCalls });
    } catch (err) {
      logger.error({ err }, "Falha no chat (stream)");
      const message = err instanceof AppError ? err.message : "Não foi possível responder agora. Tente novamente.";
      sendEvent(res, "error", { message });
    } finally {
      res.end();
    }
  });

  return router;
}

function sendEvent(res: Response, event: string, data: unknown): void {
  if (res.writableEnded || res.destroyed) return; // cliente fechou a aba
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}
