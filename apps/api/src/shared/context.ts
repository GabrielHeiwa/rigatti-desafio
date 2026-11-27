import type { Request } from "express";
import type { AppAbility } from "./abilities.js";
import { unauthorized } from "./errors.js";

/** owner = proprietário (dono da empresa, pode tudo); admin = gerencia catálogo e equipe; user = consulta e chat */
export const ROLES = ["owner", "admin", "user"] as const;
export type Role = (typeof ROLES)[number];

/** Claims que vão dentro do JWT. Mínimo necessário, sem dados pessoais. */
export interface TokenPayload {
  sub: string; // userId
  companyId: string;
  role: Role;
}

/**
 * Contexto da requisição autenticada, montado pelo middleware de tenant.
 * É a ÚNICA fonte de companyId do sistema. Nada vem do body, da query ou do LLM.
 */
export interface RequestContext {
  userId: string;
  companyId: string;
  companyName: string;
  /** Nome e email no momento da requisição: vão como "foto" nos logs de auditoria */
  userName: string;
  userEmail: string;
  role: Role;
  /** O que este usuário pode fazer (CASL), derivado da role. Ver shared/abilities.ts */
  ability: AppAbility;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: TokenPayload;
      ctx?: RequestContext;
    }
  }
}

/** Lê o contexto do tenant; falha alto se a rota esquecer o middleware. */
export function getCtx(req: Request): RequestContext {
  if (!req.ctx) throw unauthorized();
  return req.ctx;
}
