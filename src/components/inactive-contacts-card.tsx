import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { UserX } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getInactiveContacts } from "@/lib/team-insights.functions";

export function InactiveContactsCard({ companyId }: { companyId: string }) {
  const fn = useServerFn(getInactiveContacts);
  const [days, setDays] = useState("30");
  const { data, isLoading, error } = useQuery({
    queryKey: ["inactive-contacts", companyId, days],
    queryFn: () => fn({ data: { company_id: companyId, days: Number(days) } }),
  });
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><UserX className="h-4 w-4" />Contatos inativos{data ? ` (${data.total})` : ""}</CardTitle>
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger className="h-8 w-48" aria-label="Sem interação há"><SelectValue /></SelectTrigger>
          <SelectContent>
            {["7", "15", "30", "60", "90", "180"].map((d) => <SelectItem key={d} value={d}>Sem interação há {d}+ dias</SelectItem>)}
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent className="max-h-96 overflow-y-auto p-0">
        {isLoading && <p className="p-4 text-sm text-muted-foreground">Carregando…</p>}
        {error && <p className="p-4 text-sm text-destructive">{(error as Error).message}</p>}
        {data && data.rows.length === 0 && <p className="p-4 text-sm text-muted-foreground">Nenhum contato inativo nesse período.</p>}
        {data && data.rows.length > 0 && (
          <table className="w-full text-sm">
            <thead className="sticky top-0 border-b bg-card text-left text-xs text-muted-foreground">
              <tr><th className="px-3 py-2 font-medium">Contato</th><th className="px-3 py-2 font-medium">Último contato</th><th className="px-3 py-2 font-medium">Conversas</th></tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="px-3 py-2"><div className="font-medium">{r.name ?? r.phone}</div>{r.name && <div className="text-xs text-muted-foreground">{r.phone}</div>}</td>
                  <td className="px-3 py-2">{r.last ? `${new Date(r.last).toLocaleDateString("pt-BR")} (${Math.floor((Date.now() - Date.parse(r.last)) / 86400000)} dias)` : "Nunca conversou"}</td>
                  <td className="px-3 py-2">{r.conversations}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}
