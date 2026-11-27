import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";

/**
 * Refresh token de uma sessão. Guarda só o HASH (sha256) do token: quem lê o banco não consegue usar.
 *
 * - `familyId` liga as renovações de um mesmo login. Se um token já trocado for reapresentado
 *   (sinal de roubo), a família inteira é revogada e a pessoa precisa entrar de novo.
 * - Sem tenantGuard: o token chega sem empresa (o cookie é a credencial). Toda busca é pelo hash,
 *   e a empresa vem do próprio registro.
 * - Expira sozinho pelo índice TTL em `expiresAt`.
 */
const refreshTokenSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
    tokenHash: { type: String, required: true, unique: true },
    familyId: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    /** Já foi trocado por um novo (rotação). Reapresentado depois da janela de concorrência = roubo */
    rotatedAt: { type: Date, default: null },
    /** Encerrado (logout, troca de senha, remoção, roubo detectado): não vale mais em hipótese nenhuma */
    revokedAt: { type: Date, default: null },
    ip: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type RefreshToken = InferSchemaType<typeof refreshTokenSchema>;
export type RefreshTokenDoc = HydratedDocument<RefreshToken>;
export const RefreshTokenModel = model("RefreshToken", refreshTokenSchema);
