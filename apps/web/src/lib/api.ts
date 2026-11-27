import type { CategoryCount, Paginated, Product, ProductInput, Session, TeamMember, ToolCall, User } from "./types";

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

// Token em memória (fonte da verdade) + localStorage (para sobreviver ao F5).
// Em produção: cookie httpOnly + refresh token (ver README).
let token: string | null = localStorage.getItem("token");
let onUnauthorized: (() => void) | null = null;

export const tokenStore = {
  get: () => token,
  set(value: string | null) {
    token = value;
    if (value) localStorage.setItem("token", value);
    else localStorage.removeItem("token");
  },
  onUnauthorized(handler: () => void) {
    onUnauthorized = handler;
  },
};

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, "NETWORK", "Não foi possível conectar à API. Ela está rodando?");
  }

  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized?.();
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

  listProducts: (params: { search?: string; category?: string }) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set("search", params.search);
    if (params.category) qs.set("category", params.category);
    qs.set("pageSize", "100");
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

  team: () => request<{ data: TeamMember[] }>("/users"),
  createMember: (data: { name: string; email: string; password: string; role: "admin" | "user" }) =>
    request<{ data: TeamMember }>("/users", { method: "POST", body: json(data) }),

  chatHistory: () =>
    request<{ data: { role: "user" | "assistant"; content: string; products: Product[] }[] }>("/chat/history"),
  clearChat: () => request<void>("/chat/history", { method: "DELETE" }),
};

export interface ChatStreamHandlers {
  onText: (delta: string) => void;
  onToolCall: (call: ToolCall) => void;
  onDone: (result: { reply: string; products: Product[]; toolCalls: ToolCall[] }) => void;
  onError: (message: string) => void;
}

/**
 * POST /chat com streaming SSE. EventSource só faz GET, então lemos o corpo
 * da resposta com fetch + ReadableStream e separamos os eventos ("\n\n").
 */
export async function streamChat(message: string, handlers: ChatStreamHandlers, signal?: AbortSignal) {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream", Authorization: `Bearer ${token}` },
      body: json({ message }),
      signal,
    });
  } catch (err) {
    if ((err as Error).name !== "AbortError") handlers.onError("Não foi possível conectar à API.");
    return;
  }

  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => null);
    if (res.status === 401) onUnauthorized?.();
    handlers.onError(body?.error?.message ?? "Erro ao falar com o assistente.");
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
      while ((boundary = buffer.indexOf("\n\n")) !== -1) {
        const raw = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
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
