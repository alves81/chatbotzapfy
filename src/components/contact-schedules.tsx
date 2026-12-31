import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { friendlyError } from "@/lib/friendly-error";
import { scheduleLabel } from "@/lib/schedule-when";
import { cancelSchedule, listContactSchedules } from "@/lib/schedules.functions";

export const contactSchedulesKey = (contactId: string) => ["contact-schedules", contactId];

/** Mensagens ainda por sair para este contato. Campanhas ficam de fora: são canceladas na própria campanha. */
export function ContactSchedules({ contactId }: { contactId: string }) {
  const qc = useQueryClient();
  const listFn = useServerFn(listContactSchedules);
  const cancelFn = useServerFn(cancelSchedule);
  const { data: items = [], isError } = useQuery({
    queryKey: contactSchedulesKey(contactId),
    queryFn: () => listFn({ data: { contact_id: contactId } }),
    refetchInterval: 60_000,
  });
  const [target, setTarget] = useState<(typeof items)[number] | null>(null);
  const mut = useMutation({
    mutationFn: (id: string) => cancelFn({ data: { id } }),
    onSuccess: () => toast.success("Agendamento cancelado"),
    onError: (e) => toast.error(friendlyError(e, "Não foi possível cancelar")),
    onSettled: () => {
      setTarget(null);
      void qc.invalidateQueries({ queryKey: contactSchedulesKey(contactId) });
      void qc.invalidateQueries({ queryKey: ["schedules"] });
    },
  });
  if (isError) return <p className="border-t pt-3 text-xs text-muted-foreground">Não foi possível ver as mensagens agendadas.</p>;
  if (!items.length) return null;

  return (
    <section className="border-t pt-3" aria-label="Mensagens agendadas">
      <p className="mb-1 flex items-center gap-1 text-xs font-medium uppercase text-muted-foreground">
        <CalendarClock className="h-3 w-3" aria-hidden="true" /> Agendadas <span className="tabular-nums">{items.length}</span>
      </p>
      <ul className="space-y-2">
        {items.map((s) => (
          <li key={s.id} className="rounded border p-2 text-xs">
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 pt-1 font-medium first-letter:uppercase">{scheduleLabel(s)}</p>
              <Button size="sm" variant="ghost" className="-mr-1 h-6 shrink-0 px-2 text-xs" onClick={() => setTarget(s)}>
                Cancelar
              </Button>
            </div>
            <p className="line-clamp-3 whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">
              {s.templates?.name ? `Modelo: ${s.templates.name}` : s.message}
            </p>
            {s.creator?.name && <p className="mt-1 text-muted-foreground">Por {s.creator.name}</p>}
          </li>
        ))}
      </ul>
      <AlertDialog open={!!target} onOpenChange={(o) => { if (!o && !mut.isPending) setTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar este agendamento?</AlertDialogTitle>
            <AlertDialogDescription>
              {target && `A mensagem marcada para ${scheduleLabel(target)} não será enviada.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={mut.isPending}>Voltar</AlertDialogCancel>
            <AlertDialogAction
              disabled={mut.isPending}
              onClick={(e: React.MouseEvent) => { e.preventDefault(); if (target) mut.mutate(target.id); }}
            >
              {mut.isPending ? "Cancelando…" : "Cancelar agendamento"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
