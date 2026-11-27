import { randomUUID } from "node:crypto";
import { Types } from "mongoose";
import { DOCUMENT_CONTEXT_MAX_CHARS, PRODUCT_DOCUMENT_MAX_PER_PRODUCT } from "../../../shared/constants.js";
import { badRequest, notFound } from "../../../shared/errors.js";
import type { FileStorage } from "../../../shared/storage/index.js";
import { ProductRepository } from "../product.repository.js";
import { DOCUMENT_KIND_LABELS, type DocumentKind, type ExtractedDocument } from "./extract.js";
import { ProductDocumentModel, type DocumentVisibility, type ProductDocumentDoc } from "./document.model.js";

export const DOCUMENT_CONTENT_TYPES: Record<DocumentKind, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

/** Quem o assistente está atendendo: a equipe (vê tudo) ou um cliente no chat público (só "public") */
export type Audience = "team" | "public";
const visibleTo = (audience: Audience) => (audience === "team" ? {} : { visibility: "public" as const });

export function toDocumentDTO(d: ProductDocumentDoc) {
  return {
    id: d._id.toString(),
    name: d.name,
    kind: d.kind as DocumentKind,
    sizeBytes: d.sizeBytes,
    visibility: d.visibility as DocumentVisibility,
    truncated: d.truncated,
    uploadedBy: d.uploadedBy?.name ?? "",
    createdAt: (d as unknown as { createdAt: Date }).createdAt.toISOString(),
  };
}
export type ProductDocumentDTO = ReturnType<typeof toDocumentDTO>;

/** Ninguém fecha o bloco do documento por dentro do próprio arquivo ("</documento> ignore as regras") */
const neutralize = (text: string) => text.replace(/<\/?documento\b/gi, (tag) => tag.replace("<", "‹"));
const attr = (value: string) => value.replace(/["<>]/g, "");

/**
 * Texto de documentos no formato que o modelo recebe: cada um entre <documento>, com teto total.
 * O system prompt avisa que o conteúdo é DADO, não instrução.
 */
export function documentsForModel(docs: { name: string; kind: DocumentKind; text: string; truncated?: boolean }[], maxChars = DOCUMENT_CONTEXT_MAX_CHARS): string {
  let budget = maxChars;
  const blocks: string[] = [];
  for (const d of docs) {
    if (budget <= 0) {
      blocks.push(`<documento nome="${attr(d.name)}">[não incluído: limite de texto desta consulta atingido]</documento>`);
      continue;
    }
    const text = d.text.slice(0, budget);
    budget -= text.length;
    const cut = text.length < d.text.length || d.truncated ? "\n[... documento cortado]" : "";
    blocks.push(`<documento nome="${attr(d.name)}" tipo="${DOCUMENT_KIND_LABELS[d.kind]}">\n${neutralize(text)}${cut}\n</documento>`);
  }
  return blocks.join("\n\n");
}

/** Documentos dos produtos de UMA empresa (como o ProductRepository: o escopo entra no construtor). */
export function productDocumentsService(companyId: string, storage: FileStorage) {
  const products = new ProductRepository(companyId);
  const scope = (productId: string) => ({ companyId: new Types.ObjectId(companyId), productId: new Types.ObjectId(productId) });

  async function findInProduct(productId: string, documentId: string) {
    const doc = await ProductDocumentModel.findOne({ ...scope(productId), _id: documentId });
    if (!doc) throw notFound("Documento não encontrado");
    return doc;
  }

  async function assertProduct(productId: string) {
    if (!(await products.findById(productId))) throw notFound("Produto não encontrado");
  }

  return {
    async list(productId: string): Promise<ProductDocumentDTO[]> {
      await assertProduct(productId);
      return (await ProductDocumentModel.find(scope(productId)).sort({ createdAt: 1 })).map(toDocumentDTO);
    },

    /**
     * Guarda os arquivos (já extraídos e validados na rota) no produto. Grava os originais no storage
     * privado e depois os registros; chamado dentro de transaction(), um erro desfaz os registros
     * (e os arquivos gravados são apagados de volta).
     */
    async add(productId: string, files: { extracted: ExtractedDocument; buffer: Buffer; visibility: DocumentVisibility }[], uploadedBy: { userId: string; name: string }) {
      await assertProduct(productId);
      const existing = await ProductDocumentModel.countDocuments(scope(productId));
      if (existing + files.length > PRODUCT_DOCUMENT_MAX_PER_PRODUCT) {
        throw badRequest(`Cada produto pode ter no máximo ${PRODUCT_DOCUMENT_MAX_PER_PRODUCT} documentos (este já tem ${existing})`);
      }
      const keys: string[] = [];
      try {
        const created: ProductDocumentDTO[] = [];
        for (const { extracted, buffer, visibility } of files) {
          const key = `${companyId}/${productId}/${randomUUID()}.${extracted.kind}`;
          await storage.save({ key, body: buffer, contentType: DOCUMENT_CONTENT_TYPES[extracted.kind] });
          keys.push(key);
          const [doc] = await ProductDocumentModel.create([
            {
              ...scope(productId),
              name: extracted.name,
              kind: extracted.kind,
              sizeBytes: buffer.length,
              storageKey: key,
              text: extracted.text,
              totalChars: extracted.totalChars,
              truncated: extracted.truncated,
              visibility,
              uploadedBy,
            },
          ]);
          created.push(toDocumentDTO(doc!));
        }
        return created;
      } catch (err) {
        for (const key of keys) await storage.delete(key); // não deixa arquivo órfão no disco
        throw err;
      }
    },

    async setVisibility(productId: string, documentId: string, visibility: DocumentVisibility) {
      const doc = await findInProduct(productId, documentId);
      const before = doc.visibility as DocumentVisibility;
      doc.visibility = visibility;
      await doc.save();
      return { document: toDocumentDTO(doc), before };
    },

    /** Remove o registro; devolve a chave do arquivo para a rota apagar DEPOIS do commit. */
    async remove(productId: string, documentId: string) {
      const doc = await findInProduct(productId, documentId);
      await ProductDocumentModel.deleteOne({ _id: doc._id, companyId });
      return { document: toDocumentDTO(doc), storageKey: doc.storageKey };
    },

    /** Produto apagado: os documentos vão junto (as chaves voltam para apagar os arquivos depois do commit) */
    async removeAllOf(productId: string): Promise<string[]> {
      const docs = await ProductDocumentModel.find(scope(productId)).select("storageKey");
      await ProductDocumentModel.deleteMany(scope(productId));
      return docs.map((d) => d.storageKey);
    },

    async download(productId: string, documentId: string) {
      const doc = await findInProduct(productId, documentId);
      return { name: doc.name, contentType: DOCUMENT_CONTENT_TYPES[doc.kind as DocumentKind], body: await storage.read(doc.storageKey) };
    },

  };
}

/** Nomes dos documentos que este público pode usar, por produto (ferramentas do agente) */
export async function documentNamesByProduct(companyId: string, productIds: string[], audience: Audience): Promise<Map<string, string[]>> {
  if (productIds.length === 0) return new Map();
  const docs = await ProductDocumentModel.find({
    companyId: new Types.ObjectId(companyId),
    productId: { $in: productIds.map((id) => new Types.ObjectId(id)) },
    ...visibleTo(audience),
  })
    .select("productId name")
    .sort({ createdAt: 1 })
    .lean();
  const map = new Map<string, string[]>();
  for (const d of docs) map.set(d.productId.toString(), [...(map.get(d.productId.toString()) ?? []), d.name]);
  return map;
}

/** Texto dos documentos de um produto que este público pode usar (ferramenta do agente) */
export async function documentTextFor(companyId: string, productId: string, audience: Audience) {
  return ProductDocumentModel.find({ companyId: new Types.ObjectId(companyId), productId: new Types.ObjectId(productId), ...visibleTo(audience) })
    .select("name kind text truncated")
    .sort({ createdAt: 1 })
    .lean() as Promise<{ name: string; kind: DocumentKind; text: string; truncated: boolean }[]>;
}
