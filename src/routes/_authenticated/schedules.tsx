import { createFileRoute } from "@tanstack/react-router";
import { friendlyError } from "@/lib/friendly-error";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, Trash2, Ban, Clock, History } from "lucide-react";
import { AppShell, PageHeader } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  listSchedules,
  createSchedule,
  deleteSchedule,
  cancelSchedule,
  listScheduleExecutions,
  listContactsForSelect,
  listInstancesForSelect,
} from "@/lib/schedules.functions";
import { listTemplates } from "@/lib/templates.functions";

export const Route = createFileRoute("/_authenticated/schedules")({ component: Page });

const DOW = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

type FormState = {
  contact_id: string;
  instance_id: string;
  template_id: string;
  message: string;
  schedule_type: "once" | "daily" | "weekly" | "monthly";
  scheduled_date: string;
  scheduled_time: string;
  weekly_days: number[];
  monthly_day: number;
};

const blank: FormState = {
  contact_id: "",
  instance_id: "",
  template_id: "",
  message: "",
  schedule_type: "once",
  scheduled_date: new Date().toISOString().slice(0, 10),
  scheduled_time: "09:00",
  weekly_days: [],
  monthly_day: 1,
};

function Page() {
  const qc = useQueryClient();
  const list = useServerFn(listSchedules);
  const create = useServerFn(createSchedule);
  const del = useServerFn(deleteSchedule);
  const cancel = useServerFn(cancelSchedule);
  const execs = useServerFn(listScheduleExecutions);
  const contactsFn = useServerFn(listContactsForSelect);
  const instancesFn = useServerFn(listInstancesForSelect);
  const tplFn = useServerFn(listTemplates);

  const { data: schedules = [] } = useQuery({ queryKey: ["schedules"], queryFn: () => list() });
  const { data: contacts = [] } = useQuery({ queryKey: ["contacts-select"], queryFn: () => contactsFn() });
  const { data: instances = [] } = useQuery({ queryKey: ["instances-select"], queryFn: () => instancesFn() });
  const { data: templates = [] } = useQuery({ queryKey: ["templates"], queryFn: () => tplFn() });

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(blank);
  const [logOpen, setLogOpen] = useState<string | null>(null);

  const { data: logs = [] } = useQuery({
    queryKey: ["sched-exec", logOpen],
    queryFn: () => execs({ data: { schedule_id: logOpen! } }),
    enabled: !!logOpen,
  });

  const createMut = useMutation({
    mutationFn: () =>
      create({
        data: {
          ...form,
          template_id: form.template_id || undefined,
          message: form.message || undefined,
          weekly_days: form.schedule_type === "weekly" ? form.weekly_days : undefined,
          monthly_day: form.schedule_type === "monthly" ? form.monthly_day : undefined,
          scheduled_date: form.schedule_type === "once" ? form.scheduled_date : undefined,
        } as any,
      }),
    onSuccess: () => {
      toast.success("Agendamento criado");
      qc.invalidateQueries({ queryKey: ["schedules"] });
      setOpen(false);
      setForm(blank);
    },
    onError: (e: any) => toast.error(friendlyError(e, "Erro")),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => {
      toast.success("Removido");
      qc.invalidateQueries({ queryKey: ["schedules"] });
    },
  });

  const cancelMut = useMutation({
    mutationFn: (id: string) => cancel({ data: { id } }),
    onSuccess: () => {
      toast.success("Cancelado");
      qc.invalidateQueries({ queryKey: ["schedules"] });
    },
    onError: (e) => {
      toast.error(friendlyError(e, "Não foi possível cancelar"));
      qc.invalidateQueries({ queryKey: ["schedules"] });
    },
  });

  const fmtDate = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";

  return (
    <AppShell title="Agendamentos">
      <div className="space-y-6">
        <PageHeader
          title="Agendamentos"
          description="Mensagens programadas para enviar em data e hora marcadas."
          actions={
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" /> Novo agendamento
            </Button>
          }
        />
        <div className="grid gap-3">
          {schedules.length === 0 && (
            <Card>
              <CardContent className="space-y-3 p-10 text-center">
                <p className="font-medium">Nenhum agendamento</p>
                <p className="mx-auto max-w-md text-sm text-muted-foreground">
                  Agende lembretes de vencimento, avisos de manutenção na rede ou retornos combinados com o cliente. A mensagem sai sozinha no horário marcado.
                </p>
                <Button size="sm" onClick={() => setOpen(true)}>
                  <Plus className="h-4 w-4" /> Novo agendamento
                </Button>
              </CardContent>
            </Card>
          )}
          {schedules.map((s: any) => (
            <Card key={s.id}>
              <CardContent className="flex flex-wrap items-center gap-3 p-4">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{s.contacts?.name ?? "?"}</span>
                    <span className="text-xs text-muted-foreground">{s.contacts?.phone}</span>
                    <Badge variant="outline">{s.schedule_type}</Badge>
                    <Badge
                      variant={
                        s.status === "sent" ? "default" : s.status === "error" ? "destructive" : "secondary"
                      }
                    >
                      {s.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Próximo: <b>{fmtDate(s.next_run_at)}</b> · Modelo: {s.templates?.name ?? "—"} · Instância:{" "}
                    {s.instances?.name ?? "—"}
                  </p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setLogOpen(s.id)}>
                  <History className="h-4 w-4" /> Logs
                </Button>
                {s.status === "pending" && (
                  <Button size="sm" variant="outline" onClick={() => cancelMut.mutate(s.id)}>
                    <Ban className="h-4 w-4" /> Cancelar
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => delMut.mutate(s.id)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <DialogTitle>Novo agendamento</DialogTitle>
            </DialogHeader>
            <div className="grid gap-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label>Contato</Label>
                  <Select value={form.contact_id} onValueChange={(v) => setForm({ ...form, contact_id: v })}>
                    <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                    <SelectContent>
                      {contacts.map((c: any) => (
                        <SelectItem key={c.id} value={c.id}>{c.name} — {c.phone}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Instância</Label>
                  <Select value={form.instance_id} onValueChange={(v) => setForm({ ...form, instance_id: v })}>
                    <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                    <SelectContent>
                      {instances.map((i: any) => (
                        <SelectItem key={i.id} value={i.id}>{i.name} ({i.status})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div>
                <Label>Modelo (opcional)</Label>
                <Select
                  value={form.template_id || "__none"}
                  onValueChange={(v) => setForm({ ...form, template_id: v === "__none" ? "" : v })}
                >
                  <SelectTrigger><SelectValue placeholder="Nenhum" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">Sem modelo (usar mensagem livre)</SelectItem>
                    {templates.map((t: any) => (
                      <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {!form.template_id && (
                <div>
                  <Label>Mensagem</Label>
                  <Textarea
                    rows={3}
                    value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    placeholder="Olá {{nome}}!"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label>Tipo</Label>
                  <Select
                    value={form.schedule_type}
                    onValueChange={(v) => setForm({ ...form, schedule_type: v as any })}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="once">Uma vez</SelectItem>
                      <SelectItem value="daily">Diário</SelectItem>
                      <SelectItem value="weekly">Semanal</SelectItem>
                      <SelectItem value="monthly">Mensal</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Horário (America/São_Paulo)</Label>
                  <Input
                    type="time"
                    value={form.scheduled_time}
                    onChange={(e) => setForm({ ...form, scheduled_time: e.target.value })}
                  />
                </div>
              </div>

              {form.schedule_type === "once" && (
                <div>
                  <Label>Data</Label>
                  <Input
                    type="date"
                    value={form.scheduled_date}
                    onChange={(e) => setForm({ ...form, scheduled_date: e.target.value })}
                  />
                </div>
              )}
              {form.schedule_type === "weekly" && (
                <div>
                  <Label>Dias da semana</Label>
                  <div className="mt-1 flex flex-wrap gap-3">
                    {DOW.map((d, idx) => (
                      <label key={idx} className="flex items-center gap-1 text-sm">
                        <Checkbox
                          checked={form.weekly_days.includes(idx)}
                          onCheckedChange={(c) =>
                            setForm({
                              ...form,
                              weekly_days: c
                                ? [...form.weekly_days, idx]
                                : form.weekly_days.filter((x) => x !== idx),
                            })
                          }
                        />
                        {d}
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {form.schedule_type === "monthly" && (
                <div>
                  <Label>Dia do mês</Label>
                  <Input
                    type="number"
                    min={1}
                    max={31}
                    value={form.monthly_day}
                    onChange={(e) => setForm({ ...form, monthly_day: parseInt(e.target.value) || 1 })}
                  />
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                O envio sai no horário marcado, com até 1 minuto de atraso. Horários no fuso de Brasília.
              </p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button
                onClick={() => createMut.mutate()}
                disabled={createMut.isPending || !form.contact_id || !form.instance_id}
              >
                Agendar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={!!logOpen} onOpenChange={(o) => !o && setLogOpen(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Histórico de execuções</DialogTitle>
            </DialogHeader>
            <div className="max-h-96 space-y-2 overflow-y-auto">
              {logs.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma execução ainda.</p>}
              {logs.map((l: any) => (
                <div key={l.id} className="rounded border p-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span>{new Date(l.executed_at).toLocaleString("pt-BR")}</span>
                    <Badge variant={l.status === "success" ? "default" : "destructive"}>{l.status}</Badge>
                  </div>
                  {l.details && <p className="mt-1 text-muted-foreground">{l.details}</p>}
                </div>
              ))}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </AppShell>
  );
}
