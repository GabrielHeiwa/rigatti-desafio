import { z } from "zod";
import { emailSchema, passwordSchema } from "../../shared/validation.js";
import { NAME_MAX_LENGTH, NAME_MIN_LENGTH, PASSWORD_MAX_LENGTH } from "../../shared/constants.js";

const nameOf = (what: string) =>
  z
    .string({ error: `Informe ${what}` })
    .trim()
    .min(NAME_MIN_LENGTH, `Informe ${what} (mín. ${NAME_MIN_LENGTH} caracteres)`)
    .max(NAME_MAX_LENGTH, `Use no máximo ${NAME_MAX_LENGTH} caracteres`);

/** Registro = cria uma empresa nova + o primeiro usuário dela como proprietário. */
export const registerSchema = z.object({
  companyName: nameOf("o nome da empresa"),
  name: nameOf("seu nome"),
  email: emailSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string({ error: "Informe a senha" }).min(1, "Informe a senha").max(PASSWORD_MAX_LENGTH, "Senha inválida"),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
