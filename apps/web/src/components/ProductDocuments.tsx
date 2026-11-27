import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileSpreadsheet, FileText, Paperclip, Presentation, Sparkles, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { PRODUCT_DOCUMENT_ACCEPT, PRODUCT_DOCUMENT_MAX_BYTES, PRODUCT_DOCUMENT_MAX_FILES_PER_UPLOAD, PRODUCT_DOCUMENT_MAX_PER_PRODUCT } from "@/lib/constants";
import type { DocumentKind, DocumentVisibility, ProductDocument } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge, Button } from "./ui";

/** Arquivo escolhido no formulário e ainda não enviado (vai junto quando o produto é salvo) */
export interface PendingDocument {
  id: string;
  file: File;
  visibility: DocumentVisibility;
}

export const VISIBILITY_OPTIONS: { value: DocumentVisibility; label: string; hint: string }[] = [
  { value: "internal", label: "Interno", hint: "só o assistente da equipe usa" },
  { value: "public", label: "Pode usar com clientes", hint: "o chat público também usa" },
];
const visibilityLabel = (v: DocumentVisibility) => VISIBILITY_OPTIONS.find((o) => o.value === v)!.label;

const KIND_ICONS: Record<DocumentKind, typeof FileText> = { pdf: FileText, docx: FileText, xlsx: FileSpreadsheet, pptx: Presentation };
const kindFromName = (name: string): DocumentKind => {
  const ext = name.split(".").pop()?.toLowerCase();
  return ext === "docx" || ext === "xlsx" || ext === "pptx" ? ext : "pdf";
};

export function formatBytes(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

let pendingCounter = 0;

const selectClass =
  "h-8 rounded-md bg-white pl-2 pr-7 text-xs ring-1 ring-inset ring-zinc-200 focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-zinc-900 dark:ring-zinc-800";

/**
 * Documentos do produto no formulário: briefing, planilha de estoque, apresentação que o marketing já tem.
 * Os novos ficam pendentes até salvar; com eles, "Preencher com IA" sugere os campos do cadastro.
 * Os já guardados (edição) mudam de visibilidade, baixam e saem na hora.
 */
export function ProductDocumentsField({
  productId,
  pending,
  onPendingChange,
  onSuggest,
  suggesting,
}: {
  productId: string | null;
  pending: PendingDocument[];
  onPendingChange: (next: PendingDocument[]) => void;
  onSuggest: () => void;
  suggesting: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const saved = useQuery({ queryKey: ["product-documents", productId], queryFn: () => api.productDocuments(productId!), enabled: !!productId });
  const savedCount = saved.data?.data.length ?? 0;

  // Mesmas regras da API, conferidas antes (a API confere de novo, pelo conteúdo do arquivo)
  const add = (picked: FileList | null) => {
    if (!picked) return;
    const next = [...pending];
    for (const file of Array.from(picked)) {
      if (next.length >= PRODUCT_DOCUMENT_MAX_FILES_PER_UPLOAD) {
        toast.error(`Anexe no máximo ${PRODUCT_DOCUMENT_MAX_FILES_PER_UPLOAD} arquivos por vez`);
        break;
      }
      if (savedCount + next.length >= PRODUCT_DOCUMENT_MAX_PER_PRODUCT) {
        toast.error(`Cada produto pode ter no máximo ${PRODUCT_DOCUMENT_MAX_PER_PRODUCT} documentos`);
        break;
      }
      if (!PRODUCT_DOCUMENT_ACCEPT.split(",").some((ext) => file.name.toLowerCase().endsWith(ext))) {
        toast.error(`"${file.name}": envie PDF, Word (.docx), Excel (.xlsx) ou PowerPoint (.pptx)`);
        continue;
      }
      if (file.size > PRODUCT_DOCUMENT_MAX_BYTES) {
        toast.error(`"${file.name}": cada arquivo pode ter no máximo ${formatBytes(PRODUCT_DOCUMENT_MAX_BYTES)}`);
        continue;
      }
      next.push({ id: `p${++pendingCounter}`, file, visibility: "internal" });
    }
    onPendingChange(next);
  };

  return (
    <section className="rounded-xl bg-zinc-50 p-3 ring-1 ring-zinc-200/70 dark:bg-zinc-950/40 dark:ring-zinc-800" aria-labelledby="docs-title">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 id="docs-title" className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            Documentos do produto
          </h3>
          <p className="text-xs text-muted">Briefing, planilha de estoque, apresentação. PDF, Word, Excel ou PowerPoint, até {formatBytes(PRODUCT_DOCUMENT_MAX_BYTES)} cada.</p>
        </div>
        <div className="flex gap-1.5">
          <input ref={fileRef} type="file" multiple accept={PRODUCT_DOCUMENT_ACCEPT} className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} aria-label="Escolher documentos" />
          <Button type="button" variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
            <Paperclip className="size-4" /> Anexar
          </Button>
          <Button type="button" size="sm" onClick={onSuggest} loading={suggesting} disabled={pending.length === 0} title={pending.length === 0 ? "Anexe ao menos um documento" : undefined}>
            <Sparkles className="size-4" /> Preencher com IA
          </Button>
        </div>
      </div>

      {(pending.length > 0 || savedCount > 0) && (
        <ul className="mt-3 space-y-1.5">
          {saved.data?.data.map((doc) => <SavedDocumentRow key={doc.id} productId={productId!} doc={doc} />)}
          {pending.map((p) => {
            const Icon = KIND_ICONS[kindFromName(p.file.name)];
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-white px-2.5 py-2 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
                <Icon className="size-4 shrink-0 text-brand-700 dark:text-brand-300" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-sm" title={p.file.name}>
                  {p.file.name}
                </span>
                <Badge tone="amber">Novo</Badge>
                <label className="sr-only" htmlFor={`vis-${p.id}`}>
                  Quem pode usar {p.file.name}
                </label>
                <select
                  id={`vis-${p.id}`}
                  value={p.visibility}
                  onChange={(e) => onPendingChange(pending.map((x) => (x.id === p.id ? { ...x, visibility: e.target.value as DocumentVisibility } : x)))}
                  className={selectClass}
                >
                  {VISIBILITY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => onPendingChange(pending.filter((x) => x.id !== p.id))} aria-label={`Tirar ${p.file.name}`}>
                  <X className="size-4" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {pending.length > 0 && <p className="mt-2 text-xs text-muted">Os novos documentos são guardados ao salvar o produto. "Interno": só o assistente da equipe usa.</p>}
    </section>
  );
}

/** Documento já guardado: muda quem pode usar, baixa e remove na hora */
function SavedDocumentRow({ productId, doc }: { productId: string; doc: ProductDocument }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const Icon = KIND_ICONS[doc.kind];
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["product-documents", productId] });

  const visibility = useMutation({
    mutationFn: (v: DocumentVisibility) => api.setDocumentVisibility(productId, doc.id, v),
    onSuccess: ({ data }) => {
      refresh();
      toast.success(`"${data.name}": ${visibilityLabel(data.visibility).toLowerCase()}`);
    },
    onError: (err) => toast.error(err.message),
  });
  const remove = useMutation({
    mutationFn: () => api.deleteProductDocument(productId, doc.id),
    onSuccess: () => {
      refresh();
      toast.success(`"${doc.name}" removido`);
    },
    onError: (err) => toast.error(err.message),
  });

  return (
    <li className="flex flex-wrap items-center gap-2 rounded-lg bg-white px-2.5 py-2 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
      <Icon className="size-4 shrink-0 text-brand-700 dark:text-brand-300" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-sm" title={doc.name}>
        {doc.name}
      </span>
      <span className="text-xs tabular-nums text-muted">{formatBytes(doc.sizeBytes)}</span>
      <label className="sr-only" htmlFor={`vis-${doc.id}`}>
        Quem pode usar {doc.name}
      </label>
      <select id={`vis-${doc.id}`} value={doc.visibility} disabled={visibility.isPending} onChange={(e) => visibility.mutate(e.target.value as DocumentVisibility)} className={selectClass}>
        {VISIBILITY_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => api.downloadProductDocument(productId, doc).catch((e: Error) => toast.error(e.message))} aria-label={`Baixar ${doc.name}`}>
        <Download className="size-4" />
      </Button>
      {confirming ? (
        <Button type="button" variant="danger" size="sm" loading={remove.isPending} onClick={() => remove.mutate()} onBlur={() => setConfirming(false)} autoFocus>
          Remover?
        </Button>
      ) : (
        <Button type="button" variant="ghost" size="icon" className={cn("size-8 text-red-600 dark:text-red-400")} onClick={() => setConfirming(true)} aria-label={`Remover ${doc.name}`}>
          <Trash2 className="size-4" />
        </Button>
      )}
    </li>
  );
}

/** Lista só de leitura (gaveta de detalhe): nome, quem pode usar e download */
export function ProductDocumentsList({ productId }: { productId: string }) {
  const docs = useQuery({ queryKey: ["product-documents", productId], queryFn: () => api.productDocuments(productId) });
  if (!docs.data?.data.length) return null;
  return (
    <section aria-labelledby={`docs-${productId}`}>
      <h3 id={`docs-${productId}`} className="mb-2 text-sm font-semibold">
        Documentos
      </h3>
      <ul className="space-y-1.5">
        {docs.data.data.map((doc) => {
          const Icon = KIND_ICONS[doc.kind];
          return (
            <li key={doc.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 ring-1 ring-zinc-200 dark:ring-zinc-800">
              <Icon className="size-4 shrink-0 text-brand-700 dark:text-brand-300" aria-hidden />
              <span className="min-w-0 flex-1 truncate text-sm" title={doc.name}>
                {doc.name}
              </span>
              <Badge tone={doc.visibility === "public" ? "brand" : "neutral"}>{visibilityLabel(doc.visibility)}</Badge>
              <Button variant="ghost" size="icon" className="size-8" onClick={() => api.downloadProductDocument(productId, doc).catch((e: Error) => toast.error(e.message))} aria-label={`Baixar ${doc.name}`}>
                <Download className="size-4" />
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
