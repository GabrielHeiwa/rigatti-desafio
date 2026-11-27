import type { Env } from "../../../config/env.js";
import { DEFAULT_LLM_MODEL } from "../../../shared/constants.js";
import { OpenAiLlmClient } from "./openai.js";
import type { LlmClient } from "./types.js";

export * from "./types.js";

/** Variável que habilita o agente (sem ela, o chat responde 503 explicando o que configurar) */
export const LLM_KEY_NAME = "OPENAI_API_KEY";

/** Cria o cliente do modelo. Sem a chave, devolve null: o resto do sistema funciona e o chat responde 503. */
export function createLlmClient(env: Env): LlmClient | null {
  if (!env.OPENAI_API_KEY) return null;
  return new OpenAiLlmClient(env.OPENAI_API_KEY, env.LLM_MODEL || DEFAULT_LLM_MODEL, {
    timeoutMs: env.LLM_TIMEOUT_MS,
    maxRetries: env.LLM_MAX_RETRIES,
  });
}
