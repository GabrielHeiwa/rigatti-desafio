import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/AppLayout";
import { Badge, Button, Dialog, Field, Input, Skeleton } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn, initials } from "@/lib/utils";

const emptyForm = { name: "", email: "", password: "", role: "user" as "user" | "admin" };

export function TeamPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const team = useQuery({ queryKey: ["team"], queryFn: api.team });
  const create = useMutation({
    mutationFn: api.createMember,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["team"] });
      toast.success("Usuário adicionado");
      setOpen(false);
      setForm(emptyForm);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.details) setErrors(Object.fromEntries(err.details.map((d) => [d.path, d.message])));
      else toast.error(err.message);
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setErrors({});
    create.mutate(form);
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
      <PageHeader
        title="Equipe"
        description={`Pessoas com acesso ao painel da ${user?.companyName}.`}
        actions={
          <Button onClick={() => setOpen(true)}>
            <UserPlus className="size-4" /> Adicionar
          </Button>
        }
      />

      <div className="mt-8 overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
        {team.isPending ? (
          <div className="space-y-3 p-4">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {team.data?.data.map((member) => (
              <li key={member.id} className="flex items-center gap-4 px-4 py-3.5">
                <div className="flex size-9 items-center justify-center rounded-full bg-zinc-100 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                  {initials(member.name)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {member.name} {member.id === user?.id && <span className="text-zinc-400">(você)</span>}
                  </p>
                  <p className="truncate text-xs text-zinc-500">{member.email}</p>
                </div>
                <Badge tone={member.role === "admin" ? "brand" : "neutral"}>{member.role === "admin" ? "Admin" : "Usuário"}</Badge>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-4 grid gap-3 text-sm text-zinc-500 sm:grid-cols-2">
        <p className="rounded-xl bg-zinc-100/70 p-4 dark:bg-zinc-900/60">
          <strong className="text-zinc-800 dark:text-zinc-200">Admin:</strong> cria, edita e remove produtos, gerencia a equipe e usa o chat.
        </p>
        <p className="rounded-xl bg-zinc-100/70 p-4 dark:bg-zinc-900/60">
          <strong className="text-zinc-800 dark:text-zinc-200">Usuário:</strong> visualiza o catálogo e conversa com o assistente.
        </p>
      </div>

      <Dialog open={open} onClose={() => setOpen(false)} title="Adicionar pessoa" description="A conta será criada nesta empresa.">
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="Nome" htmlFor="m-name" error={errors.name}>
            <Input id="m-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
          </Field>
          <Field label="Email" htmlFor="m-email" error={errors.email}>
            <Input id="m-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Senha inicial" htmlFor="m-password" error={errors.password} hint="Mínimo de 8 caracteres">
            <Input id="m-password" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">Permissão</legend>
            <div className="grid grid-cols-2 gap-2">
              {(["user", "admin"] as const).map((role) => (
                <label
                  key={role}
                  className={cn(
                    "cursor-pointer rounded-lg px-3 py-2 text-sm ring-1 transition",
                    form.role === role ? "bg-brand-50 ring-brand-500 dark:bg-brand-900/30" : "ring-zinc-200 dark:ring-zinc-800",
                  )}
                >
                  <input type="radio" name="role" value={role} checked={form.role === role} onChange={() => setForm({ ...form, role })} className="sr-only" />
                  <span className="font-medium">{role === "admin" ? "Admin" : "Usuário"}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={create.isPending}>
              Adicionar
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
