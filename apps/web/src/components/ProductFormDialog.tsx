import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Link2, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type { Product, ProductInput } from "@/lib/types";
import { CurrencyInput } from "./CurrencyInput";
import { ProductImage } from "./ProductImage";
import { Button, Dialog, Field, Input, Textarea } from "./ui";
import { PRODUCT_PRICE_MAX_CENTS } from "@/lib/constants";

interface Props {
  open: boolean;
  product: Product | null; // null = criar
  categories: string[];
  onClose: () => void;
}

interface FormState {
  name: string;
  description: string;
  priceCents: number | null;
  category: string;
  imageUrl: string;
}

/** Campos que exibem erro inline (chave usada em `errors`) */
const FORM_FIELDS = new Set(["name", "description", "price", "category", "imageUrl"]);

const empty: FormState = { name: "", description: "", priceCents: null, category: "", imageUrl: "" };

export function ProductFormDialog({ open, product, categories, onClose }: Props) {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<FormState>(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(
      product
        ? {
            name: product.name,
            description: product.description,
            priceCents: product.priceCents,
            category: product.category,
            imageUrl: product.imageUrl ?? "",
          }
        : empty,
    );
  }, [open, product]);

  const upload = useMutation({
    mutationFn: api.uploadImage,
    onSuccess: ({ data }) => setForm((f) => ({ ...f, imageUrl: data.url })),
    onError: (err) => toast.error(err.message),
  });

  const save = useMutation({
    mutationFn: (input: ProductInput) => (product ? api.updateProduct(product.id, input) : api.createProduct(input)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      toast.success(product ? "Produto atualizado" : "Produto criado");
      onClose();
    },
    onError: (err) => {
      if (err instanceof ApiError && err.details?.length) {
        const byField = Object.fromEntries(err.details.map((d) => [d.path === "priceCents" ? "price" : d.path, d.message]));
        setErrors(byField);
        // Erro sem campo correspondente no formulário: mostra em toast para não sumir
        const orphan = err.details.find((d) => !FORM_FIELDS.has(d.path === "priceCents" ? "price" : d.path));
        if (orphan) toast.error(orphan.message);
      } else toast.error(err.message);
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { priceCents } = form;
    const local: Record<string, string> = {};
    if (!form.name.trim()) local.name = "Informe o nome";
    else if (form.name.trim().length < 2) local.name = "O nome precisa ter ao menos 2 caracteres";
    if (priceCents === null) local.price = "Informe o preço";
    if (!form.category.trim()) local.category = "Informe a categoria";
    setErrors(local);
    if (Object.keys(local).length) return;

    save.mutate({
      name: form.name.trim(),
      description: form.description.trim(),
      priceCents: priceCents!,
      category: form.category.trim(),
      imageUrl: form.imageUrl.trim() || null,
    });
  };

  const set = (key: "name" | "description" | "category" | "imageUrl") => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={product ? "Editar produto" : "Novo produto"}
      description={product ? "As alterações já valem para o assistente de IA." : "O produto fica disponível na hora para o assistente."}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="flex gap-4">
          <div className="relative size-24 shrink-0 overflow-hidden rounded-xl ring-1 ring-zinc-200 dark:ring-zinc-800">
            <ProductImage src={form.imageUrl || null} name={form.name} category={form.category || "x"} className="size-full" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => fileRef.current?.click()} loading={upload.isPending}>
                <ImagePlus className="size-4" /> Enviar imagem
              </Button>
              {form.imageUrl && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setForm((f) => ({ ...f, imageUrl: "" }))}>
                  <Trash2 className="size-4" /> Remover
                </Button>
              )}
            </div>
            <div className="relative">
              <Link2 className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
              <Input
                aria-label="URL da imagem"
                placeholder="ou cole a URL da imagem"
                value={form.imageUrl}
                onChange={set("imageUrl")}
                className="h-9 pl-8 text-sm"
                aria-invalid={!!errors.imageUrl}
              />
            </div>
            {errors.imageUrl && <p className="text-xs text-red-600">{errors.imageUrl}</p>}
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) upload.mutate(file);
                e.target.value = "";
              }}
            />
          </div>
        </div>

        <Field label="Nome" htmlFor="p-name" error={errors.name}>
          <Input id="p-name" value={form.name} onChange={set("name")} autoFocus aria-invalid={!!errors.name} />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Preço" htmlFor="p-price" error={errors.price}>
            <CurrencyInput
              id="p-price"
              placeholder="R$ 0,00"
              value={form.priceCents}
              onValueChange={(priceCents) => setForm((f) => ({ ...f, priceCents }))}
              max={PRODUCT_PRICE_MAX_CENTS}
              aria-invalid={!!errors.price}
            />
          </Field>
          <Field label="Categoria" htmlFor="p-category" error={errors.category}>
            <Input id="p-category" list="category-options" value={form.category} onChange={set("category")} aria-invalid={!!errors.category} />
            <datalist id="category-options">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
        </div>

        <Field label="Descrição" htmlFor="p-description" error={errors.description} hint="O assistente usa a descrição para responder os clientes.">
          <Textarea id="p-description" rows={3} value={form.description} onChange={set("description")} />
        </Field>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={save.isPending}>
            {product ? "Salvar alterações" : "Criar produto"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
