import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";
import { ROLES } from "../../shared/context.js";
import { NAME_MAX_LENGTH } from "../../shared/constants.js";

/**
 * Usuários pertencem a exatamente uma empresa.
 *
 * O email é único no sistema inteiro (não por empresa) para o login funcionar só com
 * email + senha, sem pedir "qual empresa". Em produção, com subdomínio por tenant
 * (empresa.app.com), daria para trocar para unicidade por { companyId, email }.
 *
 * Sem tenantGuard aqui: o login precisa buscar por email ANTES de saber o tenant.
 * Todas as outras leituras de usuário filtram por companyId no service.
 */
const userSchema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: NAME_MAX_LENGTH },
    email: { type: String, required: true, trim: true, lowercase: true, unique: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, required: true, default: "user" },
  },
  { timestamps: true },
);

export type User = InferSchemaType<typeof userSchema>;
export type UserDoc = HydratedDocument<User>;
export const UserModel = model("User", userSchema);

/** Forma pública do usuário (nunca devolve hash de senha). */
export function toPublicUser(user: UserDoc) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    companyId: user.companyId.toString(),
  };
}
