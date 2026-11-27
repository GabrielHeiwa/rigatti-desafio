import type { RequestHandler } from "express";
import { CompanyModel } from "../modules/companies/company.model.js";
import { UserModel } from "../modules/users/user.model.js";
import { defineAbilityFor } from "../shared/abilities.js";
import type { Role } from "../shared/context.js";
import { unauthorized } from "../shared/errors.js";

/**
 * Middleware de multi-tenancy. Roda logo depois do authenticate em toda rota protegida.
 *
 * - Confere no banco que o usuário do token ainda existe e pertence à empresa do token.
 *   Assim, um usuário removido ou rebaixado perde o acesso na hora, sem esperar o JWT expirar.
 * - A role usada para autorização vem do BANCO, não do token, e vira a ability do CASL.
 * - Monta req.ctx, a única fonte de companyId que services, repositories e tools do agente usam.
 *
 * Custo: 2 lookups por _id (indexados). Em produção dá para cachear (Redis, TTL curto).
 */
export const resolveTenant: RequestHandler = async (req, _res, next) => {
  if (!req.auth) throw unauthorized();

  const user = await UserModel.findOne({ _id: req.auth.sub, companyId: req.auth.companyId })
    .select("_id companyId role name email")
    .lean();
  if (!user) throw unauthorized("Usuário não encontrado para esta empresa");

  const company = await CompanyModel.findById(user.companyId).select("name").lean();
  if (!company) throw unauthorized("Empresa não encontrada");

  const role = user.role as Role;
  req.ctx = {
    userId: user._id.toString(),
    companyId: user.companyId.toString(),
    companyName: company.name,
    userName: user.name,
    userEmail: user.email,
    role,
    ability: defineAbilityFor({ role, userId: user._id.toString() }),
  };
  next();
};
