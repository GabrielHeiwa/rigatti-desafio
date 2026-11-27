import type { Request } from "express";
import { Types } from "mongoose";
import { getCtx, type Role } from "../../shared/context.js";
import { logger } from "../../shared/logger.js";
import { AuditLogModel, type AuditAction } from "./audit.model.js";

export interface AuditActor {
  userId: string;
  name: string;
  email: string;
  role: Role;
}

export type AuditChanges = Record<string, { from: unknown; to: unknown }>;

export interface AuditEntry {
  action: AuditAction;
  target?: { type: "product" | "user"; id: string; label: string };
  changes?: AuditChanges | null;
  metadata?: Record<string, unknown>;
}

/**
 * Grava um log. O log é obrigatório: se não gravar, o erro sobe. Chamado dentro de
 * transaction(), desfaz a ação junto (ex.: o produto não é apagado sem o log "Removeu produto").
 * O conteúdo também vai para o log da aplicação, para o rastro não se perder.
 */
export async function recordAudit(companyId: string, actor: AuditActor, entry: AuditEntry, ip?: string): Promise<void> {
  try {
    // "::ffff:1.2.3.4" é um IPv4 escrito como IPv6 (socket dual-stack): guarda só o IPv4
    await AuditLogModel.create({ companyId, actor, ...entry, ip: ip?.replace(/^::ffff:/, "") ?? null });
  } catch (err) {
    logger.error({ err, companyId, actor, entry }, "Falha ao gravar log de auditoria: a ação foi desfeita");
    throw err;
  }
}

/** Atalho para rotas autenticadas: quem agiu e a empresa vêm do contexto (nunca do body). */
export function audit(req: Request, entry: AuditEntry): Promise<void> {
  const ctx = getCtx(req);
  const actor = { userId: ctx.userId, name: ctx.userName, email: ctx.userEmail, role: ctx.role };
  return recordAudit(ctx.companyId, actor, entry, req.ip);
}

/** Só os campos que mudaram: { name: { from: "A", to: "B" } }. null se nada mudou. */
export function diffFields<T extends object>(before: T, after: T, fields: (keyof T & string)[]): AuditChanges | null {
  const changes: AuditChanges = {};
  for (const field of fields) {
    if (before[field] !== after[field]) changes[field] = { from: before[field], to: after[field] };
  }
  return Object.keys(changes).length ? changes : null;
}

export interface AuditQuery {
  page: number;
  pageSize: number;
  action?: AuditAction;
  userId?: string;
  exclude?: AuditAction[];
}

export async function listAuditLogs(companyId: string, { page, pageSize, action, userId, exclude }: AuditQuery) {
  const filter = {
    companyId: new Types.ObjectId(companyId),
    ...(action ? { action } : exclude?.length ? { action: { $nin: exclude } } : {}),
    ...(userId && { "actor.userId": new Types.ObjectId(userId) }),
  };
  const [items, total] = await Promise.all([
    AuditLogModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    AuditLogModel.countDocuments(filter),
  ]);
  return {
    data: items.map((log) => ({
      id: log._id.toString(),
      action: log.action,
      actor: { ...log.actor!, userId: log.actor!.userId.toString() }, // actor é obrigatório no schema
      target: log.target ?? null,
      changes: log.changes ?? null,
      metadata: log.metadata ?? null,
      ip: log.ip ?? null,
      createdAt: log.createdAt,
    })),
    meta: { total, page, pageSize },
  };
}
