/**
 * Constantes do front, em um lugar só.
 *
 * Valores marcados com [api] espelham regras da API (apps/api/src/shared/constants.ts ou config/env.ts).
 * O front não importa código da API: ao mudar lá, mude aqui também. A API continua sendo quem valida;
 * o espelho só evita o usuário digitar algo que seria recusado.
 */

// ─── Unidades ─────────────────────────────────────────────────────────────────

/** Preço trafega em centavos (inteiro): reais × 100. lib/utils (formatBRL) */
export const CENTS_PER_REAL = 100;
/** Conversões de tempo para as datas relativas dos logs. lib/audit */
export const MS_PER_MINUTE = 60_000;
export const MS_PER_DAY = 24 * 60 * MS_PER_MINUTE;
/** Até quantos minutos atrás a hora aparece como relativa ("há 5 minutos"). lib/audit */
export const RELATIVE_TIME_MAX_MINUTES = 60;

// ─── Produtos ─────────────────────────────────────────────────────────────────

/** [api] PRODUCT_PRICE_MAX_CENTS: teto do preço (R$ 1.000.000,00). ProductFormDialog / CurrencyInput */
export const PRODUCT_PRICE_MAX_CENTS = 100_000_000;
/** Cards de carregamento enquanto a lista de produtos chega (2 linhas no grid de 3 colunas). ProductsPage */
export const PRODUCTS_SKELETON_COUNT = 6;
/** Produtos por "página" do catálogo (o botão "Carregar mais" traz os próximos). ProductsPage */
export const PRODUCTS_PAGE_SIZE = 24;
/** Chave do localStorage com a visão preferida (grade ou lista) do catálogo. ProductsPage */
export const PRODUCTS_VIEW_STORAGE_KEY = "products-view";

// ─── Chat ─────────────────────────────────────────────────────────────────────

/** [api] CHAT_MESSAGE_MAX_LENGTH: tamanho máximo da mensagem. ChatPage (maxLength do campo) */
export const CHAT_MESSAGE_MAX_LENGTH = 2_000;
/** Atraso de cada bolinha da animação "digitando…", em ms. ChatPage */
export const TYPING_DOT_DELAYS_MS = [0, 150, 300] as const;
/** [api] PUBLIC_CHAT_HISTORY_MAX_MESSAGES: mensagens anteriores mandadas como contexto no chat público. PublicChatPage */
export const PUBLIC_CHAT_HISTORY_MAX_MESSAGES = 10;
/** [api] PRODUCT_DOCUMENT_*: documentos por envio, tamanho de cada e total por produto. ProductDocuments */
export const PRODUCT_DOCUMENT_MAX_FILES_PER_UPLOAD = 3;
export const PRODUCT_DOCUMENT_MAX_BYTES = 5 * 1024 * 1024;
export const PRODUCT_DOCUMENT_MAX_PER_PRODUCT = 10;
/** Formatos aceitos no seletor (a API confere pelo conteúdo, não pela extensão). ProductDocuments */
export const PRODUCT_DOCUMENT_ACCEPT = ".pdf,.docx,.xlsx,.pptx";
/** Separador entre eventos no protocolo SSE (linha em branco). lib/api (streamChat) */
export const SSE_EVENT_SEPARATOR = "\n\n";

// ─── Logs de atividade ────────────────────────────────────────────────────────

/** Registros por página na tela de Logs. AuditPage */
export const AUDIT_PAGE_SIZE = 25;

// ─── Login ────────────────────────────────────────────────────────────────────

/** [api] SEED_PASSWORD (padrão do config/env): senha dos botões de login rápido. LoginPage */
export const DEMO_PASSWORD = "BalcaoDemo@2026";

// ─── Interface ────────────────────────────────────────────────────────────────

/** Letras do avatar ("Maria Souza" -> "MS"). lib/utils (initials) */
export const AVATAR_INITIALS_MAX = 2;

// ─── Cache das requisições (TanStack Query) ───────────────────────────────────
// main.tsx

/** Por quanto tempo um dado buscado é considerado atual (sem refazer a requisição) */
export const QUERY_STALE_TIME_MS = 30_000;
/** Novas tentativas em falha de rede/5xx (erros 4xx não são repetidos) */
export const QUERY_MAX_RETRIES = 2;
