import { z } from "zod";

/**
 * Variáveis de ambiente validadas na subida.
 * Se algo obrigatório faltar, o processo falha imediatamente com uma mensagem clara,
 * em vez de quebrar no meio de uma requisição.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3333),
  MONGO_URI: z.string().min(1).default("mongodb://localhost:27017/rigatti"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET precisa ter pelo menos 32 caracteres"),
  JWT_EXPIRES_IN: z.string().default("8h"),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  PUBLIC_URL: z.string().url().default("http://localhost:3333"),
  LLM_PROVIDER: z.enum(["openai", "anthropic"]).default("openai"),
  OPENAI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  /** Vazio = modelo padrão do provedor (ver modules/chat/llm/index.ts) */
  LLM_MODEL: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    console.error(`Variáveis de ambiente inválidas:\n${issues}\n\nCopie .env.example para .env na raiz do projeto.`);
    process.exit(1);
  }
  return parsed.data;
}

export const env = loadEnv();
