import { useEffect } from "react";

/** Título da aba do navegador por página: "Produtos · Balcão" */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · Balcão` : "Balcão";
  }, [title]);
}
