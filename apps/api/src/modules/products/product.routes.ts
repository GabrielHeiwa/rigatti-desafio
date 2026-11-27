import { randomUUID } from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { authorize } from "../../middlewares/authorize.js";
import { getCtx } from "../../shared/context.js";
import type { FileStorage } from "../../shared/storage/index.js";
import { badRequest } from "../../shared/errors.js";
import { parse, parseObjectId } from "../../shared/validation.js";
import { createProductSchema, listProductsQuerySchema, updateProductSchema } from "./product.schemas.js";
import { productService, type ProductDTO } from "./product.service.js";
import { audit, diffFields } from "../audit/audit.service.js";
import { ALLOWED_IMAGE_TYPES, UPLOAD_MAX_BYTES } from "../../shared/constants.js";
import { transaction } from "../../db/transaction.js";
import type { LlmClient } from "../chat/llm/index.js";
import { documentRoutes } from "./documents/documents.routes.js";
import { productDocumentsService } from "./documents/documents.service.js";

// Em memória (limite em UPLOAD_MAX_BYTES): quem decide onde o arquivo vai parar é o FileStorage injetado
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: UPLOAD_MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_TYPES[file.mimetype]) cb(null, true);
    else cb(badRequest("Formato de imagem não suportado (use JPG, PNG ou WebP)"));
  },
});

/**
 * Handlers finos: validam a entrada, chamam o service com o companyId do contexto
 * e respondem. Nenhuma regra de negócio mora aqui.
 */
/** Campos comparados no "antes/depois" do log de edição */
const AUDITED_PRODUCT_FIELDS: (keyof ProductDTO & string)[] = ["name", "description", "priceCents", "category", "imageUrl"];
const target = (p: ProductDTO) => ({ type: "product" as const, id: p.id, label: p.name });

export function productRoutes(storage: FileStorage, documentStorage: FileStorage, llm: LlmClient | null): Router {
  const router = Router();
  router.use(documentRoutes(documentStorage, llm)); // documentos do produto (briefing, estoque...)
  const service = (req: Parameters<typeof getCtx>[0]) => productService(getCtx(req).companyId);

  // Quem pode o quê está em shared/abilities.ts
  router.get("/", authorize("read", "Product"), async (req, res) => {
    res.json(await service(req).list(parse(listProductsQuerySchema, req.query)));
  });

  router.get("/categories", authorize("read", "Product"), async (req, res) => {
    res.json({ data: await service(req).categories() });
  });

  router.get("/:id", authorize("read", "Product"), async (req, res) => {
    res.json({ data: await service(req).get(parseObjectId(req.params.id)) });
  });

  // Escritas: a ação e o log de auditoria na MESMA transação (os dois gravam, ou nenhum)
  router.post("/", authorize("create", "Product"), async (req, res) => {
    const input = parse(createProductSchema, req.body);
    const product = await transaction(async () => {
      const created = await service(req).create(input);
      await audit(req, { action: "product.create", target: target(created) });
      return created;
    });
    res.status(201).json({ data: product });
  });

  router.patch("/:id", authorize("update", "Product"), async (req, res) => {
    const id = parseObjectId(req.params.id);
    const input = parse(updateProductSchema, req.body);
    const product = await transaction(async () => {
      const before = await service(req).get(id); // para o "antes/depois" do log
      const updated = await service(req).update(id, input);
      const changes = diffFields(before, updated, AUDITED_PRODUCT_FIELDS);
      if (changes) await audit(req, { action: "product.update", target: target(updated), changes });
      return updated;
    });
    res.json({ data: product });
  });

  router.delete("/:id", authorize("delete", "Product"), async (req, res) => {
    const id = parseObjectId(req.params.id);
    const documentKeys = await transaction(async () => {
      const product = await service(req).get(id);
      await service(req).remove(id);
      const keys = await productDocumentsService(getCtx(req).companyId, documentStorage).removeAllOf(id); // documentos vão junto
      await audit(req, { action: "product.delete", target: target(product), metadata: { priceCents: product.priceCents, category: product.category } });
      return keys;
    });
    for (const key of documentKeys) await documentStorage.delete(key); // arquivos só saem depois do commit
    res.status(204).end();
  });

  // Upload de imagem (bônus). Devolve a URL para o front salvar no produto.
  // Chave gerada no servidor (nunca usa o nome enviado: evita path traversal e colisão),
  // com prefixo da empresa para os arquivos de cada tenant ficarem separados.
  router.post("/images", authorize("upload", "ProductImage"), upload.single("image"), async (req, res) => {
    if (!req.file) throw badRequest("Envie o arquivo no campo 'image'");
    const key = `${getCtx(req).companyId}/${randomUUID()}${ALLOWED_IMAGE_TYPES[req.file.mimetype]}`;
    const { url } = await storage.save({ key, body: req.file.buffer, contentType: req.file.mimetype });
    await audit(req, { action: "product.image_upload", metadata: { url, sizeBytes: req.file.size, contentType: req.file.mimetype } });
    res.status(201).json({ data: { url } });
  });

  return router;
}
