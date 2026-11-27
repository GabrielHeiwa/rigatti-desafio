import { Schema, model, type InferSchemaType } from "mongoose";
import { tenantGuardPlugin } from "../../db/tenantGuard.js";

/**
 * Histórico do chat: uma conversa ativa por usuário.
 * Guarda só os turnos de texto (pergunta e resposta final). Os passos intermediários
 * de tools não são reenviados ao modelo em perguntas futuras: economiza tokens e
 * os dados são consultados de novo, sempre atualizados.
 */
const messageSchema = new Schema(
  {
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true },
    productIds: { type: [String], default: undefined },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: false },
);

const conversationSchema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    messages: { type: [messageSchema], default: [] },
  },
  { timestamps: true },
);

conversationSchema.index({ companyId: 1, userId: 1 }, { unique: true });
conversationSchema.plugin(tenantGuardPlugin);

export type Conversation = InferSchemaType<typeof conversationSchema>;
export const ConversationModel = model("Conversation", conversationSchema);
