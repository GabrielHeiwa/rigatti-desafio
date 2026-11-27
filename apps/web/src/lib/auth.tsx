import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { api, tokenStore } from "./api";
import type { Session, User } from "./types";

interface AuthState {
  user: User | null;
  /** true enquanto restaura a sessão do localStorage (evita "piscar" a tela de login) */
  restoring: boolean;
  isAdmin: boolean;
  signIn: (session: Session) => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [restoring, setRestoring] = useState(() => Boolean(tokenStore.get()));

  const signOut = useCallback(() => {
    tokenStore.set(null);
    setUser(null);
    queryClient.clear(); // nada de cache de uma empresa vazando para a próxima sessão
  }, [queryClient]);

  const signIn = useCallback(
    (session: Session) => {
      queryClient.clear();
      tokenStore.set(session.token);
      setUser(session.user);
    },
    [queryClient],
  );

  useEffect(() => {
    tokenStore.onUnauthorized(() => {
      signOut();
      toast.error("Sua sessão expirou. Entre novamente.");
    });
    if (!tokenStore.get()) return;
    api
      .me()
      .then(({ user }) => setUser(user))
      .catch(() => tokenStore.set(null))
      .finally(() => setRestoring(false));
  }, [signOut]);

  const value = useMemo(
    () => ({ user, restoring, isAdmin: user?.role === "admin", signIn, signOut }),
    [user, restoring, signIn, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth fora do AuthProvider");
  return ctx;
}
