import { plural } from "@/lib/utils";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listConversationAudit, listInstancesForInbox } from "@/lib/inbox.functions";
import { listCompanies } from "@/lib/company.functions";

const ALL = "__all";
const ACTION_LABEL: Record<string, string> = {
  rename_conversation: "Renomeio",
  undo_rename_conversation: "Desfazer renomeio",
  merge_conversations: "Mesclagem",
};

function describe(action: string, d: Record<string, any>) {
  if (action === "merge_conversations")
    return `${plural((d.merged_ids ?? []).length, "conversa unificada", "conversas unificadas")} · ${plural(d.messages_moved ?? 0, "mensagem movida", "mensagens movidas")}`;
  return `${d.from ?? "—"} → ${d.to ?? "—"}`;
}

export function ConversationAuditCard() {
  const auditFn = useServerFn(listConversationAudit);
  const instFn = useServerFn(listInstancesForInbox);
  const compFn = useServerFn(listCompanies);
  const [company, setCompany] = useState(ALL);
  const [instance, setInstance] = useState(ALL);
  const [action, setAction] = useState(ALL);
  const [conversation, setConversation] = useState("");

  const { data: comp } = useQuery({ queryKey: ["audit-companies"], queryFn: () => compFn() as Promise<any> });
  const { data: instances = [] } = useQuery({ queryKey: ["audit-instances"], queryFn: () => instFn() as Promise<any[]> });
  const convId = /^[0-9a-f-]{36}$/i.test(conversation.trim()) ? conversation.trim() : null;

  const { data: rows = [], isLoading, isFetching, refetch, error } = useQuery({
    queryKey: ["conv-audit", company, instance, action, convId],
    queryFn: () =>
      auditFn({
        data: {
          company_id: company === ALL ? null : company,
          instance_id: instance === ALL ? null : instance,
          conversation_id: convId,
          action: action === ALL ? null : (action as any),
        },
      }),
  });

  const isSuper = comp?.role === "super_admin";

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">Renomeios e mesclagens</CardTitle>
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} /> Atualizar
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {isSuper && (
            <Select value={company} onValueChange={setCompany}>
              <SelectTrigger className="h-8 w-48" aria-label="Empresa"><SelectValue placeholder="Empresa" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas as empresas</SelectItem>
                {(comp?.companies ?? []).map((c: any) => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select value={instance} onValueChange={setInstance}>
            <SelectTrigger className="h-8 w-48" aria-label="Instância"><SelectValue placeholder="Instância" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todas as instâncias</SelectItem>
              {instances.map((i: any) => (
                <SelectItem key={i.id} value={i.id}>{i.name ?? i.instance_name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={action} onValueChange={setAction}>
            <SelectTrigger className="h-8 w-44" aria-label="Tipo"><SelectValue placeholder="Tipo" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todos os tipos</SelectItem>
              {Object.entries(ACTION_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
          <Input
            className="h-8 w-72"
            placeholder="ID da conversa (opcional)"
            value={conversation}
            onChange={(e) => setConversation(e.target.value)}
            aria-label="ID da conversa"
          />
        </div>
      </CardHeader>
      <CardContent className="overflow-x-auto p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Quando</TableHead>
              <TableHead>Tipo</TableHead>
              {isSuper && <TableHead>Empresa</TableHead>}
              <TableHead>Instância</TableHead>
              <TableHead>Conversa</TableHead>
              <TableHead>Usuário</TableHead>
              <TableHead>Detalhes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={7} className="text-center text-sm text-muted-foreground">Carregando…</TableCell></TableRow>}
            {error && <TableRow><TableCell colSpan={7} className="text-center text-sm text-destructive">{(error as Error).message}</TableCell></TableRow>}
            {!isLoading && !error && rows.length === 0 && (
              <TableRow><TableCell colSpan={7} className="text-center text-sm text-muted-foreground">Nenhum evento para esses filtros.</TableCell></TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString("pt-BR")}</TableCell>
                <TableCell><Badge variant={r.action === "merge_conversations" ? "default" : "secondary"} className="text-xs">{ACTION_LABEL[r.action] ?? r.action}</Badge></TableCell>
                {isSuper && <TableCell className="text-xs">{r.company_name ?? "—"}</TableCell>}
                <TableCell className="text-xs">{r.instance_name ?? "—"}</TableCell>
                <TableCell className="text-xs">
                  <button
                    type="button"
                    className="text-left hover:underline"
                    title="Filtrar por esta conversa"
                    onClick={() => r.conversation_id && setConversation(r.conversation_id)}
                  >
                    {r.conversation_name ?? (r.conversation_id ? r.conversation_id.slice(0, 8) : "—")}
                  </button>
                </TableCell>
                <TableCell className="text-xs">{r.user_name ?? "Sistema"}</TableCell>
                <TableCell className="text-xs">{describe(r.action, r.details)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
