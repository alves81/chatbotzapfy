import { plural } from "@/lib/utils";
import { useEffect, useState } from "react";
import { friendlyError } from "@/lib/friendly-error";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Merge, History, Undo2, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  scanDuplicateConversations,
  mergeDuplicateGroup,
  listRenameHistory,
  undoLastRename,
} from "@/lib/inbox.functions";
import { computeUndoTarget, type RenameHistoryEntry } from "@/lib/conversation-rename";

type MergeSummaryRow = { name: string | null; merged: number; messages: number; error?: string };

/** Sem `onOpenChange`, mostra o próprio botão; com ele, é aberto de fora (ex.: item de menu). */
export function MergeDuplicatesButton({
  onDone,
  open: openProp,
  onOpenChange,
}: {
  onDone?: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const scanFn = useServerFn(scanDuplicateConversations);
  const mergeFn = useServerFn(mergeDuplicateGroup);
  const [openLocal, setOpenLocal] = useState(false);
  const controlled = onOpenChange !== undefined;
  const open = controlled ? !!openProp : openLocal;
  const setOpen = (o: boolean) => (controlled ? onOpenChange!(o) : setOpenLocal(o));
  const [busy, setBusy] = useState(false);
  const [total, setTotal] = useState(0);
  const [done, setDone] = useState(0);
  const [summary, setSummary] = useState<MergeSummaryRow[] | null>(null);
  const [preview, setPreview] = useState<any[] | null>(null);
  useEffect(() => {
    if (controlled && openProp) {
      setSummary(null);
      setPreview(null);
    }
  }, [controlled, openProp]);

  const simulate = async () => {
    setBusy(true);
    setSummary(null);
    setTotal(0);
    try {
      const scan: any = await scanFn({});
      setPreview(scan?.groups ?? []);
    } catch (e: any) {
      toast.error(friendlyError(e, "Falha na simulação"));
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    setBusy(true);
    setPreview(null);
    setSummary(null);
    setDone(0);
    setTotal(0);
    try {
      const scan: any = await scanFn({});
      const groups: any[] = scan?.groups ?? [];
      setTotal(groups.length);
      if (groups.length === 0) {
        setSummary([]);
        return;
      }
      const rows: MergeSummaryRow[] = [];
      for (const g of groups) {
        try {
          const res: any = await mergeFn({
            data: { keep_id: g.keep_id, duplicate_ids: g.duplicate_ids },
          });
          rows.push({ name: g.name, merged: res?.merged ?? 0, messages: res?.messages_moved ?? 0 });
        } catch (e: any) {
          rows.push({ name: g.name, merged: 0, messages: 0, error: e?.message ?? "Falha" });
        }
        setDone((d) => d + 1);
        setSummary([...rows]);
      }
      onDone?.();
    } catch (e: any) {
      toast.error(friendlyError(e, "Falha ao reprocessar duplicatas"));
    } finally {
      setBusy(false);
    }
  };

  const pct = total > 0 ? Math.round((done / total) * 100) : busy ? 5 : 0;
  const mergedTotal = (summary ?? []).reduce((a, r) => a + r.merged, 0);
  const msgsTotal = (summary ?? []).reduce((a, r) => a + r.messages, 0);

  return (
    <>
      {!controlled && (
        <Button
          size="sm"
          variant="outline"
          className="w-full"
          onClick={() => {
            setOpen(true);
            setSummary(null);
            setPreview(null);
          }}
        >
          <Merge className="h-4 w-4" /> Mesclar duplicatas
        </Button>
      )}
      <Dialog open={open} onOpenChange={(o) => { if (!busy) setOpen(o); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Reprocessar e mesclar duplicatas</DialogTitle>
            <DialogDescription>
              Procura conversas repetidas do mesmo contato no mesmo número de WhatsApp e mescla tudo na
              conversa mais antiga (mensagens, notas e negócios são preservados).
            </DialogDescription>
          </DialogHeader>

          {preview && (
            <div className="max-h-72 space-y-2 overflow-y-auto rounded-md border p-2 text-sm">
              <p className="font-medium">
                Simulação: {plural(preview.length, "grupo", "grupos")} ·{" "}
                {plural(preview.reduce((a, g) => a + g.duplicate_ids.length, 0), "conversa seria unificada", "conversas seriam unificadas")}. Nada foi alterado.
              </p>
              {preview.length === 0 && (
                <p className="text-center text-muted-foreground">Nenhuma duplicata encontrada.</p>
              )}
              {preview.map((g) => (
                <div key={g.key} className="rounded border p-2">
                  <p className="font-medium">
                    {g.name ?? "Sem nome"}{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      {g.phone ?? ""} · {g.instance_name ?? "sem número"}
                    </span>
                  </p>
                  <ul className="mt-1 space-y-0.5 text-xs">
                    {(g.conversations ?? []).map((c: any) => (
                      <li key={c.id} className="flex justify-between gap-2">
                        <span className={c.id === g.keep_id ? "font-semibold text-primary" : "text-muted-foreground"}>
                          {c.id === g.keep_id ? "Mantida" : "Será unificada"} · {c.id.slice(0, 8)} · {c.status ?? "—"}
                        </span>
                        <span className="text-muted-foreground">
                          {c.messages} msg · criada {new Date(c.created_at).toLocaleDateString("pt-BR")}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {(busy || total > 0) && (
            <div className="space-y-2" aria-live="polite">
              <Progress value={pct} />
              <p className="text-xs text-muted-foreground">
                {busy ? `Processando ${done} de ${total} grupos...` : `Concluído: ${done} de ${total} grupos`}
              </p>
            </div>
          )}

          {summary && (
            <div className="max-h-64 space-y-1 overflow-y-auto rounded-md border p-2 text-sm">
              {summary.length === 0 ? (
                <p className="p-2 text-center text-muted-foreground">
                  Nenhuma duplicata encontrada. Tudo consistente.
                </p>
              ) : (
                <>
                  <p className="pb-1 font-medium">
                    {plural(mergedTotal, "conversa mesclada", "conversas mescladas")} · {plural(msgsTotal, "mensagem movida", "mensagens movidas")}
                  </p>
                  {summary.map((r, i) => (
                    <div key={i} className="flex items-center justify-between gap-2 border-t py-1">
                      <span className="truncate">{r.name ?? "Sem nome"}</span>
                      <span className={r.error ? "text-destructive text-xs" : "text-muted-foreground text-xs"}>
                        {r.error ? r.error : `${r.merged} mescladas · ${r.messages} msgs`}
                      </span>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Fechar
            </Button>
            <Button variant="secondary" onClick={simulate} disabled={busy}>
              <Eye className="mr-2 h-4 w-4" /> Simular (dry-run)
            </Button>
            <Button onClick={run} disabled={busy || (preview !== null && preview.length === 0)}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {summary ? "Reprocessar novamente" : preview ? "Confirmar mesclagem" : "Reprocessar agora"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function RenameHistory({
  conversationId,
  onUndone,
}: {
  conversationId: string;
  onUndone?: (name: string) => void;
}) {
  const qc = useQueryClient();
  const historyFn = useServerFn(listRenameHistory);
  const undoFn = useServerFn(undoLastRename);
  const [busy, setBusy] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["rename-history", conversationId],
    queryFn: () => historyFn({ data: { conversation_id: conversationId } }) as Promise<RenameHistoryEntry[]>,
  });

  const entries = (data ?? []) as RenameHistoryEntry[];
  const undoTarget = computeUndoTarget(entries);

  const handleUndo = async () => {
    setBusy(true);
    try {
      const res: any = await undoFn({ data: { conversation_id: conversationId } });
      toast.success(`Nome restaurado para "${res?.name}"`);
      qc.invalidateQueries({ queryKey: ["rename-history", conversationId] });
      qc.invalidateQueries({ queryKey: ["inbox-convs"] });
      qc.invalidateQueries({ queryKey: ["inbox-conv"] });
      onUndone?.(res?.name ?? "");
    } catch (e: any) {
      toast.error(friendlyError(e, "Não foi possível desfazer"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
          <History className="h-3.5 w-3.5" /> Histórico de renomeios
        </span>
        <Button size="sm" variant="ghost" disabled={!undoTarget || busy} onClick={handleUndo}>
          {busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Undo2 className="mr-1 h-3.5 w-3.5" />}
          Desfazer última
        </Button>
      </div>
      <div className="max-h-40 overflow-y-auto rounded-md border text-xs">
        {isLoading && <p className="p-2 text-muted-foreground">Carregando...</p>}
        {!isLoading && entries.length === 0 && (
          <p className="p-2 text-muted-foreground">Nenhum renomeio registrado.</p>
        )}
        {entries.map((e) => (
          <div key={e.id} className="flex items-center justify-between gap-2 border-b px-2 py-1 last:border-b-0">
            <span className="truncate">
              {e.action === "undo_rename_conversation" ? "Desfeito: " : ""}
              {e.from ?? "—"} → <strong>{e.to ?? "—"}</strong>
            </span>
            <span className="shrink-0 text-muted-foreground">
              {new Date(e.created_at).toLocaleString("pt-BR")}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
