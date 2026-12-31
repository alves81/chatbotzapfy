import { useEffect, useMemo, useState } from "react";
import { friendlyError } from "@/lib/friendly-error";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { X } from "lucide-react";
import { contactDisplayName, formatPhoneDisplay } from "@/lib/phone";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  listConversations,
  searchContactsInbox,
  listInstancesForInbox,
  forwardMessages,
} from "@/lib/inbox.functions";
import { mediaKind } from "@/components/last-message";
import { contactQuery, recentTargets, searchTargets, type ForwardTarget } from "@/lib/forward-targets";
import { createSchedule } from "@/lib/schedules.functions";
import { describeWhen, isPastWhen, PAST_WHEN_MSG, spInputValue } from "@/lib/schedule-when";
import { lengthNotice } from "@/lib/message-limit";
import { keepIfDirty } from "@/lib/keep-dialog";

/* -------------------- Schedule Message Modal -------------------- */

const inFiveMinutes = () => spInputValue(new Date(Date.now() + 5 * 60_000));

export function ScheduleMessageModal({
  open,
  onOpenChange,
  contactId,
  instanceId,
  contactLabel,
  initialText,
  onScheduled,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  contactId: string;
  instanceId: string;
  contactLabel: string;
  initialText?: string;
  onScheduled?: () => void;
}) {
  const createFn = useServerFn(createSchedule);
  const [when, setWhen] = useState<string>(inFiveMinutes);
  const [text, setText] = useState<string>(initialText ?? "");
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (open) {
      setTouched(false);
      setWhen(inFiveMinutes());
      setText(initialText ?? "");
    }
  }, [open, initialText]);

  const past = isPastWhen(when);
  const size = lengthNotice(text);

  const mut = useMutation({
    mutationFn: () => {
      if (isPastWhen(when)) throw new Error(PAST_WHEN_MSG);
      // "YYYY-MM-DDTHH:MM" em São Paulo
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
      toast.success("Mensagem agendada", { description: `${contactLabel}: ${describeWhen(when)}` });
      onOpenChange(false);
      onScheduled?.();
    },
    onError: (e: any) => toast.error(friendlyError(e, "Falha ao agendar")),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" {...keepIfDirty(touched)}>
        <DialogHeader>
          <DialogTitle>Agendar mensagem</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div>
            <Label htmlFor="schedule-to" className="text-xs">Destinatário</Label>
            <Input id="schedule-to" value={contactLabel} disabled />
          </div>
          <div>
            <Label htmlFor="schedule-when" className="text-xs">Data e hora (fuso São Paulo)</Label>
            <Input id="schedule-when"
              type="datetime-local"
              value={when}
              min={spInputValue(new Date())}
              onChange={(e) => { setWhen(e.target.value); setTouched(true); }}
              aria-invalid={past}
              aria-describedby="schedule-when-info"
            />
            <p id="schedule-when-info" role="status" className={`mt-1 text-xs ${past ? "text-destructive" : "text-muted-foreground"}`}>
              {past ? PAST_WHEN_MSG : when ? `Envia ${describeWhen(when)}` : "Escolha a data e a hora."}
            </p>
          </div>
          <div>
            <Label htmlFor="schedule-text" className="text-xs">Mensagem</Label>
            <Textarea id="schedule-text"
              rows={4}
              value={text}
              onChange={(e) => { setText(e.target.value); setTouched(true); }}
              placeholder="Escreva a mensagem que será enviada…"
              aria-invalid={!!size?.over}
              aria-describedby={size ? "schedule-text-size" : undefined}
            />
            {size && (
              <p id="schedule-text-size" role="status" className={`mt-1 text-xs ${size.over ? "text-destructive" : "text-muted-foreground"}`}>{size.text}</p>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={mut.isPending}>
            Cancelar
          </Button>
          <Button
            onClick={() => mut.mutate()}
            disabled={!text.trim() || !when || past || !!size?.over || mut.isPending}
          >
            {mut.isPending ? "Agendando…" : "Agendar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------- Forward Messages Modal -------------------- */

/** O servidor recusa mais que isto por envio. */
const MAX_TARGETS = 20;

export function ForwardMessagesModal({
  open,
  onOpenChange,
  messageIds,
  preview,
  defaultInstanceId,
  currentContactId,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  messageIds: string[];
  /** O que vai ser enviado, quando é uma mensagem só. */
  preview?: { type: string | null; text: string; imageUrl?: string | null } | null;
  defaultInstanceId?: string | null;
  currentContactId?: string | null;
  onDone?: () => void;
}) {
  const searchFn = useServerFn(searchContactsInbox);
  const listFn = useServerFn(listConversations);
  const instancesFn = useServerFn(listInstancesForInbox);
  const forwardFn = useServerFn(forwardMessages);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<ForwardTarget[]>([]);
  const [instanceId, setInstanceId] = useState<string>("");

  useEffect(() => {
    if (open) {
      setQ("");
      setSelected([]);
      setInstanceId(defaultInstanceId ?? "");
    }
  }, [open, defaultInstanceId]);

  const { data: instances = [] } = useQuery({
    queryKey: ["forward-instances"],
    queryFn: () => instancesFn({ data: undefined as any }),
    enabled: open,
  });

  useEffect(() => {
    if (open && !instanceId && (instances as any[]).length > 0) {
      setInstanceId((instances as any[])[0].id);
    }
  }, [open, instances, instanceId]);

  const convsQuery = useQuery({
    queryKey: ["forward-convs"],
    queryFn: () => listFn({ data: { status: "all", show_groups: true } }),
    enabled: open,
  });
  const term = contactQuery(q);
  const contactsQuery = useQuery({
    queryKey: ["forward-contacts", term],
    queryFn: () => searchFn({ data: { q: term } }),
    enabled: open,
  });

  const recent = useMemo(
    () => recentTargets((convsQuery.data ?? []) as any[], instanceId, currentContactId ?? null),
    [convsQuery.data, instanceId, currentContactId],
  );
  const contacts = (contactsQuery.data ?? []) as ForwardTarget[];
  const showRecent = !term && recent.length > 0;
  const targets = showRecent ? recent.slice(0, 50) : searchTargets(term ? recent : [], contacts, q);
  const loading = targets.length === 0 && (convsQuery.isLoading || contactsQuery.isLoading);
  const failed = targets.length === 0 && (convsQuery.isError || contactsQuery.isError);
  const full = selected.length >= MAX_TARGETS;

  const nameOf = (t: ForwardTarget) => contactDisplayName(t.name, t.phone) || "Sem nome";
  const remove = (id: string) => setSelected((prev) => prev.filter((t) => t.id !== id));
  const toggle = (t: ForwardTarget) =>
    setSelected((prev) =>
      prev.some((x) => x.id === t.id)
        ? prev.filter((x) => x.id !== t.id)
        : prev.length < MAX_TARGETS
          ? [...prev, t]
          : prev,
    );

  const mut = useMutation({
    mutationFn: () =>
      forwardFn({
        data: { message_ids: messageIds, contact_ids: selected.map((t) => t.id), instance_id: instanceId },
      }),
    onSuccess: ({ blocked }) => {
      const what = messageIds.length === 1 ? "Mensagem encaminhada" : "Mensagens encaminhadas";
      const to = selected.length === 1 ? nameOf(selected[0]) : `${selected.length - blocked} contatos`;
      toast.success(`${what} para ${to}`, {
        description: blocked
          ? `${blocked === 1 ? "1 contato ficou" : `${blocked} contatos ficaram`} de fora: sem mensagem do cliente nas últimas 24 horas.`
          : undefined,
      });
      onOpenChange(false);
      onDone?.();
    },
    onError: (e: any) => toast.error(friendlyError(e, "Falha ao encaminhar mensagens")),
  });

  const media = mediaKind(preview?.type);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Encaminhar {messageIds.length === 1 ? "mensagem" : `${messageIds.length} mensagens`}</DialogTitle>
        </DialogHeader>
        <div className="grid min-w-0 grid-cols-1 gap-3">
          {preview && (
            <div className="flex min-w-0 items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
              <p className="line-clamp-3 min-w-0 flex-1 whitespace-pre-wrap break-words">
                {media && <media.icon className="mr-1 inline h-4 w-4 align-text-bottom text-muted-foreground" aria-hidden />}
                {preview.text || media?.label}
              </p>
              {preview.imageUrl && <img src={preview.imageUrl} alt="" className="h-10 w-10 shrink-0 rounded object-cover" />}
            </div>
          )}
          {(instances as any[]).length > 1 && (
            <div className="grid gap-1.5">
              <Label htmlFor="forward-instance" className="text-xs">Número de WhatsApp para o envio</Label>
              <select
                id="forward-instance"
                className="h-9 rounded-md border bg-background px-2 text-sm"
                value={instanceId}
                onChange={(e) => setInstanceId(e.target.value)}
              >
                {(instances as any[]).map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <Input
            placeholder="Buscar nome ou telefone…"
            aria-label="Buscar contato para encaminhar"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {selected.length > 0 && (
            <ul className="flex max-h-20 flex-wrap gap-1.5 overflow-y-auto" aria-label="Escolhidos">
              {selected.map((t) => (
                <li key={t.id} className="flex max-w-full items-center rounded-full bg-accent pl-2.5 text-xs text-accent-foreground">
                  <span className="max-w-40 truncate">{nameOf(t)}</span>
                  <button
                    type="button"
                    onClick={() => remove(t.id)}
                    aria-label={`Tirar ${nameOf(t)}`}
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div>
            <p className="mb-1 text-xs text-muted-foreground" aria-live="polite">
              {full ? `Limite de ${MAX_TARGETS} contatos por vez.` : showRecent ? "Conversas recentes" : "Contatos"}
            </p>
            <div className="max-h-64 overflow-y-auto rounded-md border">
              {loading && <p className="p-3 text-center text-xs text-muted-foreground">Carregando…</p>}
              {failed && <p className="p-3 text-center text-xs text-destructive">Não foi possível carregar os contatos.</p>}
              {!loading && !failed && targets.length === 0 && (
                <p className="p-3 text-center text-xs text-muted-foreground">Nenhum contato encontrado.</p>
              )}
              {targets.map((t) => {
                const on = selected.some((x) => x.id === t.id);
                return (
                  <label
                    key={t.id}
                    className={`flex min-h-10 cursor-pointer items-center gap-3 border-b px-3 py-2 text-sm last:border-b-0 hover:bg-accent has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 ${on ? "bg-accent" : ""}`}
                  >
                    <Checkbox checked={on} onCheckedChange={() => toggle(t)} disabled={full && !on} />
                    <span className="min-w-0 flex-1 truncate">{nameOf(t)}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                      {t.phone.endsWith("@g.us") ? "Grupo" : formatPhoneDisplay(t.phone)}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={mut.isPending}>
            Cancelar
          </Button>
          <Button
            onClick={() => mut.mutate()}
            disabled={selected.length === 0 || !instanceId || mut.isPending}
          >
            {mut.isPending ? "Encaminhando…" : selected.length ? `Encaminhar (${selected.length})` : "Encaminhar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
