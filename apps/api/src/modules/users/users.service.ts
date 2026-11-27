import { userSubject } from "../../shared/abilities.js";
import { AUDIT_REDACTED } from "../../shared/constants.js";
import type { RequestContext, Role } from "../../shared/context.js";
import { conflict, forbidden, notFound } from "../../shared/errors.js";
import type { AuditChanges } from "../audit/audit.service.js";
import { hashPassword } from "../auth/auth.service.js";
import { revokeUserSessions } from "../auth/session.service.js";
import { ConversationModel } from "../chat/conversation.model.js";
import { toPublicUser, UserModel, type UserDoc } from "./user.model.js";
import type { CreateUserInput, UpdateUserInput } from "./users.schemas.js";
import { CompanyModel } from "../companies/company.model.js";

export type PublicUser = ReturnType<typeof toPublicUser>;

const LAST_OWNER_MESSAGE = "A empresa precisa de ao menos um proprietário";

/**
 * Gestão de equipe. Duas fontes de regra, cada uma no seu lugar:
 * - Quem pode mexer em quem: ability do CASL (shared/abilities.ts), checada contra o usuário-alvo
 *   ANTES (pode tocar nele?) e DEPOIS (pode deixá-lo com esse papel?).
 * - "Sempre ao menos um proprietário": depende de contar registros, então fica aqui.
 *
 * Usuário de outra empresa responde 404 (como produto): a busca já filtra por companyId.
 */
export function usersService(ctx: RequestContext) {
  const { companyId, ability } = ctx;
  const subjectOf = (user: UserDoc, role: Role = user.role as Role) => userSubject({ id: user._id.toString(), role });

  async function findInCompany(id: string): Promise<UserDoc> {
    const user = await UserModel.findOne({ _id: id, companyId });
    if (!user) throw notFound("Usuário não encontrado");
    return user;
  }

  /**
   * Roda dentro da transação da rota. Contar e alterar na mesma transação não basta: dois proprietários
   * rebaixando um ao outro ao mesmo tempo contariam "2" cada um e alterariam documentos DIFERENTES,
   * sem conflito (write skew). Por isso toda mudança de proprietário também grava o mesmo campo na
   * empresa: as duas transações batem nele, o Mongo acusa conflito e o driver repete a segunda,
   * que agora conta "1" e responde 409.
   */
  async function assertNotLastOwner(user: UserDoc) {
    if (user.role !== "owner") return;
    await CompanyModel.updateOne({ _id: companyId }, { $inc: { ownersVersion: 1 } });
    const owners = await UserModel.countDocuments({ companyId, role: "owner" });
    if (owners <= 1) throw conflict(LAST_OWNER_MESSAGE);
  }

  async function assertEmailFree(email: string, exceptId?: string) {
    const taken = await UserModel.exists({ email, ...(exceptId && { _id: { $ne: exceptId } }) });
    if (taken) throw conflict("E-mail já cadastrado");
  }

  return {
    async list(): Promise<PublicUser[]> {
      const users = await UserModel.find({ companyId }).sort({ createdAt: 1 });
      return users.map(toPublicUser);
    },

    async create(input: CreateUserInput): Promise<PublicUser> {
      if (ability.cannot("create", userSubject({ id: "", role: input.role }))) {
        throw forbidden("Só o proprietário pode criar outro proprietário");
      }
      await assertEmailFree(input.email);
      const user = await UserModel.create({
        companyId,
        name: input.name,
        email: input.email,
        role: input.role,
        passwordHash: await hashPassword(input.password),
      });
      return toPublicUser(user);
    },

    /** Devolve o usuário atualizado e o "antes/depois" para o log de auditoria (senha mascarada). */
    async update(id: string, input: UpdateUserInput): Promise<{ user: PublicUser; changes: AuditChanges | null }> {
      const user = await findInCompany(id);
      if (ability.cannot("update", subjectOf(user))) throw forbidden("Só o proprietário pode alterar um proprietário");

      const changes: AuditChanges = {};
      if (input.role && input.role !== user.role) {
        if (ability.cannot("changeRole", subjectOf(user))) throw forbidden("Você não pode alterar o próprio papel");
        if (ability.cannot("update", subjectOf(user, input.role))) throw forbidden("Só o proprietário pode tornar alguém proprietário");
        await assertNotLastOwner(user);
        changes.role = { from: user.role, to: input.role };
        user.role = input.role;
      }
      if (input.email && input.email !== user.email) {
        await assertEmailFree(input.email, id);
        changes.email = { from: user.email, to: input.email };
        user.email = input.email;
      }
      if (input.name && input.name !== user.name) {
        changes.name = { from: user.name, to: input.name };
        user.name = input.name;
      }
      if (input.password) {
        changes.password = { from: AUDIT_REDACTED, to: AUDIT_REDACTED };
        user.passwordHash = await hashPassword(input.password);
      }

      await user.save();
      // Senha trocada: quem estava logado com a senha antiga (em qualquer aparelho) precisa entrar de novo
      if (input.password) await revokeUserSessions(id);
      return { user: toPublicUser(user), changes: Object.keys(changes).length ? changes : null };
    },

    async remove(id: string): Promise<PublicUser> {
      const user = await findInCompany(id);
      if (ability.cannot("delete", subjectOf(user))) {
        throw forbidden(id === ctx.userId ? "Você não pode remover a si mesmo" : "Só o proprietário pode remover um proprietário");
      }
      await assertNotLastOwner(user);
      // Em sequência (não Promise.all): roda dentro de uma transação, que não aceita operações em paralelo
      await UserModel.deleteOne({ _id: user._id, companyId });
      await ConversationModel.deleteMany({ companyId, userId: user._id });
      await revokeUserSessions(id);
      return toPublicUser(user);
    },
  };
}
