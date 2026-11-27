import type { Request, Response } from "express";
import { env } from "../../config/env.js";
import { REFRESH_COOKIE_NAME, REFRESH_COOKIE_PATH } from "../../shared/constants.js";

/**
 * Cookie do refresh token:
 *  - httpOnly: o JavaScript da página não lê (um XSS não rouba a sessão longa);
 *  - SameSite=Strict: não vai em requisição disparada por outro site (CSRF);
 *  - Path=/auth: só viaja para /auth/refresh e /auth/logout, não em toda requisição;
 *  - Secure em produção (COOKIE_SECURE=true): só por HTTPS.
 * Front (:5173) e API (:3333) em localhost são o mesmo "site", então Strict funciona. Em domínios
 * diferentes (ex.: app.com e api.outro.com) seria preciso SameSite=None + Secure, ou servir a API no mesmo domínio.
 */
export function setRefreshCookie(res: Response, refresh: { value: string; expiresAt: Date }) {
  res.cookie(REFRESH_COOKIE_NAME, refresh.value, {
    httpOnly: true,
    sameSite: "strict",
    secure: env.COOKIE_SECURE,
    path: REFRESH_COOKIE_PATH,
    expires: refresh.expiresAt,
  });
}

export function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE_NAME, { httpOnly: true, sameSite: "strict", secure: env.COOKIE_SECURE, path: REFRESH_COOKIE_PATH });
}

/** Lê o cookie sem dependência extra (só precisamos de um) */
export function readRefreshCookie(req: Request): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === REFRESH_COOKIE_NAME) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}
