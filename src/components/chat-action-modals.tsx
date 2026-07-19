import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { listConversations, sendInboxMessage } from "@/lib/inbox.functions";
import { createSchedule } from "@/lib/schedules.functions";

/* -------------------- Forward Modal -------------------- */

export function ForwardModal({
  open,
  onOpenChange,
  text,
  excludeConversationId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  text: string;
  excludeConversationId?: string;
}) {
  const listFn = useServerFn(listConversations);
  const sendFn = useServerFn(sendInboxMessage);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (open) {
      setQ("");
      setSelected(new Set());
    }
  }, [open]);

  const { data: convs = [] } = useQuery({
    queryKey: ["forward-convs", q],
    queryFn: () => listFn({ data: { status: "all", q, show_groups: true } }),
    enabled: open,
  });

  const filtered = useMemo(
    () => (convs as any[]).filter((c) => c.id !== excludeConversationId),
    [convs, excludeConversationId],
  );

  const toggle = (id: string) => {
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  const mut = useMutation({
    mutationFn: async () => {
      const ids = Array.from(selected);
      for (const id of ids) {
        await sendFn({ data: { conversation_id: id, text } });
      }
      return ids.length;
    },
    onSuccess: (n) => {
      toast.success(`Mensagem encaminhada para ${n} conversa(s)`);
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao encaminhar"),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Encaminhar mensagem</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="rounded border bg-muted/40 p-2 text-xs">
            <p className="line-clamp-3 whitespace-pre-wrap">{text}</p>
          </div>
          <Input
            placeholder="Buscar conversa por nome, telefone…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <div className="max-h-64 overflow-y-auto rounded border">
            {filtered.length === 0 && (
              <p className="p-3 text-center text-xs text-muted-foreground">
                Nenhuma conversa encontrada.
              </p>
            )}
            {filtered.map((c: any) => {
              const on = selected.has(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggle(c.id)}
                  className={`flex w-full items-center justify-between border-b px-3 py-2 text-left text-sm hover:bg-accent ${
                    on ? "bg-accent" : ""
                  }`}
                >
                  <span className="truncate">
                    {c.contacts?.name ?? c.contacts?.phone ?? "—"}
                  </span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    {c.instances?.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={mut.isPending}>
            Cancelar
          </Button>
          <Button onClick={() => mut.mutate()} disabled={selected.size === 0 || mut.isPending}>
            {mut.isPending ? "Enviando…" : `Encaminhar (${selected.size})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------- Schedule Message Modal -------------------- */

function nowLocalIso() {
  const d = new Date(Date.now() + 5 * 60000); // +5 min
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ScheduleMessageModal({
  open,
  onOpenChange,
  contactId,
  instanceId,
  contactLabel,
  initialText,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  contactId: string;
  instanceId: string;
  contactLabel: string;
  initialText?: string;
}) {
  const createFn = useServerFn(createSchedule);
  const [when, setWhen] = useState<string>(nowLocalIso());
  const [text, setText] = useState<string>(initialText ?? "");

  useEffect(() => {
    if (open) {
      setWhen(nowLocalIso());
      setText(initialText ?? "");
    }
  }, [open, initialText]);

  const mut = useMutation({
    mutationFn: () => {
      // "YYYY-MM-DDTHH:MM" local
      const [date, time] = when.split("T");
      return createFn({
        data: {
          contact_id: contactId,
          instance_id: instanceId,
          message: text,
          schedule_type: "once",
          scheduled_date: date,
          scheduled_time: `${time}:00`,
        } as any,
      });
    },
    onSuccess: () => {
      toast.success("Mensagem agendada");
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao agendar"),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Agendar mensagem</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div>
            <Label className="text-xs">Destinatário</Label>
            <Input value={contactLabel} disabled />
          </div>
          <div>
            <Label className="text-xs">Data e hora (fuso São Paulo)</Label>
            <Input
              type="datetime-local"
              value={when}
              onChange={(e) => setWhen(e.target.value)}
            />
          </div>
          <div>
            <Label className="text-xs">Mensagem</Label>
            <Textarea
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Escreva a mensagem que será enviada…"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={mut.isPending}>
            Cancelar
          </Button>
          <Button
            onClick={() => mut.mutate()}
            disabled={!text.trim() || !when || mut.isPending}
          >
            {mut.isPending ? "Agendando…" : "Agendar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
