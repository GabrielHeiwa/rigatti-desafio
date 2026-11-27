import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, LayoutGrid, List, PackageOpen, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/AppLayout";
import { ProductDetailSheet } from "@/components/ProductDetailSheet";
import { ProductFormDialog } from "@/components/ProductFormDialog";
import { ProductImage } from "@/components/ProductImage";
import { Badge, Button, Dialog, EmptyState, Input, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PRODUCTS_PAGE_SIZE, PRODUCTS_SKELETON_COUNT, PRODUCTS_VIEW_STORAGE_KEY } from "@/lib/constants";
import type { Product } from "@/lib/types";
import { cn, formatBRL } from "@/lib/utils";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

type View = "grid" | "list";
type Sort = "recent" | "name" | "price-asc" | "price-desc";

const SORT_LABELS: Record<Sort, string> = {
  recent: "Mais recentes",
  name: "Nome (A–Z)",
  "price-asc": "Menor preço",
  "price-desc": "Maior preço",
};


/** Lista no celular (cabe mais na tela), grade no desktop; a escolha do usuário fica salva. */
function initialView(): View {
  const saved = localStorage.getItem(PRODUCTS_VIEW_STORAGE_KEY);
  if (saved === "grid" || saved === "list") return saved;
  return window.matchMedia("(max-width: 639px)").matches ? "list" : "grid";
}

export function ProductsPage() {
  useDocumentTitle("Produtos");
  const { ability } = useAuth();
  const canManage = ability.can("update", "Product");
  const queryClient = useQueryClient();

  // Filtros na URL: sobrevivem ao recarregar e podem ser compartilhados
  const [params, setParams] = useSearchParams();
  const category = params.get("categoria");
  const sort: Sort = (params.get("ordem") as Sort) in SORT_LABELS ? (params.get("ordem") as Sort) : "recent";
  const [search, setSearch] = useState(params.get("busca") ?? "");
  const deferredSearch = useDeferredValue(search.trim());
  const [view, setView] = useState<View>(initialView);

  const updateParam = (key: string, value: string | null) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  useEffect(() => {
    updateParam("busca", deferredSearch || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deferredSearch]);

  const changeView = (next: View) => {
    setView(next);
    localStorage.setItem(PRODUCTS_VIEW_STORAGE_KEY, next);
  };

  const [editing, setEditing] = useState<{ open: boolean; product: Product | null }>({ open: false, product: null });
  const [deleting, setDeleting] = useState<Product | null>(null);
  const [detail, setDetail] = useState<Product | null>(null);
  const openNew = () => setEditing({ open: true, product: null });

  // Ordenação e paginação no servidor: valem para o catálogo inteiro, não só para o que já foi carregado
  const products = useInfiniteQuery({
    queryKey: ["products", deferredSearch, category, sort],
    queryFn: ({ pageParam }) =>
      api.listProducts({ search: deferredSearch, category: category ?? undefined, sort, page: pageParam, pageSize: PRODUCTS_PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.page * last.meta.pageSize < last.meta.total ? last.meta.page + 1 : undefined),
    placeholderData: keepPreviousData,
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

  const list = useMemo(() => products.data?.pages.flatMap((p) => p.data) ?? [], [products.data]);
  const matching = products.data?.pages[0]?.meta.total ?? 0;
  const total = categories.data?.data.reduce((sum, c) => sum + c.count, 0) ?? 0;
  const filtering = Boolean(deferredSearch || category);
  const clearFilters = () => {
    setSearch("");
    setParams(new URLSearchParams(sort === "recent" ? {} : { ordem: sort }), { replace: true });
  };

  const actions = canManage ? { onEdit: (p: Product) => setEditing({ open: true, product: p }), onDelete: (p: Product) => setDeleting(p) } : null;
  // Do detalhe para editar/remover: fecha a gaveta antes de abrir o modal
  const fromDetail = (fn: (p: Product) => void) => (p: Product) => {
    setDetail(null);
    fn(p);
  };

  return (
    // pb-24 no celular: espaço para o botão flutuante não cobrir o último produto
    <div className={cn("mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10", canManage && "pb-24 sm:pb-6")}>
      <PageHeader
        title="Produtos"
        description={canManage ? `${total} produtos no catálogo. O assistente de IA consulta esta lista.` : `${total} produtos disponíveis no catálogo.`}
        actionsClassName={canManage ? "hidden sm:flex" : undefined}
        actions={
          canManage ? (
            <Button onClick={openNew}>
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
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 basis-64 sm:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, descrição ou categoria"
              className="pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden"
              aria-label="Buscar produtos"
            />
            {search && (
              <button onClick={() => setSearch("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted hover:text-zinc-900 dark:hover:text-zinc-100" aria-label="Limpar busca">
                <X className="size-4" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 sm:ml-auto">
            <label className="sr-only" htmlFor="sort">
              Ordenar por
            </label>
            <select
              id="sort"
              value={sort}
              onChange={(e) => updateParam("ordem", e.target.value === "recent" ? null : e.target.value)}
              className="h-10 rounded-lg bg-white pl-3 pr-8 text-sm ring-1 ring-inset ring-zinc-200 focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-zinc-900 dark:ring-zinc-800"
            >
              {(Object.keys(SORT_LABELS) as Sort[]).map((s) => (
                <option key={s} value={s}>
                  {SORT_LABELS[s]}
                </option>
              ))}
            </select>
            <ViewToggle view={view} onChange={changeView} />
          </div>
        </div>
        {/* No celular os chips rolam para o lado: a borda direita esmaece para indicar que há mais */}
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)] sm:[mask-image:none] sm:flex-wrap">
          <CategoryChip active={!category} onClick={() => updateParam("categoria", null)} label="Todas" count={total} />
          {categories.data?.data.map((c) => (
            <CategoryChip key={c.category} active={category === c.category} onClick={() => updateParam("categoria", category === c.category ? null : c.category)} label={c.category} count={c.count} />
          ))}
          <span className="w-6 shrink-0 sm:hidden" aria-hidden />
        </div>
      </div>

      {/* Lista */}
      {deferredSearch && !products.isPending && list.length > 0 && (
        <p className="mt-4 text-sm text-muted" role="status">
          {matching} {matching === 1 ? "resultado" : "resultados"} para “{deferredSearch}”
        </p>
      )}
      <div className={deferredSearch ? "mt-3" : "mt-6"}>
        {products.isPending ? (
          view === "grid" ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: PRODUCTS_SKELETON_COUNT }).map((_, i) => (
                <Skeleton key={i} className="h-72 rounded-2xl" />
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              {Array.from({ length: PRODUCTS_SKELETON_COUNT }).map((_, i) => (
                <Skeleton key={i} className="h-16" />
              ))}
            </div>
          )
        ) : products.isError ? (
          <EmptyState icon={<X />} title="Não foi possível carregar os produtos" description="Verifique sua conexão e tente de novo." action={<Button variant="secondary" onClick={() => products.refetch()}>Tentar de novo</Button>} />
        ) : list.length === 0 ? (
          filtering ? (
            <EmptyState
              icon={<Search />}
              title="Nada encontrado"
              description={deferredSearch ? `Nenhum produto com "${deferredSearch}"${category ? ` em ${category}` : ""}.` : `Nenhum produto em ${category}.`}
              action={<Button variant="secondary" onClick={clearFilters}>Limpar filtros</Button>}
            />
          ) : (
            <EmptyState
              icon={<PackageOpen />}
              title="Catálogo vazio"
              description={canManage ? "Cadastre o primeiro produto. O assistente de IA vai usá-lo na hora." : "Ainda não há produtos cadastrados."}
              action={canManage && <Button onClick={openNew}><Plus className="size-4" /> Novo produto</Button>}
            />
          )
        ) : view === "grid" ? (
          <div className={cn("grid gap-4 transition-opacity sm:grid-cols-2 lg:grid-cols-3", products.isFetching && !products.isFetchingNextPage && "opacity-70")}>
            {list.map((p) => (
              <ProductCard key={p.id} product={p} actions={actions} onOpen={() => setDetail(p)} />
            ))}
          </div>
        ) : (
          <ul className={cn("divide-y divide-zinc-100 overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200/80 transition-opacity dark:divide-zinc-800 dark:bg-zinc-900 dark:ring-zinc-800", products.isFetching && !products.isFetchingNextPage && "opacity-70")}>
            {list.map((p) => (
              <ProductRow key={p.id} product={p} actions={actions} onOpen={() => setDetail(p)} />
            ))}
          </ul>
        )}
        {products.hasNextPage && (
          <div className="mt-6 flex flex-col items-center gap-2">
            <Button variant="secondary" onClick={() => products.fetchNextPage()} loading={products.isFetchingNextPage}>
              Carregar mais
            </Button>
            <p className="text-xs text-muted">
              Mostrando {list.length} de {matching}
            </p>
          </div>
        )}
      </div>

      {/* Celular: ação principal ao alcance do polegar, acima da barra de abas */}
      {canManage && (
        <Button onClick={openNew} className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] right-4 z-10 h-12 rounded-full px-5 shadow-lg shadow-zinc-900/20 sm:hidden">
          <Plus className="size-5" /> Novo produto
        </Button>
      )}

      <ProductDetailSheet
        product={detail}
        onClose={() => setDetail(null)}
        onEdit={actions ? fromDetail(actions.onEdit) : undefined}
        onDelete={actions ? fromDetail(actions.onDelete) : undefined}
        askHref={(p) => `/chat?pergunta=${encodeURIComponent(`Me fale mais sobre "${p.name}"`)}`}
        showDocuments
      />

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

type RowActions = { onEdit: (p: Product) => void; onDelete: (p: Product) => void } | null;

function ViewToggle({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  const options = [
    { value: "grid" as const, label: "Grade", icon: LayoutGrid },
    { value: "list" as const, label: "Lista", icon: List },
  ];
  return (
    <div className="flex rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900" role="group" aria-label="Modo de exibição">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={view === o.value}
          aria-label={o.label}
          title={o.label}
          className={cn(
            "flex size-8 items-center justify-center rounded-md transition-colors",
            view === o.value ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100",
          )}
        >
          <o.icon className="size-4" />
        </button>
      ))}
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
          ? "bg-zinc-900 text-white ring-zinc-900 dark:bg-zinc-200 dark:text-zinc-900 dark:ring-zinc-200"
          : "bg-white text-zinc-700 ring-zinc-200 hover:bg-zinc-50 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-800 dark:hover:bg-zinc-800",
      )}
    >
      {label}
      <span className={cn("text-xs tabular-nums", active ? "opacity-80" : "text-muted")}>{count}</span>
    </button>
  );
}

/** O nome é o botão que abre o detalhe; o ::after dele cobre o card inteiro (as ações ficam por cima). */
const STRETCHED = "text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-2xl focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand-500";

function ProductCard({ product, actions, onOpen }: { product: Product; actions: RowActions; onOpen: () => void }) {
  return (
    <article className="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200/80 transition hover:shadow-lg hover:shadow-zinc-900/5 hover:ring-zinc-300 dark:bg-zinc-900 dark:ring-zinc-800 dark:hover:ring-zinc-700">
      <div className="relative aspect-[16/10] overflow-hidden">
        <ProductImage src={product.imageUrl} name={product.name} category={product.category} className="size-full transition duration-300 group-hover:scale-[1.03]" />
        <Badge className="absolute left-3 top-3 bg-white/90 backdrop-blur dark:bg-zinc-950/80">{product.category}</Badge>
        {actions && (
          // Com mouse: aparecem no hover ou no foco do teclado. Em tela de toque (sem hover): sempre visíveis.
          <div className="absolute right-3 top-3 z-10 flex gap-1 transition [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100">
            <Button size="icon" variant="secondary" className="size-9 shadow-sm" onClick={() => actions.onEdit(product)} aria-label={`Editar ${product.name}`}>
              <Pencil className="size-4" />
            </Button>
            <Button size="icon" variant="secondary" className="size-9 text-red-600 shadow-sm dark:text-red-400" onClick={() => actions.onDelete(product)} aria-label={`Remover ${product.name}`}>
              <Trash2 className="size-4" />
            </Button>
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h2 className="font-semibold leading-snug [text-wrap:balance]">
          <button type="button" onClick={onOpen} className={STRETCHED}>
            {product.name}
          </button>
        </h2>
        <p className="mt-1 line-clamp-2 flex-1 text-sm text-muted">{product.description || "Sem descrição."}</p>
        <p className="mt-3 text-lg font-semibold tabular-nums tracking-tight">{formatBRL(product.priceCents)}</p>
      </div>
    </article>
  );
}

/** Linha densa para operar o catálogo: tudo à vista, ações sempre visíveis. */
function ProductRow({ product, actions, onOpen }: { product: Product; actions: RowActions; onOpen: () => void }) {
  return (
    <li className="relative flex cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors hover:bg-zinc-50 sm:gap-4 sm:px-4 dark:hover:bg-zinc-800/40">
      <ProductImage src={product.imageUrl} name={product.name} category={product.category} className="size-12 shrink-0 rounded-lg sm:size-14" />
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-sm font-semibold sm:text-base" title={product.name}>
          <button type="button" onClick={onOpen} className={STRETCHED.replaceAll("rounded-2xl", "rounded-none")}>
            {product.name}
          </button>
        </h2>
        <p className="truncate text-xs text-muted sm:text-sm">
          <span className="sm:hidden">{product.category} · </span>
          <span className="hidden sm:inline">{product.description || "Sem descrição."}</span>
          <span className="font-medium text-zinc-900 tabular-nums sm:hidden dark:text-zinc-100">{formatBRL(product.priceCents)}</span>
        </p>
      </div>
      {/* Coluna de largura fixa: os preços ficam alinhados mesmo com categorias de tamanhos diferentes */}
      <span className="hidden w-28 shrink-0 md:block">
        <Badge>{product.category}</Badge>
      </span>
      <p className="hidden w-28 shrink-0 text-right font-semibold tabular-nums sm:block">{formatBRL(product.priceCents)}</p>
      {actions && (
        <div className="relative z-10 flex shrink-0 gap-0.5">
          <Button size="icon" variant="ghost" className="size-9" onClick={() => actions.onEdit(product)} aria-label={`Editar ${product.name}`}>
            <Pencil className="size-4" />
          </Button>
          <Button size="icon" variant="ghost" className="size-9 text-red-600 dark:text-red-400" onClick={() => actions.onDelete(product)} aria-label={`Remover ${product.name}`}>
            <Trash2 className="size-4" />
          </Button>
        </div>
      )}
    </li>
  );
}
