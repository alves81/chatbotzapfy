import { createFileRoute } from "@tanstack/react-router";
import { ConfirmAction } from "@/components/confirm-action";
import { friendlyError } from "@/lib/friendly-error";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, Trash2, UserPlus, X } from "lucide-react";
import { AppShell, PageHeader } from "@/components/app-shell";
import { cn, plural } from "@/lib/utils";
import { FIBER_COLORS, fiberColor } from "@/lib/fibers";
import { QueueChip } from "@/components/queue-chip";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  listQueues,
  createQueue,
  deleteQueue,
  addQueueMember,
  removeQueueMember,
} from "@/lib/queues.functions";
import { listTeamUsers } from "@/lib/inbox.functions";

export const Route = createFileRoute("/_authenticated/queues")({ component: Page });

function Page() {
  const qc = useQueryClient();
  const listFn = useServerFn(listQueues);
  const createFn = useServerFn(createQueue);
  const delFn = useServerFn(deleteQueue);
  const addFn = useServerFn(addQueueMember);
  const rmFn = useServerFn(removeQueueMember);
  const usersFn = useServerFn(listTeamUsers);

  const { data } = useQuery({ queryKey: ["queues"], queryFn: () => listFn() });
  const { data: users = [] } = useQuery({ queryKey: ["team-users"], queryFn: () => usersFn() });

  const queues = (data?.queues ?? []) as { id: string; name: string; color: string }[];
  const members = (data?.members ?? []) as { queue_id: string; user_id: string; users: { name: string; role: string } | null }[];

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", color: FIBER_COLORS[0].hex as string });
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const [memberUser, setMemberUser] = useState("");

  const invalidate = () => qc.invalidateQueries({ queryKey: ["queues"] });

  const mCreate = useMutation({
    mutationFn: () => createFn({ data: form }),
    onSuccess: () => {
      setOpen(false);
      setForm({ name: "", color: fiberColor(queues.length + 1) });
      invalidate();
    },
    onError: (e: any) => toast.error(friendlyError(e, "Erro")),
  });
  const mDelete = useMutation({
    mutationFn: (id: string) => delFn({ data: { id } }),
    onSuccess: invalidate,
  });
  const mAdd = useMutation({
    mutationFn: (vars: { queue_id: string; user_id: string }) => addFn({ data: vars }),
    onSuccess: () => {
      setAddingTo(null);
      setMemberUser("");
      invalidate();
    },
    onError: (e: any) => toast.error(friendlyError(e, "Erro")),
  });
  const mRm = useMutation({
    mutationFn: (vars: { queue_id: string; user_id: string }) => rmFn({ data: vars }),
    onSuccess: invalidate,
  });

  return (
    <AppShell title="Filas">
      <div className="space-y-6">
        <PageHeader
          title="Filas de atendimento"
          description="Agrupe conversas por setor e defina quem atende cada fila."
          actions={
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" /> Nova fila
            </Button>
          }
        />
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {queues.length === 0 && (
            <Card className="md:col-span-2 lg:col-span-3">
              <CardContent className="p-10 text-center text-sm text-muted-foreground">
                Nenhuma fila criada. Filas agrupam conversas por setor/equipe (ex.: Vendas, Suporte).
              </CardContent>
            </Card>
          )}
          {queues.map((q) => {
            const qMembers = members.filter((m) => m.queue_id === q.id);
            return (
              <Card key={q.id}>
                <CardContent className="space-y-3 p-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <QueueChip queue={q} className="text-sm font-semibold" />
                      {qMembers.length === 0 ? (
                        <p className="mt-1 text-xs font-medium text-[#a14e0a] dark:text-warning">Nenhum atendente nesta fila: conversas transferidas para ela ficarão sem dono.</p>
                      ) : (
                        <p className="mt-1 text-xs text-muted-foreground">{plural(qMembers.length, "membro", "membros")}</p>
                      )}
                    </div>
                    <ConfirmAction
                      title={`Excluir a fila "${q.name}"?`}
                      description="As conversas desta fila ficam sem fila e os membros deixam de recebê-las por ela. Não dá para desfazer."
                      onConfirm={() => mDelete.mutate(q.id)}
                    >
                      <Button size="icon" variant="ghost" aria-label={`Excluir fila ${q.name}`}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </ConfirmAction>
                  </div>
                  <div className="space-y-1">
                    {qMembers.map((m) => (
                      <div
                        key={m.user_id}
                        className="flex items-center justify-between rounded border px-2 py-1 text-xs"
                      >
                        <span>{m.users?.name ?? "?"} <span className="text-muted-foreground">· {m.users?.role}</span></span>
                        <button
                          onClick={() => mRm.mutate({ queue_id: q.id, user_id: m.user_id })}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <Button size="sm" variant="outline" className="w-full" onClick={() => setAddingTo(q.id)}>
                    <UserPlus className="h-4 w-4" /> Adicionar membro
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Nova fila</DialogTitle>
            </DialogHeader>
            <div className="grid gap-3">
              <div>
                <Label>Nome</Label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <Label>Cor da fibra</Label>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Cor da fibra">
                  {FIBER_COLORS.map((f) => (
                    <button
                      key={f.hex}
                      type="button"
                      role="radio"
                      aria-checked={form.color === f.hex}
                      aria-label={f.name}
                      title={f.name}
                      onClick={() => setForm({ ...form, color: f.hex })}
                      className={cn(
                        "h-6 w-6 rounded-full ring-1 ring-inset ring-black/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        form.color === f.hex && "outline outline-2 outline-offset-2 outline-foreground",
                      )}
                      style={{ backgroundColor: f.hex }}
                    />
                  ))}
                  <Input
                    type="color"
                    aria-label="Outra cor"
                    title="Outra cor"
                    className="h-6 w-10 cursor-pointer p-0.5"
                    value={form.color}
                    onChange={(e) => setForm({ ...form, color: e.target.value })}
                  />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button onClick={() => mCreate.mutate()} disabled={!form.name.trim()}>
                Criar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={!!addingTo} onOpenChange={(o) => !o && setAddingTo(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Adicionar membro</DialogTitle>
            </DialogHeader>
            <div className="grid gap-3">
              <Label>Usuário</Label>
              <Select value={memberUser} onValueChange={setMemberUser}>
                <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>
                  {users.map((u: any) => (
                    <SelectItem key={u.id} value={u.id}>{u.name} — {u.role}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setAddingTo(null)}>Cancelar</Button>
              <Button
                onClick={() => mAdd.mutate({ queue_id: addingTo!, user_id: memberUser })}
                disabled={!memberUser}
              >
                Adicionar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AppShell>
  );
}
