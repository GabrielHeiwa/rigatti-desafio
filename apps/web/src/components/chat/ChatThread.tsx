import { ArrowUp, Bot, Square } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Button, Skeleton } from "@/components/ui";
import { CHAT_MESSAGE_MAX_LENGTH } from "@/lib/constants";
import type { ChatMessage, Product } from "@/lib/types";
import { AssistantBubble, UserBubble } from "./ChatParts";

/**
 * Área de conversa (mensagens, estado vazio com sugestões e campo de envio).
 * Só apresenta: quem usa decide de onde vêm as mensagens e para onde vai o envio.
 */
export function ChatThread({
  messages,
  busy,
  loading = false,
  announcement,
  onSend,
  onStop,
  onOpenProduct,
  userName,
  suggestions,
  emptyTitle,
  emptyDescription,
  initialInput = "",
  footer,
}: {
  messages: ChatMessage[];
  busy: boolean;
  loading?: boolean;
  announcement: string;
  onSend: (text: string) => void;
  onStop: () => void;
  onOpenProduct: (p: Product) => void;
  userName?: string;
  suggestions: string[];
  emptyTitle: string;
  emptyDescription: ReactNode;
  /** Texto já preenchido no campo (ex.: "Perguntar ao assistente" sobre um produto) */
  initialInput?: string;
  footer?: ReactNode;
}) {
  const [input, setInput] = useState(initialInput);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  // Ao terminar uma resposta, o foco volta ao campo para a próxima pergunta
  useEffect(() => {
    if (!busy) inputRef.current?.focus();
  }, [busy]);

  const send = (text: string) => {
    if (!text.trim() || busy) return;
    setInput("");
    onSend(text);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    send(input);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send(input);
    }
  };

  const empty = !loading && messages.length === 0;

  return (
    <>
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
          {loading ? (
            <div className="space-y-4">
              <Skeleton className="ml-auto h-10 w-1/2" />
              <Skeleton className="h-24 w-3/4" />
            </div>
          ) : empty ? (
            <div className="flex flex-col items-center pt-8 text-center sm:pt-16">
              <div className="flex size-12 items-center justify-center rounded-full bg-brand-700 text-white" aria-hidden>
                <Bot className="size-6" />
              </div>
              <h2 className="mt-4 text-xl font-semibold tracking-tight">{emptyTitle}</h2>
              <p className="mt-1 max-w-md text-sm text-muted">{emptyDescription}</p>
              <div className="mt-8 grid w-full max-w-xl gap-2 sm:grid-cols-2">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    onClick={() => send(s)}
                    className="rounded-xl bg-white px-4 py-3 text-left text-sm text-zinc-700 ring-1 ring-zinc-200 transition hover:ring-brand-500/50 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-800"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (m.role === "user" ? <UserBubble key={m.id} message={m} name={userName} /> : <AssistantBubble key={m.id} message={m} onOpenProduct={onOpenProduct} />))
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      <div className="border-t border-zinc-200 bg-zinc-50/80 px-4 py-3 backdrop-blur sm:px-6 dark:border-zinc-800 dark:bg-zinc-950/80">
        <form onSubmit={submit} className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl bg-white p-2 ring-1 ring-zinc-200 focus-within:ring-2 focus-within:ring-brand-500 dark:bg-zinc-900 dark:ring-zinc-800">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
            maxLength={CHAT_MESSAGE_MAX_LENGTH}
            placeholder="Pergunte sobre os produtos..."
            aria-label="Mensagem"
            className="max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-2 text-sm outline-none placeholder:text-muted [field-sizing:content]"
            autoFocus
          />
          {busy ? (
            <Button type="button" size="icon" variant="secondary" onClick={onStop} aria-label="Parar resposta">
              <Square className="size-3.5 fill-current" />
            </Button>
          ) : (
            <Button type="submit" size="icon" disabled={!input.trim()} aria-label="Enviar">
              <ArrowUp className="size-4" />
            </Button>
          )}
        </form>
        {/* Dica de teclado só onde há teclado físico */}
        <p className="mx-auto mt-2 max-w-3xl text-center text-xs text-muted [@media(hover:none)]:hidden">Enter envia · Shift+Enter quebra linha</p>
        {footer}
      </div>
    </>
  );
}
