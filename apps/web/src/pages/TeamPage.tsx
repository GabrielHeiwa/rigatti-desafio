import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Info, Lock, Pencil, Trash2, UserPlus } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/AppLayout";
import { Badge, Button, Dialog, Field, Input, Skeleton } from "@/components/ui";
import { userSubject } from "@/lib/ability";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ROLE_DESCRIPTIONS, ROLE_LABELS, ROLE_TONES, ROLES } from "@/lib/roles";
import type { MemberInput, Role, TeamMember } from "@/lib/types";
import { cn, initials } from "@/lib/utils";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

/** null = fechado; { member: null } = adicionar; { member } = editar */
type Editing = { member: TeamMember | null } | null;

export function TeamPage() {
  useDocumentTitle("Equipe");
  const { user, ability } = useAuth();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Editing>(null);
  const [removing, setRemoving] = useState<TeamMember | null>(null);

  const team = useQuery({ queryKey: ["team"], queryFn: api.team });
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteMember(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["team"] });
      toast.success("Pessoa removida da equipe");
      setRemoving(null);
    },
    onError: (err) => toast.error(err.message),
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
      {/* Cabeçalho na largura das outras páginas (a ação fica no mesmo lugar); a lista é mais estreita */}
      <PageHeader
        title="Equipe"
        description={`Pessoas com acesso ao painel da ${user?.companyName}.`}
        actions={
          ability.can("create", "User") && (
            <Button onClick={() => setEditing({ member: null })}>
              <UserPlus className="size-4" /> Adicionar pessoa
            </Button>
          )
        }
      />
      <div className="max-w-4xl">

        <div className="mt-8 overflow-hidden rounded-2xl bg-white ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
          {team.isPending ? (
            <div className="space-y-3 p-4">
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          ) : (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {team.data?.data.map((member) => {
                const canEdit = ability.can("update", userSubject(member));
                const canRemove = ability.can("delete", userSubject(member));
                const isMe = member.id === user?.id;
                return (
                  <li key={member.id} className="flex items-center gap-3 px-4 py-3.5 sm:gap-4">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                      {initials(member.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {member.name} {isMe && <span className="font-normal text-muted">(você)</span>}
                      </p>
                      <p className="truncate text-xs text-muted">{member.email}</p>
                    </div>
                    <Badge tone={ROLE_TONES[member.role]}>{ROLE_LABELS[member.role]}</Badge>
                    <div className="flex w-[4.5rem] justify-end gap-0.5">
                      {canEdit || canRemove ? (
                        <>
                          {canEdit && (
                            <Button variant="ghost" size="icon" onClick={() => setEditing({ member })} aria-label={`Editar ${member.name}`}>
                              <Pencil className="size-4" />
                            </Button>
                          )}
                          {canRemove && (
                            <Button variant="ghost" size="icon" onClick={() => setRemoving(member)} aria-label={`Remover ${member.name}`}>
                              <Trash2 className="size-4" />
                            </Button>
                          )}
                        </>
                      ) : (
                        <span
                          className="flex size-9 items-center justify-center text-muted"
                          role="img"
                          aria-label="Bloqueado: só o proprietário pode alterar um proprietário"
                          title="Só o proprietário pode alterar um proprietário"
                        >
                          <Lock className="size-4" aria-hidden />
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="mt-4 grid gap-3 text-sm text-muted sm:grid-cols-3">
          {ROLES.map((role) => (
            <p key={role} className="rounded-xl bg-zinc-100/70 p-4 dark:bg-zinc-900/60">
              <strong className="text-zinc-800 dark:text-zinc-200">{ROLE_LABELS[role]}:</strong> {ROLE_DESCRIPTIONS[role].charAt(0).toLowerCase() + ROLE_DESCRIPTIONS[role].slice(1)}
            </p>
          ))}
        </div>
        <p className="mt-3 flex gap-2 rounded-xl px-1 text-sm text-muted">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            A empresa sempre tem ao menos um proprietário, e só um proprietário altera outro (por isso o cadeado). Ninguém remove a si mesmo nem muda o
            próprio papel.
          </span>
        </p>

        <MemberDialog editing={editing} onClose={() => setEditing(null)} />

        <Dialog
          open={!!removing}
          onClose={() => setRemoving(null)}
          title="Remover da equipe?"
          description={`${removing?.name} perde o acesso ao painel na hora, e o histórico de chat dessa pessoa é apagado. Essa ação não pode ser desfeita.`}
        >
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRemoving(null)}>
              Cancelar
            </Button>
            <Button variant="danger" loading={remove.isPending} onClick={() => removing && remove.mutate(removing.id)}>
              Remover
            </Button>
          </div>
        </Dialog>
      </div>
    </div>
  );
}

const emptyForm: Required<MemberInput> = { name: "", email: "", password: "", role: "user" };

/** Adicionar ou editar uma pessoa. Os papéis oferecidos seguem a ability (admin não vê "Proprietário"). */
function MemberDialog({ editing, onClose }: { editing: Editing; onClose: () => void }) {
  const { ability } = useAuth();
  const queryClient = useQueryClient();
  const member = editing?.member ?? null;
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!editing) return;
    setErrors({});
    setForm(member ? { name: member.name, email: member.email, password: "", role: member.role } : emptyForm);
  }, [editing, member]);

  // Papéis que posso atribuir: na criação, "posso criar alguém com esse papel?";
  // na edição, "posso deixar esta pessoa com esse papel?" (e mudar o papel dela, se não for eu)
  const canChangeRole = !member || ability.can("changeRole", userSubject(member));
  const assignable = ROLES.filter((role) =>
    member ? ability.can("update", userSubject({ id: member.id, role })) : ability.can("create", userSubject({ id: "", role })),
  );

  const save = useMutation({
    mutationFn: (input: MemberInput) => (member ? api.updateMember(member.id, input) : api.createMember(input)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["team"] });
      toast.success(member ? "Alterações salvas" : "Pessoa adicionada");
      onClose();
    },
    onError: (err) => {
      if (err instanceof ApiError && err.details?.length) setErrors(Object.fromEntries(err.details.map((d) => [d.path, d.message])));
      else toast.error(err.message);
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // Campos vazios apontados aqui, sem ida à API (formato e tamanho vêm da API)
    const missing: Record<string, string> = {};
    if (!form.name.trim()) missing.name = "Informe o nome";
    if (!form.email.trim()) missing.email = "Informe o e-mail";
    if (!member && !form.password) missing.password = "Informe a senha inicial";
    setErrors(missing);
    if (Object.keys(missing).length > 0) return;
    if (!member) return save.mutate(form);
    // Edição: manda só o que mudou (senha só se preenchida)
    const changed: Partial<MemberInput> = {};
    if (form.name !== member.name) changed.name = form.name;
    if (form.email !== member.email) changed.email = form.email;
    if (form.role !== member.role) changed.role = form.role;
    if (form.password) changed.password = form.password;
    if (Object.keys(changed).length === 0) return onClose();
    save.mutate(changed as MemberInput);
  };

  const set = (key: "name" | "email" | "password") => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <Dialog
      open={!!editing}
      onClose={onClose}
      title={member ? "Editar pessoa" : "Adicionar pessoa"}
      description={member ? "Altere os dados, a senha ou o papel desta pessoa." : "A conta será criada nesta empresa."}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Nome" htmlFor="m-name" error={errors.name}>
          <Input id="m-name" value={form.name} onChange={set("name")} autoFocus aria-invalid={!!errors.name} />
        </Field>
        <Field label="E-mail" htmlFor="m-email" error={errors.email}>
          <Input id="m-email" type="email" value={form.email} onChange={set("email")} aria-invalid={!!errors.email} />
        </Field>
        <Field
          label={member ? "Nova senha" : "Senha inicial"}
          htmlFor="m-password"
          error={errors.password}
          hint={member ? "Deixe em branco para manter a senha atual" : "Mínimo de 8 caracteres"}
        >
          <Input id="m-password" type="password" autoComplete="new-password" value={form.password} onChange={set("password")} aria-invalid={!!errors.password} />
        </Field>
        <fieldset disabled={!canChangeRole}>
          <legend className="mb-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">Papel</legend>
          <div className={cn("grid gap-2", assignable.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
            {assignable.map((role) => (
              <label
                key={role}
                className={cn(
                  "cursor-pointer rounded-lg px-3 py-2 text-sm ring-1 transition has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60",
                  // o radio é sr-only: o foco do teclado aparece no rótulo
                  "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-500",
                  form.role === role ? "bg-brand-50 ring-brand-500 dark:bg-brand-900/30" : "ring-zinc-200 dark:ring-zinc-800",
                )}
              >
                <input type="radio" name="role" value={role} checked={form.role === role} onChange={() => setForm({ ...form, role: role as Role })} className="sr-only" />
                <span className="flex items-center justify-between gap-1 font-medium">
                  {ROLE_LABELS[role]}
                  {/* Seleção também por forma, não só por cor */}
                  {form.role === role && <Check className="size-4 text-brand-700 dark:text-brand-300" aria-hidden />}
                </span>
              </label>
            ))}
          </div>
          {!canChangeRole && <p className="mt-1.5 text-xs text-muted">Você não pode alterar o próprio papel.</p>}
          {errors.role && <p className="mt-1.5 text-xs text-red-600">{errors.role}</p>}
        </fieldset>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={save.isPending}>
            {member ? "Salvar alterações" : "Adicionar pessoa"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
