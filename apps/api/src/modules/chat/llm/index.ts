import type { Env } from "../../../config/env.js";
import { AnthropicLlmClient } from "./anthropic.js";
import { OpenAiLlmClient } from "./openai.js";
import type { LlmClient } from "./types.js";
import { DEFAULT_LLM_MODELS } from "../../../shared/constants.js";

export * from "./types.js";


export function requiredKeyName(env: Pick<Env, "LLM_PROVIDER">): string {
  return env.LLM_PROVIDER === "openai" ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY";
}

/** Escolhe o adaptador pelo LLM_PROVIDER. Sem a chave do provedor, devolve null (chat responde 503). */
export function createLlmClient(env: Env): LlmClient | null {
  const model = env.LLM_MODEL || DEFAULT_LLM_MODELS[env.LLM_PROVIDER];
  const options = { timeoutMs: env.LLM_TIMEOUT_MS, maxRetries: env.LLM_MAX_RETRIES };
  if (env.LLM_PROVIDER === "openai") return env.OPENAI_API_KEY ? new OpenAiLlmClient(env.OPENAI_API_KEY, model, options) : null;
  return env.ANTHROPIC_API_KEY ? new AnthropicLlmClient(env.ANTHROPIC_API_KEY, model, options) : null;
}
