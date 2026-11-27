import { Bot, Database, Loader2 } from "lucide-react";
import { Markdown } from "@/components/Markdown";
import { ProductImage } from "@/components/ProductImage";
import { TYPING_DOT_DELAYS_MS } from "@/lib/constants";
import type { ChatMessage, Product, ToolCall } from "@/lib/types";
import { cn, formatBRL, initials } from "@/lib/utils";

const TOOL_LABELS: Record<string, string> = {
  search_products: "Buscando produtos",
  get_product: "Consultando detalhes do produto",
  list_categories: "Listando categorias",
};

export function UserBubble({ message, name }: { message: ChatMessage; name?: string }) {
  return (
    <div className="flex animate-slide-up justify-end gap-3">
      <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-brand-700 px-4 py-2.5 text-sm text-white shadow-sm">{message.content}</div>
      {name && (
        <div className="hidden size-8 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-[11px] font-semibold text-zinc-700 sm:flex dark:bg-zinc-800 dark:text-zinc-200" aria-hidden>
          {initials(name)}
        </div>
      )}
    </div>
  );
}

export function AssistantBubble({ message, onOpenProduct }: { message: ChatMessage; onOpenProduct: (p: Product) => void }) {
  const thinking = message.status === "streaming" && !message.content;
  return (
    <div className="flex animate-slide-up gap-3">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white" aria-hidden>
        <Bot className="size-4" />
      </div>
      <div className="min-w-0 max-w-[85%] flex-1 space-y-3">
        {message.toolCalls && message.toolCalls.length > 0 && <ToolActivity calls={message.toolCalls} active={message.status === "streaming"} />}

        {thinking ? (
          !message.toolCalls?.length && (
            <div className="inline-flex items-center gap-1 rounded-2xl bg-white px-4 py-3 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800" aria-label="Digitando">
              {TYPING_DOT_DELAYS_MS.map((d) => (
                <span key={d} className="size-1.5 animate-typing rounded-full bg-zinc-400" style={{ animationDelay: `${d}ms` }} />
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
              <ProductMini key={p.id} product={p} onOpen={() => onOpenProduct(p)} />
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

/** Produto citado na resposta: abre o detalhe completo */
function ProductMini({ product, onOpen }: { product: Product; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex items-center gap-3 rounded-xl bg-white p-2 text-left ring-1 ring-zinc-200 transition hover:ring-brand-500/50 dark:bg-zinc-900 dark:ring-zinc-800"
      aria-label={`Ver detalhes de ${product.name}`}
    >
      <ProductImage src={product.imageUrl} name={product.name} category={product.category} className="size-12 shrink-0 rounded-lg" />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{product.name}</span>
        <span className="block text-xs text-muted">
          {product.category} · <span className="font-medium text-zinc-800 tabular-nums dark:text-zinc-200">{formatBRL(product.priceCents)}</span>
        </span>
      </span>
    </button>
  );
}
