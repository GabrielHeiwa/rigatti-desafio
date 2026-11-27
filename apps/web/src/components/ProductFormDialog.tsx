import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Link2, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type { Product, ProductInput } from "@/lib/types";
import { centsToInput, parseBRLToCents } from "@/lib/utils";
import { ProductImage } from "./ProductImage";
import { Button, Dialog, Field, Input, Textarea } from "./ui";

interface Props {
  open: boolean;
  product: Product | null; // null = criar
  categories: string[];
  onClose: () => void;
}

const empty = { name: "", description: "", price: "", category: "", imageUrl: "" };

export function ProductFormDialog({ open, product, categories, onClose }: Props) {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(
      product
        ? {
            name: product.name,
            description: product.description,
            price: centsToInput(product.priceCents),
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
      if (err instanceof ApiError && err.details) {
        setErrors(Object.fromEntries(err.details.map((d) => [d.path === "priceCents" ? "price" : d.path, d.message])));
      } else toast.error(err.message);
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const priceCents = parseBRLToCents(form.price);
    const local: Record<string, string> = {};
    if (form.name.trim().length < 2) local.name = "Informe o nome (mín. 2 caracteres)";
    if (priceCents === null) local.price = "Preço inválido. Ex.: 49,90";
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

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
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
              <Link2 className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-zinc-400" />
              <Input
                aria-label="URL da imagem"
                placeholder="ou cole a URL da imagem"
                value={form.imageUrl}
                onChange={set("imageUrl")}
                className="h-8 pl-8 text-xs"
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
          <Field label="Preço (R$)" htmlFor="p-price" error={errors.price}>
            <Input id="p-price" inputMode="decimal" placeholder="0,00" value={form.price} onChange={set("price")} aria-invalid={!!errors.price} />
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
