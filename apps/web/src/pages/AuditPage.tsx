import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, ScrollText } from "lucide-react";
import { useSearchParams } from "react-router";
import { PageHeader } from "@/components/AppLayout";
import { Badge, Button, EmptyState, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import {
  AUDIT_ACTION_GROUPS,
  AUDIT_ACTION_LABELS,
  auditTone,
  describeChanges,
  describeMetadata,
  formatDateTime,
  formatDayGroup,
  formatTime,
  ROUTINE_ACTIONS,
  showsIp,
  type AuditTone,
} from "@/lib/audit";
import { AUDIT_PAGE_SIZE } from "@/lib/constants";
import { ROLE_LABELS, ROLE_TONES } from "@/lib/roles";
import type { AuditAction, AuditLog } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

const TONE_DOT: Record<AuditTone, string> = {
  neutral: "bg-zinc-400",
  brand: "bg-brand-500",
  amber: "bg-amber-500",
  danger: "bg-red-500",
};

const selectClass =
  "h-10 w-full min-w-0 rounded-lg sm:w-auto bg-white pl-3 pr-8 text-sm ring-1 ring-inset ring-zinc-200 focus:outline-none focus:ring-2 focus:ring-brand-500 dark:bg-zinc-900 dark:ring-zinc-800";

/** Uma linha da lista: um evento, ou vários idênticos seguidos ("Entrou no painel · 9×") */
interface LogEntry {
  log: AuditLog;
  count: number;
  /** Horário do mais antigo do grupo (o `log` é o mais recente) */
  oldestAt: string;
}

/** Eventos sem alvo nem detalhe, da mesma pessoa e ação, em sequência: viram uma linha só */
const sameRoutine = (a: AuditLog, b: AuditLog) =>
  a.actor.userId === b.actor.userId && a.action === b.action && !a.target && !b.target && !a.changes && !b.changes && !a.metadata && !b.metadata;

/** Agrupa por dia ("Hoje", "Ontem"...) e junta repetições seguidas dentro do dia */
function groupByDay(logs: AuditLog[]): [string, LogEntry[]][] {
  const groups = new Map<string, LogEntry[]>();
  for (const log of logs) {
    const day = formatDayGroup(log.createdAt);
    const entries = groups.get(day) ?? [];
    const last = entries.at(-1);
    if (last && sameRoutine(last.log, log)) {
      last.count++;
      last.oldestAt = log.createdAt;
    } else {
      entries.push({ log, count: 1, oldestAt: log.createdAt });
    }
    groups.set(day, entries);
  }
  return [...groups];
}

/** Logs de atividade da empresa. Só o proprietário chega aqui (rota e menu exigem "read AuditLog"). */
export function AuditPage() {
  useDocumentTitle("Logs de atividade");
  // Filtros na URL: voltar, recarregar e compartilhar mantêm a mesma visão
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get("pagina")) || 1);
  const action = (params.get("acao") ?? "") as AuditAction | "";
  const userId = params.get("pessoa") ?? "";
  const showRoutine = params.get("entradas") === "1";

  const setFilter = (key: string, value: string | null) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set(key, value);
      else next.delete(key);
      if (key !== "pagina") next.delete("pagina"); // filtro novo volta para a página 1
      return next;
    });

  const team = useQuery({ queryKey: ["team"], queryFn: api.team });
  const logs = useQuery({
    queryKey: ["audit-logs", page, action, userId, showRoutine],
    queryFn: () =>
      api.auditLogs({
        page,
        pageSize: AUDIT_PAGE_SIZE,
        action: action || undefined,
        userId: userId || undefined,
        // escolher uma ação específica mostra só ela; senão, as entradas no painel ficam de fora por padrão
        exclude: action || showRoutine ? undefined : ROUTINE_ACTIONS,
      }),
    placeholderData: keepPreviousData,
  });
  const total = logs.data?.meta.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
  const filtering = Boolean(action || userId);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
      <PageHeader title="Logs de atividade" description="O que cada pessoa fez no painel, inclusive você. Visível só para proprietários." />

      {/* Filtros */}
      <div className="mt-8 flex flex-wrap items-center gap-2">
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          <label className="sr-only" htmlFor="log-action">
            Filtrar por ação
          </label>
          <select id="log-action" value={action} onChange={(e) => setFilter("acao", e.target.value || null)} className={selectClass}>
            <option value="">Todas as ações</option>
            {AUDIT_ACTION_GROUPS.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.actions.map((a) => (
                  <option key={a} value={a}>
                    {AUDIT_ACTION_LABELS[a]}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <label className="sr-only" htmlFor="log-person">
            Filtrar por pessoa
          </label>
          <select id="log-person" value={userId} onChange={(e) => setFilter("pessoa", e.target.value || null)} className={selectClass}>
            <option value="">Todas as pessoas</option>
            {team.data?.data.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <label
          className={cn(
            "ml-1 inline-flex cursor-pointer items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300",
            action && "cursor-not-allowed opacity-50",
          )}
        >
          <input
            type="checkbox"
            checked={showRoutine || action === "auth.login"}
            disabled={Boolean(action)}
            onChange={(e) => setFilter("entradas", e.target.checked ? "1" : null)}
            className="size-4 rounded accent-brand-600"
          />
          Mostrar entradas no painel
        </label>
        {filtering && (
          <Button variant="ghost" size="sm" onClick={() => setParams(showRoutine ? { entradas: "1" } : {})}>
            Limpar filtros
          </Button>
        )}
      </div>

      <div className={cn("mt-6 space-y-6 transition-opacity", logs.isPlaceholderData && "opacity-60")}>
        {logs.isPending ? (
          <div className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : logs.isError ? (
          <EmptyState
            icon={<ScrollText className="size-5" />}
            title="Não foi possível carregar os logs"
            description="Verifique sua conexão e tente de novo."
            action={
              <Button variant="secondary" onClick={() => logs.refetch()}>
                Tentar de novo
              </Button>
            }
          />
        ) : logs.data?.data.length === 0 ? (
          <EmptyState
            icon={<ScrollText className="size-5" />}
            title="Nenhuma atividade"
            description={filtering ? "Nada registrado com esses filtros." : "As ações da equipe aparecem aqui."}
            action={
              filtering && (
                <Button variant="secondary" onClick={() => setParams({})}>
                  Limpar filtros
                </Button>
              )
            }
          />
        ) : (
          groupByDay(logs.data?.data ?? []).map(([day, items]) => (
            <section key={day} aria-labelledby={`dia-${day}`}>
              <h2 id={`dia-${day}`} className="mb-2 text-sm font-semibold text-zinc-700 dark:text-zinc-300">
                {day}
              </h2>
              <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200 dark:divide-zinc-800 dark:bg-zinc-900 dark:ring-zinc-800">
                {items.map((entry) => (
                  <LogRow key={entry.log.id} entry={entry} onFilterPerson={(id) => setFilter("pessoa", id)} />
                ))}
              </ul>
            </section>
          ))
        )}
      </div>

      {total > 0 && (
        <nav className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted" aria-label="Paginação dos logs">
          <span>
            {total} {total === 1 ? "registro" : "registros"}
            {lastPage > 1 && ` · página ${page} de ${lastPage}`}
          </span>
          {lastPage > 1 && (
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setFilter("pagina", String(page - 1))}>
                <ChevronLeft className="size-4" /> Anterior
              </Button>
              <Button variant="secondary" size="sm" disabled={page >= lastPage} onClick={() => setFilter("pagina", String(page + 1))}>
                Próxima <ChevronRight className="size-4" />
              </Button>
            </div>
          )}
        </nav>
      )}
    </div>
  );
}

function LogRow({ entry, onFilterPerson }: { entry: LogEntry; onFilterPerson: (userId: string) => void }) {
  const { log, count, oldestAt } = entry;
  const changes = describeChanges(log.changes);
  const detail = describeMetadata(log);
  return (
    <li className="flex gap-3 px-4 py-2.5 sm:gap-4">
      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", TONE_DOT[auditTone(log.action)])} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <button
            type="button"
            onClick={() => onFilterPerson(log.actor.userId)}
            className="font-medium underline-offset-4 hover:underline"
            title={`${log.actor.email} · ver só as ações desta pessoa`}
          >
            {log.actor.name}
          </button>
          <Badge tone={ROLE_TONES[log.actor.role]}>{ROLE_LABELS[log.actor.role]}</Badge>
          <span className="text-zinc-700 dark:text-zinc-300">
            {AUDIT_ACTION_LABELS[log.action]}
            {log.target && <span className="font-medium text-zinc-900 dark:text-zinc-100"> {log.target.label}</span>}
          </span>
          {count > 1 && (
            <span
              className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium tabular-nums text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
              title={`${count} vezes seguidas`}
            >
              {count}×
            </span>
          )}
        </p>
        {changes.length > 0 && (
          <ul className="mt-1.5 space-y-0.5 text-xs text-muted">
            {changes.map((c) => (
              <li key={c.field} className="break-words">
                <span className="font-medium text-zinc-700 dark:text-zinc-300">{c.field}:</span>{" "}
                {c.from && (
                  <>
                    <del className="decoration-zinc-400">{c.from}</del>
                    <span aria-label="para"> → </span>
                  </>
                )}
                <span>{c.to}</span>
              </li>
            ))}
          </ul>
        )}
        {detail && <p className="mt-1 break-words text-xs text-muted">{detail}</p>}
        {showsIp(log.action) && log.ip && <p className="mt-1 text-xs text-muted">IP {log.ip}</p>}
      </div>
      <time
        dateTime={log.createdAt}
        title={count > 1 ? `De ${formatDateTime(oldestAt)} a ${formatDateTime(log.createdAt)}` : formatDateTime(log.createdAt)}
        className="shrink-0 pt-0.5 text-right text-xs tabular-nums text-muted"
      >
        {count > 1 && formatTime(oldestAt) !== formatTime(log.createdAt) ? `${formatTime(oldestAt)} – ${formatTime(log.createdAt)}` : formatTime(log.createdAt)}
      </time>
    </li>
  );
}
