import { Types } from "mongoose";
import type { RequestContext } from "../../shared/context.js";
import { serviceUnavailable } from "../../shared/errors.js";
import { ProductRepository } from "../products/product.repository.js";
import { toProductDTO } from "../products/product.service.js";
import { runAgent, type AgentEvents } from "./agent.js";
import { ConversationModel } from "./conversation.model.js";
import { requiredKeyName, type AgentMessage, type LlmClient } from "./llm/index.js";
import { env } from "../../config/env.js";

/** Quantos turnos anteriores vão de contexto para o modelo (controle de custo/latência). */
const HISTORY_WINDOW = 20;
/** Quantas mensagens ficam guardadas por conversa. */
const STORED_LIMIT = 200;

export function chatService(llm: LlmClient | null) {
  const scope = (ctx: RequestContext) => ({
    companyId: new Types.ObjectId(ctx.companyId),
    userId: new Types.ObjectId(ctx.userId),
  });

  return {
    ensureAvailable() {
      if (!llm) throw serviceUnavailable(`Agente de IA não configurado: defina ${requiredKeyName(env)} no .env`);
    },

    async history(ctx: RequestContext) {
      const conversation = await ConversationModel.findOne(scope(ctx)).lean();
      const messages = conversation?.messages ?? [];
      const ids = [...new Set(messages.flatMap((m) => m.productIds ?? []))];
      const products = ids.length ? await new ProductRepository(ctx.companyId).findByIds(ids) : [];
      const byId = new Map(products.map((p) => [p._id.toString(), toProductDTO(p)]));

      return messages.map((m) => ({
        role: m.role,
        content: m.content,
        createdAt: m.createdAt,
        // Produto apagado depois da conversa simplesmente some do card
        products: (m.productIds ?? []).flatMap((id) => byId.get(id) ?? []),
      }));
    },

    async clear(ctx: RequestContext) {
      await ConversationModel.deleteOne(scope(ctx));
    },

    async send(ctx: RequestContext, message: string, events?: AgentEvents) {
      this.ensureAvailable();

      const conversation = await ConversationModel.findOne(scope(ctx)).lean();
      const history: AgentMessage[] = (conversation?.messages ?? [])
        .slice(-HISTORY_WINDOW)
        .map((m): AgentMessage => ({ role: m.role, content: m.content }));
      // As APIs exigem que a conversa comece com "user"
      while (history[0]?.role === "assistant") history.shift();

      const result = await runAgent({
        llm: llm!,
        ctx: { companyId: ctx.companyId, companyName: ctx.companyName },
        history,
        message,
        events,
      });

      const now = new Date();
      await ConversationModel.updateOne(
        scope(ctx),
        {
          $push: {
            messages: {
              $each: [
                { role: "user", content: message, createdAt: now },
                {
                  role: "assistant",
                  content: result.reply || "(sem resposta)",
                  productIds: result.products.map((p) => p.id),
                  createdAt: new Date(),
                },
              ],
              $slice: -STORED_LIMIT,
            },
          },
        },
        { upsert: true },
      );

      return result;
    },
  };
}
