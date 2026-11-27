import { MessageSquareText, Pencil, Trash2 } from "lucide-react";
import { Link } from "react-router";
import { ProductDocumentsList } from "./ProductDocuments";
import { ProductImage } from "./ProductImage";
import { Badge, Button, Sheet } from "./ui";
import type { Product } from "@/lib/types";
import { formatBRL } from "@/lib/utils";

/**
 * Detalhe do produto: descrição completa, preço e categoria, sem sair da lista.
 * Usado no catálogo e nos dois chats. Editar/Remover só aparecem para quem pode gerenciar.
 */
export function ProductDetailSheet({
  product,
  onClose,
  onEdit,
  onDelete,
  askHref,
  showDocuments = false,
}: {
  product: Product | null;
  onClose: () => void;
  onEdit?: (p: Product) => void;
  onDelete?: (p: Product) => void;
  /** Link para perguntar ao assistente sobre o produto (no chat da equipe) */
  askHref?: (p: Product) => string;
  /** Mostra os documentos anexados (só no painel logado; no chat público, não) */
  showDocuments?: boolean;
}) {
  return (
    <Sheet open={!!product} onClose={onClose} label={product ? `Detalhes de ${product.name}` : "Detalhes do produto"}>
      {product && (
        <article>
          <ProductImage src={product.imageUrl} name={product.name} category={product.category} className="aspect-[4/3] w-full" />
          <div className="space-y-4 p-6">
            <div>
              <Badge>{product.category}</Badge>
              <h2 className="mt-2 text-xl font-semibold tracking-tight [text-wrap:balance]">{product.name}</h2>
              <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{formatBRL(product.priceCents)}</p>
            </div>
            <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">{product.description || "Sem descrição."}</p>
            {showDocuments && <ProductDocumentsList productId={product.id} />}

            {(onEdit || onDelete || askHref) && (
              <div className="flex flex-wrap gap-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
                {askHref && (
                  <Link
                    to={askHref(product)}
                    onClick={onClose}
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-white px-4 text-sm font-medium text-zinc-800 ring-1 ring-inset ring-zinc-200 hover:bg-zinc-50 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-zinc-800 dark:hover:bg-zinc-800"
                  >
                    <MessageSquareText className="size-4" /> Perguntar ao assistente
                  </Link>
                )}
                {onEdit && (
                  <Button variant="secondary" onClick={() => onEdit(product)}>
                    <Pencil className="size-4" /> Editar
                  </Button>
                )}
                {onDelete && (
                  <Button variant="ghost" className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40" onClick={() => onDelete(product)}>
                    <Trash2 className="size-4" /> Remover
                  </Button>
                )}
              </div>
            )}
          </div>
        </article>
      )}
    </Sheet>
  );
}
