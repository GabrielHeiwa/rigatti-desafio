import { MS_PER_DAY, MS_PER_MINUTE, RELATIVE_TIME_MAX_MINUTES } from "./constants";
import { formatBRL } from "./utils";
import { ROLE_LABELS } from "./roles";
import type { AuditAction, AuditLog, Role } from "./types";

/** Como cada ação aparece na tela de Logs */
export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  "auth.register": "Criou a empresa",
  "auth.login": "Entrou no painel",
  "auth.login_failed": "Errou a senha",
  "product.create": "Criou produto",
  "product.update": "Editou produto",
  "product.delete": "Removeu produto",
  "product.image_upload": "Enviou imagem",
  "product.document_add": "Anexou documento a",
  "product.document_visibility": "Mudou quem vê um documento de",
  "product.document_remove": "Removeu documento de",
  "user.create": "Adicionou pessoa",
  "user.update": "Editou pessoa",
  "user.delete": "Removeu pessoa",
  "chat.message": "Perguntou ao assistente",
  "chat.clear": "Limpou a conversa",
  "company.public_chat": "Alterou o chat público",
};

/** Grupos do filtro da tela */
export const AUDIT_ACTION_GROUPS: { label: string; actions: AuditAction[] }[] = [
  { label: "Acesso", actions: ["auth.login", "auth.login_failed", "auth.register"] },
  { label: "Produtos", actions: ["product.create", "product.update", "product.delete", "product.image_upload", "product.document_add", "product.document_visibility", "product.document_remove"] },
  { label: "Equipe", actions: ["user.create", "user.update", "user.delete"] },
  { label: "Assistente", actions: ["chat.message", "chat.clear", "company.public_chat"] },
];

export type AuditTone = "neutral" | "brand" | "amber" | "danger";
export const auditTone = (action: AuditAction): AuditTone =>
  action === "auth.login_failed" || action.endsWith(".delete") ? "danger" : action.startsWith("user.") ? "amber" : action.startsWith("product.") ? "brand" : "neutral";

const FIELD_LABELS: Record<string, string> = {
  name: "Nome",
  description: "Descrição",
  priceCents: "Preço",
  category: "Categoria",
  imageUrl: "Imagem",
  email: "E-mail",
  role: "Papel",
  password: "Senha",
  publicChatEnabled: "Chat público",
};

const VISIBILITY_LABELS: Record<string, string> = { internal: "interno", public: "pode usar com clientes" };

function formatValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "vazio";
  if (value === "internal" || value === "public") return VISIBILITY_LABELS[value]!;
  if (field === "priceCents" && typeof value === "number") return formatBRL(value);
  if (field === "role") return ROLE_LABELS[value as Role] ?? String(value);
  if (field === "imageUrl") return "nova imagem";
  if (field === "publicChatEnabled") return value ? "ligado" : "desligado";
  return String(value);
}

/** "Preço: R$ 10,00 → R$ 15,00" para cada campo alterado */
export function describeChanges(changes: AuditLog["changes"]): { field: string; from: string; to: string }[] {
  if (!changes) return [];
  return Object.entries(changes).map(([field, { from, to }]) => ({
    field: FIELD_LABELS[field] ?? field,
    from: field === "password" ? "" : formatValue(field, from),
    to: field === "password" ? "alterada" : formatValue(field, to),
  }));
}

/** Detalhe curto para ações sem "antes/depois" */
export function describeMetadata(log: AuditLog): string | null {
  const m = log.metadata;
  if (!m) return null;
  if (log.action === "chat.message" && typeof m.preview === "string") return `"${m.preview}${(m.length as number) > m.preview.length ? "…" : ""}"`;
  if ((log.action === "user.create" || log.action === "user.delete") && typeof m.role === "string") return `Papel: ${ROLE_LABELS[m.role as Role] ?? m.role}`;
  if (Array.isArray(m.documents)) return (m.documents as string[]).join(", ");
  if (log.action === "product.delete" && typeof m.priceCents === "number") return `${m.category} · ${formatBRL(m.priceCents)}`;
  return null;
}

const fullDateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "full", timeStyle: "medium" });
const timeOnly = new Intl.DateTimeFormat("pt-BR", { timeStyle: "short" });
const dayLabel = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" });
const relative = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });

/** Data e hora completas (para o title e leitores de tela) */
export const formatDateTime = (iso: string) => fullDateTime.format(new Date(iso));

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Cabeçalho do grupo: "Hoje", "Ontem" ou "segunda-feira, 24 de novembro" */
export function formatDayGroup(iso: string, now = new Date()): string {
  const days = Math.round((startOfDay(now) - startOfDay(new Date(iso))) / MS_PER_DAY);
  if (days === 0) return "Hoje";
  if (days === 1) return "Ontem";
  const label = dayLabel.format(new Date(iso));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Hora da linha: relativa na última hora ("há 5 minutos"), senão só o horário ("14:32") */
export function formatTime(iso: string, now = new Date()): string {
  const minutes = Math.round((new Date(iso).getTime() - now.getTime()) / MS_PER_MINUTE);
  if (minutes > -1) return "agora";
  if (minutes > -RELATIVE_TIME_MAX_MINUTES) return relative.format(minutes, "minute");
  return timeOnly.format(new Date(iso));
}

/** O IP só interessa em eventos de acesso (login, senha errada, criação da empresa) */
export const showsIp = (action: AuditAction) => action.startsWith("auth.");

/** Entradas no painel bem-sucedidas: muitas e pouco informativas, escondidas por padrão */
export const ROUTINE_ACTIONS: AuditAction[] = ["auth.login"];
