import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router";
import { AppLayout } from "./components/AppLayout";
import { useAuth } from "./lib/auth";
import { ChatPage } from "./pages/ChatPage";
import { LoginPage } from "./pages/LoginPage";
import { ProductsPage } from "./pages/ProductsPage";
import { TeamPage } from "./pages/TeamPage";
import { AuditPage } from "./pages/AuditPage";
import { PublicChatPage } from "./pages/PublicChatPage";
import type { Action, Subject } from "./lib/ability";

function FullScreenLoader() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <Loader2 className="size-6 animate-spin text-brand-600" />
    </div>
  );
}

/** `can`: permissão exigida para a rota, ex.: ["read", "AuditLog"]. Sem ela, volta para Produtos. */
function RequireAuth({ children, can }: { children: ReactNode; can?: [Action, Subject] }) {
  const { user, restoring, ability } = useAuth();
  if (restoring) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (can && ability.cannot(...can)) return <Navigate to="/products" replace />;
  return children;
}

export function App() {
  const { user, restoring } = useAuth();

  return (
    <Routes>
      {/* Chat público de cada empresa: sem login */}
      <Route path="/c/:slug" element={<PublicChatPage />} />
      <Route path="/login" element={restoring ? <FullScreenLoader /> : user ? <Navigate to="/products" replace /> : <LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route path="/products" element={<ProductsPage />} />
        <Route path="/chat" element={<ChatPage />} />
        <Route
          path="/team"
          element={
            <RequireAuth can={["read", "User"]}>
              <TeamPage />
            </RequireAuth>
          }
        />
        <Route
          path="/logs"
          element={
            <RequireAuth can={["read", "AuditLog"]}>
              <AuditPage />
            </RequireAuth>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/products" replace />} />
    </Routes>
  );
}
