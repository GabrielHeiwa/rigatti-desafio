import { LogOut, MessageSquareText, Moon, Package, ScrollText, Sun, Users } from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet } from "react-router";
import { useAuth } from "@/lib/auth";
import { ROLE_LABELS, ROLE_TONES } from "@/lib/roles";
import { useTheme } from "@/lib/theme";
import { cn, initials } from "@/lib/utils";
import { Logo } from "./Logo";
import { Badge, Button, Sheet } from "./ui";

export function AppLayout() {
  const { user, ability, signOut } = useAuth();
  const role = user?.role ?? "user";
  const [accountOpen, setAccountOpen] = useState(false);
  const { theme, toggle } = useTheme();

  const nav = [
    { to: "/products", label: "Produtos", icon: Package },
    { to: "/chat", label: "Assistente IA", icon: MessageSquareText },
    ...(ability.can("read", "User") ? [{ to: "/team", label: "Equipe", icon: Users }] : []),
    ...(ability.can("read", "AuditLog") ? [{ to: "/logs", label: "Logs", icon: ScrollText }] : []),
  ];

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[256px_1fr]">
      {/* Sidebar (desktop) */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-zinc-200 bg-white px-4 py-5 lg:flex dark:border-zinc-800/80 dark:bg-zinc-900/40">
        <Logo className="px-2" />

        <div className="mt-6 rounded-xl bg-zinc-50 px-3 py-2.5 ring-1 ring-zinc-200/70 dark:bg-zinc-900 dark:ring-zinc-800">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted">Empresa</p>
          <p className="truncate text-sm font-semibold">{user?.companyName}</p>
        </div>

        <nav className="mt-6 space-y-1" aria-label="Principal">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-brand-50 text-brand-800 dark:bg-brand-900/30 dark:text-brand-200"
                    : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100",
                )
              }
            >
              <item.icon className="size-4" />
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto space-y-3">
          {/* Selo abaixo do nome (e não ao lado): ao lado, cortava nome e e-mail */}
          <div className="flex items-start gap-3 rounded-xl px-2 py-2">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
              {initials(user?.name ?? "")}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium" title={user?.name}>
                {user?.name}
              </p>
              <p className="truncate text-xs text-muted" title={user?.email}>
                {user?.email}
              </p>
              <Badge tone={ROLE_TONES[role]} className="mt-1.5">
                {ROLE_LABELS[role]}
              </Badge>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" className="flex-1" onClick={toggle}>
              {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
              {theme === "dark" ? "Claro" : "Escuro"}
            </Button>
            <Button variant="secondary" size="sm" className="flex-1" onClick={signOut}>
              <LogOut className="size-4" />
              Sair
            </Button>
          </div>
        </div>
      </aside>

      {/* Topbar (mobile) */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-zinc-200 bg-white/85 px-4 backdrop-blur lg:hidden dark:border-zinc-800 dark:bg-zinc-950/85">
        <Logo />
        <div className="flex min-w-0 items-center gap-2">
          <Badge className="max-w-36 truncate">{user?.companyName}</Badge>
          {/* Quem sou eu + tema + sair num só lugar: o "Sair" deixa de ficar a um toque, colado no tema */}
          <button
            type="button"
            onClick={() => setAccountOpen(true)}
            aria-label="Conta e preferências"
            className="flex size-9 items-center justify-center rounded-full bg-zinc-200 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
          >
            {initials(user?.name ?? "")}
          </button>
        </div>
      </header>

      <Sheet open={accountOpen} onClose={() => setAccountOpen(false)} label="Conta e preferências">
        <div className="space-y-5 p-6 pt-4">
          <div className="flex items-center gap-3 pr-12">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-sm font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200" aria-hidden>
              {initials(user?.name ?? "")}
            </div>
            <div className="min-w-0">
              <p className="truncate font-semibold">{user?.name}</p>
              <p className="truncate text-sm text-muted">{user?.email}</p>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl bg-zinc-50 p-3 dark:bg-zinc-950/60">
              <dt className="text-xs text-muted">Empresa</dt>
              <dd className="mt-0.5 truncate font-medium">{user?.companyName}</dd>
            </div>
            <div className="rounded-xl bg-zinc-50 p-3 dark:bg-zinc-950/60">
              <dt className="text-xs text-muted">Papel</dt>
              <dd className="mt-1">
                <Badge tone={ROLE_TONES[role]}>{ROLE_LABELS[role]}</Badge>
              </dd>
            </div>
          </dl>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={toggle}>
              {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
              {theme === "dark" ? "Tema claro" : "Tema escuro"}
            </Button>
            <Button variant="secondary" onClick={signOut}>
              <LogOut className="size-4" /> Sair
            </Button>
          </div>
        </div>
      </Sheet>

      <main className="min-w-0 pb-20 lg:pb-0">
        <Outlet />
      </main>

      {/* Tab bar (mobile) */}
      <nav
        className="fixed inset-x-0 bottom-0 z-20 flex border-t border-zinc-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden dark:border-zinc-800 dark:bg-zinc-950/95"
        aria-label="Principal"
      >
        {nav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              cn(
                "flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium",
                isActive ? "text-brand-700 dark:text-brand-300" : "text-muted",
              )
            }
          >
            <item.icon className="size-5" />
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

/** `actionsClassName`: ex. "hidden sm:flex" quando a ação vira um botão flutuante no celular */
export function PageHeader({ title, description, actions, actionsClassName }: { title: string; description?: string; actions?: React.ReactNode; actionsClassName?: string }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className={cn("flex items-center gap-2", actionsClassName)}>{actions}</div>}
    </div>
  );
}
