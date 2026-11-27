import type { ErrorRequestHandler, RequestHandler } from "express";
import mongoose from "mongoose";
import multer from "multer";
import { ZodError } from "zod";
import { TenantGuardError } from "../db/tenantGuard.js";
import { AppError } from "../shared/errors.js";
import { logger } from "../shared/logger.js";
import { BYTES_PER_MB, MONGO_DUPLICATE_KEY_ERROR, PRODUCT_DOCUMENT_MAX_BYTES, PRODUCT_DOCUMENT_MAX_FILES_PER_UPLOAD, UPLOAD_MAX_BYTES } from "../shared/constants.js";

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: "NOT_FOUND", message: "Rota não encontrada" } });
};

/**
 * Tradução central de erros -> HTTP. Formato único: { error: { code, message, details? } }.
 * Erros inesperados viram 500 genérico (sem stack para o cliente) e são logados.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Dados inválidos",
        details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
    });
    return;
  }

  // Email duplicado etc.
  if (isDuplicateKeyError(err)) {
    res.status(409).json({ error: { code: "CONFLICT", message: "Registro já existe" } });
    return;
  }

  if (err instanceof multer.MulterError) {
    // Mensagem conforme o upload: imagem de produto (campo "image") ou documentos do produto (campo "files")
    const isDocument = err.field === "files";
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? isDocument
          ? `Cada arquivo pode ter no máximo ${PRODUCT_DOCUMENT_MAX_BYTES / BYTES_PER_MB} MB`
          : `Imagem maior que ${UPLOAD_MAX_BYTES / BYTES_PER_MB} MB`
        : // o multer não informa o campo no excesso de arquivos; só as rotas de documentos aceitam mais de 1
          err.code === "LIMIT_FILE_COUNT" || (isDocument && err.code === "LIMIT_UNEXPECTED_FILE")
          ? `Envie no máximo ${PRODUCT_DOCUMENT_MAX_FILES_PER_UPLOAD} arquivos por vez`
          : "Upload inválido";
    res.status(400).json({ error: { code: "BAD_UPLOAD", message } });
    return;
  }

  if (err instanceof mongoose.Error.CastError) {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Recurso não encontrado" } });
    return;
  }

  // JSON malformado no body (body-parser)
  if (typeof err === "object" && err !== null && "type" in err && err.type === "entity.parse.failed") {
    res.status(400).json({ error: { code: "BAD_JSON", message: "JSON inválido" } });
    return;
  }

  if (err instanceof TenantGuardError) {
    // Bug de programação: alguém consultou sem tenant. Loga alto, responde 500 genérico.
    logger.error({ err, path: req.path }, "Violação do tenantGuard");
  } else {
    logger.error({ err, path: req.path }, "Erro não tratado");
  }
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Erro interno" } });
};

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && (err as { code: unknown }).code === MONGO_DUPLICATE_KEY_ERROR;
}
