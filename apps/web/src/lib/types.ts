// Contratos da API (espelham os DTOs do backend)

import type { PermissionRule } from "./ability";

export type Role = "owner" | "admin" | "user";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  companyId: string;
  companyName: string;
  /** Regras do CASL deste usuário (ver lib/ability.ts) */
  permissions: PermissionRule[];
}

export interface Session {
  token: string;
  user: User;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  priceCents: number;
  category: string;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProductInput {
  name: string;
  description: string;
  priceCents: number;
  category: string;
  imageUrl: string | null;
}

export interface CategoryCount {
  category: string;
  count: number;
}

export interface Paginated<T> {
  data: T[];
  meta: { total: number; page: number; pageSize: number };
}

export interface ToolCall {
  name: string;
  input: unknown;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  products: Product[];
  toolCalls?: ToolCall[];
  status?: "streaming" | "done" | "error";
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface MemberInput {
  name: string;
  email: string;
  /** Na edição, vazio = mantém a senha atual */
  password?: string;
  role: Role;
}

export type AuditAction =
  | "auth.register"
  | "auth.login"
  | "auth.login_failed"
  | "product.create"
  | "product.update"
  | "product.delete"
  | "product.image_upload"
  | "product.document_add"
  | "product.document_visibility"
  | "product.document_remove"
  | "user.create"
  | "user.update"
  | "user.delete"
  | "chat.message"
  | "chat.clear"
  | "company.public_chat";

export interface AuditLog {
  id: string;
  action: AuditAction;
  actor: { userId: string; name: string; email: string; role: Role };
  target: { type: "product" | "user"; id: string; label: string } | null;
  changes: Record<string, { from: unknown; to: unknown }> | null;
  metadata: Record<string, unknown> | null;
  ip: string | null;
  createdAt: string;
}

export interface CompanySettings {
  name: string;
  slug: string | null;
  publicChatEnabled: boolean;
}

export type DocumentKind = "pdf" | "docx" | "xlsx" | "pptx";
/** internal = só o assistente da equipe usa; public = o chat dos clientes também */
export type DocumentVisibility = "internal" | "public";

export interface ProductDocument {
  id: string;
  name: string;
  kind: DocumentKind;
  sizeBytes: number;
  visibility: DocumentVisibility;
  truncated: boolean;
  uploadedBy: string;
  createdAt: string;
}

/** Campos sugeridos pela IA a partir dos documentos (null = o documento não tinha a informação) */
export interface ProductSuggestion {
  name: string | null;
  description: string | null;
  priceCents: number | null;
  category: string | null;
}
