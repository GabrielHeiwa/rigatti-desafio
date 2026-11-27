import { randomUUID } from "node:crypto";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import { env } from "../../config/env.js";
import { requireRole } from "../../middlewares/requireRole.js";
import { getCtx } from "../../shared/context.js";
import { badRequest } from "../../shared/errors.js";
import { parse, parseObjectId } from "../../shared/validation.js";
import { createProductSchema, listProductsQuerySchema, updateProductSchema } from "./product.schemas.js";
import { productService } from "./product.service.js";

export const UPLOAD_DIR = path.resolve(process.cwd(), "uploads");

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    // Nome gerado no servidor: nunca usa o nome enviado (evita path traversal e colisão)
    filename: (_req, file, cb) => cb(null, `${randomUUID()}${ALLOWED_IMAGE_TYPES[file.mimetype]}`),
  }),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_TYPES[file.mimetype]) cb(null, true);
    else cb(badRequest("Formato de imagem não suportado (use JPG, PNG ou WebP)"));
  },
});

/**
 * Handlers finos: validam a entrada, chamam o service com o companyId do contexto
 * e respondem. Nenhuma regra de negócio mora aqui.
 */
export function productRoutes(): Router {
  const router = Router();
  const service = (req: Parameters<typeof getCtx>[0]) => productService(getCtx(req).companyId);

  // Leitura: admin e user
  router.get("/", async (req, res) => {
    res.json(await service(req).list(parse(listProductsQuerySchema, req.query)));
  });

  router.get("/categories", async (req, res) => {
    res.json({ data: await service(req).categories() });
  });

  router.get("/:id", async (req, res) => {
    res.json({ data: await service(req).get(parseObjectId(req.params.id)) });
  });

  // Escrita: só admin
  router.post("/", requireRole("admin"), async (req, res) => {
    res.status(201).json({ data: await service(req).create(parse(createProductSchema, req.body)) });
  });

  router.patch("/:id", requireRole("admin"), async (req, res) => {
    const id = parseObjectId(req.params.id);
    res.json({ data: await service(req).update(id, parse(updateProductSchema, req.body)) });
  });

  router.delete("/:id", requireRole("admin"), async (req, res) => {
    await service(req).remove(parseObjectId(req.params.id));
    res.status(204).end();
  });

  // Upload de imagem (bônus). Devolve a URL para o front salvar no produto.
  // Em produção: S3/R2 com URL pré-assinada, sem passar o arquivo pela API.
  router.post("/images", requireRole("admin"), upload.single("image"), (req, res) => {
    if (!req.file) throw badRequest("Envie o arquivo no campo 'image'");
    res.status(201).json({ data: { url: `${env.PUBLIC_URL}/uploads/${req.file.filename}` } });
  });

  return router;
}
