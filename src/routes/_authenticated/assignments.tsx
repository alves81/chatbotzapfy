import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { listConversations, transferConversation } from "@/lib/inbox.functions";
import { getAttendantStats } from "@/lib/team-insights.functions";

export const Route = createFileRoute("/_authenticated/assignments")({
  component: Page,
  head: () => ({ meta: [{ title: "Responsáveis • Zapfy" }, { name: "description", content: "Atribua e troque o atendente responsável por cada conversa." }] }),
});

const NONE = "__none";
const ALL = "__all";
const STATUS: Record<string, string> = { pending: "Pendente", open: "Aberta", closed: "Fechada" };

function Page() {
  const listFn = useServerFn(listConversations);
  const usersFn = useServerFn(getAttendantStats);
  const transferFn = useServerFn(transferConversation);
  const qc = useQueryClient();
  const [status, setStatus] = useState<"open" | "pending" | "all">("open");
  const [who, setWho] = useState(ALL);
  const { data: convs = [], isLoading } = useQuery({ queryKey: ["assign-convs", status], queryFn: () => listFn({ data: { status, show_groups: true } }) as Promise<any[]> });
  const { data: team } = useQuery({ queryKey: ["attendants", "30"], queryFn: () => usersFn({ data: { days: 30 } }) });
  const users = (team?.rows ?? []).filter((u) => u.active);
  const count = (id: string | null) => convs.filter((c) => (c.assigned_user_id ?? null) === id && c.status !== "closed").length;
  const assign = useMutation({
    mutationFn: (v: { id: string; user: string | null }) => transferFn({ data: { id: v.id, target_user_id: v.user } }),
    onSuccess: () => { toast.success("Responsável atualizado"); qc.invalidateQueries({ queryKey: ["assign-convs"] }); qc.invalidateQueries({ queryKey: ["conversations"] }); },
    onError: (e: any) => toast.error(e?.message ?? "Não foi possível trocar o responsável"),
  });
  const shown = convs.filter((c) => who === ALL || (who === NONE ? !c.assigned_user_id : c.assigned_user_id === who));
  return (
    <AppShell>
      <div className="space-y-4 p-4 md:p-6">
        <div>
          <h1 className="text-2xl font-semibold">Responsáveis pelas conversas</h1>
          <p className="text-sm text-muted-foreground">Veja a carga de cada atendente e troque o responsável de cada conversa.</p>
        </div>
        <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Atendentes</CardTitle></CardHeader>
            <CardContent className="space-y-1 p-2">
              {[{ id: ALL, name: "Todos", n: convs.filter((c) => c.status !== "closed").length }, { id: NONE, name: "Sem responsável", n: count(null) }, ...users.map((u) => ({ id: u.id, name: u.name, n: count(u.id) }))].map((u) => (
                <button key={u.id} type="button" aria-pressed={who === u.id} onClick={() => setWho(u.id)}
                  className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm ${who === u.id ? "bg-accent font-medium" : "hover:bg-muted"}`}>
                  <span className="min-w-0 flex-1 truncate">{u.name}</span>
                  <Badge variant="secondary" className="shrink-0 text-[10px]">{u.n}</Badge>
                </button>
              ))}
              <p className="px-3 pt-2 text-xs text-muted-foreground">Para criar atendentes com login e senha, use <Link to="/users" className="text-primary hover:underline">Usuários</Link>.</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 pb-2">
              <CardTitle className="text-base">Conversas ({shown.length})</CardTitle>
              <Select value={status} onValueChange={(v) => setStatus(v as any)}>
                <SelectTrigger className="h-8 w-40" aria-label="Situação"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="open">Abertas</SelectItem>
                  <SelectItem value="pending">Pendentes</SelectItem>
                  <SelectItem value="all">Todas</SelectItem>
                </SelectContent>
              </Select>
            </CardHeader>
            <CardContent className="divide-y p-0">
              {isLoading && <p className="p-4 text-sm text-muted-foreground">Carregando…</p>}
              {!isLoading && shown.length === 0 && <p className="p-4 text-sm text-muted-foreground">Nenhuma conversa.</p>}
              {shown.slice(0, 300).map((c) => (
                <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-4 py-2 text-sm sm:flex">
                  <div className="min-w-0 sm:flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium">{c.contacts?.name ?? c.contacts?.phone ?? "Conversa"}</span>
                      <Badge variant="outline" className="shrink-0 text-[10px]">{STATUS[c.status] ?? c.status}</Badge>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">{c.instances?.name ? `${c.instances.name} · ` : ""}{c.last_message ?? "—"}</p>
                  </div>
                  <Select value={c.assigned_user_id ?? NONE} disabled={assign.isPending} onValueChange={(v) => assign.mutate({ id: c.id, user: v === NONE ? null : v })}>
                    <SelectTrigger className="h-8 w-48 shrink-0" aria-label="Responsável"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Sem responsável</SelectItem>
                      {users.map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Link to="/conversations" search={{ c: c.id }} className="col-span-2 text-xs text-primary hover:underline sm:col-span-1">Abrir</Link>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
