import { CENTS_PER_REAL } from "./constants.js";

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

/**
 * 100000000 -> "R$ 1.000.000,00". O espaço depois do "R$" vira espaço comum (o Intl usa NBSP),
 * para o texto sair igual em JSON, logs e mensagens de erro.
 */
export function formatBRL(cents: number): string {
  return (cents / CENTS_PER_REAL).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");
}

/** 2000 -> "2.000" */
export const formatInteger = (value: number) => value.toLocaleString("pt-BR");
