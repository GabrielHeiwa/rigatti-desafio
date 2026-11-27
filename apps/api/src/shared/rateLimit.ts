import { rateLimit, type Options } from "express-rate-limit";
import { env } from "../config/env.js";
import { MS_PER_MINUTE } from "./constants.js";

interface LimiterConfig {
  max: number;
  windowMin: number;
  /** Texto da resposta 429 */
  message: string;
  keyGenerator?: Options["keyGenerator"];
  /** true = só respostas com erro (4xx/5xx) contam. Ex.: login certo não gasta tentativa */
  skipSuccessfulRequests?: boolean;
}

/** Rate limiter com a configuração padrão do projeto: cabeçalhos RateLimit-*, erro no formato da API, desligado nos testes. */
export function createRateLimiter({ max, windowMin, message, keyGenerator, skipSuccessfulRequests = false }: LimiterConfig) {
  return rateLimit({
    windowMs: windowMin * MS_PER_MINUTE,
    limit: max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    ...(keyGenerator && { keyGenerator }),
    skipSuccessfulRequests,
    skip: () => env.NODE_ENV === "test",
    message: { error: { code: "RATE_LIMITED", message } },
  });
}

/** "1 minuto" | "15 minutos" */
export const minutesLabel = (min: number) => `${min} ${min === 1 ? "minuto" : "minutos"}`;
