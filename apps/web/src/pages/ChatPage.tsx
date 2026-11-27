import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowUp, Bot, Database, Loader2, RotateCcw, Square } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { Markdown } from "@/components/Markdown";
import { ProductImage } from "@/components/ProductImage";
import { Button, Skeleton } from "@/components/ui";
import { api, streamChat } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { ChatMessage, Product, ToolCall } from "@/lib/types";
import { cn, formatBRL, initials } from "@/lib/utils";

const SUGGESTIONS = [
  "Quais categorias de produtos vocês têm?",
  "O que vocês têm até R$ 100?",
  "Qual é o produto mais caro do catálogo?",
  "Me indica um presente legal?",
];

const TOOL_LABELS: Record<string, string> = {
  search_products: "Buscando produtos",
  get_product: "Consultando detalhes do produto",
  list_categories: "Listando categorias",
};

let idCounter = 0;
const newId = () => `m${Date.now()}-${idCounter++}`;

export function ChatPage() {
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const history = useQuery({ queryKey: ["chat-history"], queryFn: api.chatHistory, staleTime: Infinity });
  useEffect(() => {
    if (history.data) setMessages(history.data.data.map((m) => ({ ...m, id: newId(), status: "done" })));
  }, [history.data]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const clear = useMutation({
    mutationFn: api.clearChat,
    onSuccess: () => {
      setMessages([]);
      inputRef.current?.focus();
    },
    onError: (err) => toast.error(err.message),
  });

  const patchAssistant = (id: string, fn: (m: ChatMessage) => ChatMessage) =>
    setMessages((all) => all.map((m) => (m.id === id ? fn(m) : m)));

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setInput("");
    setBusy(true);

    const assistantId = newId();
    setMessages((all) => [
      ...all,
      { id: newId(), role: "user", content: message, products: [], status: "done" },
      { id: assistantId, role: "assistant", content: "", products: [], toolCalls: [], status: "streaming" },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await streamChat(
        message,
        {
          onText: (delta) => patchAssistant(assistantId, (m) => ({ ...m, content: m.content + delta })),
          onToolCall: (call) => patchAssistant(assistantId, (m) => ({ ...m, toolCalls: [...(m.toolCalls ?? []), call] })),
          onDone: (result) =>
            patchAssistant(assistantId, (m) => ({ ...m, content: result.reply, products: result.products, toolCalls: result.toolCalls, status: "done" })),
          onError: (msg) => patchAssistant(assistantId, (m) => ({ ...m, content: m.content || msg, status: "error" })),
        },
        controller.signal,
      );
    } finally {
      // Interrompido (ou qualquer falha): fecha a bolha com o que chegou e libera o campo
      patchAssistant(assistantId, (m) => (m.status === "streaming" ? { ...m, status: "done", content: m.content || "(resposta interrompida)" } : m));
      setBusy(false);
      abortRef.current = null;
      inputRef.current?.focus();
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send(input);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send(input);
    }
  };

  const empty = !history.isPending && messages.length === 0;

  return (
    <div className="flex h-[calc(100dvh-3.5rem-4.5rem)] flex-col lg:h-dvh">
      {/* Cabeçalho */}
      <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 sm:px-6 dark:border-zinc-800">
        <div className="flex items-center gap-3">
          <div className="relative flex size-9 items-center justify-center rounded-full bg-brand-700 text-white">
            <Bot className="size-5" />
            <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-zinc-950" />
          </div>
          <div>
            <h1 className="text-sm font-semibold">Assistente {user?.companyName}</h1>
            <p className="text-xs text-zinc-500">Responde com dados reais do catálogo</p>
          </div>
        </div>
        {messages.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => clear.mutate()} disabled={busy} loading={clear.isPending}>
            <RotateCcw className="size-4" /> Nova conversa
          </Button>
        )}
      </div>

      {/* Mensagens */}
      <div className="flex-1 overflow-y-auto" aria-live="polite">
        <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
          {history.isPending ? (
            <div className="space-y-4">
              <Skeleton className="ml-auto h-10 w-1/2" />
              <Skeleton className="h-24 w-3/4" />
            </div>
          ) : empty ? (
            <div className="flex flex-col items-center pt-8 text-center sm:pt-16">
              <div className="flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 ring-1 ring-brand-600/10 dark:bg-brand-900/30 dark:text-brand-300">
                <Bot className="size-7" />
              </div>
              <h2 className="mt-4 text-xl font-semibold tracking-tight">Como posso ajudar?</h2>
              <p className="mt-1 max-w-md text-sm text-zinc-500">
                Pergunte sobre produtos, preços e categorias da {user?.companyName}. O assistente consulta o catálogo em tempo real.
              </p>
              <div className="mt-8 grid w-full max-w-xl gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => void send(s)}
                    className="rounded-xl bg-white px-4 py-3 text-left text-sm text-zinc-700 ring-1 ring-zinc-200 transition hover:ring-brand-500/50 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-800"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (m.role === "user" ? <UserBubble key={m.id} message={m} name={user?.name ?? ""} /> : <AssistantBubble key={m.id} message={m} />))
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Campo de mensagem */}
      <div className="border-t border-zinc-200 bg-zinc-50/80 px-4 py-3 backdrop-blur sm:px-6 dark:border-zinc-800 dark:bg-zinc-950/80">
        <form onSubmit={submit} className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl bg-white p-2 ring-1 ring-zinc-200 focus-within:ring-2 focus-within:ring-brand-500 dark:bg-zinc-900 dark:ring-zinc-800">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
            maxLength={2000}
            placeholder="Pergunte sobre os produtos..."
            aria-label="Mensagem"
            className="max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-2 text-sm outline-none placeholder:text-zinc-400 [field-sizing:content]"
            autoFocus
          />
          {busy ? (
            <Button type="button" size="icon" variant="secondary" onClick={() => abortRef.current?.abort()} aria-label="Parar resposta">
              <Square className="size-3.5 fill-current" />
            </Button>
          ) : (
            <Button type="submit" size="icon" disabled={!input.trim()} aria-label="Enviar">
              <ArrowUp className="size-4" />
            </Button>
          )}
        </form>
        <p className="mx-auto mt-2 max-w-3xl text-center text-[11px] text-zinc-400">Enter envia · Shift+Enter quebra linha</p>
      </div>
    </div>
  );
}

function UserBubble({ message, name }: { message: ChatMessage; name: string }) {
  return (
    <div className="flex animate-slide-up justify-end gap-3">
      <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-brand-700 px-4 py-2.5 text-sm text-white shadow-sm dark:bg-brand-600">
        {message.content}
      </div>
      <div className="hidden size-8 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-[11px] font-semibold text-zinc-700 sm:flex dark:bg-zinc-800 dark:text-zinc-200">
        {initials(name)}
      </div>
    </div>
  );
}

function AssistantBubble({ message }: { message: ChatMessage }) {
  const thinking = message.status === "streaming" && !message.content;
  return (
    <div className="flex animate-slide-up gap-3">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white">
        <Bot className="size-4" />
      </div>
      <div className="min-w-0 max-w-[85%] flex-1 space-y-3">
        {message.toolCalls && message.toolCalls.length > 0 && <ToolActivity calls={message.toolCalls} active={message.status === "streaming"} />}

        {thinking ? (
          !message.toolCalls?.length && (
            <div className="inline-flex items-center gap-1 rounded-2xl bg-white px-4 py-3 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
              {[0, 150, 300].map((d) => (
                <span key={d} className="size-1.5 animate-bounce rounded-full bg-zinc-400" style={{ animationDelay: `${d}ms` }} />
              ))}
            </div>
          )
        ) : (
          <div
            className={cn(
              "rounded-2xl rounded-tl-md bg-white px-4 py-3 text-sm ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800",
              message.status === "error" && "bg-red-50 text-red-700 ring-red-200 dark:bg-red-950/30 dark:text-red-300 dark:ring-red-900",
            )}
          >
            <Markdown text={message.content} />
            {message.status === "streaming" && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-brand-500 align-middle" />}
          </div>
        )}

        {message.products.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {message.products.map((p) => (
              <ProductMini key={p.id} product={p} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ToolActivity({ calls, active }: { calls: ToolCall[]; active: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {calls.map((call, i) => {
        const running = active && i === calls.length - 1;
        const query = (call.input as { query?: string })?.query;
        return (
          <span key={i} className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-1 text-xs text-zinc-600 dark:bg-zinc-800/80 dark:text-zinc-400">
            {running ? <Loader2 className="size-3 animate-spin" /> : <Database className="size-3" />}
            {TOOL_LABELS[call.name] ?? call.name}
            {query && <span className="font-medium text-zinc-800 dark:text-zinc-200">“{query}”</span>}
          </span>
        );
      })}
    </div>
  );
}

function ProductMini({ product }: { product: Product }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-white p-2 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
      <ProductImage src={product.imageUrl} name={product.name} category={product.category} className="size-12 shrink-0 rounded-lg" />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{product.name}</p>
        <p className="text-xs text-zinc-500">
          {product.category} · <span className="font-medium text-zinc-800 tabular-nums dark:text-zinc-200">{formatBRL(product.priceCents)}</span>
        </p>
      </div>
    </div>
  );
}
