import type { Role } from "./types";

export const ROLE_LABELS: Record<Role, string> = { owner: "Proprietário", admin: "Admin", user: "Usuário" };
export const ROLE_TONES: Record<Role, "amber" | "brand" | "neutral"> = { owner: "amber", admin: "brand", user: "neutral" };
export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  owner: "Tudo que o admin faz, gerencia proprietários e vê os logs de atividade.",
  admin: "Cria, edita e remove produtos, gerencia admins e usuários e usa o chat.",
  user: "Visualiza o catálogo e conversa com o assistente.",
};
/** Ordem de exibição (do maior acesso para o menor) */
export const ROLES: Role[] = ["owner", "admin", "user"];
