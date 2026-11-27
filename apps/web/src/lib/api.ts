import type { AuditAction, AuditLog, CategoryCount, DocumentVisibility, ProductDocument, ProductSuggestion, CompanySettings, MemberInput, Paginated, Product, ProductInput, Session, TeamMember, ToolCall, User } from "./types";
import { SSE_EVENT_SEPARATOR } from "./constants";

export const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:3333";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: { path: string; message: string }[];

  constructor(status: number, code: string, message: string, details?: { path: string; message: string }[]) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/*
 * Sessão:
 *  - access token (JWT de 15 min) só na MEMÓRIA: nada no localStorage para um XSS encontrar;
 *  - a sessão sobrevive ao F5 pelo refresh token, num cookie httpOnly que o JavaScript não lê;
 *  - ao abrir o app e quando o JWT expira (401), o front chama /auth/refresh e repete a requisição.
 */
let token: string | null = null;
let onUnauthorized: (() => void) | null = null;
let onSessionRenewed: ((user: User) => void) | null = null;

export const tokenStore = {
  get: () => token,
  set(value: string | null) {
    token = value;
  },
  /** Sessão perdida de vez (refresh recusado): o AuthProvider volta para o login */
  onUnauthorized(handler: () => void) {
    onUnauthorized = handler;
  },
  /** Sessão renovada: o usuário pode ter mudado (ex.: papel alterado por um admin) */
  onSessionRenewed(handler: (user: User) => void) {
    onSessionRenewed = handler;
  },
};

let refreshing: Promise<Session | null> | null = null;

/** Troca o refresh token do cookie por uma sessão nova. Chamadas simultâneas dividem UMA renovação. */
export function renewSession(): Promise<Session | null> {
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, { method: "POST", credentials: "include" });
      if (!res.ok || res.status === 204) return null; // 204: não havia sessão
      const session = (await res.json()) as Session;
      token = session.token;
      onSessionRenewed?.(session.user);
      return session;
    } catch {
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

async function request<T>(path: string, init: RequestInit = {}, canRetry = true): Promise<T> {
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  // Só as rotas /auth recebem e mandam o cookie do refresh token
  const isAuthRoute = path.startsWith("/auth/");

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers, credentials: isAuthRoute ? "include" : "same-origin" });
  } catch {
    throw new ApiError(0, "NETWORK", "Não foi possível conectar. Verifique sua internet e tente de novo.");
  }

  // JWT expirado: renova uma vez e repete a mesma requisição
  if (res.status === 401 && token && canRetry && !isAuthRoute) {
    if (await renewSession()) return request<T>(path, init, false);
    onUnauthorized?.();
  }

  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = body?.error;
    throw new ApiError(res.status, err?.code ?? "UNKNOWN", err?.message ?? "Erro inesperado", err?.details);
  }
  return body as T;
}

const json = (data: unknown) => JSON.stringify(data);

export const api = {
  login: (email: string, password: string) =>
    request<Session>("/auth/login", { method: "POST", body: json({ email, password }) }),
  register: (data: { companyName: string; name: string; email: string; password: string }) =>
    request<Session>("/auth/register", { method: "POST", body: json(data) }),
  me: () => request<{ user: User }>("/auth/me"),
  /** Encerra a sessão no servidor (revoga o refresh token) e apaga o cookie */
  logout: () => fetch(`${API_URL}/auth/logout`, { method: "POST", credentials: "include" }).catch(() => undefined),

  listProducts: (params: { search?: string; category?: string; sort?: string; page: number; pageSize: number }) => {
    const qs = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize) });
    if (params.search) qs.set("search", params.search);
    if (params.category) qs.set("category", params.category);
    if (params.sort) qs.set("sort", params.sort);
    return request<Paginated<Product>>(`/products?${qs}`);
  },
  categories: () => request<{ data: CategoryCount[] }>("/products/categories"),
  createProduct: (data: ProductInput) => request<{ data: Product }>("/products", { method: "POST", body: json(data) }),
  updateProduct: (id: string, data: Partial<ProductInput>) =>
    request<{ data: Product }>(`/products/${id}`, { method: "PATCH", body: json(data) }),
  deleteProduct: (id: string) => request<void>(`/products/${id}`, { method: "DELETE" }),
  uploadImage: (file: File) => {
    const form = new FormData();
    form.append("image", file);
    return request<{ data: { url: string } }>("/products/images", { method: "POST", body: form });
  },

  productDocuments: (productId: string) => request<{ data: ProductDocument[] }>(`/products/${productId}/documents`),
  uploadProductDocuments: (productId: string, files: { file: File; visibility: DocumentVisibility }[]) => {
    const form = new FormData();
    for (const { file, visibility } of files) {
      form.append("files", file);
      form.append("visibility", visibility); // uma por arquivo, na mesma ordem
    }
    return request<{ data: ProductDocument[] }>(`/products/${productId}/documents`, { method: "POST", body: form });
  },
  setDocumentVisibility: (productId: string, documentId: string, visibility: DocumentVisibility) =>
    request<{ data: ProductDocument }>(`/products/${productId}/documents/${documentId}`, { method: "PATCH", body: json({ visibility }) }),
  deleteProductDocument: (productId: string, documentId: string) => request<void>(`/products/${productId}/documents/${documentId}`, { method: "DELETE" }),
  /** A IA lê os arquivos e sugere os campos do cadastro (nada é gravado) */
  suggestFromDocuments: (files: File[]) => {
    const form = new FormData();
    for (const file of files) form.append("files", file);
    return request<{ data: ProductSuggestion }>("/products/documents/suggest", { method: "POST", body: form });
  },
  /** Documento interno: o download exige login, então vem por fetch (com o token) e vira um arquivo no navegador */
  downloadProductDocument: async (productId: string, document: Pick<ProductDocument, "id" | "name">): Promise<void> => {
    const res = await fetch(`${API_URL}/products/${productId}/documents/${document.id}/download`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401 && (await renewSession())) return api.downloadProductDocument(productId, document);
    if (!res.ok) throw new ApiError(res.status, "DOWNLOAD_FAILED", "Não foi possível baixar o documento");
    const url = URL.createObjectURL(await res.blob());
    const link = Object.assign(window.document.createElement("a"), { href: url, download: document.name });
    link.click();
    URL.revokeObjectURL(url);
  },

  team: () => request<{ data: TeamMember[] }>("/users"),
  createMember: (data: MemberInput) => request<{ data: TeamMember }>("/users", { method: "POST", body: json(data) }),
  updateMember: (id: string, data: Partial<MemberInput>) =>
    request<{ data: TeamMember }>(`/users/${id}`, { method: "PATCH", body: json(data) }),
  deleteMember: (id: string) => request<void>(`/users/${id}`, { method: "DELETE" }),

  auditLogs: (params: { page: number; pageSize: number; action?: AuditAction; userId?: string; exclude?: AuditAction[] }) => {
    const qs = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize) });
    if (params.action) qs.set("action", params.action);
    if (params.userId) qs.set("userId", params.userId);
    if (params.exclude?.length) qs.set("exclude", params.exclude.join(","));
    return request<Paginated<AuditLog>>(`/audit-logs?${qs}`);
  },

  chatHistory: () =>
    request<{ data: { role: "user" | "assistant"; content: string; products: Product[] }[] }>("/chat/history"),
  clearChat: () => request<void>("/chat/history", { method: "DELETE" }),

  company: () => request<{ data: CompanySettings }>("/company"),
  setPublicChat: (enabled: boolean) => request<{ data: CompanySettings }>("/company/public-chat", { method: "PATCH", body: json({ enabled }) }),
  /** Página pública: nome da empresa pelo slug (404 se não existe ou o chat está desligado) */
  publicCompany: (slug: string) => request<{ data: { name: string; slug: string } }>(`/public/companies/${encodeURIComponent(slug)}`),
};

export interface ChatStreamHandlers {
  onText: (delta: string) => void;
  onToolCall: (call: ToolCall) => void;
  onDone: (result: { reply: string; products: Product[]; toolCalls: ToolCall[] }) => void;
  onError: (message: string) => void;
}

/** Chat da equipe (logado): o servidor guarda o histórico. */
export const streamChat = (message: string, handlers: ChatStreamHandlers, signal?: AbortSignal) =>
  streamAgent("/chat", { message }, true, handlers, signal);

/** Chat público da empresa (/c/:slug), sem login: o contexto vai do navegador, o servidor não grava nada. */
export const streamPublicChat = (slug: string, message: string, history: { role: "user" | "assistant"; content: string }[], handlers: ChatStreamHandlers, signal?: AbortSignal) =>
  streamAgent(`/public/companies/${encodeURIComponent(slug)}/chat`, { message, history }, false, handlers, signal);

/**
 * POST com streaming SSE. EventSource só faz GET, então lemos o corpo
 * da resposta com fetch + ReadableStream e separamos os eventos ("\n\n").
 */
async function streamAgent(path: string, body: unknown, authenticated: boolean, handlers: ChatStreamHandlers, signal?: AbortSignal, canRetry = true): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        ...(authenticated && { Authorization: `Bearer ${token}` }),
      },
      body: json(body),
      signal,
    });
  } catch (err) {
    if ((err as Error).name !== "AbortError") handlers.onError("Não foi possível conectar. Verifique sua internet e tente de novo.");
    return;
  }

  if (!res.ok || !res.body) {
    const errorBody = await res.json().catch(() => null);
    if (authenticated && res.status === 401) {
      // JWT expirou durante a conversa: renova e manda a mesma pergunta de novo
      if (canRetry && (await renewSession())) return streamAgent(path, body, authenticated, handlers, signal, false);
      onUnauthorized?.();
    }
    handlers.onError(errorBody?.error?.message ?? "Erro ao falar com o assistente.");
    return;
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    for (;;) {
      // Rejeita com AbortError se o usuário clicar em "parar" no meio do stream
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      let boundary: number;
      while ((boundary = buffer.indexOf(SSE_EVENT_SEPARATOR)) !== -1) {
        const raw = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + SSE_EVENT_SEPARATOR.length);
        const event = /^event: (.+)$/m.exec(raw)?.[1];
        const data = /^data: (.+)$/m.exec(raw)?.[1];
        if (!event || !data) continue;
        const payload = JSON.parse(data);
        if (event === "text") handlers.onText(payload.delta);
        else if (event === "tool_call") handlers.onToolCall(payload);
        else if (event === "done") handlers.onDone(payload);
        else if (event === "error") handlers.onError(payload.message);
      }
    }
  } catch (err) {
    if ((err as Error).name !== "AbortError") handlers.onError("A conexão caiu no meio da resposta. Tente novamente.");
  }
}
