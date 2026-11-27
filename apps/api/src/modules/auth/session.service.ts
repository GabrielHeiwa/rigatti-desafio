import { createHash, randomBytes, randomUUID } from "node:crypto";
import { env } from "../../config/env.js";
import { signToken } from "../../middlewares/authenticate.js";
import { MS_PER_DAY, MS_PER_SECOND, REFRESH_REUSE_GRACE_SECONDS, REFRESH_TOKEN_BYTES } from "../../shared/constants.js";
import type { Role } from "../../shared/context.js";
import { unauthorized } from "../../shared/errors.js";
import { transaction } from "../../db/transaction.js";
import { recordAudit } from "../audit/audit.service.js";
import { CompanyModel } from "../companies/company.model.js";
import { UserModel, type UserDoc } from "../users/user.model.js";
import { sessionUser } from "./auth.service.js";
import { RefreshTokenModel } from "./refreshToken.model.js";

const hashToken = (raw: string) => createHash("sha256").update(raw).digest("hex");
const SESSION_EXPIRED = "Sessão expirada. Entre novamente.";

export interface Session {
  /** Access token (JWT curto), devolvido no corpo da resposta e guardado só na memória do front */
  token: string;
  user: ReturnType<typeof sessionUser>;
  /** Refresh token em texto puro: vai SÓ para o cookie httpOnly (nunca no corpo) */
  refresh: { value: string; expiresAt: Date };
}

/**
 * Sessões com access token curto + refresh token com rotação.
 *
 *  - Login: JWT de 15 min + refresh token aleatório em cookie httpOnly (o JavaScript não lê).
 *  - Renovação: cada refresh token vale UMA vez. Usar troca por um novo (rotação).
 *  - Reuso de um token já trocado = provável roubo: revoga a família inteira (todas as renovações
 *    daquele login) e registra nos logs. Exceção: até 30 s depois da troca é concorrência entre abas.
 *  - Logout, troca de senha e remoção do usuário revogam as sessões no servidor (o JWT curto
 *    ainda vale até expirar, mas o resolveTenant já confere usuário e papel no banco a cada requisição).
 */
export async function createSession(user: UserDoc, companyName: string, ip?: string, familyId: string = randomUUID()): Promise<Session> {
  const value = randomBytes(REFRESH_TOKEN_BYTES).toString("base64url");
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * MS_PER_DAY);
  await RefreshTokenModel.create({ userId: user._id, companyId: user.companyId, tokenHash: hashToken(value), familyId, expiresAt, ip: ip ?? null });
  const token = signToken({ sub: user._id.toString(), companyId: user.companyId.toString(), role: user.role as Role });
  return { token, user: sessionUser(user, companyName), refresh: { value, expiresAt } };
}

export async function refreshSession(raw: string | undefined, ip?: string): Promise<Session> {
  if (!raw) throw unauthorized(SESSION_EXPIRED);

  // Tudo numa transação: marcar o token atual como trocado e emitir o novo acontecem juntos
  // (sem isso, uma queda no meio deixaria a pessoa sem token nenhum). Os casos de recusa
  // devolvem `null` em vez de lançar erro, para o que eles gravam (revogação, log) ser confirmado.
  const session = await transaction(async (): Promise<Session | null> => {
    const current = await RefreshTokenModel.findOne({ tokenHash: hashToken(raw) });
    if (!current || current.expiresAt <= new Date()) return null;

    const user = await UserModel.findOne({ _id: current.userId, companyId: current.companyId });
    const company = user && (await CompanyModel.findById(user.companyId).select("name").lean());
    if (!user || !company) {
      await revokeFamily(current.familyId);
      return null;
    }

    // Encerrado (logout, senha trocada, roubo detectado): não volta, nem dentro da janela
    if (current.revokedAt) return null;

    if (current.rotatedAt) {
      const withinGrace = Date.now() - current.rotatedAt.getTime() < REFRESH_REUSE_GRACE_SECONDS * MS_PER_SECOND;
      if (!withinGrace) {
        await revokeFamily(current.familyId);
        const actor = { userId: user._id.toString(), name: user.name, email: user.email, role: user.role as Role };
        await recordAudit(user.companyId.toString(), actor, { action: "auth.session_reuse" }, ip);
        return null;
      }
      // Concorrência (duas abas): emite outro token na mesma família, sem derrubar a sessão
      return createSession(user, company.name, ip, current.familyId);
    }

    // Rotação. Se outra requisição trocar o mesmo token ao mesmo tempo, o Mongo acusa conflito de
    // escrita e o driver repete esta função: na 2ª vez ela já vê o token trocado e cai na janela acima.
    current.rotatedAt = new Date();
    await current.save();
    return createSession(user, company.name, ip, current.familyId);
  });

  if (!session) throw unauthorized(SESSION_EXPIRED);
  return session;
}

/** Logout: encerra a família (todas as renovações deste login). Devolve o usuário para o log. */
export async function endSession(raw: string | undefined) {
  if (!raw) return null;
  const current = await RefreshTokenModel.findOne({ tokenHash: hashToken(raw) });
  if (!current) return null;
  await revokeFamily(current.familyId);
  return UserModel.findOne({ _id: current.userId, companyId: current.companyId });
}

/** Troca de senha ou remoção: derruba todas as sessões da pessoa, em todos os aparelhos. */
export async function revokeUserSessions(userId: string): Promise<void> {
  await RefreshTokenModel.updateMany({ userId, revokedAt: null }, { revokedAt: new Date() });
}

async function revokeFamily(familyId: string): Promise<void> {
  await RefreshTokenModel.updateMany({ familyId, revokedAt: null }, { revokedAt: new Date() });
}
