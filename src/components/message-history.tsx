import { useState } from "react";
import { friendlyError } from "@/lib/friendly-error";
import { PageHeader } from "./app-shell";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Search, Mic, MessageSquare, ExternalLink } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { listConversations, searchMessageHistory, transcribeMessage } from "@/lib/inbox.functions";
import { FEATURES } from "@/lib/features";

const ALL = "__all";

export function MessageHistory({ mode }: { mode: "messages" | "transcripts" }) {
  const listConvFn = useServerFn(listConversations);
  const searchFn = useServerFn(searchMessageHistory);
  const transcribeFn = useServerFn(transcribeMessage);
  const qc = useQueryClient();
  const [conv, setConv] = useState(ALL);
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data: convs = [] } = useQuery({
    queryKey: ["history-convs"],
    queryFn: () => listConvFn({ data: { status: "all", show_groups: true } }) as Promise<any[]>,
  });
  const key = ["msg-history", mode, conv, term];
  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: key,
    queryFn: () =>
      searchFn({ data: { q: term, conversation_id: conv === ALL ? null : conv, only_audio: mode === "transcripts" } }),
  });

  const isTx = mode === "transcripts";
  const { data: allRows = [] } = useQuery({
    queryKey: ["msg-history", mode, "list", term],
    queryFn: () => searchFn({ data: { q: term, conversation_id: null, only_audio: true } }),
    enabled: isTx,
  });
  const convList = (() => {
    const map = new Map<string, { id: string; name: string; instance: string | null; count: number; last: string; snippet: string | null }>();
    for (const r of allRows) {
      const e = map.get(r.conversation_id);
      if (e) e.count++;
      else map.set(r.conversation_id, { id: r.conversation_id, name: r.conversation_name ?? "Sem nome", instance: r.instance_name, count: 1, last: r.timestamp, snippet: r.transcript });
    }
    return [...map.values()];
  })();

  const transcribe = async (id: string) => {
    setBusyId(id);
    const t = toast.loading("Transcrevendo áudio…");
    try {
      await transcribeFn({ data: { message_id: id } });
      toast.success("Transcrição pronta", { id: t });
      qc.invalidateQueries({ queryKey: ["msg-history"] });
    } catch (e: any) {
      toast.error(friendlyError(e, "Falha ao transcrever"), { id: t });
    } finally {
      setBusyId(null);
    }
  };

  const title = mode === "transcripts" ? "Transcrições" : "Mensagens";
  return (
    <div className="space-y-4">
      <PageHeader
        title={title}
        description={
          mode === "transcripts"
            ? "Áudios transcritos por conversa, para revisitar o que foi dito."
            : "Busque no texto e nos áudios transcritos sem abrir o chat."
        }
      />
      <div className={isTx ? "grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]" : ""}>
      {isTx && (
        <Card className="lg:max-h-[calc(100vh-12rem)] lg:overflow-y-auto">
          <CardHeader className="pb-2"><CardTitle className="text-base">Conversas com áudio</CardTitle></CardHeader>
          <CardContent className="space-y-1 p-2">
            <button type="button" onClick={() => setConv(ALL)} className={`w-full rounded-md px-3 py-2 text-left text-sm ${conv === ALL ? "bg-accent font-medium" : "hover:bg-muted"}`}>
              Todas as conversas
            </button>
            {convList.length === 0 && <p className="px-3 py-4 text-sm text-muted-foreground">Nenhum áudio encontrado.</p>}
            {convList.map((c) => (
              <button key={c.id} type="button" onClick={() => setConv(c.id)} aria-pressed={conv === c.id}
                className={`w-full rounded-md px-3 py-2 text-left ${conv === c.id ? "bg-accent" : "hover:bg-muted"}`}>
                <div className="flex items-center gap-2 text-sm">
                  <Mic className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                  <Badge variant="secondary" className="shrink-0 text-[10px]">{c.count}</Badge>
                </div>
                <p className="truncate text-xs text-muted-foreground">{c.snippet ?? "Sem transcrição"}</p>
              </button>
            ))}
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader className="pb-3">
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setTerm(q);
            }}
          >
            {!isTx && <Select value={conv} onValueChange={setConv}>
              <SelectTrigger className="h-9 w-64" aria-label="Conversa"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas as conversas</SelectItem>
                {convs.map((c: any) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.contacts?.name ?? c.contacts?.phone ?? c.id.slice(0, 8)}
                    {c.instances?.name ? ` · ${c.instances.name}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>}
            <Input
              className="h-9 w-72"
              placeholder={mode === "transcripts" ? "Buscar no que foi dito…" : "Buscar no texto e nos áudios…"}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Buscar"
            />
            <Button type="submit" size="sm" className="h-9"><Search className="h-4 w-4" /> Buscar</Button>
          </form>
        </CardHeader>
        <CardContent className="space-y-2">
          {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
          {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}
          {!isLoading && !error && rows.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">Nada encontrado para esses filtros.</p>
          )}
          {rows.map((r) => (
            <div key={r.id} className={`rounded-md border p-3 ${isTx && conv !== r.conversation_id ? "cursor-pointer hover:bg-muted/50" : ""}`}
              onClick={(e) => { if (isTx && !(e.target as HTMLElement).closest("button,a,audio")) setConv(r.conversation_id); }}>
              <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {r.message_type === "audio" ? <Mic className="h-3.5 w-3.5" /> : <MessageSquare className="h-3.5 w-3.5" />}
                <span className="font-medium text-foreground">{r.conversation_name ?? "Sem nome"}</span>
                {r.instance_name && <span>· {r.instance_name}</span>}
                <Badge variant={r.from_me ? "secondary" : "outline"} className="text-[10px]">
                  {r.from_me ? "enviada" : r.author ? `recebida · ${r.author}` : "recebida"}
                </Badge>
                <span className="ml-auto">{new Date(r.timestamp).toLocaleString("pt-BR")}</span>
                <Link to="/conversations" search={{ c: r.conversation_id, m: r.id }} title="Abrir no Atendimento" aria-label="Abrir no Atendimento" className="hover:text-foreground">
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
              {r.text && <p className="whitespace-pre-wrap text-sm">{r.text}</p>}
              {r.message_type === "audio" && (
                <div className="mt-1 space-y-1">
                  {r.media_url && <audio onPlay={() => isTx && setConv(r.conversation_id)} controls preload="none" src={r.media_url} className="h-8 w-full max-w-sm" />}
                  {r.transcript ? (
                    <p className="whitespace-pre-wrap border-l-2 pl-2 text-sm italic">{r.transcript}</p>
                  ) : FEATURES.transcription ? (
                    <Button size="sm" variant="ghost" disabled={busyId === r.id} onClick={() => transcribe(r.id)}>
                      {busyId === r.id ? "Transcrevendo…" : "Transcrever áudio"}
                    </Button>
                  ) : null}
                </div>
              )}
              {!r.text && r.message_type !== "audio" && (
                <p className="text-sm text-muted-foreground">[{r.message_type}]</p>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
      </div>
    </div>
  );
}
