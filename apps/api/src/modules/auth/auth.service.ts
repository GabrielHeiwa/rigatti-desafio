import bcrypt from "bcryptjs";
import { conflict, unauthorized } from "../../shared/errors.js";
import { CompanyModel } from "../companies/company.model.js";
import { UserModel, toPublicUser, type UserDoc } from "../users/user.model.js";
import type { LoginInput, RegisterInput } from "./auth.schemas.js";
import { BCRYPT_ROUNDS } from "../../shared/constants.js";
import { defineAbilityFor } from "../../shared/abilities.js";
import type { Role } from "../../shared/context.js";
import { recordAudit } from "../audit/audit.service.js";
import { uniqueSlug } from "../companies/company.service.js";

// Hash "falso" para comparar quando o email não existe: o tempo de resposta fica igual
// e não dá para descobrir quais emails estão cadastrados medindo a latência.
const DUMMY_HASH = bcrypt.hashSync("dummy-password-for-timing", BCRYPT_ROUNDS);

export const hashPassword = (password: string) => bcrypt.hash(password, BCRYPT_ROUNDS);

/**
 * Usuário da sessão + as regras do CASL dele: o front monta a mesma ability e decide
 * o que mostrar (botões, menus). Quem garante a permissão continua sendo a API.
 */
export function sessionUser(user: UserDoc, companyName: string) {
  const role = user.role as Role;
  return { ...toPublicUser(user), companyName, permissions: defineAbilityFor({ role, userId: user._id.toString() }).rules };
}

export const actorOf = (user: UserDoc) => ({ userId: user._id.toString(), name: user.name, email: user.email, role: user.role as Role });

export const authService = {
  /**
   * Cria a empresa com quem se registrou como proprietário (owner).
   * Devolve quem entrou; a rota abre a sessão (JWT + cookie do refresh token).
   */
  async register(input: RegisterInput, ip?: string): Promise<{ user: UserDoc; companyName: string }> {
    if (await UserModel.exists({ email: input.email })) throw conflict("E-mail já cadastrado");

    // Chamado dentro de transaction() (auth.routes): se criar o usuário falhar (ex.: corrida no
    // e-mail único), a empresa também não fica criada. Sem empresa órfã, sem compensação manual.
    const company = await CompanyModel.create({ name: input.companyName, slug: await uniqueSlug(input.companyName) });
    const user = await UserModel.create({
      companyId: company._id,
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
      role: "owner",
    });
    await recordAudit(company._id.toString(), actorOf(user), { action: "auth.register" }, ip);
    return { user, companyName: company.name };
  },

  async login(input: LoginInput, ip?: string): Promise<{ user: UserDoc; companyName: string }> {
    const user = await UserModel.findOne({ email: input.email }).select("+passwordHash");
    const valid = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
    // Senha errada de um usuário que existe vira log da empresa dele (sinal de tentativa de invasão).
    // Email inexistente não tem empresa para registrar. Fora de transação de propósito: o erro
    // que vem logo depois desfaria o log junto.
    if (user && !valid) await recordAudit(user.companyId.toString(), actorOf(user), { action: "auth.login_failed" }, ip);
    if (!user || !valid) throw unauthorized("E-mail ou senha inválidos");

    const company = await CompanyModel.findById(user.companyId).select("name").lean();
    if (!company) throw unauthorized("E-mail ou senha inválidos");
    // O log de login com sucesso é gravado pela rota, na mesma transação que abre a sessão
    return { user, companyName: company.name };
  },
};
