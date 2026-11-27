import { Router } from "express";
import { z } from "zod";
import { authorize } from "../../middlewares/authorize.js";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, OBJECT_ID_PATTERN } from "../../shared/constants.js";
import { getCtx } from "../../shared/context.js";
import { parse } from "../../shared/validation.js";
import { AUDIT_ACTIONS } from "./audit.model.js";
import { listAuditLogs } from "./audit.service.js";

const auditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  action: z.enum(AUDIT_ACTIONS, { error: "Ação desconhecida" }).optional(),
  userId: z.string().regex(OBJECT_ID_PATTERN, "Usuário inválido").optional(),
  /** Ações a esconder, separadas por vírgula. Ex.: "auth.login" (a tela esconde os logins por padrão) */
  exclude: z
    .string()
    .transform((value) => value.split(",").filter(Boolean))
    .pipe(z.array(z.enum(AUDIT_ACTIONS, { error: "Ação desconhecida" })))
    .optional(),
});

/** Logs de auditoria da empresa. Só leitura, e só para quem pode "read AuditLog" (o proprietário). */
export function auditRoutes(): Router {
  const router = Router();
  router.get("/", authorize("read", "AuditLog"), async (req, res) => {
    res.json(await listAuditLogs(getCtx(req).companyId, parse(auditQuerySchema, req.query)));
  });
  return router;
}
