import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bell, CheckCheck } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { listNotifications, markNotificationsRead } from "@/lib/team-insights.functions";
import { enableBrowserAlerts } from "@/components/company-alerts";

export const Route = createFileRoute("/_authenticated/notifications")({
  component: Page,
  head: () => ({ meta: [{ title: "Notificações • Zapfy" }, { name: "description", content: "Conversas novas, fechadas, encaminhadas e transferidas." }] }),
});

const LABEL: Record<string, [string, "default" | "secondary" | "outline"]> = {
  conversation_received: ["Nova conversa", "default"],
  conversation_closed: ["Fechada", "secondary"],
  messages_forwarded: ["Encaminhada", "outline"],
  conversation_transferred: ["Transferida", "outline"],
};

function Page() {
  const listFn = useServerFn(listNotifications);
  const markFn = useServerFn(markNotificationsRead);
  const qc = useQueryClient();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ["notifications", onlyUnread], queryFn: () => listFn({ data: { only_unread: onlyUnread } }) });
  const mark = useMutation({
    mutationFn: (ids: string[]) => markFn({ data: { ids } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const rows = data?.rows ?? [];
  const unreadIds = rows.filter((r) => !r.read).map((r) => r.id);
  return (
    <AppShell>
      <div className="space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Notificações</h1>
            <p className="text-sm text-muted-foreground">Conversas novas, fechadas, encaminhadas e transferidas.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => enableBrowserAlerts()}><Bell className="h-4 w-4" /> Ativar alertas do navegador</Button>
            <Button size="sm" variant="outline" onClick={() => setOnlyUnread((v) => !v)} aria-pressed={onlyUnread}>{onlyUnread ? "Mostrar todas" : "Só não lidas"}</Button>
            <Button size="sm" disabled={!unreadIds.length || mark.isPending} onClick={() => mark.mutate(unreadIds)}><CheckCheck className="h-4 w-4" /> Marcar todas como lidas</Button>
          </div>
        </div>
        {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}
        {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
        <Card><CardContent className="divide-y p-0">
          {!isLoading && rows.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">Nenhuma notificação.</p>}
          {rows.map((r) => {
            const [label, variant] = LABEL[r.action] ?? [r.action, "outline"];
            return (
              <div key={r.id} className={`flex flex-wrap items-center gap-2 px-4 py-3 text-sm ${r.read ? "opacity-60" : ""}`}>
                {!r.read && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="não lida" />}
                <Badge variant={variant} className="shrink-0 text-[10px]">{label}</Badge>
                <span className="min-w-0 flex-1 truncate font-medium">{r.conversation ?? "Conversa"}{r.messages ? ` · ${r.messages} msg` : ""}{r.user ? <span className="font-normal text-muted-foreground"> · por {r.user}</span> : null}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString("pt-BR")}</span>
                {r.conversation_id && <Link to="/conversations" search={{ c: r.conversation_id }} onClick={() => !r.read && mark.mutate([r.id])} className="shrink-0 text-xs text-primary hover:underline">Abrir</Link>}
                {!r.read && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => mark.mutate([r.id])}>Marcar como lida</Button>}
              </div>
            );
          })}
        </CardContent></Card>
      </div>
    </AppShell>
  );
}
