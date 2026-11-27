import { Router } from "express";
import { authorize } from "../../middlewares/authorize.js";
import { getCtx } from "../../shared/context.js";
import { parse, parseObjectId } from "../../shared/validation.js";
import { audit } from "../audit/audit.service.js";
import { createUserSchema, updateUserSchema } from "./users.schemas.js";
import { usersService } from "./users.service.js";
import { transaction } from "../../db/transaction.js";

/**
 * Gestão de equipe. É assim que pessoas entram numa empresa: alguém com permissão cria a conta.
 * O companyId vem sempre do contexto, nunca do body. Quem pode mexer em quem: shared/abilities.ts.
 */
export function usersRoutes(): Router {
  const router = Router();
  const service = (req: Parameters<typeof getCtx>[0]) => usersService(getCtx(req));
  const target = (user: { id: string; name: string; email: string }) => ({ type: "user" as const, id: user.id, label: `${user.name} <${user.email}>` });

  router.get("/", authorize("read", "User"), async (req, res) => {
    res.json({ data: await service(req).list() });
  });

  router.post("/", authorize("create", "User"), async (req, res) => {
    const input = parse(createUserSchema, req.body);
    const user = await transaction(async () => {
      const created = await service(req).create(input);
      await audit(req, { action: "user.create", target: target(created), metadata: { role: created.role } });
      return created;
    });
    res.status(201).json({ data: user });
  });

  router.patch("/:id", authorize("update", "User"), async (req, res) => {
    const id = parseObjectId(req.params.id);
    const input = parse(updateUserSchema, req.body);
    const user = await transaction(async () => {
      const { user: updated, changes } = await service(req).update(id, input);
      if (changes) await audit(req, { action: "user.update", target: target(updated), changes });
      return updated;
    });
    res.json({ data: user });
  });

  router.delete("/:id", authorize("delete", "User"), async (req, res) => {
    const id = parseObjectId(req.params.id);
    await transaction(async () => {
      const removed = await service(req).remove(id);
      await audit(req, { action: "user.delete", target: target(removed), metadata: { role: removed.role } });
    });
    res.status(204).end();
  });

  return router;
}
