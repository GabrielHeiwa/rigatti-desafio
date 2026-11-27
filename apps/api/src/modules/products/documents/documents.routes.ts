import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { env } from "../../../config/env.js";
import { transaction } from "../../../db/transaction.js";
import { authorize } from "../../../middlewares/authorize.js";
import { PRODUCT_DOCUMENT_MAX_BYTES, PRODUCT_DOCUMENT_MAX_FILES_PER_UPLOAD } from "../../../shared/constants.js";
import { getCtx } from "../../../shared/context.js";
import { badRequest, serviceUnavailable } from "../../../shared/errors.js";
import { createRateLimiter, minutesLabel } from "../../../shared/rateLimit.js";
import type { FileStorage } from "../../../shared/storage/index.js";
import { parse, parseObjectId } from "../../../shared/validation.js";
import { audit } from "../../audit/audit.service.js";
import { LLM_KEY_NAME, type LlmClient } from "../../chat/llm/index.js";
import { ProductRepository } from "../product.repository.js";
import { DOCUMENT_VISIBILITIES, type DocumentVisibility } from "./document.model.js";
import { productDocumentsService } from "./documents.service.js";
import { extractDocument, type ExtractedDocument } from "./extract.js";
import { suggestProductFields } from "./suggest.js";

/**
 * Arquivos no campo "files" (multipart), em memória até PRODUCT_DOCUMENT_MAX_BYTES cada.
 * O tipo é conferido depois, pelo CONTEÚDO (extractDocument), não pela extensão.
 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: PRODUCT_DOCUMENT_MAX_BYTES, files: PRODUCT_DOCUMENT_MAX_FILES_PER_UPLOAD, fields: 10 },
});

const visibilitySchema = z.enum(DOCUMENT_VISIBILITIES, { error: 'Visibilidade inválida: use "internal" ou "public"' });

/** O multer não decodifica nomes com acento (chegam em latin1) */
const fileName = (file: Express.Multer.File) => Buffer.from(file.originalname, "latin1").toString("utf8");

async function extractAll(files: Express.Multer.File[]): Promise<ExtractedDocument[]> {
  if (files.length === 0) throw badRequest("Envie ao menos um arquivo no campo 'files'");
  const out: ExtractedDocument[] = [];
  for (const file of files) out.push(await extractDocument(fileName(file), file.buffer)); // um inválido recusa o envio inteiro
  return out;
}

/**
 * Documentos do produto (briefing, estoque, apresentação). Montado dentro de /products.
 *
 *  POST   /products/documents/suggest            lê os arquivos e sugere os campos do cadastro (não grava nada)
 *  GET    /products/:id/documents                lista
 *  POST   /products/:id/documents                anexa (com visibilidade por arquivo)
 *  PATCH  /products/:id/documents/:documentId    muda a visibilidade
 *  DELETE /products/:id/documents/:documentId    remove
 *  GET    /products/:id/documents/:documentId/download
 */
export function documentRoutes(storage: FileStorage, llm: LlmClient | null): Router {
  const router = Router();
  const service = (req: Parameters<typeof getCtx>[0]) => productDocumentsService(getCtx(req).companyId, storage);
  const productTarget = async (req: Parameters<typeof getCtx>[0], productId: string) => {
    const product = await new ProductRepository(getCtx(req).companyId).findById(productId);
    return { type: "product" as const, id: productId, label: product?.name ?? productId };
  };

  // Cada sugestão chama o modelo (custa tokens): mesmo limite por pessoa do chat
  const suggestLimiter = createRateLimiter({
    max: env.CHAT_RATE_LIMIT_MAX,
    windowMin: env.CHAT_RATE_LIMIT_WINDOW_MIN,
    keyGenerator: (req) => getCtx(req).userId,
    message: `Muitas leituras de documentos seguidas. Aguarde ${minutesLabel(env.CHAT_RATE_LIMIT_WINDOW_MIN)}.`,
  });

  router.post("/documents/suggest", authorize("create", "Product"), suggestLimiter, upload.array("files", PRODUCT_DOCUMENT_MAX_FILES_PER_UPLOAD), async (req, res) => {
    if (!llm) throw serviceUnavailable(`Leitura com IA indisponível: defina ${LLM_KEY_NAME} no .env. Os documentos ainda podem ser anexados.`);
    const documents = await extractAll((req.files as Express.Multer.File[] | undefined) ?? []);
    const categories = (await new ProductRepository(getCtx(req).companyId).categories()).map((c) => c.category);
    const suggestion = await suggestProductFields(llm, documents, categories);
    res.json({ data: suggestion, documents: documents.map((d) => ({ name: d.name, kind: d.kind, truncated: d.truncated })) });
  });

  router.get("/:id/documents", authorize("read", "Product"), async (req, res) => {
    res.json({ data: await service(req).list(parseObjectId(req.params.id)) });
  });

  router.post("/:id/documents", authorize("update", "Product"), upload.array("files", PRODUCT_DOCUMENT_MAX_FILES_PER_UPLOAD), async (req, res) => {
    const productId = parseObjectId(req.params.id);
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    const extracted = await extractAll(files);
    // Uma visibilidade por arquivo, na mesma ordem. Sem informar: interno (nada vaza por engano)
    const raw = ([] as unknown[]).concat(req.body?.visibility ?? []);
    const visibilities = files.map((_, i) => parse(visibilitySchema, raw[i] ?? "internal") as DocumentVisibility);

    const ctx = getCtx(req);
    const documents = await transaction(async () => {
      const created = await service(req).add(
        productId,
        extracted.map((e, i) => ({ extracted: e, buffer: files[i]!.buffer, visibility: visibilities[i]! })),
        { userId: ctx.userId, name: ctx.userName },
      );
      await audit(req, {
        action: "product.document_add",
        target: await productTarget(req, productId),
        metadata: { documents: created.map((d) => `${d.name} (${d.visibility === "public" ? "pode usar com clientes" : "interno"})`) },
      });
      return created;
    });
    res.status(201).json({ data: documents });
  });

  router.patch("/:id/documents/:documentId", authorize("update", "Product"), async (req, res) => {
    const productId = parseObjectId(req.params.id);
    const documentId = parseObjectId(req.params.documentId);
    const { visibility } = parse(z.object({ visibility: visibilitySchema }), req.body);
    const document = await transaction(async () => {
      const { document: updated, before } = await service(req).setVisibility(productId, documentId, visibility);
      if (before !== visibility) {
        await audit(req, {
          action: "product.document_visibility",
          target: await productTarget(req, productId),
          changes: { [updated.name]: { from: before, to: visibility } },
        });
      }
      return updated;
    });
    res.json({ data: document });
  });

  router.delete("/:id/documents/:documentId", authorize("update", "Product"), async (req, res) => {
    const productId = parseObjectId(req.params.id);
    const documentId = parseObjectId(req.params.documentId);
    const storageKey = await transaction(async () => {
      const { document, storageKey: key } = await service(req).remove(productId, documentId);
      await audit(req, { action: "product.document_remove", target: await productTarget(req, productId), metadata: { documents: [document.name] } });
      return key;
    });
    await storage.delete(storageKey); // o arquivo só sai depois do commit
    res.status(204).end();
  });

  router.get("/:id/documents/:documentId/download", authorize("read", "Product"), async (req, res) => {
    const file = await service(req).download(parseObjectId(req.params.id), parseObjectId(req.params.documentId));
    res.setHeader("Content-Type", file.contentType);
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`);
    res.setHeader("Cache-Control", "private, no-store"); // documento interno: nada de cache compartilhado
    res.send(file.body);
  });

  return router;
}
