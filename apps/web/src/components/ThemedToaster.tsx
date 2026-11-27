import { Toaster } from "sonner";
import { useTheme } from "@/lib/theme";

/**
 * Toasts no canto inferior: no topo cobriam o botão "Novo produto" e a barra do celular.
 * No celular sobem acima da tab bar. Seguem o tema claro/escuro do app.
 */
export function ThemedToaster() {
  const { theme } = useTheme();
  return <Toaster theme={theme} position="bottom-right" mobileOffset={{ bottom: 88 }} richColors closeButton />;
}
