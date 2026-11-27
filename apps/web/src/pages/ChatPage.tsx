import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Check, Copy, Link2, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { ChatThread } from "@/components/chat/ChatThread";
import { newMessageId, useAgentChat, type StreamFn } from "@/components/chat/useAgentChat";
import { ProductDetailSheet } from "@/components/ProductDetailSheet";
import { Button, Dialog } from "@/components/ui";
import { api, streamChat } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import type { Product } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Sugestões na voz de quem trabalha na loja (o chat público tem as do cliente) */
const STAFF_SUGGESTIONS = [
  "Quais produtos temos até R$ 100?",
  "Quais são as categorias do catálogo?",
  "Qual é o produto mais caro?",
  "O que indicar de presente até R$ 150?",
];

/** Chat da equipe: o histórico fica no servidor, por usuário. */
export function ChatPage() {
  useDocumentTitle("Assistente IA");
  const { user, ability } = useAuth();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [initialQuestion] = useState(() => params.get("pergunta") ?? "");
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [detail, setDetail] = useState<Product | null>(null);

  // A pergunta vinda de "Perguntar ao assistente" só preenche o campo: some da URL para não voltar no refresh
  useEffect(() => {
    if (params.has("pergunta")) setParams({}, { replace: true });
  }, [params, setParams]);

  const stream: StreamFn = useCallback((message, _history, handlers, signal) => streamChat(message, handlers, signal), []);
  const chat = useAgentChat(stream);
  const { setMessages } = chat;

  const history = useQuery({ queryKey: ["chat-history"], queryFn: api.chatHistory, staleTime: Infinity });
  useEffect(() => {
    if (history.data) setMessages(history.data.data.map((m) => ({ ...m, id: newMessageId(), status: "done" })));
  }, [history.data, setMessages]);

  const clear = useMutation({
    mutationFn: api.clearChat,
    onSuccess: () => {
      setMessages([]);
      queryClient.setQueryData(["chat-history"], { data: [] });
      setConfirmingClear(false);
      toast.success("Conversa apagada");
    },
    onError: (err) => toast.error(err.message),
  });

  return (
    <div className="flex h-[calc(100dvh-3.5rem-4.5rem)] flex-col lg:h-dvh">
      <div className="flex items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3 sm:px-6 dark:border-zinc-800">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white" aria-hidden>
            <Bot className="size-5" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold">Assistente {user?.companyName}</h1>
            <p className="truncate text-xs text-muted">Responde com dados reais do catálogo</p>
          </div>
        </div>
        <div className="flex shrink-0 gap-1">
          {ability.can("read", "PublicChat") && (
            <Button variant="ghost" size="sm" onClick={() => setSharing(true)}>
              <Link2 className="size-4" /> <span className="hidden sm:inline">Link para clientes</span>
              <span className="sm:hidden">Link</span>
            </Button>
          )}
          {chat.messages.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setConfirmingClear(true)} disabled={chat.busy} aria-label="Nova conversa">
              <RotateCcw className="size-4" /> <span className="hidden sm:inline">Nova conversa</span>
            </Button>
          )}
        </div>
      </div>

      <ChatThread
        messages={chat.messages}
        busy={chat.busy}
        loading={history.isPending}
        announcement={chat.announcement}
        onSend={(text) => void chat.send(text)}
        onStop={chat.stop}
        onOpenProduct={setDetail}
        userName={user?.name}
        suggestions={STAFF_SUGGESTIONS}
        emptyTitle="Como posso ajudar?"
        emptyDescription={`Pergunte sobre produtos, preços e categorias da ${user?.companyName}. É o mesmo assistente que atende os clientes pelo link público.`}
        initialInput={initialQuestion}
      />

      <ProductDetailSheet product={detail} onClose={() => setDetail(null)} />

      <Dialog
        open={confirmingClear}
        onClose={() => setConfirmingClear(false)}
        title="Começar uma nova conversa?"
        description="O histórico desta conversa será apagado, e o assistente não vai lembrar do que foi dito. Essa ação não pode ser desfeita."
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmingClear(false)}>
            Cancelar
          </Button>
          <Button variant="danger" loading={clear.isPending} onClick={() => clear.mutate()}>
            Apagar e recomeçar
          </Button>
        </div>
      </Dialog>

      <ShareDialog open={sharing} onClose={() => setSharing(false)} canToggle={ability.can("update", "PublicChat")} />
    </div>
  );
}

/** Link público do chat: qualquer cliente da empresa conversa com o assistente, sem login. */
function ShareDialog({ open, onClose, canToggle }: { open: boolean; onClose: () => void; canToggle: boolean }) {
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const company = useQuery({ queryKey: ["company"], queryFn: api.company, enabled: open });
  const settings = company.data?.data;
  const url = settings?.slug ? `${window.location.origin}/c/${settings.slug}` : "";

  const toggle = useMutation({
    mutationFn: (enabled: boolean) => api.setPublicChat(enabled),
    onSuccess: ({ data }) => {
      queryClient.setQueryData(["company"], { data });
      toast.success(data.publicChatEnabled ? "Chat público ligado" : "Chat público desligado: o link deixou de funcionar");
    },
    onError: (err) => toast.error(err.message),
  });

  const copy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Dialog open={open} onClose={onClose} title="Link para clientes" description="Quem tiver o link conversa com o assistente sobre o catálogo, sem precisar de conta.">
      {!settings ? (
        <div className="h-24 animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-800" />
      ) : (
        <div className="space-y-4">
          <div className={cn("flex items-center gap-2", !settings.publicChatEnabled && "opacity-50")}>
            <input
              readOnly
              value={url}
              aria-label="Link do chat público"
              onFocus={(e) => e.currentTarget.select()}
              className="h-10 min-w-0 flex-1 rounded-lg bg-zinc-50 px-3 text-sm ring-1 ring-inset ring-zinc-200 dark:bg-zinc-950 dark:ring-zinc-800"
            />
            <Button variant="secondary" onClick={copy} disabled={!settings.publicChatEnabled}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? "Copiado" : "Copiar"}
            </Button>
          </div>
          {settings.publicChatEnabled && (
            <a href={url} target="_blank" rel="noreferrer" className="inline-block text-sm font-medium text-brand-700 underline underline-offset-4 hover:text-brand-800 dark:text-brand-300">
              Abrir como cliente
            </a>
          )}
          <div className="flex items-start justify-between gap-4 rounded-xl bg-zinc-50 p-4 dark:bg-zinc-950/60">
            <div>
              <p className="text-sm font-medium">{settings.publicChatEnabled ? "Chat público ligado" : "Chat público desligado"}</p>
              <p className="mt-0.5 text-xs text-muted">
                {canToggle
                  ? "Desligado, o link responde que o chat não está disponível. Cada visitante tem um limite de mensagens por minuto."
                  : "Só o proprietário pode ligar ou desligar o link."}
              </p>
            </div>
            {canToggle && (
              <Switch checked={settings.publicChatEnabled} disabled={toggle.isPending} onChange={(v) => toggle.mutate(v)} label="Chat público" />
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}

function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn("relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-60", checked ? "bg-brand-700" : "bg-zinc-300 dark:bg-zinc-700")}
    >
      <span className={cn("inline-block size-5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-5.5" : "translate-x-0.5")} />
    </button>
  );
}
