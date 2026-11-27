import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";
import { tenantGuardPlugin } from "../../db/tenantGuard.js";
import { NAME_MAX_LENGTH, PRODUCT_CATEGORY_MAX_LENGTH, PRODUCT_DESCRIPTION_MAX_LENGTH } from "../../shared/constants.js";

/**
 * Produto: dado multi-tenant. Toda query PRECISA ter companyId (garantido pelo tenantGuard).
 *
 * - Preço em centavos (inteiro) para não ter erro de ponto flutuante (0.1 + 0.2).
 * - searchText: nome + descrição + categoria normalizados (minúsculo, sem acento),
 *   para "cafe" achar "Café". Mantido pelo repository em create/update.
 * - Índices compostos começam por companyId: toda consulta é por tenant e o índice
 *   já "particiona" os dados (e serve de shard key se um dia precisar).
 */
const productSchema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
    name: { type: String, required: true, trim: true, maxlength: NAME_MAX_LENGTH },
    description: { type: String, trim: true, maxlength: PRODUCT_DESCRIPTION_MAX_LENGTH, default: "" },
    priceCents: { type: Number, required: true, min: 0 },
    category: { type: String, required: true, trim: true, maxlength: PRODUCT_CATEGORY_MAX_LENGTH },
    imageUrl: { type: String, trim: true, default: null },
    searchText: { type: String, required: true, select: false },
  },
  { timestamps: true },
);

productSchema.index({ companyId: 1, createdAt: -1 });
productSchema.index({ companyId: 1, category: 1 });
productSchema.index({ companyId: 1, priceCents: 1 });
productSchema.index({ companyId: 1, name: 1 }, { collation: { locale: "pt", strength: 1 } }); // ordenação por nome

productSchema.plugin(tenantGuardPlugin);

export type Product = InferSchemaType<typeof productSchema>;
export type ProductDoc = HydratedDocument<Product>;
export const ProductModel = model("Product", productSchema);
