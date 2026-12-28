import { useState, type ReactNode } from "react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "./app-sidebar";
import { MobileNav } from "./mobile-nav";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "./theme-toggle";
import { toggleSidebarPinned, useSidebarPinned } from "@/lib/sidebar-pin";

export function AppShell({
  title,
  actions,
  hideMobileNav = false,
  compact = false,
  children,
}: {
  title: string;
  actions?: ReactNode;
  /** Esconde a barra inferior do celular (ex.: conversa aberta, para sobrar espaço ao campo de resposta). */
  hideMobileNav?: boolean;
  /** Margens menores no computador, para telas que ocupam a altura toda (Atendimento). */
  compact?: boolean;
  children: ReactNode;
}) {
  const pinned = useSidebarPinned();
  const [peek, setPeek] = useState(false);
  const pinLabel = pinned ? "Reduzir menu" : "Manter menu aberto";
  return (
    <SidebarProvider open={pinned || peek} onOpenChange={toggleSidebarPinned}>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar pinned={pinned} peek={peek} onPeekChange={setPeek} />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur">
            <SidebarTrigger title={pinLabel} aria-label={pinLabel} />
            <h1 className="text-sm font-semibold text-foreground">{title}</h1>
            <div className="ml-auto flex items-center gap-2">
              {actions}
              <ThemeToggle />
            </div>
          </header>
          <main
            className={cn(
              "min-w-0 flex-1 p-4",
              compact ? "md:p-3" : "md:p-6",
              !hideMobileNav && "max-md:pb-[calc(4.5rem+env(safe-area-inset-bottom))]",
            )}
          >
            {children}
          </main>
        </div>
        {!hideMobileNav && <MobileNav />}
      </div>
    </SidebarProvider>
  );
}

/** Cabeçalho padrão das telas: título, descrição e ações (CTA principal à direita). */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h2 className="text-xl font-semibold tracking-tight text-foreground">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function PagePlaceholder({ title, description }: { title: string; description: string }) {
  return (
    <div className="mx-auto max-w-3xl rounded-xl border border-dashed bg-card p-10 text-center">
      <h2 className="text-2xl font-semibold text-foreground">{title}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{description}</p>
      <p className="mt-6 inline-block rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
        Módulo em construção — Fase 1
      </p>
    </div>
  );
}
