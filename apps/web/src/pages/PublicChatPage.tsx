import { useQuery } from "@tanstack/react-query";
import { MessageSquareOff, Moon, RotateCcw, Sun } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router";
import { ChatThread } from "@/components/chat/ChatThread";
import { useAgentChat, type StreamFn } from "@/components/chat/useAgentChat";
import { ProductDetailSheet } from "@/components/ProductDetailSheet";
import { Button } from "@/components/ui";
import { api, ApiError, streamPublicChat } from "@/lib/api";
import { PUBLIC_CHAT_HISTORY_MAX_MESSAGES } from "@/lib/constants";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { useTheme } from "@/lib/theme";
import type { ChatMessage, Product } from "@/lib/types";

/** Sugestões na voz de quem compra */
const CUSTOMER_SUGGESTIONS = ["Quais categorias de produtos vocês têm?", "O que vocês têm até R$ 100?", "Qual é o produto mais caro?", "Me indica um presente legal?"];

/** A conversa fica só neste navegador (sessionStorage): some ao fechar a aba, e o servidor não grava nada. */
const storageKey = (slug: string) => `public-chat:${slug}`;
function loadConversation(slug: string): ChatMessage[] {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey(slug)) ?? "[]") as ChatMessage[];
    return Array.isArray(saved) ? saved.filter((m) => m.status === "done") : [];
  } catch {
    return [];
  }
}

/** Chat público da empresa: /c/:slug, sem login. Cada empresa tem um link único. */
export function PublicChatPage() {
  const { slug = "" } = useParams();
  const { theme, toggle } = useTheme();
  const [detail, setDetail] = useState<Product | null>(null);

  const company = useQuery({ queryKey: ["public-company", slug], queryFn: () => api.publicCompany(slug), retry: false });
  const name = company.data?.data.name;
  useDocumentTitle(name ? `Assistente ${name}` : "Assistente");

  // Só os últimos turnos vão como contexto (a API recusa mais que isso)
  const stream: StreamFn = useCallback(
    (message, history, handlers, signal) => streamPublicChat(slug, message, history.slice(-PUBLIC_CHAT_HISTORY_MAX_MESSAGES), handlers, signal),
    [slug],
  );
  // Lê o sessionStorage uma vez só (não a cada renderização)
  const [savedConversation] = useState(() => loadConversation(slug));
  const chat = useAgentChat(stream, savedConversation);

  useEffect(() => {
    sessionStorage.setItem(storageKey(slug), JSON.stringify(chat.messages.filter((m) => m.status === "done")));
  }, [slug, chat.messages]);

  if (company.isError) {
    const notFound = company.error instanceof ApiError && company.error.status === 404;
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-zinc-100 text-muted dark:bg-zinc-900" aria-hidden>
          <MessageSquareOff className="size-6" />
        </div>
        <h1 className="mt-4 text-xl font-semibold tracking-tight">{notFound ? "Chat não disponível" : "Não foi possível abrir o chat"}</h1>
        <p className="mt-1 max-w-sm text-sm text-muted">
          {notFound ? "Este link não existe ou a loja desativou o atendimento pelo assistente." : "Verifique sua internet e tente de novo."}
        </p>
        {!notFound && (
          <Button variant="secondary" className="mt-6" onClick={() => company.refetch()}>
            Tentar de novo
          </Button>
        )}
      </main>
    );
  }

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center justify-between gap-3 border-b border-zinc-200 bg-white px-4 py-3 sm:px-6 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="min-w-0">
          <h1 className="truncate font-semibold">{name ?? <span className="inline-block h-5 w-40 animate-pulse rounded bg-zinc-200 align-middle dark:bg-zinc-800" />}</h1>
          <p className="text-xs text-muted">Assistente virtual · responde com o catálogo da loja</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {chat.messages.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => chat.setMessages([])} disabled={chat.busy} aria-label="Nova conversa">
              <RotateCcw className="size-4" /> <span className="hidden sm:inline">Nova conversa</span>
            </Button>
          )}
          <Button variant="ghost" size="icon" onClick={toggle} aria-label={theme === "dark" ? "Usar tema claro" : "Usar tema escuro"}>
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>
        </div>
      </header>

      <ChatThread
        messages={chat.messages}
        busy={chat.busy}
        loading={company.isPending}
        announcement={chat.announcement}
        onSend={(text) => void chat.send(text)}
        onStop={chat.stop}
        onOpenProduct={setDetail}
        suggestions={CUSTOMER_SUGGESTIONS}
        emptyTitle="Olá! Como posso ajudar?"
        emptyDescription={`Pergunte sobre produtos, preços e categorias da ${name ?? "loja"}. As respostas vêm do catálogo da loja; confirme estoque e prazos com a loja.`}
        footer={<p className="mx-auto mt-1 max-w-3xl text-center text-xs text-muted">Respostas geradas por IA a partir do catálogo da loja · Balcão</p>}
      />

      <ProductDetailSheet product={detail} onClose={() => setDetail(null)} />
    </div>
  );
}
