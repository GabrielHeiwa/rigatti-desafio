import { forwardRef, useLayoutEffect, useRef, type InputHTMLAttributes } from "react";
import { digitsToCents, formatBRL } from "@/lib/utils";
import { Input } from "./ui";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "max"> & {
  /** Valor em centavos; null = campo vazio */
  value: number | null;
  onValueChange: (cents: number | null) => void;
  /** Teto em centavos (o mesmo da API). Dígitos que passariam dele são ignorados. */
  max?: number;
};

/**
 * Campo de preço em reais. Guarda centavos (inteiro, como a API) e exibe com
 * Intl.NumberFormat pt-BR/BRL: digitar "4990" mostra "R$ 49,90".
 */
export const CurrencyInput = forwardRef<HTMLInputElement, Props>(function CurrencyInput(
  { value, onValueChange, max = Number.MAX_SAFE_INTEGER, ...props },
  forwardedRef,
) {
  const innerRef = useRef<HTMLInputElement | null>(null);
  const display = value === null ? "" : formatBRL(value);

  // A máscara cresce da direita: mantém o cursor no fim depois de cada reformatação
  useLayoutEffect(() => {
    const el = innerRef.current;
    if (el && document.activeElement === el) el.setSelectionRange(el.value.length, el.value.length);
  }, [display]);

  return (
    <Input
      {...props}
      ref={(el) => {
        innerRef.current = el;
        if (typeof forwardedRef === "function") forwardedRef(el);
        else if (forwardedRef) forwardedRef.current = el;
      }}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={display}
      onChange={(e) => {
        let cents = digitsToCents(e.target.value);
        // Apagando até zerar: esvazia o campo em vez de travar em "R$ 0,00"
        if (cents === 0 && e.target.value.length < display.length) cents = null;
        if (cents !== null && cents > max) return;
        onValueChange(cents);
      }}
    />
  );
});
