import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { InactiveContactsCard } from "@/components/inactive-contacts-card";
import { markAlertsRead, useCompanyAlerts } from "@/components/company-alerts";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Users, Inbox, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getCompanyOverview, listInsightCompanies } from "@/lib/company-insights.functions";

export const Route = createFileRoute("/_authenticated/company-overview")({
  component: Page,
  head: () => ({ meta: [{ title: "Visão por empresa • Zapfy" }, { name: "description", content: "Contatos, conversas e mensagens de cada empresa." }] }),
});

const STATUS: Record<string, string> = { pending: "Pendente", open: "Aberta", closed: "Fechada" };

function Page() {
  const listFn = useServerFn(listInsightCompanies);
  const overviewFn = useServerFn(getCompanyOverview);
  const [cid, setCid] = useState<string | null>(null);
  const { data: list, error: listErr } = useQuery({ queryKey: ["insight-companies"], queryFn: () => listFn() });
  useEffect(() => { if (list && !cid) setCid(list.own ?? list.companies[0]?.id ?? null); }, [list, cid]);
  const { data, isLoading, error } = useQuery({
    queryKey: ["company-overview", cid],
    queryFn: () => overviewFn({ data: { company_id: cid! } }),
    enabled: !!cid,
  });
  const k = data?.kpis;
  const qc = useQueryClient();
  const { alerts, unread } = useCompanyAlerts();
  const mine = alerts.filter((a) => a.company_id === cid);
  useEffect(() => { markAlertsRead(); }, [unread]);
  useEffect(() => { if (mine.length) qc.invalidateQueries({ queryKey: ["company-overview", cid] }); }, [mine.length, cid, qc]);
  return (
    <AppShell>
      <div className="space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Visão por empresa</h1>
            <p className="text-sm text-muted-foreground">O que cada empresa está recebendo e respondendo.</p>
          </div>
          <Select value={cid ?? ""} onValueChange={setCid}>
            <SelectTrigger className="h-9 w-64" aria-label="Empresa"><SelectValue placeholder="Empresa" /></SelectTrigger>
            <SelectContent>
              {(list?.companies ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {(listErr || error) && <p className="text-sm text-destructive">{((listErr || error) as Error).message}</p>}
        <Card>
          <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Bell className="h-4 w-4" />Notificações desta empresa</CardTitle></CardHeader>
          <CardContent className="space-y-1">
            {mine.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma conversa nova ou fechada desde que você abriu o app.</p>}
            {mine.slice(0, 8).map((a) => (
              <div key={a.id} className="flex items-center gap-2 text-sm">
                <Badge variant={a.kind === "new" ? "default" : "secondary"} className="text-[10px]">{a.kind === "new" ? "Nova conversa" : "Fechada"}</Badge>
                <span className="text-xs text-muted-foreground">{new Date(a.at).toLocaleTimeString("pt-BR")}</span>
                {cid === list?.own && <Link to="/conversations" search={{ c: a.conversation_id }} className="ml-auto text-xs text-primary hover:underline">Abrir</Link>}
              </div>
            ))}
          </CardContent>
        </Card>
        {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
        {k && (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Kpi icon={Users} label="Contatos" value={k.contacts} />
            <Kpi icon={Inbox} label="Pendentes" value={k.pending} />
            <Kpi icon={Inbox} label="Abertas" value={k.open} />
            <Kpi icon={Inbox} label="Fechadas" value={k.closed} />
            <Kpi icon={ArrowDownLeft} label="Recebidas (30 dias)" value={k.inbound30} />
            <Kpi icon={ArrowUpRight} label="Respondidas (30 dias)" value={k.outbound30} />
          </div>
        )}
        {data && (
          <div className="grid gap-4 xl:grid-cols-3">
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">Conversas recentes</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {data.conversations.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma conversa.</p>}
                {data.conversations.map((c) => (
                  <div key={c.id} className="rounded-md border p-2 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                      <Badge variant="outline" className="shrink-0 text-[10px]">{STATUS[c.status] ?? c.status}</Badge>
                      {cid === list?.own && (
                        <Link to="/conversations" search={{ c: c.id }} title="Abrir no Atendimento" aria-label="Abrir no Atendimento" className="shrink-0 text-muted-foreground hover:text-foreground">
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      )}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">{c.instance ? `${c.instance} · ` : ""}{c.last_message ?? "—"}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">Últimas mensagens</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {data.messages.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma mensagem.</p>}
                {data.messages.map((m) => (
                  <div key={m.id} className="rounded-md border p-2 text-sm">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Badge variant={m.from_me ? "secondary" : "outline"} className="text-[10px]">{m.from_me ? "respondida" : "recebida"}</Badge>
                      <span className="min-w-0 flex-1 truncate font-medium text-foreground">{m.name}</span>
                      <span className="shrink-0">{new Date(m.timestamp).toLocaleString("pt-BR")}</span>
                    </div>
                    <p className="mt-1 line-clamp-2">{m.text ?? `[${m.type}]`}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">Contatos novos</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {data.contacts.length === 0 && <p className="text-sm text-muted-foreground">Nenhum contato.</p>}
                {data.contacts.map((c) => (
                  <div key={c.id} className="flex items-center gap-2 rounded-md border p-2 text-sm">
                    <span className="min-w-0 flex-1 truncate font-medium">{c.name ?? c.phone}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{new Date(c.created_at).toLocaleDateString("pt-BR")}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}
        {cid && <InactiveContactsCard companyId={cid} />}
      </div>
    </AppShell>
  );
}

function Kpi({ icon: Icon, label, value }: { icon: React.ComponentType<{ className?: string }>; label: string; value: number }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className="h-3.5 w-3.5" />{label}</div>
        <div className="mt-1 text-2xl font-semibold">{value.toLocaleString("pt-BR")}</div>
      </CardContent>
    </Card>
  );
}
