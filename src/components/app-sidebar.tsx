import { Link, useRouterState } from "@tanstack/react-router";
import { FEATURES } from "@/lib/features";
import {
  LayoutDashboard,
  Smartphone,
  Users,
  Send,
  MessageSquare,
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
  BarChart3, MessagesSquare, Mic, Building2, Activity, Bell, Headset, UserCheck } from "lucide-react";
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
import { Button } from "./ui/button";
import { useCompanyAlerts, useCompanyAlertsListener, useUnreadBadge } from "./company-alerts";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listNotifications } from "@/lib/team-insights.functions";

type Item = { title: string; url: string; icon: React.ComponentType<{ className?: string }>; roles?: AppRole[] };

const operationItems: Item[] = [
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
  { title: "Atendimento", url: "/conversations", icon: Inbox },
  { title: "Mensagens", url: "/messages", icon: MessagesSquare },
  ...(FEATURES.transcription ? [{ title: "Transcrições", url: "/transcripts", icon: Mic }] : []),
  { title: "Funil de Vendas", url: "/pipeline", icon: KanbanSquare },
  { title: "Instâncias", url: "/instances", icon: Smartphone },
  { title: "Contatos", url: "/contacts", icon: Users },
  { title: "Modelos", url: "/templates", icon: FileText, roles: ["super_admin", "admin", "supervisor"] },
  { title: "Agendamentos", url: "/schedules", icon: Clock, roles: ["super_admin", "admin", "supervisor"] },
  { title: "Campanhas", url: "/campaigns", icon: Send, roles: ["super_admin", "admin", "supervisor"] },
  { title: "Chatbots", url: "/chatbots", icon: Bot, roles: ["super_admin", "admin", "supervisor"] },
  { title: "Automações", url: "/automations", icon: Zap, roles: ["super_admin", "admin", "supervisor"] },
  { title: "Relatórios", url: "/reports", icon: BarChart3, roles: ["super_admin", "admin", "supervisor"] },
  { title: "Métricas", url: "/metrics", icon: Activity, roles: ["super_admin", "admin", "supervisor"] },
  { title: "Notificações", url: "/notifications", icon: Bell },
  { title: "Responsáveis", url: "/assignments", icon: UserCheck, roles: ["super_admin", "admin", "supervisor"] },
  { title: "Atendentes", url: "/attendants", icon: Headset, roles: ["super_admin", "admin", "supervisor"] },
  { title: "Visão por empresa", url: "/company-overview", icon: Building2, roles: ["super_admin", "admin", "supervisor"] },
  { title: "IA", url: "/ai", icon: Sparkles, roles: ["super_admin", "admin", "supervisor"] },
];

const adminItems: Item[] = [
  { title: "Filas", url: "/queues", icon: ListChecks, roles: ["super_admin", "admin"] },
  { title: "Usuários", url: "/users", icon: UserCog, roles: ["super_admin", "admin"] },
  { title: "Auditoria", url: "/audit", icon: ShieldCheck, roles: ["super_admin", "admin"] },
  { title: "Configurações", url: "/settings", icon: Settings, roles: ["super_admin", "admin"] },
];


export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const { profile, signOut, hasAnyRole } = useAuth();

  const isActive = (url: string) => (url === "/" ? pathname === "/" : pathname.startsWith(url));
  const allowed = (item: Item) => !item.roles || hasAnyRole(item.roles);
  useCompanyAlertsListener(hasAnyRole(["super_admin", "admin", "supervisor"]));
  const { unread } = useCompanyAlerts();
  const notifFn = useServerFn(listNotifications);
  const { data: notif } = useQuery({ queryKey: ["notifications", "badge"], queryFn: () => notifFn({ data: { only_unread: true, limit: 200 } }), refetchInterval: 60000 });
  const notifUnread = notif?.unread ?? 0;
  useUnreadBadge(notifUnread);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex items-center gap-2 px-2 py-2">
          <div className="grid h-8 w-8 place-items-center rounded-md bg-primary text-primary-foreground">
            <MessageSquare className="h-4 w-4" />
          </div>
          {!collapsed && (
            <div className="flex flex-col leading-tight">
              <span className="text-sm font-semibold text-sidebar-foreground">Zapfy</span>
              <span className="text-[10px] text-sidebar-foreground/60">WhatsApp Suite</span>
            </div>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Operação</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {operationItems.filter(allowed).map((item) => (
                <SidebarMenuItem key={item.url}>
                  <SidebarMenuButton asChild isActive={isActive(item.url)} tooltip={item.title}>
                    <Link to={item.url} className="flex items-center gap-2">
                      <item.icon className="h-4 w-4" />
                      <span>{item.title}</span>
                      {item.url === "/notifications" && notifUnread > 0 && (
                        <span aria-label={`${notifUnread} não lidas`} className="ml-auto rounded-full bg-destructive px-1.5 text-[10px] font-semibold text-destructive-foreground">{notifUnread > 99 ? "99+" : notifUnread}</span>
                      )}
                      {item.url === "/company-overview" && unread > 0 && (
                        <span aria-label={`${unread} novas notificações`} className="ml-auto rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">{unread}</span>
                      )}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {hasAnyRole(["super_admin", "admin"]) && (
          <SidebarGroup>
            <SidebarGroupLabel>Administração</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {adminItems.filter(allowed).map((item) => (
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton asChild isActive={isActive(item.url)} tooltip={item.title}>
                      <Link to={item.url} className="flex items-center gap-2">
                        <item.icon className="h-4 w-4" />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter>
        <div className="flex items-center gap-2 px-2 py-2">
          <div className="grid h-8 w-8 place-items-center rounded-full bg-sidebar-accent text-sidebar-accent-foreground text-xs font-medium">
            {profile?.name?.charAt(0).toUpperCase() ?? "?"}
          </div>
          {!collapsed && (
            <div className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="truncate text-xs font-medium text-sidebar-foreground">{profile?.name}</span>
              <span className="flex items-center gap-1 truncate text-[10px] text-sidebar-foreground/60">
                <ShieldCheck className="h-3 w-3" /> {profile?.role}
              </span>
            </div>
          )}
          {!collapsed && (
            <Button variant="ghost" size="icon" onClick={() => void signOut()} className="h-7 w-7 text-sidebar-foreground/70 hover:text-sidebar-foreground">
              <LogOut className="h-4 w-4" />
            </Button>
          )}
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
