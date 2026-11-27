import { useMutation } from "@tanstack/react-query";
import { Bot, Link2, ShieldCheck, Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Logo } from "@/components/Logo";
import { Button, Field, Input } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { DEMO_PASSWORD } from "@/lib/constants";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

const DEMO_ACCOUNTS = [
  { company: "Café Aroma", email: "owner@cafearoma.com", role: "Proprietário" },
  { company: "Café Aroma", email: "admin@cafearoma.com", role: "Admin" },
  { company: "Café Aroma", email: "user@cafearoma.com", role: "Usuário" },
  { company: "TechNova", email: "owner@technova.com", role: "Proprietário" },
  { company: "TechNova", email: "admin@technova.com", role: "Admin" },
  { company: "TechNova", email: "user@technova.com", role: "Usuário" },
];

type Mode = "login" | "register";

function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || !err.details) return {};
  return Object.fromEntries(err.details.map((d) => [d.path, d.message]));
}

export function LoginPage() {
  useDocumentTitle("Entrar");
  const { signIn } = useAuth();
  const [mode, setMode] = useState<Mode>("login");
  const [form, setForm] = useState({ companyName: "", name: "", email: "", password: "" });

  const mutation = useMutation({
    mutationFn: (vars: { mode: Mode; data: typeof form }) =>
      vars.mode === "login" ? api.login(vars.data.email, vars.data.password) : api.register(vars.data),
    // Sem toast de boas-vindas: entrar no painel já é a confirmação (o toast cobria o conteúdo a cada login)
    onSuccess: (session) => signIn(session),
  });

  // Campos vazios são apontados aqui mesmo, sem ida à API; o resto (formato, tamanho) vem da API
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const apiErrors = fieldErrors(mutation.error);
  const errors = { ...apiErrors, ...localErrors };
  const generalError = mutation.error && Object.keys(apiErrors).length === 0 ? (mutation.error as Error).message : null;
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const missing: Record<string, string> = {};
    if (mode === "register") {
      if (!form.companyName.trim()) missing.companyName = "Informe o nome da empresa";
      if (!form.name.trim()) missing.name = "Informe seu nome";
    }
    if (!form.email.trim()) missing.email = "Informe o e-mail";
    if (!form.password) missing.password = "Informe a senha";
    setLocalErrors(missing);
    if (Object.keys(missing).length > 0) {
      mutation.reset();
      return;
    }
    mutation.mutate({ mode, data: form });
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    setLocalErrors({});
    mutation.reset();
  };

  const loginAsDemo = (email: string) => {
    setMode("login");
    setLocalErrors({});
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
          <h1 className="text-4xl font-semibold leading-tight tracking-tight [text-wrap:balance]">Seu catálogo, atendido por IA.</h1>
          <p className="mt-4 text-lg text-brand-100/80 [text-wrap:pretty]">
            Cadastre seus produtos e compartilhe um link: o assistente responde seus clientes com os dados reais do catálogo.
          </p>
          <ul className="mt-10 space-y-5">
            {[
              { icon: Bot, title: "Agente com acesso ao catálogo", text: "Consulta produtos e preços direto no banco. Nada de respostas inventadas." },
              { icon: Link2, title: "Um link de chat por empresa", text: "Seus clientes conversam com o assistente sem criar conta." },
              { icon: ShieldCheck, title: "Dados isolados e equipe com permissões", text: "Cada empresa só enxerga os próprios produtos; cada pessoa, o que o papel dela permite." },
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
        <p className="relative text-xs text-brand-100/80">Desafio técnico · Fullstack · Node, Express, MongoDB, React</p>
      </section>

      {/* Formulário */}
      <section className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-sm animate-fade-in">
          <Logo className="mb-10 lg:hidden" />
          <h2 className="text-2xl font-semibold tracking-tight">{mode === "login" ? "Entrar" : "Criar sua empresa"}</h2>
          <p className="mt-1 text-sm text-muted">
            {mode === "login" ? "Acesse o painel da sua empresa." : "Você será o proprietário da nova empresa."}
          </p>

          {/* Seletor de duas opções (aria-pressed), não abas: o formulário é o mesmo, só muda o modo */}
          <div className="mt-6 grid grid-cols-2 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900" role="group" aria-label="Escolha entre entrar e criar conta">
            {(["login", "register"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => switchMode(m)}
                className={cn(
                  "rounded-md py-1.5 text-sm font-medium transition-colors",
                  mode === m ? "bg-white shadow-sm dark:bg-zinc-800" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100",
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
            <Field label="E-mail" htmlFor="email" error={errors.email}>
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
            <div className="flex items-center gap-2 text-xs font-medium text-muted">
              <Sparkles className="size-3.5" />
              Contas de demonstração (senha: {DEMO_PASSWORD})
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  onClick={() => loginAsDemo(acc.email)}
                  disabled={mutation.isPending}
                  className="rounded-lg px-3 py-2 text-left ring-1 ring-zinc-200 transition hover:bg-white hover:ring-brand-500/50 disabled:opacity-50 dark:ring-zinc-800 dark:hover:bg-zinc-900"
                >
                  <p className="text-sm font-medium">{acc.company}</p>
                  <p className="text-xs text-muted">{acc.role}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
