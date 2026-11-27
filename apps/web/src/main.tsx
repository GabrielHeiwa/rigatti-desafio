import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { App } from "./App";
import { ThemedToaster } from "./components/ThemedToaster";
import { ApiError } from "./lib/api";
import { AuthProvider } from "./lib/auth";
import "./index.css";
import { QUERY_MAX_RETRIES, QUERY_STALE_TIME_MS } from "./lib/constants";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: QUERY_STALE_TIME_MS,
      refetchOnWindowFocus: false,
      // Não insiste em erros de cliente (401/403/404): só em falha de rede/5xx
      retry: (count, err) => count < QUERY_MAX_RETRIES && !(err instanceof ApiError && err.status >= 400 && err.status < 500),
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <App />
          <ThemedToaster />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
