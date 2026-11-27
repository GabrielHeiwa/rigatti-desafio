import { isValidObjectId } from "mongoose";
import { z } from "zod";
import { notFound } from "./errors.js";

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
  if (typeof value !== "string" || !isValidObjectId(value) || !/^[a-f\d]{24}$/i.test(value)) {
    throw notFound();
  }
  return value;
}

export const emailSchema = z.string().trim().toLowerCase().email("Email inválido").max(200);
export const passwordSchema = z.string().min(8, "Senha deve ter ao menos 8 caracteres").max(128);
