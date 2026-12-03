import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getAttendantStats } from "@/lib/team-insights.functions";

export const Route = createFileRoute("/_authenticated/attendants")({
  component: Page,
  head: () => ({ meta: [{ title: "Atendentes • Zapfy" }, { name: "description", content: "Carga horária, conversas assumidas e tempo de resposta do time." }] }),
});

const ROLE: Record<string, string> = { super_admin: "Super admin", admin: "Admin", supervisor: "Supervisor", operator: "Operador" };

function Page() {
  const fn = useServerFn(getAttendantStats);
  const [days, setDays] = useState("7");
  const { data, isLoading, error } = useQuery({ queryKey: ["attendants", days], queryFn: () => fn({ data: { days: Number(days) } }) });
  const rows = [...(data?.rows ?? [])].sort((a, b) => b.assumed - a.assumed || b.hours - a.hours);
  return (
    <AppShell>
      <div className="space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Atendentes</h1>
            <p className="text-sm text-muted-foreground">Carga horária, conversas assumidas e tempo de resposta.</p>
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
          <Card><CardContent className="overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-xs text-muted-foreground">
                <tr>{["Atendente", "Horas ativas", "Dias ativos", "Assumidas", "Fechadas", "Transferidas", "Respostas", "Tempo médio de resposta"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b last:border-0">
                    <td className="px-3 py-2"><div className="font-medium">{r.name}</div><div className="flex gap-1 text-xs text-muted-foreground">{ROLE[r.role] ?? r.role}{!r.active && <Badge variant="outline" className="text-[10px]">inativo</Badge>}</div></td>
                    <td className="px-3 py-2">{r.hours.toLocaleString("pt-BR")} h</td>
                    <td className="px-3 py-2">{r.activeDays}</td>
                    <td className="px-3 py-2">{r.assumed}</td>
                    <td className="px-3 py-2">{r.closed}</td>
                    <td className="px-3 py-2">{r.transferred}</td>
                    <td className="px-3 py-2">{r.responses}</td>
                    <td className="px-3 py-2">{r.avgResponseMin == null ? "—" : r.avgResponseMin < 60 ? `${r.avgResponseMin.toLocaleString("pt-BR")} min` : `${(r.avgResponseMin / 60).toFixed(1)} h`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="border-t px-3 py-2 text-xs text-muted-foreground">Horas ativas: soma, por dia, do intervalo entre a primeira e a última ação do atendente. Tempo de resposta: da mensagem do cliente até a primeira resposta na conversa atribuída ao atendente.</p>
          </CardContent></Card>
        )}
      </div>
    </AppShell>
  );
}
