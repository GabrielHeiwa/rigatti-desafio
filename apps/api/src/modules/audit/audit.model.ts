import { Schema, model, type InferSchemaType } from "mongoose";
import { tenantGuardPlugin } from "../../db/tenantGuard.js";
import { AUDIT_RETENTION_DAYS, SECONDS_PER_DAY } from "../../shared/constants.js";
import { ROLES } from "../../shared/context.js";

/** Tudo que é registrado. O front traduz cada uma para português (lib/audit.ts). */
export const AUDIT_ACTIONS = [
  "auth.register",
  "auth.login",
  "auth.login_failed",
  "auth.logout",
  "auth.session_reuse",
  "product.create",
  "product.update",
  "product.delete",
  "product.image_upload",
  "product.document_add",
  "product.document_visibility",
  "product.document_remove",
  "user.create",
  "user.update",
  "user.delete",
  "chat.message",
  "chat.clear",
  "company.public_chat",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/**
 * Log de auditoria: quem fez o quê, em quê, quando e de onde. Um documento por ação.
 *
 * - Escopo por empresa (companyId + tenantGuard), como produtos e conversas.
 * - Quem agiu e o alvo são guardados como "foto" (nome, email, papel, rótulo): o log continua
 *   legível mesmo depois que o usuário ou o produto for renomeado ou removido.
 * - Só inserção: nenhuma rota altera ou apaga log. A limpeza é pelo índice TTL.
 */
const auditLogSchema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
    actor: {
      userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
      name: { type: String, required: true },
      email: { type: String, required: true },
      role: { type: String, enum: ROLES, required: true },
    },
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    target: {
      type: new Schema({ type: { type: String, enum: ["product", "user"], required: true }, id: String, label: String }, { _id: false }),
      default: null,
    },
    /** Campos alterados: { campo: { from, to } } */
    changes: { type: Schema.Types.Mixed, default: null },
    /** Contexto extra da ação (ex.: trecho da pergunta no chat) */
    metadata: { type: Schema.Types.Mixed, default: null },
    ip: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditLogSchema.index({ companyId: 1, createdAt: -1 });
auditLogSchema.index({ companyId: 1, action: 1, createdAt: -1 });
auditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: AUDIT_RETENTION_DAYS * SECONDS_PER_DAY });
auditLogSchema.plugin(tenantGuardPlugin);

export type AuditLog = InferSchemaType<typeof auditLogSchema>;
export const AuditLogModel = model("AuditLog", auditLogSchema);
