import { useCallback, useSyncExternalStore } from "react";

type Theme = "light" | "dark";

// A fonte da verdade é a classe "dark" no <html> (aplicada antes do React, no index.html).
// Todo componente que usa o hook acompanha a mesma classe: o toggle num lugar atualiza todos.
const readTheme = (): Theme => (document.documentElement.classList.contains("dark") ? "dark" : "light");

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, readTheme);

  const toggle = useCallback(() => {
    const next: Theme = readTheme() === "dark" ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    localStorage.setItem("theme", next);
  }, []);

  return { theme, toggle };
}
