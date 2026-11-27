import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, PackageOpen, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/AppLayout";
import { ProductFormDialog } from "@/components/ProductFormDialog";
import { ProductImage } from "@/components/ProductImage";
import { Badge, Button, Dialog, EmptyState, Input, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Product } from "@/lib/types";
import { cn, formatBRL } from "@/lib/utils";

export function ProductsPage() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const deferredSearch = useDeferredValue(search.trim());
  const [editing, setEditing] = useState<{ open: boolean; product: Product | null }>({ open: false, product: null });
  const [deleting, setDeleting] = useState<Product | null>(null);

  const products = useQuery({
    queryKey: ["products", deferredSearch, category],
    queryFn: () => api.listProducts({ search: deferredSearch, category: category ?? undefined }),
    placeholderData: (prev) => prev,
  });
  const categories = useQuery({ queryKey: ["categories"], queryFn: api.categories });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteProduct(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      toast.success("Produto removido");
      setDeleting(null);
    },
    onError: (err) => toast.error(err.message),
  });

  const list = products.data?.data ?? [];
  const total = categories.data?.data.reduce((sum, c) => sum + c.count, 0) ?? 0;
  const filtering = Boolean(deferredSearch || category);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
      <PageHeader
        title="Produtos"
        description={isAdmin ? `${total} produtos no catálogo. O assistente de IA consulta esta lista.` : `${total} produtos disponíveis no catálogo.`}
        actions={
          isAdmin ? (
            <Button onClick={() => setEditing({ open: true, product: null })}>
              <Plus className="size-4" /> Novo produto
            </Button>
          ) : (
            <Badge tone="neutral" className="gap-1.5 py-1">
              <Eye className="size-3.5" /> Somente leitura
            </Badge>
          )
        }
      />

      {/* Filtros */}
      <div className="mt-8 space-y-3">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome, descrição ou categoria" className="pl-9 pr-9" aria-label="Buscar produtos" />
          {search && (
            <button onClick={() => setSearch("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:text-zinc-700" aria-label="Limpar busca">
              <X className="size-4" />
            </button>
          )}
        </div>
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          <CategoryChip active={!category} onClick={() => setCategory(null)} label="Todas" count={total} />
          {categories.data?.data.map((c) => (
            <CategoryChip key={c.category} active={category === c.category} onClick={() => setCategory(category === c.category ? null : c.category)} label={c.category} count={c.count} />
          ))}
        </div>
      </div>

      {/* Lista */}
      <div className="mt-6">
        {products.isPending ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-72 rounded-2xl" />
            ))}
          </div>
        ) : products.isError ? (
          <EmptyState icon={<X />} title="Não foi possível carregar" description={products.error.message} action={<Button variant="secondary" onClick={() => products.refetch()}>Tentar de novo</Button>} />
        ) : list.length === 0 ? (
          filtering ? (
            <EmptyState icon={<Search />} title="Nada encontrado" description="Nenhum produto corresponde aos filtros." action={<Button variant="secondary" onClick={() => { setSearch(""); setCategory(null); }}>Limpar filtros</Button>} />
          ) : (
            <EmptyState
              icon={<PackageOpen />}
              title="Catálogo vazio"
              description={isAdmin ? "Cadastre o primeiro produto. O assistente de IA vai usá-lo na hora." : "Ainda não há produtos cadastrados."}
              action={isAdmin && <Button onClick={() => setEditing({ open: true, product: null })}><Plus className="size-4" /> Novo produto</Button>}
            />
          )
        ) : (
          <div className={cn("grid gap-4 transition-opacity sm:grid-cols-2 lg:grid-cols-3", products.isFetching && "opacity-70")}>
            {list.map((p) => (
              <ProductCard key={p.id} product={p} isAdmin={isAdmin} onEdit={() => setEditing({ open: true, product: p })} onDelete={() => setDeleting(p)} />
            ))}
          </div>
        )}
      </div>

      <ProductFormDialog
        open={editing.open}
        product={editing.product}
        categories={categories.data?.data.map((c) => c.category) ?? []}
        onClose={() => setEditing({ open: false, product: null })}
      />

      <Dialog open={!!deleting} onClose={() => setDeleting(null)} title="Remover produto?" description={`"${deleting?.name}" será removido do catálogo e o assistente deixará de oferecê-lo. Essa ação não pode ser desfeita.`}>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleting(null)}>Cancelar</Button>
          <Button variant="danger" loading={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id)}>
            <Trash2 className="size-4" /> Remover
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function CategoryChip({ active, onClick, label, count }: { active: boolean; onClick: () => void; label: string; count: number }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ring-1 ring-inset transition-colors",
        active
          ? "bg-zinc-900 text-white ring-zinc-900 dark:bg-white dark:text-zinc-900 dark:ring-white"
          : "bg-white text-zinc-700 ring-zinc-200 hover:bg-zinc-50 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-800 dark:hover:bg-zinc-800",
      )}
    >
      {label}
      <span className={cn("text-xs", active ? "opacity-70" : "text-zinc-400")}>{count}</span>
    </button>
  );
}

function ProductCard({ product, isAdmin, onEdit, onDelete }: { product: Product; isAdmin: boolean; onEdit: () => void; onDelete: () => void }) {
  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200/80 transition hover:shadow-lg hover:shadow-zinc-900/5 hover:ring-zinc-300 dark:bg-zinc-900 dark:ring-zinc-800 dark:hover:ring-zinc-700">
      <div className="relative aspect-[16/10] overflow-hidden">
        <ProductImage src={product.imageUrl} name={product.name} category={product.category} className="size-full transition duration-300 group-hover:scale-[1.03]" />
        <Badge className="absolute left-3 top-3 bg-white/90 backdrop-blur dark:bg-zinc-950/80">{product.category}</Badge>
        {isAdmin && (
          <div className="absolute right-3 top-3 flex gap-1 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
            <Button size="icon" variant="secondary" className="size-8 shadow-sm" onClick={onEdit} aria-label={`Editar ${product.name}`}>
              <Pencil className="size-3.5" />
            </Button>
            <Button size="icon" variant="secondary" className="size-8 text-red-600 shadow-sm dark:text-red-400" onClick={onDelete} aria-label={`Remover ${product.name}`}>
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-semibold leading-snug">{product.name}</h3>
        <p className="mt-1 line-clamp-2 flex-1 text-sm text-zinc-500 dark:text-zinc-400">{product.description || "Sem descrição."}</p>
        <p className="mt-3 text-lg font-semibold tabular-nums tracking-tight">{formatBRL(product.priceCents)}</p>
      </div>
    </article>
  );
}
