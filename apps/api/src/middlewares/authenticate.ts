import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { ROLES, type TokenPayload } from "../shared/context.js";
import { unauthorized } from "../shared/errors.js";

/**
 * 1º passo da cadeia: valida o JWT (assinatura, expiração, algoritmo) e guarda as claims.
 * Ainda NÃO confia nelas para autorização. Quem faz isso é o resolveTenant, que confere no banco.
 */
export const authenticate: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) throw unauthorized("Token ausente");

  const token = header.slice("Bearer ".length).trim();
  let decoded: string | jwt.JwtPayload;
  try {
    // algorithms fixo evita ataque de troca de algoritmo (ex.: "none")
    decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    throw unauthorized("Token inválido ou expirado");
  }
  if (typeof decoded === "string" || !isTokenPayload(decoded)) throw unauthorized("Token inválido");

  req.auth = { sub: decoded.sub, companyId: decoded.companyId, role: decoded.role };
  next();
};

function isTokenPayload(value: jwt.JwtPayload): value is jwt.JwtPayload & TokenPayload {
  return (
    typeof value.sub === "string" &&
    typeof value.companyId === "string" &&
    (ROLES as readonly string[]).includes(value.role)
  );
}

export function signToken(payload: TokenPayload): string {
  const { sub, ...claims } = payload;
  return jwt.sign(claims, env.JWT_SECRET, {
    algorithm: "HS256",
    subject: sub,
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"],
  });
}
