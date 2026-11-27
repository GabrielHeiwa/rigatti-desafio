import { isValidObjectId } from "mongoose";
import { z } from "zod";
import { notFound } from "./errors.js";
import { EMAIL_MAX_LENGTH, OBJECT_ID_PATTERN, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "./constants.js";

/**
 * Valida a entrada no controller e devolve o dado já tipado.
 * Um ZodError vira 400 com detalhes no errorHandler.
 */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  return schema.parse(data);
}

/**
 * IDs inválidos respondem 404 (não 400 nem 500): para quem está de fora,
 * "id que não existe" e "id malformado" são a mesma coisa.
 */
export function parseObjectId(value: unknown): string {
  if (typeof value !== "string" || !isValidObjectId(value) || !OBJECT_ID_PATTERN.test(value)) {
    throw notFound();
  }
  return value;
}

export const emailSchema = z
  .string({ error: "Informe o e-mail" })
  .trim()
  .toLowerCase()
  .min(1, "Informe o e-mail")
  .email("E-mail inválido. Ex.: voce@empresa.com")
  .max(EMAIL_MAX_LENGTH, `O e-mail pode ter no máximo ${EMAIL_MAX_LENGTH} caracteres`);
export const passwordSchema = z
  .string({ error: "Informe a senha" })
  .min(PASSWORD_MIN_LENGTH, `A senha precisa ter ao menos ${PASSWORD_MIN_LENGTH} caracteres`)
  .max(PASSWORD_MAX_LENGTH, `A senha pode ter no máximo ${PASSWORD_MAX_LENGTH} caracteres`);
