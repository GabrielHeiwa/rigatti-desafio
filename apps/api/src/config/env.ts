import { z } from "zod";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "../shared/constants.js";

// Mensagens padrão do Zod em português (fallback para schemas sem mensagem própria).
// Fica aqui porque config/env é o primeiro módulo carregado por todo o app, testes e seed.
z.config(z.locales.ptBR());

/**
 * Variáveis de ambiente validadas na subida.
 * Se algo obrigatório faltar, o processo falha imediatamente com uma mensagem clara,
 * em vez de quebrar no meio de uma requisição.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3333),
  MONGO_URI: z.string().min(1).default("mongodb://localhost:27017/rigatti?directConnection=true"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET precisa ter pelo menos 32 caracteres"),
  /** Vida do access token (JWT). Curta: a sessão continua pelo refresh token, que fica em cookie httpOnly */
  JWT_EXPIRES_IN: z.string().default("15m"),
  /** Vida do refresh token: sem usar o sistema por mais que isso, é preciso entrar de novo */
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  /** Cookie só por HTTPS. Em produção: true. Em http://localhost pode ficar false */
  COOKIE_SECURE: z.stringbool().default(false),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  /** Tamanho máximo do body JSON (formato do express: "100kb", "1mb"...). Não vale para o upload multipart. */
  JSON_BODY_LIMIT: z
    .string()
    .trim()
    .regex(/^\d+(\.\d+)?\s*(b|kb|mb)?$/i, 'JSON_BODY_LIMIT inválido. Use, por exemplo, "100kb" ou "1mb"')
    .default("100kb"),
  PUBLIC_URL: z.string().url().default("http://localhost:3333"),

  /** Rate limit de login/registro, por IP (freia brute force de senha) */
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  AUTH_RATE_LIMIT_WINDOW_MIN: z.coerce.number().int().positive().default(15),
  /** Rate limit do chat, por usuário (cada mensagem custa tokens) */
  CHAT_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  CHAT_RATE_LIMIT_WINDOW_MIN: z.coerce.number().int().positive().default(1),
  /** Chat público (link /c/<slug>, sem login): limite por IP (cada visitante)... */
  PUBLIC_CHAT_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  PUBLIC_CHAT_RATE_LIMIT_WINDOW_MIN: z.coerce.number().int().positive().default(1),
  /** ...e teto por empresa, somando todos os visitantes (controle de custo do LLM) */
  PUBLIC_CHAT_COMPANY_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  PUBLIC_CHAT_COMPANY_LIMIT_WINDOW_MIN: z.coerce.number().int().positive().default(60),
  /** Chave da OpenAI. Sem ela, tudo funciona menos o chat (responde 503) */
  OPENAI_API_KEY: z.string().optional(),
  /** Vazio = modelo padrão (DEFAULT_LLM_MODEL em shared/constants.ts) */
  LLM_MODEL: z.string().optional(),
  /** Tempo máximo de cada chamada ao provedor e quantas vezes o SDK re-tenta (429/5xx/conexão) */
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
  LLM_MAX_RETRIES: z.coerce.number().int().min(0).default(2),

  /** Senha de todas as contas criadas pelo seed. Mesma regra de tamanho do cadastro. */
  SEED_PASSWORD: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `SEED_PASSWORD precisa ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres`)
    .max(PASSWORD_MAX_LENGTH)
    .default("BalcaoDemo@2026"),

  /** Diretório dos uploads, relativo ao cwd da API (servido em /uploads) */
  UPLOAD_DIR: z.string().min(1).default("uploads"),
  /** Diretório dos documentos dos produtos (privado: não é servido em /uploads) */
  DOCUMENTS_DIR: z.string().min(1).default("documents"),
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
