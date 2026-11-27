import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { AVATAR_INITIALS_MAX, CENTS_PER_REAL } from "./constants";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const formatBRL = (cents: number) => brl.format(cents / CENTS_PER_REAL);

/**
 * Máscara de moeda "de maquininha": só os dígitos contam e os dois últimos são os centavos.
 * "R$ 12,345" -> 1234 · "" -> null. A exibição fica com o formatBRL (Intl.NumberFormat).
 */
export function digitsToCents(value: string): number | null {
  const digits = value.replace(/\D/g, "");
  return digits ? Number(digits) : null;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, AVATAR_INITIALS_MAX)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}
