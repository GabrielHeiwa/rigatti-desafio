import { Router } from "express";
import { z } from "zod";
import { authorize } from "../../middlewares/authorize.js";
import { getCtx } from "../../shared/context.js";
import { parse } from "../../shared/validation.js";
import { audit } from "../audit/audit.service.js";
import { getCompanySettings, setPublicChatEnabled } from "./company.service.js";
import { transaction } from "../../db/transaction.js";

const publicChatSchema = z.object({ enabled: z.boolean({ error: "Informe se o chat público fica ligado" }) });

/** Dados da empresa do usuário logado: hoje, o link do chat público e o interruptor dele. */
export function companyRoutes(): Router {
  const router = Router();

  router.get("/", authorize("read", "PublicChat"), async (req, res) => {
    res.json({ data: await getCompanySettings(getCtx(req).companyId) });
  });

  router.patch("/public-chat", authorize("update", "PublicChat"), async (req, res) => {
    const { enabled } = parse(publicChatSchema, req.body);
    const company = await transaction(async () => {
      const before = await getCompanySettings(getCtx(req).companyId);
      const after = await setPublicChatEnabled(getCtx(req).companyId, enabled);
      if (before.publicChatEnabled !== enabled) {
        await audit(req, { action: "company.public_chat", changes: { publicChatEnabled: { from: before.publicChatEnabled, to: enabled } } });
      }
      return after;
    });
    res.json({ data: company });
  });

  return router;
}
