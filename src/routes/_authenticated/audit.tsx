import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { ConversationAuditCard } from "@/components/conversation-audit-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertCircle, CheckCircle2, RefreshCw, Users2, Download } from "lucide-react";
import {
  listWebhookEventsDetailed,
  consolidateGroupConversations,
} from "@/lib/webhooks.functions";

export const Route = createFileRoute("/_authenticated/audit")({
  component: AuditPage,
  head: () => ({
    meta: [
      { title: "Auditoria • Zapfy" },
      { name: "description", content: "Eventos do webhook, renomeios e mesclagens de conversas." },
    ],
  }),
});

function AuditPage() {
  const listFn = useServerFn(listWebhookEventsDetailed);
  const consolidateFn = useServerFn(consolidateGroupConversations);
  const qc = useQueryClient();
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [q, setQ] = useState("");

  const { data: events = [], isLoading, refetch, isFetching } = useQuery({
    queryKey: ["audit-events", onlyErrors],
    queryFn: () => listFn({ data: { only_errors: onlyErrors, limit: 200 } }),
    refetchInterval: 15000,
  });

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return events as any[];
    return (events as any[]).filter((e) =>
      [e.event_type, e.instance_name, e.remote_jid, e.participant_jid, e.participant_name, e.message_type, e.error_message]
        .filter(Boolean)
        .some((v: string) => String(v).toLowerCase().includes(s)),
    );
  }, [events, q]);

  const exportCsv = () => {
    const rows = filtered as any[];
    const headers = [
      "created_at", "event_type", "instance_name", "remote_jid", "is_group",
      "participant_jid", "participant_name", "from_me", "message_type", "success", "error_message",
    ];
    const escape = (v: unknown) => {
      const s = v == null ? "" : String(v);
      return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [
      headers.join(","),
      ...rows.map((r) => headers.map((h) => escape((r as any)[h])).join(",")),
    ].join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit-webhook-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const consolidate = useMutation({
    mutationFn: () => consolidateFn({}),
    onSuccess: (r: any) => {
      toast.success(
        `Consolidação: ${r.mergedConversations} grupo(s), ${r.movedMessages} msg(s) movidas, ${r.removedConversations} conversa(s) removida(s).`,
      );
      qc.invalidateQueries();
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao consolidar"),
  });

  const errCount = (events as any[]).filter((e) => !e.success).length;

  return (
    <AppShell>
      <div className="space-y-6 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Auditoria</h1>
            <p className="text-sm text-muted-foreground">
              Eventos recebidos do webhook e ferramentas de manutenção.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
              <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} /> Atualizar
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={filtered.length === 0}>
              <Download className="h-4 w-4" /> Exportar CSV
            </Button>
            <Button
              size="sm"
              onClick={() => consolidate.mutate()}
              disabled={consolidate.isPending}
            >
              <Users2 className="h-4 w-4" />
              {consolidate.isPending ? "Consolidando…" : "Consolidar grupos duplicados"}
            </Button>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-muted-foreground">Eventos recentes</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">{(events as any[]).length}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-muted-foreground">Com erro</CardTitle>
            </CardHeader>
            <CardContent>
              <p className={`text-2xl font-semibold ${errCount ? "text-destructive" : ""}`}>{errCount}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-muted-foreground">Auto-refresh</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">A cada 15 s</p>
            </CardContent>
          </Card>
        </div>

        <ConversationAuditCard />

        <Card>
          <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <CardTitle className="text-base">Eventos do webhook</CardTitle>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <Switch id="only-err" checked={onlyErrors} onCheckedChange={setOnlyErrors} />
                <Label htmlFor="only-err" className="text-xs">Somente erros</Label>
              </div>
              <Input
                className="h-8 w-64"
                placeholder="Filtrar por JID, participante, tipo de evento, instância…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[140px]">Quando</TableHead>
                  <TableHead>Evento</TableHead>
                  <TableHead>Instância</TableHead>
                  <TableHead>Conversa</TableHead>
                  <TableHead>Participante</TableHead>
                  <TableHead>Tipo msg</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading && (
                  <TableRow><TableCell colSpan={7} className="text-center text-sm text-muted-foreground">Carregando…</TableCell></TableRow>
                )}
                {!isLoading && filtered.length === 0 && (
                  <TableRow><TableCell colSpan={7} className="text-center text-sm text-muted-foreground">Sem eventos.</TableCell></TableRow>
                )}
                {filtered.map((e: any) => (
                  <TableRow key={e.id}>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(e.created_at).toLocaleString("pt-BR")}
                    </TableCell>
                    <TableCell className="text-xs">
                      <span className="font-medium">{e.event_type}</span>
                      {e.from_me === true && <Badge variant="secondary" className="ml-2 text-[10px]">saída</Badge>}
                      {e.from_me === false && <Badge variant="outline" className="ml-2 text-[10px]">entrada</Badge>}
                    </TableCell>
                    <TableCell className="text-xs">{e.instance_name ?? "—"}</TableCell>
                    <TableCell className="text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono">{e.remote_jid ?? "—"}</span>
                        {e.is_group && <Badge className="text-[10px]">grupo</Badge>}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      {e.is_group ? (
                        <div className="flex flex-col">
                          <span>{e.participant_name ?? "—"}</span>
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {e.participant_jid ?? ""}
                          </span>
                        </div>
                      ) : (
                        <span>{e.participant_name ?? "—"}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">{e.message_type ?? "—"}</TableCell>
                    <TableCell>
                      {e.success ? (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-600">
                          <CheckCircle2 className="h-3.5 w-3.5" /> ok
                        </span>
                      ) : (
                        <div className="flex items-start gap-1 text-xs text-destructive">
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span className="line-clamp-2 max-w-[220px]">{e.error_message ?? "erro"}</span>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
