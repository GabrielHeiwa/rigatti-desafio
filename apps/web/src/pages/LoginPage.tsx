import { useMutation } from "@tanstack/react-query";
import { Bot, Building2, ShieldCheck, Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Logo } from "@/components/Logo";
import { Button, Field, Input } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

const DEMO_ACCOUNTS = [
  { company: "Café Aroma", email: "admin@cafearoma.com", role: "Admin" },
  { company: "Café Aroma", email: "user@cafearoma.com", role: "Usuário" },
  { company: "TechNova", email: "admin@technova.com", role: "Admin" },
  { company: "TechNova", email: "user@technova.com", role: "Usuário" },
];
const DEMO_PASSWORD = "senha123";

type Mode = "login" | "register";

function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || !err.details) return {};
  return Object.fromEntries(err.details.map((d) => [d.path, d.message]));
}

export function LoginPage() {
  const { signIn } = useAuth();
  const [mode, setMode] = useState<Mode>("login");
  const [form, setForm] = useState({ companyName: "", name: "", email: "", password: "" });

  const mutation = useMutation({
    mutationFn: (vars: { mode: Mode; data: typeof form }) =>
      vars.mode === "login" ? api.login(vars.data.email, vars.data.password) : api.register(vars.data),
    onSuccess: (session) => {
      signIn(session);
      toast.success(`Bem-vindo(a), ${session.user.name.split(" ")[0]}!`);
    },
  });

  const errors = fieldErrors(mutation.error);
  const generalError = mutation.error && Object.keys(errors).length === 0 ? (mutation.error as Error).message : null;
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    mutation.mutate({ mode, data: form });
  };

  const loginAsDemo = (email: string) => {
    setMode("login");
    setForm((f) => ({ ...f, email, password: DEMO_PASSWORD }));
    mutation.mutate({ mode: "login", data: { ...form, email, password: DEMO_PASSWORD } });
  };

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      {/* Painel da marca */}
      <section className="relative hidden overflow-hidden bg-brand-900 p-12 text-white lg:flex lg:flex-col">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: "radial-gradient(circle at 1px 1px, white 1px, transparent 0)", backgroundSize: "24px 24px" }}
        />
        <div className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-brand-500/30 blur-3xl" />
        <Logo className="relative [&_span]:text-white [&>div]:bg-white/15" />

        <div className="relative my-auto max-w-md">
          <h1 className="text-4xl font-semibold leading-tight tracking-tight">Seu catálogo, atendido por IA.</h1>
          <p className="mt-4 text-lg text-brand-100/80">
            Cadastre seus produtos e deixe um assistente responder seus clientes com dados reais, em tempo real.
          </p>
          <ul className="mt-10 space-y-5">
            {[
              { icon: Bot, title: "Agente com acesso ao catálogo", text: "Consulta preços e disponibilidade direto no banco. Nada de respostas inventadas." },
              { icon: ShieldCheck, title: "Dados isolados por empresa", text: "Cada empresa só enxerga e consulta os próprios produtos." },
              { icon: Building2, title: "Equipe com permissões", text: "Admins gerenciam o catálogo; usuários consultam e usam o chat." },
            ].map((item) => (
              <li key={item.title} className="flex gap-4">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
                  <item.icon className="size-5" />
                </div>
                <div>
                  <p className="font-medium">{item.title}</p>
                  <p className="text-sm text-brand-100/70">{item.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-brand-100/50">Desafio técnico · Fullstack · Node, Express, MongoDB, React</p>
      </section>

      {/* Formulário */}
      <section className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-sm animate-fade-in">
          <Logo className="mb-10 lg:hidden" />
          <h2 className="text-2xl font-semibold tracking-tight">{mode === "login" ? "Entrar" : "Criar sua empresa"}</h2>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {mode === "login" ? "Acesse o painel da sua empresa." : "Você será o administrador da nova empresa."}
          </p>

          <div className="mt-6 grid grid-cols-2 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900" role="tablist">
            {(["login", "register"] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                onClick={() => {
                  setMode(m);
                  mutation.reset();
                }}
                className={cn(
                  "rounded-md py-1.5 text-sm font-medium transition-colors",
                  mode === m ? "bg-white shadow-sm dark:bg-zinc-800" : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200",
                )}
              >
                {m === "login" ? "Entrar" : "Criar conta"}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
            {mode === "register" && (
              <>
                <Field label="Nome da empresa" htmlFor="companyName" error={errors.companyName}>
                  <Input id="companyName" value={form.companyName} onChange={set("companyName")} placeholder="Ex.: Loja da Ana" required aria-invalid={!!errors.companyName} />
                </Field>
                <Field label="Seu nome" htmlFor="name" error={errors.name}>
                  <Input id="name" value={form.name} onChange={set("name")} autoComplete="name" required aria-invalid={!!errors.name} />
                </Field>
              </>
            )}
            <Field label="Email" htmlFor="email" error={errors.email}>
              <Input id="email" type="email" value={form.email} onChange={set("email")} autoComplete="email" placeholder="voce@empresa.com" required aria-invalid={!!errors.email} />
            </Field>
            <Field label="Senha" htmlFor="password" error={errors.password} hint={mode === "register" ? "Mínimo de 8 caracteres" : undefined}>
              <Input
                id="password"
                type="password"
                value={form.password}
                onChange={set("password")}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                required
                aria-invalid={!!errors.password}
              />
            </Field>

            {generalError && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300" role="alert">
                {generalError}
              </p>
            )}

            <Button type="submit" className="w-full" loading={mutation.isPending}>
              {mode === "login" ? "Entrar" : "Criar empresa"}
            </Button>
          </form>

          <div className="mt-10">
            <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
              <Sparkles className="size-3.5" />
              Contas de demonstração (senha: {DEMO_PASSWORD})
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  onClick={() => loginAsDemo(acc.email)}
                  disabled={mutation.isPending}
                  className="rounded-lg px-3 py-2 text-left ring-1 ring-zinc-200 transition hover:bg-white hover:ring-brand-500/50 disabled:opacity-50 dark:ring-zinc-800 dark:hover:bg-zinc-900"
                >
                  <p className="text-sm font-medium">{acc.company}</p>
                  <p className="text-xs text-zinc-500">{acc.role}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
