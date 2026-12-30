import { PENDING_COLOR } from "@/lib/labels";
import { createFileRoute } from "@tanstack/react-router";
import { ErrorState } from "@/components/error-state";
import { Smartphone, Users, MessageSquare, Inbox, CheckCircle2, ArrowDownLeft, ArrowUpRight, Clock, Megaphone } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AppShell, PageHeader } from "@/components/app-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/components/auth-provider";
import { getDashboardStats, getRecentActivity } from "@/lib/dashboard.functions";
import { Link } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/dashboard")({ component: Dashboard });

function Dashboard() {
  const { profile } = useAuth();
  const fetchStats = useServerFn(getDashboardStats);
  const fetchActivity = useServerFn(getRecentActivity);

  const stats = useQuery({
    queryKey: ["dashboard", "stats"],
    queryFn: () => fetchStats(),
    refetchInterval: 30_000,
  });
  const activity = useQuery({
    queryKey: ["dashboard", "activity"],
    queryFn: () => fetchActivity(),
    refetchInterval: 30_000,
  });

  const s = stats.data;
  const pending = s?.pending ?? 0;
  const tiles = [
    { label: "Pendentes agora", value: s?.pending ?? "—", icon: Inbox, to: "/conversations", hot: pending > 0 },
    { label: "Em atendimento", value: s?.open ?? "—", icon: MessageSquare, to: "/conversations" },
    { label: "Fechadas hoje", value: s?.closed_today ?? "—", icon: CheckCircle2, to: "/conversations" },
    {
      label: "Números conectados",
      value: s ? `${s.instances.connected}/${s.instances.total}` : "—",
      icon: Smartphone,
      to: "/instances",
      hot: !!s && s.instances.total > 0 && s.instances.connected < s.instances.total,
    },
  ];

  const today = [
    { label: "Mensagens recebidas", value: s?.messages_in_today ?? "—", icon: ArrowDownLeft },
    { label: "Mensagens enviadas", value: s?.messages_out_today ?? "—", icon: ArrowUpRight },
    { label: "Conversas novas", value: s?.conversations_today ?? "—", icon: MessageSquare },
    { label: "Agendamentos pendentes", value: s?.schedules_pending ?? "—", icon: Clock },
    { label: "Campanhas em curso", value: s?.campaigns_active ?? "—", icon: Megaphone },
    { label: "Contatos", value: s?.contacts ?? "—", icon: Users },
  ];

  return (
    <AppShell title="Dashboard">
      <div className="space-y-6">
        <div>
          <PageHeader
            title={`Olá, ${profile?.name?.split(" ")[0] ?? ""}`}
            description="Visão geral da sua operação no WhatsApp."
          />
          {stats.isError && (
            <ErrorState className="mt-3" error={stats.error} what="as estatísticas" onRetry={() => stats.refetch()} />
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {tiles.map((t) => (
            <Link key={t.label} to={t.to}>
              <Card
                className={`transition-colors hover:border-primary/60 ${t.hot ? "border-warning/50 bg-warning/5" : ""}`}
              >
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-xs font-medium text-muted-foreground">{t.label}</CardTitle>
                  <t.icon className={`h-4 w-4 ${t.hot ? "text-[#b45309]" : "text-muted-foreground"}`} />
                </CardHeader>
                <CardContent>
                  <div className={`text-2xl font-bold tabular-nums ${t.hot ? "text-[#b45309]" : ""}`}>{t.value}</div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Hoje</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {today.map((t) => (
              <div key={t.label} className="rounded-lg border p-3">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <t.icon className="h-4 w-4" />
                  <span className="text-xs">{t.label}</span>
                </div>
                <div className="mt-1 text-xl font-semibold tabular-nums">{t.value}</div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-sm">Últimas conversas</CardTitle>
            <Link to="/conversations" className="text-xs text-primary hover:underline">
              Abrir Atendimento →
            </Link>
          </CardHeader>
          <CardContent>
            {activity.isLoading && <p className="text-xs text-muted-foreground">Carregando…</p>}
            {!activity.isLoading && (activity.data?.length ?? 0) === 0 && (
              <p className="text-xs text-muted-foreground">Nenhuma conversa recente.</p>
            )}
            <ul className="divide-y">
              {(activity.data ?? []).map((c: any) => (
                <li key={c.id} className="flex items-center gap-3 py-2">
                  <div className="grid h-8 w-8 place-items-center rounded-full bg-muted text-xs font-medium">
                    {(c.contacts?.name ?? c.contacts?.phone ?? "?").charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {c.contacts?.name ?? c.contacts?.phone ?? "—"}
                      {c.is_group && <Badge variant="secondary" className="ml-2 text-xs">Grupo</Badge>}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {c.instances?.name ?? "—"} · {c.last_message ?? "sem mensagens"}
                    </p>
                  </div>
                  <Badge
                    variant={c.status === "closed" ? "outline" : "secondary"}
                    className={c.status === "pending" ? `text-xs ${PENDING_COLOR} hover:bg-[#f59e0b]` : "text-xs"}
                  >
                    {c.status === "pending" ? "Pendente" : c.status === "closed" ? "Fechada" : "Aberta"}
                  </Badge>
                  {c.unread_count > 0 && (
                    <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                      {c.unread_count}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
