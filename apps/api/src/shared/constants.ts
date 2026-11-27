/**
 * Constantes do backend, em um lugar só.
 *
 * Regra: o que é REGRA DE DOMÍNIO (tamanho de campo, teto de preço, limites do agente) fica aqui,
 * no código, porque o model do Mongo e o schema da API precisam concordar. O que é AJUSTE DE
 * OPERAÇÃO (rate limit, timeout do LLM, tamanho do body) fica no .env (ver config/env.ts).
 *
 * Valores espelhados no front estão marcados com [front] e repetidos em apps/web/src/lib/constants.ts.
 */

// ─── Unidades ─────────────────────────────────────────────────────────────────
// Conversões usadas em cálculos de tempo, tamanho e dinheiro.

export const MS_PER_SECOND = 1_000;
export const MS_PER_MINUTE = 60 * MS_PER_SECOND;
export const MS_PER_DAY = 24 * 60 * MS_PER_MINUTE;
export const SECONDS_PER_DAY = 24 * 60 * 60;
export const BYTES_PER_MB = 1024 * 1024;
/** Preço é guardado em centavos (inteiro): reais × 100. Usado em formatBRL e nas tools do agente. */
export const CENTS_PER_REAL = 100;

// ─── Campos de texto ──────────────────────────────────────────────────────────
// Usados nos models do Mongoose (maxlength) e nos schemas Zod. Os dois precisam concordar.

/** Nome de produto, empresa e pessoa: product/company/user.model, product.schemas, auth.schemas, users.routes */
export const NAME_MIN_LENGTH = 2;
export const NAME_MAX_LENGTH = 120;
/** Descrição do produto: product.model, product.schemas */
export const PRODUCT_DESCRIPTION_MAX_LENGTH = 2_000;
/** Categoria do produto: product.model, product.schemas (inclusive o filtro), tools do agente */
export const PRODUCT_CATEGORY_MAX_LENGTH = 60;
/** URL da imagem do produto: product.schemas */
export const PRODUCT_IMAGE_URL_MAX_LENGTH = 500;
/** Email: shared/validation (emailSchema) */
export const EMAIL_MAX_LENGTH = 200;
/** Senha: shared/validation (passwordSchema), auth.schemas (login) e SEED_PASSWORD no config/env */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

// ─── Produtos ─────────────────────────────────────────────────────────────────

/** [front] Teto do preço, em centavos (R$ 1.000.000,00): product.schemas */
export const PRODUCT_PRICE_MAX_CENTS = 100_000_000;
/** Texto da busca (listagem e tool do agente): product.schemas, tools */
export const SEARCH_QUERY_MAX_LENGTH = 100;
/** Máximo de palavras consideradas na busca (cada uma vira um $regex): product.repository */
export const SEARCH_MAX_TERMS = 8;
/** Paginação da listagem: product.schemas (padrão e teto do pageSize), product.repository (padrão) */
export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;

// ─── Upload de imagem ─────────────────────────────────────────────────────────
// product.routes (multer) e errorHandler (mensagem de arquivo grande demais).

export const UPLOAD_MAX_BYTES = 2 * BYTES_PER_MB;
/** MIME aceito -> extensão do arquivo gravado (o nome enviado pelo cliente nunca é usado) */
export const ALLOWED_IMAGE_TYPES: Readonly<Record<string, string>> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

// ─── Autenticação ─────────────────────────────────────────────────────────────
// Vida dos tokens e cookie Secure são operação e ficam no .env (JWT_EXPIRES_IN, REFRESH_TOKEN_TTL_DAYS, COOKIE_SECURE).

/** Bytes aleatórios do refresh token (256 bits: impossível de adivinhar): session.service */
export const REFRESH_TOKEN_BYTES = 32;
/** Cookie httpOnly com o refresh token, enviado só para as rotas /auth: auth.cookies */
export const REFRESH_COOKIE_NAME = "balcao_refresh";
export const REFRESH_COOKIE_PATH = "/auth";
/**
 * Duas abas renovando a sessão ao mesmo tempo mandam o mesmo refresh token. Se o reuso acontece
 * até X segundos depois da troca, é tratado como concorrência, não como roubo: session.service
 */
export const REFRESH_REUSE_GRACE_SECONDS = 30;

/** Custo do bcrypt (2^10 iterações): auth.service */
export const BCRYPT_ROUNDS = 10;

// ─── Documentos do produto ────────────────────────────────────────────────────
// Briefing, planilha de estoque, apresentação: anexados no cadastro do produto. A IA usa o texto
// para sugerir os campos do formulário, e o assistente, para responder sobre o produto.

/** [front] Arquivos por envio e tamanho de cada um: product.routes (multer) */
export const PRODUCT_DOCUMENT_MAX_FILES_PER_UPLOAD = 3;
export const PRODUCT_DOCUMENT_MAX_BYTES = 5 * BYTES_PER_MB;
/** [front] Documentos guardados por produto: documents.service */
export const PRODUCT_DOCUMENT_MAX_PER_PRODUCT = 10;
/** Teto do conteúdo DESCOMPACTADO de um .docx/.xlsx/.pptx (são zips): barra "zip bomb". documents/extract */
export const DOCUMENT_MAX_UNZIPPED_BYTES = 50 * BYTES_PER_MB;
/** Texto guardado por documento (o resto é cortado, com aviso): documents/extract */
export const DOCUMENT_MAX_CHARS = 20_000;
/** Páginas lidas de um PDF: documents/extract */
export const DOCUMENT_MAX_PDF_PAGES = 50;
/** Texto dos documentos que vai ao modelo numa consulta (ferramenta do agente e sugestão de campos): documents */
export const DOCUMENT_CONTEXT_MAX_CHARS = 30_000;

// ─── Auditoria ────────────────────────────────────────────────────────────────

/** Logs mais antigos que isso são apagados pelo próprio Mongo (índice TTL): audit.model */
export const AUDIT_RETENTION_DAYS = 365;
/** Trecho da pergunta do chat guardado no log (a resposta não é guardada): audit nas rotas do chat */
export const AUDIT_CHAT_PREVIEW_LENGTH = 200;
/** Valor que substitui dados sensíveis (senha) no "antes/depois" dos logs: users.service */
export const AUDIT_REDACTED = "••••••";

// ─── Chat público ─────────────────────────────────────────────────────────────
// O ritmo (rate limit por IP e por empresa) é operação e fica no .env (PUBLIC_CHAT_*).

/** Slug da empresa no link público /c/<slug>: company.service */
export const COMPANY_SLUG_MAX_LENGTH = 40;
export const COMPANY_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Mensagens anteriores que o navegador do cliente pode mandar como contexto: public.routes */
export const PUBLIC_CHAT_HISTORY_MAX_MESSAGES = 10;
/** Tamanho de cada mensagem desse histórico (as respostas do assistente podem ser longas): public.routes */
export const PUBLIC_CHAT_HISTORY_MESSAGE_MAX_LENGTH = 4_000;
/** Consultas da página pública ("esta empresa existe?") por IP por minuto: public.routes */
export const PUBLIC_LOOKUP_RATE_LIMIT_PER_MINUTE = 60;

// ─── Chat e agente de IA ──────────────────────────────────────────────────────

/** [front] Tamanho máximo de uma mensagem do usuário: chat.routes */
export const CHAT_MESSAGE_MAX_LENGTH = 2_000;
/** Turnos anteriores enviados ao modelo como contexto (custo/latência): chat.service */
export const CHAT_HISTORY_WINDOW = 20;
/** Mensagens guardadas por conversa no Mongo ($slice): chat.service */
export const CHAT_STORED_MESSAGES_LIMIT = 200;
/** Teto de idas e voltas modelo <-> tools por pergunta (evita loop e custo descontrolado): agent */
export const MAX_AGENT_ITERATIONS = 5;
/** Produtos citados na resposta que viram cards no front: agent */
export const MAX_CITED_PRODUCTS = 6;
/** Máximo de produtos que a tool de busca devolve ao modelo: tools */
export const TOOL_MAX_RESULTS = 10;

// ─── LLM ──────────────────────────────────────────────────────────────────────
// Timeout e novas tentativas são operação e ficam no .env (LLM_TIMEOUT_MS, LLM_MAX_RETRIES).

/** Modelo usado quando LLM_MODEL está vazio: llm/index */
export const DEFAULT_LLM_MODEL = "gpt-5.4-mini";
/** Teto de tokens de uma resposta do modelo: llm/openai */
export const OPENAI_MAX_COMPLETION_TOKENS = 4_000;

// ─── MongoDB ──────────────────────────────────────────────────────────────────

/** ObjectId: 24 caracteres hexadecimais. shared/validation (parseObjectId), tools (get_product) */
export const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;
/** Código de erro do Mongo para violação de índice único (ex.: email duplicado): errorHandler */
export const MONGO_DUPLICATE_KEY_ERROR = 11000;

// ─── Processo ─────────────────────────────────────────────────────────────────

/** Tempo para fechar conexões no desligamento (SIGTERM) antes de forçar a saída: server */
export const SHUTDOWN_TIMEOUT_MS = 10 * MS_PER_SECOND;
