import { z } from "zod";
import { NAME_MAX_LENGTH, NAME_MIN_LENGTH } from "../../shared/constants.js";
import { ROLES } from "../../shared/context.js";
import { emailSchema, passwordSchema } from "../../shared/validation.js";

const name = z
  .string({ error: "Informe o nome" })
  .trim()
  .min(NAME_MIN_LENGTH, `O nome precisa ter ao menos ${NAME_MIN_LENGTH} caracteres`)
  .max(NAME_MAX_LENGTH, `O nome pode ter no máximo ${NAME_MAX_LENGTH} caracteres`);
const role = z.enum(ROLES, { error: "Papel inválido" });

export const createUserSchema = z.object({ name, email: emailSchema, password: passwordSchema, role: role.default("user") });

/** Edição parcial. Senha opcional: só troca se vier preenchida (o admin redefine a senha de alguém). */
export const updateUserSchema = z
  .object({ name, email: emailSchema, password: passwordSchema, role })
  .partial()
  .refine((data) => Object.keys(data).length > 0, "Envie ao menos um campo para atualizar");

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
