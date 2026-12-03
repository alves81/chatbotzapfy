import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getConversationMetrics } from "@/lib/company-insights.functions";

export const Route = createFileRoute("/_authenticated/metrics")({
  component: Page,
  head: () => ({ meta: [{ title: "Métricas • Zapfy" }, { name: "description", content: "Abertura, fechamento e encaminhamento de conversas por empresa." }] }),
});

const COLS = [
  ["received", "Entraram no Atendimento"],
  ["created", "Novas conversas"],
  ["opened", "Assumidas/abertas"],
  ["closed", "Fechadas"],
  ["transferred", "Transferidas"],
  ["forwarded", "Msgs encaminhadas"],
  ["inbound", "Recebidas"],
  ["outbound", "Enviadas"],
] as const;

function Page() {
  const fn = useServerFn(getConversationMetrics);
  const [days, setDays] = useState("30");
  const { data, isLoading, error } = useQuery({
    queryKey: ["conv-metrics", days],
    queryFn: () => fn({ data: { days: Number(days) } }),
  });
  const rows = data?.rows ?? [];
  const totals = Object.fromEntries(COLS.map(([k]) => [k, rows.reduce((s, r) => s + r[k], 0)])) as Record<string, number>;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.opened, r.closed)));
  return (
    <AppShell>
      <div className="space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Métricas do time</h1>
            <p className="text-sm text-muted-foreground">Abertura, fechamento e encaminhamento de conversas por empresa.</p>
          </div>
          <Select value={days} onValueChange={setDays}>
            <SelectTrigger className="h-9 w-44" aria-label="Período"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="1">Últimas 24 horas</SelectItem>
              <SelectItem value="7">Últimos 7 dias</SelectItem>
              <SelectItem value="30">Últimos 30 dias</SelectItem>
              <SelectItem value="90">Últimos 90 dias</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}
        {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
        {data && (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
              {COLS.map(([k, label]) => (
                <Card key={k}><CardContent className="p-4">
                  <div className="text-xs text-muted-foreground">{label}</div>
                  <div className="mt-1 text-2xl font-semibold">{(totals[k] ?? 0).toLocaleString("pt-BR")}</div>
                </CardContent></Card>
              ))}
            </div>
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">Por empresa</CardTitle></CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3">Empresa</th>
                      {COLS.map(([k, l]) => <th key={k} className="px-2 py-2 text-right">{l}</th>)}
                      <th className="py-2 pl-3">Abertas × fechadas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.company_id} className="border-b last:border-0">
                        <td className="py-2 pr-3 font-medium">{r.company}</td>
                        {COLS.map(([k]) => <td key={k} className="px-2 py-2 text-right tabular-nums">{r[k].toLocaleString("pt-BR")}</td>)}
                        <td className="min-w-40 py-2 pl-3">
                          <div className="space-y-1">
                            <div className="h-2 rounded bg-primary" style={{ width: `${(r.opened / max) * 100}%` }} title={`Abertas: ${r.opened}`} />
                            <div className="h-2 rounded bg-muted-foreground/50" style={{ width: `${(r.closed / max) * 100}%` }} title={`Fechadas: ${r.closed}`} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-3 text-xs text-muted-foreground">Aberturas, fechamentos, transferências e encaminhamentos são contados a partir de 03/12/2026, quando o registro começou.</p>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
