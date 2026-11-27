import { z } from "zod";

const imageUrl = z
  .string()
  .trim()
  .max(500)
  .refine((u) => u === "" || /^https?:\/\/\S+$/i.test(u), "A imagem precisa ser uma URL http(s)")
  .nullable();

/**
 * Campos SEM default: o create e o update partem daqui.
 * Importante: se houvesse .default() aqui, o .partial() do update injetaria o default
 * em campos não enviados (ex.: um PATCH só de preço apagaria a descrição).
 */
const productFields = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000),
  priceCents: z.number().int("Preço em centavos (inteiro)").min(0).max(100_000_000),
  category: z.string().trim().min(1).max(60),
  imageUrl,
});

const emptyToNull = (v: string | null | undefined) => (v ? v : null);

export const createProductSchema = productFields
  .extend({
    description: productFields.shape.description.default(""),
    imageUrl: imageUrl.optional(),
  })
  .transform((data) => ({ ...data, imageUrl: emptyToNull(data.imageUrl) }));

export const updateProductSchema = productFields
  .partial()
  .refine((data) => Object.keys(data).length > 0, "Envie ao menos um campo para atualizar")
  .transform((data) => (data.imageUrl === undefined ? data : { ...data, imageUrl: emptyToNull(data.imageUrl) }));

export const listProductsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  category: z.string().trim().max(60).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;
