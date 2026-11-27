import type { RequestHandler } from "express";
import { getCtx, type Role } from "../shared/context.js";
import { forbidden } from "../shared/errors.js";

/** Autorização por papel. Usa a role do req.ctx (vinda do banco), não a do token. */
export const requireRole =
  (...allowed: Role[]): RequestHandler =>
  (req, _res, next) => {
    const { role } = getCtx(req);
    if (!allowed.includes(role)) throw forbidden();
    next();
  };
