import type { Request } from "express";
import { unauthorized } from "./errors.js";

export type Role = "admin" | "user";
export const ROLES = ["admin", "user"] as const;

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
  role: Role;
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
