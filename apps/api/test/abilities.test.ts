import { describe, expect, it } from "vitest";
import { type Action, defineAbilityFor, type Subject, userSubject } from "../src/shared/abilities.js";
import type { Role } from "../src/shared/context.js";

/**
 * Tabela de permissões papel × ação. Funciona como documentação executável:
 * mudou uma regra em shared/abilities.ts, este teste mostra exatamente o que mudou.
 */
const ME = "me";
const someone = (role: Role) => userSubject({ id: "outro", role });

const matrix: [string, Action, Subject, Record<Role, boolean>][] = [
  ["ler produtos", "read", "Product", { owner: true, admin: true, user: true }],
  ["criar produto", "create", "Product", { owner: true, admin: true, user: false }],
  ["editar produto", "update", "Product", { owner: true, admin: true, user: false }],
  ["apagar produto", "delete", "Product", { owner: true, admin: true, user: false }],
  ["enviar imagem", "upload", "ProductImage", { owner: true, admin: true, user: false }],
  ["usar o chat", "use", "Chat", { owner: true, admin: true, user: true }],
  ["ver a equipe", "read", "User", { owner: true, admin: true, user: false }],
  ["editar um usuário", "update", someone("user"), { owner: true, admin: true, user: false }],
  ["editar um admin", "update", someone("admin"), { owner: true, admin: true, user: false }],
  ["editar um proprietário", "update", someone("owner"), { owner: true, admin: false, user: false }],
  ["criar um proprietário", "create", someone("owner"), { owner: true, admin: false, user: false }],
  ["remover um proprietário", "delete", someone("owner"), { owner: true, admin: false, user: false }],
  ["remover a si mesmo", "delete", userSubject({ id: ME, role: "admin" }), { owner: false, admin: false, user: false }],
  ["mudar o próprio papel", "changeRole", userSubject({ id: ME, role: "admin" }), { owner: false, admin: false, user: false }],
  ["ver os logs de auditoria", "read", "AuditLog", { owner: true, admin: false, user: false }],
  ["ver o link do chat público", "read", "PublicChat", { owner: true, admin: true, user: false }],
  ["ligar/desligar o chat público", "update", "PublicChat", { owner: true, admin: false, user: false }],
];

describe("abilities (CASL)", () => {
  for (const role of ["owner", "admin", "user"] as const) {
    const ability = defineAbilityFor({ role, userId: ME });
    it.each(matrix)(`${role}: %s`, (_label, action, subject, expected) => {
      expect(ability.can(action, subject)).toBe(expected[role]);
    });
  }

  it("ninguém recebe permissão sobre assunto não declarado", () => {
    expect(defineAbilityFor({ role: "owner", userId: ME }).can("delete", "Chat")).toBe(false);
  });
});
