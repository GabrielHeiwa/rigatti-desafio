import { z } from "zod";
import { PRODUCT_SORT_KEYS } from "./product.repository.js";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, NAME_MAX_LENGTH, NAME_MIN_LENGTH, PRODUCT_CATEGORY_MAX_LENGTH, PRODUCT_DESCRIPTION_MAX_LENGTH, PRODUCT_IMAGE_URL_MAX_LENGTH, PRODUCT_PRICE_MAX_CENTS, SEARCH_QUERY_MAX_LENGTH } from "../../shared/constants.js";
import { formatBRL, formatInteger } from "../../shared/text.js";

const imageUrl = z
  .string({ error: "A imagem precisa ser uma URL" })
  .trim()
  .max(PRODUCT_IMAGE_URL_MAX_LENGTH, `A URL da imagem pode ter no máximo ${PRODUCT_IMAGE_URL_MAX_LENGTH} caracteres`)
  .refine((u) => u === "" || /^https?:\/\/\S+$/i.test(u), "A imagem precisa ser uma URL http(s)")
  .nullable();

/**
 * Campos SEM default: o create e o update partem daqui.
 * Importante: se houvesse .default() aqui, o .partial() do update injetaria o default
 * em campos não enviados (ex.: um PATCH só de preço apagaria a descrição).
 */
const productFields = z.object({
  name: z
    .string({ error: "Informe o nome" })
    .trim()
    .min(NAME_MIN_LENGTH, `O nome precisa ter ao menos ${NAME_MIN_LENGTH} caracteres`)
    .max(NAME_MAX_LENGTH, `O nome pode ter no máximo ${NAME_MAX_LENGTH} caracteres`),
  description: z.string({ error: "A descrição precisa ser um texto" }).trim().max(PRODUCT_DESCRIPTION_MAX_LENGTH, `A descrição pode ter no máximo ${formatInteger(PRODUCT_DESCRIPTION_MAX_LENGTH)} caracteres`),
  priceCents: z
    .number({ error: "Informe o preço" })
    .int("O preço precisa ser em centavos (número inteiro)")
    .min(0, "O preço não pode ser negativo")
    .max(PRODUCT_PRICE_MAX_CENTS, `O preço pode ser no máximo ${formatBRL(PRODUCT_PRICE_MAX_CENTS)}`),
  category: z
    .string({ error: "Informe a categoria" })
    .trim()
    .min(1, "Informe a categoria")
    .max(PRODUCT_CATEGORY_MAX_LENGTH, `A categoria pode ter no máximo ${PRODUCT_CATEGORY_MAX_LENGTH} caracteres`),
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
  search: z.string().trim().max(SEARCH_QUERY_MAX_LENGTH).optional(),
  category: z.string().trim().max(PRODUCT_CATEGORY_MAX_LENGTH).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  sort: z.enum(PRODUCT_SORT_KEYS, { error: "Ordenação inválida" }).default("recent"),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;
