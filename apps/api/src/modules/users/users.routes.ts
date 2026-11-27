import { Router } from "express";
import { z } from "zod";
import { requireRole } from "../../middlewares/requireRole.js";
import { getCtx, ROLES } from "../../shared/context.js";
import { emailSchema, parse, passwordSchema } from "../../shared/validation.js";
import { conflict } from "../../shared/errors.js";
import { hashPassword } from "../auth/auth.service.js";
import { UserModel, toPublicUser } from "./user.model.js";

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: emailSchema,
  password: passwordSchema,
  role: z.enum(ROLES).default("user"),
});

/**
 * Gestão de equipe (só admin). É assim que um usuário com role "user" entra numa empresa:
 * o admin cria a conta. O companyId vem sempre do contexto, nunca do body.
 */
export function usersRoutes(): Router {
  const router = Router();
  router.use(requireRole("admin"));

  router.get("/", async (req, res) => {
    const { companyId } = getCtx(req);
    const users = await UserModel.find({ companyId }).sort({ createdAt: 1 });
    res.json({ data: users.map(toPublicUser) });
  });

  router.post("/", async (req, res) => {
    const { companyId } = getCtx(req);
    const input = parse(createUserSchema, req.body);
    if (await UserModel.exists({ email: input.email })) throw conflict("Email já cadastrado");

    const user = await UserModel.create({
      companyId,
      name: input.name,
      email: input.email,
      role: input.role,
      passwordHash: await hashPassword(input.password),
    });
    res.status(201).json({ data: toPublicUser(user) });
  });

  return router;
}
