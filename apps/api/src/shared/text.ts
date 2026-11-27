/** "Café Gelado" -> "cafe gelado". Usado para busca sem acento e sem diferenciar maiúsculas. */
export function normalizeText(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

/**
 * Escapa caracteres especiais de regex. A busca recebe texto do usuário E do LLM:
 * sem escapar, um ".*" ou um padrão catastrófico (ReDoS) iria direto para o Mongo.
 */
export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
