import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";
import { COMPANY_SLUG_MAX_LENGTH, COMPANY_SLUG_PATTERN, NAME_MAX_LENGTH } from "../../shared/constants.js";

/** A empresa É o tenant. Não leva companyId nem o tenantGuard. */
const companySchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: NAME_MAX_LENGTH },
    /**
     * Identificador do link público do chat (/c/<slug>). Único, gerado do nome no cadastro.
     * Não é segredo: é o "endereço da loja". O que protege o link é o rate limit e o interruptor abaixo.
     */
    slug: { type: String, trim: true, lowercase: true, maxlength: COMPANY_SLUG_MAX_LENGTH, match: COMPANY_SLUG_PATTERN },
    /** O proprietário pode desligar o chat público (ex.: abuso ou custo): o link passa a responder 404 */
    publicChatEnabled: { type: Boolean, default: true },
    /** Incrementado a cada mudança de proprietário: serializa essas mudanças (ver users.service) */
    ownersVersion: { type: Number, default: 0, select: false },
  },
  { timestamps: true },
);

// Único só quando existe: empresas antigas ganham o slug no backfill da subida (companies.service)
companySchema.index({ slug: 1 }, { unique: true, partialFilterExpression: { slug: { $type: "string" } } });

export type Company = InferSchemaType<typeof companySchema>;
export type CompanyDoc = HydratedDocument<Company>;
export const CompanyModel = model("Company", companySchema);
