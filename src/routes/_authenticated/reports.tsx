import { createFileRoute } from "@tanstack/react-router";
import { ErrorState } from "@/components/error-state";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, FileSpreadsheet, FileText, BarChart3, Users, Send } from "lucide-react";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { AppShell, PageHeader } from "@/components/app-shell";
import { plural } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  campaignsReport,
  operatorsReport,
  contactsReport,
  campaignRecipients,
} from "@/lib/reports.functions";

export const Route = createFileRoute("/_authenticated/reports")({
  component: ReportsPage,
  head: () => ({
    meta: [
      { title: "Relatórios — Zapin" },
      { name: "description", content: "Relatórios de campanhas, operadores e contatos." },
    ],
  }),
});

function todayISO(offsetDays = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function downloadCsv(rows: any[], filename: string) {
  const csv = Papa.unparse(rows);
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  triggerDownload(blob, filename);
}
function downloadXlsx(rows: any[], filename: string, sheet = "Relatório") {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet);
  const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  triggerDownload(blob, filename);
}
function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function DateRange({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (r: { from: string; to: string }) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div>
        <Label className="text-xs">De</Label>
        <Input type="date" value={from} onChange={(e) => onChange({ from: e.target.value, to })} className="h-9" />
      </div>
      <div>
        <Label className="text-xs">Até</Label>
        <Input type="date" value={to} onChange={(e) => onChange({ from, to: e.target.value })} className="h-9" />
      </div>
      <div className="flex gap-1">
        <Button variant="outline" size="sm" onClick={() => onChange({ from: todayISO(-6), to: todayISO(0) })}>7d</Button>
        <Button variant="outline" size="sm" onClick={() => onChange({ from: todayISO(-29), to: todayISO(0) })}>30d</Button>
        <Button variant="outline" size="sm" onClick={() => onChange({ from: "", to: "" })}>Tudo</Button>
      </div>
    </div>
  );
}

function ReportsPage() {
  return (
    <AppShell title="Relatórios">
      <Tabs defaultValue="campaigns" className="space-y-4">
        <PageHeader
          title="Relatórios"
          description="Resultado das campanhas, desempenho dos operadores e base de contatos."
          actions={
            <TabsList>
              <TabsTrigger value="campaigns"><Send className="mr-1 h-4 w-4" />Campanhas</TabsTrigger>
              <TabsTrigger value="operators"><Users className="mr-1 h-4 w-4" />Operadores</TabsTrigger>
              <TabsTrigger value="contacts"><BarChart3 className="mr-1 h-4 w-4" />Contatos</TabsTrigger>
            </TabsList>
          }
        />
        <TabsContent value="campaigns"><CampaignsTab /></TabsContent>
        <TabsContent value="operators"><OperatorsTab /></TabsContent>
        <TabsContent value="contacts"><ContactsTab /></TabsContent>
      </Tabs>
    </AppShell>
  );
}

// ============ CAMPAIGNS ============
function CampaignsTab() {
  const fn = useServerFn(campaignsReport);
  const recFn = useServerFn(campaignRecipients);
  const [range, setRange] = useState({ from: todayISO(-29), to: todayISO(0) });
  const [detailId, setDetailId] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["report-campaigns", range],
    queryFn: () => fn({ data: range }),
  });
  const list = (data as any)?.list ?? [];
  const totals = (data as any)?.totals ?? { campaigns: 0, total: 0, sent: 0, error: 0 };

  const { data: recipients = [] } = useQuery({
    queryKey: ["report-campaign-recipients", detailId],
    queryFn: () => recFn({ data: { campaign_id: detailId! } }),
    enabled: !!detailId,
  });

  const flatRows = useMemo(
    () =>
      list.map((r: any) => ({
        Nome: r.name,
        Status: r.status,
        Total: r.total_count ?? 0,
        Enviadas: r.sent_count ?? 0,
        Erros: r.error_count ?? 0,
        Pendentes: r.pending,
        "Taxa entrega (%)": r.delivery_rate,
        Criada: r.created_at ? new Date(r.created_at).toLocaleString("pt-BR") : "",
        Concluída: r.completed_at ? new Date(r.completed_at).toLocaleString("pt-BR") : "",
      })),
    [list],
  );

  const detailRows = useMemo(
    () =>
      (recipients as any[]).map((r) => ({
        Contato: r.contacts?.name ?? "",
        Telefone: r.contacts?.phone ?? "",
        Status: r.status,
        Enviado_em: r.sent_at ? new Date(r.sent_at).toLocaleString("pt-BR") : "",
        Erro: r.error_message ?? "",
        Mensagem: r.resolved_message ?? "",
      })),
    [recipients],
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Campanhas</CardTitle>
            <p className="text-xs text-muted-foreground">Período selecionado</p>
          </div>
          <div className="flex items-center gap-2">
            <DateRange from={range.from} to={range.to} onChange={setRange} />
          </div>
        </CardHeader>
        <CardContent>
          {error && <ErrorState className="mb-4" error={error} what="o relatório de campanhas" onRetry={() => refetch()} />}
          <div className="mb-4 grid gap-3 sm:grid-cols-4">
            <Stat label="Campanhas" value={totals.campaigns} loading={isLoading} />
            <Stat label="Destinatários" value={totals.total} loading={isLoading} />
            <Stat label="Enviadas" value={totals.sent} highlight="ok" loading={isLoading} />
            <Stat label="Erros" value={totals.error} highlight="err" loading={isLoading} />
          </div>
          <div className="mb-3 flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => downloadCsv(flatRows, `campanhas_${range.from}_${range.to}.csv`)}>
              <FileText className="mr-1 h-4 w-4" /> CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => downloadXlsx(flatRows, `campanhas_${range.from}_${range.to}.xlsx`, "Campanhas")}>
              <FileSpreadsheet className="mr-1 h-4 w-4" /> XLSX
            </Button>
          </div>
          <div className="overflow-x-auto rounded border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Enviadas</TableHead>
                  <TableHead className="text-right">Erros</TableHead>
                  <TableHead className="text-right">Entrega</TableHead>
                  <TableHead>Criada</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading && <TableRow><TableCell colSpan={8} className="text-center text-sm text-muted-foreground">Carregando…</TableCell></TableRow>}
                {!isLoading && !error && list.length === 0 && <TableRow><TableCell colSpan={8} className="text-center text-sm text-muted-foreground">Sem campanhas.</TableCell></TableRow>}
                {list.map((r: any) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    <TableCell><Badge variant="outline">{r.status}</Badge></TableCell>
                    <TableCell className="text-right">{r.total_count ?? 0}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.sent_count ?? 0}</TableCell>
                    <TableCell className={`text-right tabular-nums ${(r.error_count ?? 0) > 0 ? "text-destructive" : "text-muted-foreground"}`}>{r.error_count ?? 0}</TableCell>
                    <TableCell className="text-right">{r.delivery_rate}%</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{r.created_at ? new Date(r.created_at).toLocaleDateString("pt-BR") : ""}</TableCell>
                    <TableCell>
                      <Button size="sm" variant="ghost" onClick={() => setDetailId(r.id)}>Detalhes</Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={!!detailId} onOpenChange={(o) => !o && setDetailId(null)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>Destinatários da campanha</DialogTitle>
          </DialogHeader>
          <div className="mb-2 flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => downloadCsv(detailRows, `campanha_${detailId}.csv`)}>
              <FileText className="mr-1 h-4 w-4" /> CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => downloadXlsx(detailRows, `campanha_${detailId}.xlsx`, "Destinatários")}>
              <FileSpreadsheet className="mr-1 h-4 w-4" /> XLSX
            </Button>
          </div>
          <div className="max-h-[60vh] overflow-y-auto rounded border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Contato</TableHead>
                  <TableHead>Telefone</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Enviado em</TableHead>
                  <TableHead>Erro</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(recipients as any[]).map((r: any) => (
                  <TableRow key={r.id}>
                    <TableCell>{r.contacts?.name ?? "—"}</TableCell>
                    <TableCell className="font-mono text-xs">{r.contacts?.phone ?? "—"}</TableCell>
                    <TableCell><Badge variant="outline">{r.status}</Badge></TableCell>
                    <TableCell className="text-xs">{r.sent_at ? new Date(r.sent_at).toLocaleString("pt-BR") : "—"}</TableCell>
                    <TableCell className="text-xs text-destructive">{r.error_message ?? ""}</TableCell>
                  </TableRow>
                ))}
                {(recipients as any[]).length === 0 && (
                  <TableRow><TableCell colSpan={5} className="text-center text-sm text-muted-foreground">Sem destinatários.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ============ OPERATORS ============
function OperatorsTab() {
  const fn = useServerFn(operatorsReport);
  const [range, setRange] = useState({ from: todayISO(-29), to: todayISO(0) });
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["report-operators", range],
    queryFn: () => fn({ data: range }),
  });

  const flatRows = useMemo(
    () =>
      (rows as any[]).map((r) => ({
        Nome: r.name,
        Email: r.email,
        Papel: r.role,
        Ativo: r.is_active ? "Sim" : "Não",
        Conversas: r.conversations,
        "Conversas abertas": r.conversations_open,
        "Conversas fechadas": r.conversations_closed,
        Campanhas: r.campaigns,
        "Mensagens enviadas (campanhas)": r.campaign_messages_sent,
      })),
    [rows],
  );

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Operadores</CardTitle>
          <p className="text-xs text-muted-foreground">Atividade por usuário no período</p>
        </div>
        <DateRange from={range.from} to={range.to} onChange={setRange} />
      </CardHeader>
      <CardContent>
        <div className="mb-3 flex justify-end gap-2">
          <Button size="sm" variant="outline" onClick={() => downloadCsv(flatRows, `operadores_${range.from}_${range.to}.csv`)}>
            <FileText className="mr-1 h-4 w-4" /> CSV
          </Button>
          <Button size="sm" variant="outline" onClick={() => downloadXlsx(flatRows, `operadores_${range.from}_${range.to}.xlsx`, "Operadores")}>
            <FileSpreadsheet className="mr-1 h-4 w-4" /> XLSX
          </Button>
        </div>
        <div className="overflow-x-auto rounded border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Usuário</TableHead>
                <TableHead>Papel</TableHead>
                <TableHead className="text-right">Conversas</TableHead>
                <TableHead className="text-right">Abertas</TableHead>
                <TableHead className="text-right">Fechadas</TableHead>
                <TableHead className="text-right">Campanhas</TableHead>
                <TableHead className="text-right">Msgs enviadas</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && <TableRow><TableCell colSpan={7} className="text-center text-sm text-muted-foreground">Carregando…</TableCell></TableRow>}
              {!isLoading && (rows as any[]).length === 0 && <TableRow><TableCell colSpan={7} className="text-center text-sm text-muted-foreground">Sem dados.</TableCell></TableRow>}
              {(rows as any[]).map((r: any) => (
                <TableRow key={r.user_id}>
                  <TableCell>
                    <div className="text-sm font-medium">{r.name}</div>
                    <div className="text-xs text-muted-foreground">{r.email}</div>
                  </TableCell>
                  <TableCell><Badge variant="outline">{r.role}</Badge></TableCell>
                  <TableCell className="text-right">{r.conversations}</TableCell>
                  <TableCell className="text-right">{r.conversations_open}</TableCell>
                  <TableCell className="text-right text-muted-foreground">{r.conversations_closed}</TableCell>
                  <TableCell className="text-right">{r.campaigns}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.campaign_messages_sent}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

// ============ CONTACTS ============
function ContactsTab() {
  const fn = useServerFn(contactsReport);
  const [range, setRange] = useState({ from: todayISO(-29), to: todayISO(0) });
  const { data, isLoading } = useQuery({
    queryKey: ["report-contacts", range],
    queryFn: () => fn({ data: range }),
  });
  const d = (data as any) ?? { total: 0, daily: [], cities: [], tags: [], list: [] };

  const dailyRows = useMemo(() => d.daily.map((x: any) => ({ Data: x.date, Novos: x.count })), [d.daily]);
  const cityRows = useMemo(() => d.cities.map((x: any) => ({ Cidade: x.city, Contatos: x.count })), [d.cities]);
  const tagRows = useMemo(() => d.tags.map((x: any) => ({ Tag: x.tag, Contatos: x.count })), [d.tags]);
  const listRows = useMemo(
    () =>
      d.list.map((x: any) => ({
        Nome: x.name,
        Telefone: x.phone,
        Cidade: x.city ?? "",
        Estado: x.state ?? "",
        Criado_em: x.created_at ? new Date(x.created_at).toLocaleString("pt-BR") : "",
      })),
    [d.list],
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Contatos</CardTitle>
            <p className="text-xs text-muted-foreground">{plural(d.total, "contato", "contatos")} no período</p>
          </div>
          <DateRange from={range.from} to={range.to} onChange={setRange} />
        </CardHeader>
        <CardContent>
          <div className="mb-3 flex justify-end gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const wb = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(listRows), "Contatos");
                XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dailyRows), "Por dia");
                XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cityRows), "Por cidade");
                XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tagRows), "Por tag");
                const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" });
                triggerDownload(
                  new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
                  `contatos_${range.from}_${range.to}.xlsx`,
                );
              }}
            >
              <FileSpreadsheet className="mr-1 h-4 w-4" /> XLSX completo
            </Button>
            <Button size="sm" variant="outline" onClick={() => downloadCsv(listRows, `contatos_${range.from}_${range.to}.csv`)}>
              <Download className="mr-1 h-4 w-4" /> CSV lista
            </Button>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <MiniTable title="Novos por dia" rows={dailyRows} col1="Data" col2="Novos" loading={isLoading} />
            <MiniTable title="Por cidade" rows={cityRows} col1="Cidade" col2="Contatos" loading={isLoading} />
            <MiniTable title="Por tag" rows={tagRows} col1="Tag" col2="Contatos" loading={isLoading} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function MiniTable({ title, rows, col1, col2, loading }: { title: string; rows: any[]; col1: string; col2: string; loading?: boolean }) {
  return (
    <div className="rounded border">
      <div className="border-b bg-muted/40 px-3 py-2 text-xs font-semibold uppercase text-muted-foreground">{title}</div>
      <div className="max-h-72 overflow-y-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{col1}</TableHead>
              <TableHead className="text-right">{col2}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && <TableRow><TableCell colSpan={2} className="text-center text-sm text-muted-foreground">Carregando…</TableCell></TableRow>}
            {!loading && rows.length === 0 && <TableRow><TableCell colSpan={2} className="text-center text-sm text-muted-foreground">—</TableCell></TableRow>}
            {rows.map((r, i) => (
              <TableRow key={i}>
                <TableCell className="text-sm">{r[col1]}</TableCell>
                <TableCell className="text-right text-sm">{r[col2]}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function Stat({ label, value, highlight, loading }: { label: string; value: number; highlight?: "ok" | "err"; loading?: boolean }) {
  // Cor só quando há algo a destacar: "0 erros" não é alerta.
  const tone = value > 0 ? (highlight === "ok" ? "text-success" : highlight === "err" ? "text-destructive" : "") : "";
  return (
    <div className="rounded-md border bg-card p-3">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      {loading ? (
        <div className="mt-1.5 h-7 w-16 animate-pulse rounded bg-muted" aria-label="Carregando" />
      ) : (
        <p className={`text-2xl font-bold tabular-nums ${tone}`}>{value.toLocaleString("pt-BR")}</p>
      )}
    </div>
  );
}
