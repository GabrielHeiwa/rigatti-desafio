import { createMongoAbility, subject, type ForcedSubject, type MongoAbility, type RawRuleOf } from "@casl/ability";
import type { Role } from "./types";

/**
 * Mesma ability da API (apps/api/src/shared/abilities.ts), montada a partir das regras que a
 * API manda no login e no /auth/me. O front só decide o que MOSTRAR; quem garante é a API.
 */
export type Action = "manage" | "create" | "read" | "update" | "delete" | "upload" | "use" | "changeRole";
export type UserSubject = ForcedSubject<"User"> & { id: string; role: Role };
export type Subject = "Product" | "ProductImage" | "User" | UserSubject | "Chat" | "PublicChat" | "AuditLog" | "all";
export type AppAbility = MongoAbility<[Action, Subject]>;
export type PermissionRule = RawRuleOf<AppAbility>;

export const buildAbility = (rules: PermissionRule[] = []) => createMongoAbility<AppAbility>(rules);

/** Usuário concreto para regras com condição: can("update", userSubject(member)) */
export const userSubject = (user: { id: string; role: Role }) => subject("User", { id: user.id, role: user.role });
