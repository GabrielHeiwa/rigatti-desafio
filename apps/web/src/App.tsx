import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router";
import { AppLayout } from "./components/AppLayout";
import { useAuth } from "./lib/auth";
import { ChatPage } from "./pages/ChatPage";
import { LoginPage } from "./pages/LoginPage";
import { ProductsPage } from "./pages/ProductsPage";
import { TeamPage } from "./pages/TeamPage";

function FullScreenLoader() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <Loader2 className="size-6 animate-spin text-brand-600" />
    </div>
  );
}

function RequireAuth({ children, admin }: { children: ReactNode; admin?: boolean }) {
  const { user, restoring, isAdmin } = useAuth();
  if (restoring) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (admin && !isAdmin) return <Navigate to="/products" replace />;
  return children;
}

export function App() {
  const { user, restoring } = useAuth();

  return (
    <Routes>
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
            <RequireAuth admin>
              <TeamPage />
            </RequireAuth>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/products" replace />} />
    </Routes>
  );
}
