import { PENDING_COLOR } from "@/lib/labels";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { FEATURES } from "@/lib/features";
import {
  LayoutDashboard,
  Smartphone,
  Users,
  Send,
  Bot,
  Sparkles,
  Settings,
  UserCog,
  ShieldCheck,
  LogOut,
  FileText,
  Clock,
  Inbox,
  KanbanSquare,
  ListChecks,
  Zap,
  ChevronDown,
  BarChart3, MessagesSquare, Mic, Building2, Activity, Bell, Headset, UserCheck, Pin, PinOff } from "lucide-react";
import { blockPeekUntilPointerLeaves, isPeekBlocked, toggleSidebarPinned } from "@/lib/sidebar-pin";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useAuth, type AppRole } from "./auth-provider";
import { ZapinMark } from "./zapin-mark";
import { SecurityDialog } from "./security-dialog";
import { Button } from "./ui/button";
import { useCompanyAlerts, useCompanyAlertsListener, useUnreadBadge } from "./company-alerts";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listNotifications } from "@/lib/team-insights.functions";
import { useShowGroups } from "@/lib/show-groups";
import { conversationStatusCounts } from "@/lib/inbox.functions";

type Item = { title: string; url: string; icon: React.ComponentType<{ className?: string }>; roles?: AppRole[] };

const SUP: AppRole[] = ["super_admin", "admin", "supervisor"];
const ADM: AppRole[] = ["super_admin", "admin"];

// Grupos por tarefa; cada item mantém os papéis que já tinha.
const groups: { label?: string; items: Item[] }[] = [
  { items: [{ title: "Dashboard", url: "/dashboard", icon: LayoutDashboard }] },
  {
    label: "Atender",
    items: [
      { title: "Atendimento", url: "/conversations", icon: Inbox },
      { title: "Contatos", url: "/contacts", icon: Users },
      { title: "Funil de Vendas", url: "/pipeline", icon: KanbanSquare },
      { title: "Agendamentos", url: "/schedules", icon: Clock, roles: SUP },
      { title: "Mensagens", url: "/messages", icon: MessagesSquare },
      ...(FEATURES.transcription ? [{ title: "Transcrições", url: "/transcripts", icon: Mic }] : []),
      { title: "Notificações", url: "/notifications", icon: Bell },
    ],
  },
  {
    label: "Engajar",
    items: [
      { title: "Campanhas", url: "/campaigns", icon: Send, roles: SUP },
      { title: "Modelos", url: "/templates", icon: FileText, roles: SUP },
    ],
  },
  {
    label: "Automatizar",
    items: [
      { title: "Chatbots", url: "/chatbots", icon: Bot, roles: SUP },
      { title: "Automações", url: "/automations", icon: Zap, roles: SUP },
      { title: "IA", url: "/ai", icon: Sparkles, roles: SUP },
    ],
  },
  {
    label: "Acompanhar",
    items: [
      { title: "Métricas", url: "/metrics", icon: Activity, roles: SUP },
      { title: "Relatórios", url: "/reports", icon: BarChart3, roles: SUP },
      { title: "Responsáveis", url: "/assignments", icon: UserCheck, roles: SUP },
      { title: "Atendentes", url: "/attendants", icon: Headset, roles: SUP },
      { title: "Visão por empresa", url: "/company-overview", icon: Building2, roles: SUP },
    ],
  },
  {
    label: "Configurar",
    items: [
      { title: "Instâncias", url: "/instances", icon: Smartphone },
      { title: "Filas", url: "/queues", icon: ListChecks, roles: ADM },
      { title: "Usuários", url: "/users", icon: UserCog, roles: ADM },
      { title: "Auditoria", url: "/audit", icon: ShieldCheck, roles: ADM },
      { title: "Configurações", url: "/settings", icon: Settings, roles: ADM },
    ],
  },
];

export function AppSidebar({
  pinned,
  peek,
  onPeekChange,
}: {
  pinned: boolean;
  peek: boolean;
  onPeekChange: (open: boolean) => void;
}) {
  const { state, isMobile } = useSidebar();
  const collapsed = !isMobile && state === "collapsed";
  const peekTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(peekTimer.current), []);
  const schedulePeek = (open: boolean, ms: number) => {
    clearTimeout(peekTimer.current);
    peekTimer.current = setTimeout(() => onPeekChange(open), ms);
  };
  const closePeek = () => {
    clearTimeout(peekTimer.current);
    onPeekChange(false);
    blockPeekUntilPointerLeaves();
  };
  // Em tela baixa o menu continua abaixo do que aparece: esmaece o fim e mostra uma seta.
  const [moreBelow, setMoreBelow] = useState(false);
  const contentRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const update = () => setMoreBelow(node.scrollHeight - node.scrollTop - node.clientHeight > 8);
    update();
    const size = new ResizeObserver(update);
    size.observe(node);
    // Os itens dependem do papel do usuário, que chega depois.
    const items = new MutationObserver(update);
    items.observe(node, { childList: true, subtree: true });
    node.addEventListener("scroll", update, { passive: true });
    return () => {
      size.disconnect();
      items.disconnect();
      node.removeEventListener("scroll", update);
    };
  }, []);
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const { profile, signOut, hasAnyRole } = useAuth();

  const [securityOpen, setSecurityOpen] = useState(false);
  const isActive = (url: string) => (url === "/" ? pathname === "/" : pathname.startsWith(url));
  const allowed = (item: Item) => !item.roles || hasAnyRole(item.roles);
  useCompanyAlertsListener(hasAnyRole(["super_admin", "admin", "supervisor"]));
  const { unread } = useCompanyAlerts();
  const notifFn = useServerFn(listNotifications);
  const showGroups = useShowGroups();
  // Conversas pendentes no item Atendimento: o que pede ação aparece no menu.
  const countsFn = useServerFn(conversationStatusCounts);
  const { data: inboxCounts } = useQuery({
    queryKey: ["inbox-counts", "sidebar"],
    queryFn: () => countsFn({ data: {} }),
    refetchInterval: 60000,
  });
  const pendingCount = (inboxCounts as any)?.pending ?? 0;
  const { data: notif } = useQuery({ queryKey: ["notifications", "badge", showGroups], queryFn: () => notifFn({ data: { only_unread: true, limit: 200, show_groups: showGroups } }), refetchInterval: 60000 });
  const notifUnread = notif?.unread ?? 0;
  useUnreadBadge(notifUnread);
  // Com o menu reduzido o número não cabe: um ponto avisa que há algo esperando.
  const dotFor = (url: string) =>
    url === "/conversations" && pendingCount > 0 ? "bg-[#f59e0b]"
    : url === "/notifications" && notifUnread > 0 ? "bg-destructive"
    : url === "/company-overview" && unread > 0 ? "bg-primary"
    : null;

  return (
    <Sidebar
      collapsible="icon"
      peek={peek && !pinned}
      onPointerEnter={(e) => { if (e.pointerType === "mouse" && !isPeekBlocked()) schedulePeek(true, 120); }}
      onPointerLeave={() => schedulePeek(false, 250)}
      onFocus={(e) => { if (e.currentTarget.contains(e.target) && e.target.matches(":focus-visible")) schedulePeek(true, 0); }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) schedulePeek(false, 0); }}
    >
      <SidebarHeader>
        <div className={`flex h-12 items-center gap-2 py-2 ${collapsed ? "px-0" : "px-2"}`}>
          <ZapinMark className="h-8 w-8 shrink-0" />
          {!collapsed && (
            <div className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="flex items-center justify-between text-lg font-bold leading-tight text-foreground">
                Zapin
                {!isMobile && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={toggleSidebarPinned}
                    aria-pressed={pinned}
                    aria-label="Manter menu aberto"
                    title={pinned ? "Soltar menu" : "Manter menu aberto"}
                    className="-my-1 h-7 w-7 shrink-0 text-sidebar-foreground/70 hover:text-sidebar-foreground"
                  >
                    {pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                  </Button>
                )}
              </span>
              <span className="truncate text-xs leading-tight text-muted-foreground">Atendimento para provedores</span>
            </div>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent ref={contentRef} className={moreBelow ? "[mask-image:linear-gradient(to_bottom,black_calc(100%-3.5rem),transparent_calc(100%-0.75rem))]" : undefined}>
        {groups.map((g, gi) => {
          const items = g.items.filter(allowed);
          if (!items.length) return null;
          return (
            <SidebarGroup key={g.label ?? gi} className={g.label ? undefined : "pb-0"}>
              {/* Aberto por cima, os títulos não aparecem: cada item fica na altura do ícone que a pessoa mirou. */}
              {g.label && (
                <SidebarGroupLabel className={peek && !pinned ? "pointer-events-none -mt-8 opacity-0" : undefined}>{g.label}</SidebarGroupLabel>
              )}
              <SidebarGroupContent>
                <SidebarMenu>
                  {items.map((item) => (
                    <SidebarMenuItem key={item.url}>
                      {collapsed && dotFor(item.url) && (
                        <span aria-hidden className={`pointer-events-none absolute right-0.5 top-0.5 z-10 h-2 w-2 rounded-full ${dotFor(item.url)}`} />
                      )}
                      <SidebarMenuButton asChild isActive={isActive(item.url)}>
                        <Link to={item.url} onClick={closePeek} className="flex items-center gap-2">
                          <item.icon className="h-4 w-4" />
                          <span>{item.title}</span>
                          {item.url === "/conversations" && pendingCount > 0 && (
                            <span aria-label={`${pendingCount} conversas pendentes`} title="Conversas pendentes" className={`ml-auto rounded-full px-1.5 text-xs font-semibold tabular-nums ${PENDING_COLOR}`}>{pendingCount > 99 ? "99+" : pendingCount}</span>
                          )}
                          {item.url === "/notifications" && notifUnread > 0 && (
                            <span aria-label={`${notifUnread} não lidas`} className="ml-auto rounded-full bg-destructive px-1.5 text-xs font-semibold text-destructive-foreground">{notifUnread > 99 ? "99+" : notifUnread}</span>
                          )}
                          {item.url === "/company-overview" && unread > 0 && (
                            <span aria-label={`${unread} novas notificações`} className="ml-auto rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">{unread}</span>
                          )}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          );
        })}
      </SidebarContent>
      {moreBelow && (
        <div aria-hidden className="pointer-events-none relative h-0">
          <ChevronDown className="absolute -top-4 left-1/2 h-4 w-4 -translate-x-1/2 text-sidebar-foreground/70" />
        </div>
      )}

      <SidebarFooter>
        <div className={`flex items-center gap-2 py-2 ${collapsed ? "px-0" : "px-2"}`}>
          <button
            type="button"
            onClick={() => setSecurityOpen(true)}
            title="Segurança da conta"
            aria-label={`Segurança da conta de ${profile?.name ?? "usuário"}`}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sidebar-accent text-xs font-medium text-sidebar-accent-foreground">
              {profile?.name?.charAt(0).toUpperCase() ?? "?"}
            </span>
            {!collapsed && (
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate text-xs font-medium text-sidebar-foreground">{profile?.name}</span>
                <span className="flex items-center gap-1 truncate text-xs text-sidebar-foreground/60">
                  <ShieldCheck className="h-3 w-3" /> {profile?.role}
                </span>
              </span>
            )}
          </button>
          {!collapsed && (
            <Button variant="ghost" size="icon" onClick={() => void signOut()} aria-label="Sair" title="Sair" className="h-7 w-7 text-sidebar-foreground/70 hover:text-sidebar-foreground">
              <LogOut className="h-4 w-4" />
            </Button>
          )}
        </div>
        <SecurityDialog open={securityOpen} onOpenChange={setSecurityOpen} />
      </SidebarFooter>
    </Sidebar>
  );
}
