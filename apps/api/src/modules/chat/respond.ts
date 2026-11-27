import type { Request, Response } from "express";
import { AppError } from "../../shared/errors.js";
import { logger } from "../../shared/logger.js";
import type { AgentEvents, AgentResult } from "./agent.js";

/**
 * Responde uma pergunta ao agente em JSON ou em streaming (SSE), conforme o cliente pediu.
 * Usado pelo chat da equipe e pelo chat público: a regra do formato fica num lugar só.
 *
 *  - Padrão: JSON { reply, products, toolCalls } quando o agente termina.
 *  - "Accept: text/event-stream" (ou ?stream=true): eventos tool_call · text · done · error.
 */
export async function replyWithAgent(req: Request, res: Response, run: (events?: AgentEvents) => Promise<AgentResult>): Promise<void> {
  const wantsStream = req.query.stream === "true" || req.headers.accept?.includes("text/event-stream");
  if (!wantsStream) {
    const result = await run();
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
    const result = await run({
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
}

function sendEvent(res: Response, event: string, data: unknown): void {
  if (res.writableEnded || res.destroyed) return; // cliente fechou a aba
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}
