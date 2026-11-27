import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";
import { tenantGuardPlugin } from "../../../db/tenantGuard.js";
import { DOCUMENT_KINDS } from "./extract.js";

export const DOCUMENT_VISIBILITIES = ["internal", "public"] as const;
export type DocumentVisibility = (typeof DOCUMENT_VISIBILITIES)[number];

/**
 * Documento anexado a um produto (briefing, planilha de estoque, apresentação).
 *
 * - O arquivo original fica no storage PRIVADO (só sai por download autenticado); aqui ficam
 *   os metadados e o texto extraído, que é o que o assistente e a sugestão de campos usam.
 * - `visibility`: "internal" (só o assistente da equipe usa) ou "public" (o chat público dos
 *   clientes também). O padrão é interno: briefing e estoque não vazam por engano.
 * - Escopo por empresa (tenantGuard), como produtos e conversas.
 */
const productDocumentSchema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    name: { type: String, required: true },
    kind: { type: String, enum: DOCUMENT_KINDS, required: true },
    sizeBytes: { type: Number, required: true },
    storageKey: { type: String, required: true },
    text: { type: String, required: true },
    totalChars: { type: Number, required: true },
    truncated: { type: Boolean, required: true },
    visibility: { type: String, enum: DOCUMENT_VISIBILITIES, required: true, default: "internal" },
    uploadedBy: { userId: { type: Schema.Types.ObjectId, ref: "User", required: true }, name: { type: String, required: true } },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

productDocumentSchema.index({ companyId: 1, productId: 1, createdAt: 1 });
productDocumentSchema.plugin(tenantGuardPlugin);

export type ProductDocument = InferSchemaType<typeof productDocumentSchema>;
export type ProductDocumentDoc = HydratedDocument<ProductDocument>;
export const ProductDocumentModel = model("ProductDocument", productDocumentSchema);
