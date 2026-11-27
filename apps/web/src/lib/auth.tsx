import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { type AppAbility, buildAbility } from "./ability";
import { api, renewSession, tokenStore } from "./api";
import type { Session, User } from "./types";

interface AuthState {
  user: User | null;
  /** true enquanto tenta restaurar a sessão pelo cookie de refresh (evita "piscar" a tela de login) */
  restoring: boolean;
  /** O que este usuário pode fazer (CASL, regras vindas da API). Ex.: ability.can("create", "Product") */
  ability: AppAbility;
  signIn: (session: Session) => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  // O chat público (/c/:slug) não usa sessão: não espera a tentativa de restaurar
  const [restoring, setRestoring] = useState(() => !window.location.pathname.startsWith("/c/"));

  const clearSession = useCallback(() => {
    tokenStore.set(null);
    setUser(null);
    queryClient.clear(); // nada de cache de uma empresa vazando para a próxima sessão
  }, [queryClient]);

  /** Sair: encerra a sessão também no servidor (o refresh token deixa de valer) */
  const signOut = useCallback(() => {
    void api.logout();
    clearSession();
  }, [clearSession]);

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
      clearSession();
      toast.error("Sua sessão expirou. Entre novamente.");
    });
    tokenStore.onSessionRenewed(setUser);
    if (window.location.pathname.startsWith("/c/")) return;
    // Recarregou a página: o access token sumiu da memória, o cookie de refresh restaura a sessão
    renewSession().finally(() => setRestoring(false));
  }, [clearSession]);

  const ability = useMemo(() => buildAbility(user?.permissions), [user]);
  const value = useMemo(() => ({ user, restoring, ability, signIn, signOut }), [user, restoring, ability, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth fora do AuthProvider");
  return ctx;
}
