import type { RequestHandler } from "express";
import type { Action, Subject } from "../shared/abilities.js";
import { getCtx } from "../shared/context.js";
import { forbidden } from "../shared/errors.js";

/**
 * Autorização via CASL: `authorize("create", "Product")`.
 * A ability é montada no resolveTenant a partir da role do BANCO, não da do token.
 */
export const authorize =
  (action: Action, subject: Subject): RequestHandler =>
  (req, _res, next) => {
    if (getCtx(req).ability.cannot(action, subject)) throw forbidden();
    next();
  };
