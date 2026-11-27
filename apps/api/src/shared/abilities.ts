import { AbilityBuilder, createMongoAbility, subject, type ForcedSubject, type MongoAbility } from "@casl/ability";
import type { Role } from "./context.js";

/**
 * Permissões por papel, em um lugar só e legíveis como frases:
 *   "admin pode editar User cujo papel é admin ou user", "owner pode ler AuditLog".
 *
 * O que fica AQUI: o que cada papel pode fazer.
 * O que NÃO fica aqui: o isolamento entre empresas. Esse continua no repository/service com escopo
 * + tenantGuard (o companyId vem só do contexto), e recurso de outra empresa segue respondendo 404.
 * Regras que dependem de contar registros (ex.: "sempre ao menos um proprietário") ficam no service.
 *
 * As regras também vão para o front (ability.rules no login e no /auth/me), que monta a mesma
 * ability com @casl/ability: botões e menus seguem a mesma fonte de verdade da API.
 */
export type Action = "manage" | "create" | "read" | "update" | "delete" | "upload" | "use" | "changeRole";

/** Usuário concreto, para regras com condição: subject("User", { id, role }) */
export type UserSubject = ForcedSubject<"User"> & { id?: string; role: Role };
export type Subject = "Product" | "ProductImage" | "User" | UserSubject | "Chat" | "PublicChat" | "AuditLog" | "all";
export type AppAbility = MongoAbility<[Action, Subject]>;

/** Papéis que um admin pode criar, editar e remover (tudo menos owner) */
const MANAGED_BY_ADMIN: Role[] = ["admin", "user"];

export function defineAbilityFor({ role, userId }: { role: Role; userId: string }): AppAbility {
  const { can, cannot, build } = new AbilityBuilder<AppAbility>(createMongoAbility);

  // Qualquer pessoa logada: consulta o catálogo e conversa com o agente
  can("read", "Product");
  can("use", "Chat");

  if (role === "admin" || role === "owner") {
    can(["create", "update", "delete"], "Product");
    can("upload", "ProductImage");
    can("read", "User");
    can("read", "PublicChat"); // vê e copia o link público do chat
  }

  if (role === "admin") {
    // Gerencia a equipe, mas não toca em proprietários nem cria um (o papel final também é checado)
    can(["create", "update", "delete", "changeRole"], "User", { role: { $in: MANAGED_BY_ADMIN } });
  }

  if (role === "owner") {
    can("manage", "User");
    can("read", "AuditLog"); // logs de auditoria: só o proprietário
    can("update", "PublicChat"); // liga e desliga o link público
  }

  // Ninguém remove a si mesmo nem muda o próprio papel (evita a empresa ficar trancada para fora)
  cannot(["delete", "changeRole"], "User", { id: userId });

  return build();
}

export const userSubject = (user: { id: string; role: Role }) => subject("User", { ...user });
