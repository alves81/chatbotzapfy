import { createFileRoute } from "@tanstack/react-router";
import { ConfirmAction } from "@/components/confirm-action";
import { friendlyError } from "@/lib/friendly-error";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, Trash2, GripVertical, ArrowRight } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AppShell, PageHeader } from "@/components/app-shell";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  listPipeline,
  createStage,
  deleteStage,
  createDeal,
  moveDeal,
  deleteDeal,
} from "@/lib/pipeline.functions";
import { listContactsForSelect } from "@/lib/schedules.functions";

export const Route = createFileRoute("/_authenticated/pipeline")({ component: Page });

type Stage = { id: string; name: string; color: string; position: number };
type Deal = {
  id: string;
  title: string;
  value: number | null;
  pipeline_stage_id: string;
  contact_id: string | null;
  notes: string | null;
  contacts: { name: string; phone: string } | null;
};

function Page() {
  const qc = useQueryClient();
  const listFn = useServerFn(listPipeline);
  const createStageFn = useServerFn(createStage);
  const deleteStageFn = useServerFn(deleteStage);
  const createDealFn = useServerFn(createDeal);
  const moveDealFn = useServerFn(moveDeal);
  const deleteDealFn = useServerFn(deleteDeal);
  const contactsFn = useServerFn(listContactsForSelect);

  const { data } = useQuery({ queryKey: ["pipeline"], queryFn: () => listFn() });
  const { data: contacts = [] } = useQuery({ queryKey: ["contacts-select"], queryFn: () => contactsFn() });

  const stages = (data?.stages ?? []) as Stage[];
  const deals = (data?.deals ?? []) as Deal[];

  const [stageOpen, setStageOpen] = useState(false);
  const [stageName, setStageName] = useState("");
  const [stageColor, setStageColor] = useState("#64748b");
  const [dealOpen, setDealOpen] = useState<string | null>(null);
  const [deal, setDeal] = useState<{ title: string; value: string; contact_id: string; notes: string }>({
    title: "",
    value: "",
    contact_id: "",
    notes: "",
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["pipeline"] });

  const mCreateStage = useMutation({
    mutationFn: () => createStageFn({ data: { name: stageName, color: stageColor } }),
    onSuccess: () => {
      setStageOpen(false);
      setStageName("");
      invalidate();
    },
    onError: (e: any) => toast.error(friendlyError(e, "Erro")),
  });

  const mDeleteStage = useMutation({
    mutationFn: (id: string) => deleteStageFn({ data: { id } }),
    onSuccess: invalidate,
    onError: (e: any) => toast.error(friendlyError(e, "Erro")),
  });

  const mCreateDeal = useMutation({
    mutationFn: () =>
      createDealFn({
        data: {
          title: deal.title,
          value: deal.value ? parseFloat(deal.value) : undefined,
          pipeline_stage_id: dealOpen!,
          contact_id: deal.contact_id || null,
          notes: deal.notes || undefined,
        },
      }),
    onSuccess: () => {
      setDealOpen(null);
      setDeal({ title: "", value: "", contact_id: "", notes: "" });
      invalidate();
    },
    onError: (e: any) => toast.error(friendlyError(e, "Erro")),
  });

  const mMove = useMutation({
    mutationFn: ({ id, to }: { id: string; to: string }) => moveDealFn({ data: { id, to_stage_id: to } }),
    onSuccess: invalidate,
  });

  const mDeleteDeal = useMutation({
    mutationFn: (id: string) => deleteDealFn({ data: { id } }),
    onSuccess: invalidate,
  });

  const onDragStart = (e: React.DragEvent, dealId: string) => {
    e.dataTransfer.setData("text/deal", dealId);
  };
  const onDrop = (e: React.DragEvent, stageId: string) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/deal");
    if (id) mMove.mutate({ id, to: stageId });
  };

  const fmt = (v: number | null) =>
    v == null
      ? "—"
      : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

  return (
    <AppShell title="Funil de Vendas">
      <div className="space-y-6">
        <PageHeader
          title="Funil de vendas"
          description="Acompanhe cada oportunidade da primeira conversa até a instalação."
          actions={
            <Button size="sm" onClick={() => setStageOpen(true)}>
              <Plus className="h-4 w-4" /> Nova etapa
            </Button>
          }
        />
        <div className="flex gap-3 overflow-x-auto pb-3">
          {stages.map((s) => {
            const items = deals.filter((d) => d.pipeline_stage_id === s.id);
            const total = items.reduce((acc, d) => acc + (d.value ?? 0), 0);
            return (
              <div
                key={s.id}
                className="flex w-72 shrink-0 flex-col rounded-md border bg-card"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => onDrop(e, s.id)}
              >
                <div className="flex items-center justify-between border-b p-2" style={{ borderTopColor: s.color, borderTopWidth: 3 }}>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold" style={{ color: s.color }}>
                      {s.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {items.length} · {fmt(total)}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => setDealOpen(s.id)} aria-label={`Novo negócio em ${s.name}`} title="Novo negócio">
                      <Plus className="h-3 w-3" />
                    </Button>
                    <ConfirmAction
                      title={`Excluir a etapa "${s.name}"?`}
                      description={items.length > 0 ? `${items.length === 1 ? "1 negócio está" : `${items.length} negócios estão`} nesta etapa. Não dá para desfazer.` : "A etapa está vazia. Não dá para desfazer."}
                      onConfirm={() => mDeleteStage.mutate(s.id)}
                    >
                      <Button size="icon" variant="ghost" className="h-6 w-6" aria-label={`Excluir etapa ${s.name}`}>
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </ConfirmAction>
                  </div>
                </div>
                <div className="flex-1 space-y-2 overflow-y-auto p-2">
                  {items.map((d) => (
                    <div
                      key={d.id}
                      draggable
                      onDragStart={(e) => onDragStart(e, d.id)}
                      className="cursor-grab rounded border bg-background p-2 text-xs shadow-sm transition-shadow hover:shadow-md active:cursor-grabbing"
                    >
                      <div className="flex items-start gap-1">
                        <GripVertical className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{d.title}</p>
                          {d.contacts && (
                            <p className="truncate text-xs text-muted-foreground">
                              {d.contacts.name} · {d.contacts.phone}
                            </p>
                          )}
                          <div className="mt-1 flex items-center justify-between">
                            <span className="text-xs font-semibold tabular-nums text-foreground">{fmt(d.value)}</span>
                            <span className="flex items-center gap-2">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button
                                  type="button"
                                  className="inline-flex items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground"
                                  aria-label={`Mover ${d.title} para outra etapa`}
                                >
                                  Mover <ArrowRight className="h-3 w-3" />
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuLabel className="text-xs">Mover para…</DropdownMenuLabel>
                                {stages.filter((o) => o.id !== s.id).map((o) => (
                                  <DropdownMenuItem key={o.id} onSelect={() => mMove.mutate({ id: d.id, to: o.id })}>
                                    {o.name}
                                  </DropdownMenuItem>
                                ))}
                              </DropdownMenuContent>
                            </DropdownMenu>
                            <ConfirmAction
                              title={`Remover o negócio "${d.title}"?`}
                              description="O negócio sai do funil. Não dá para desfazer."
                              confirmLabel="Remover"
                              onConfirm={() => mDeleteDeal.mutate(d.id)}
                            >
                              <button
                                type="button"
                                className="text-xs text-muted-foreground hover:text-destructive"
                              >
                                remover
                              </button>
                            </ConfirmAction>
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                  {items.length === 0 && (
                    <p className="py-6 text-center text-xs text-muted-foreground">Arraste aqui</p>
                  )}
                </div>
              </div>
            );
          })}
          {stages.length === 0 && (
            <p className="p-10 text-sm text-muted-foreground">Carregando funil…</p>
          )}
        </div>

        <Dialog open={stageOpen} onOpenChange={setStageOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Nova etapa</DialogTitle>
            </DialogHeader>
            <div className="grid gap-3">
              <div>
                <Label>Nome</Label>
                <Input value={stageName} onChange={(e) => setStageName(e.target.value)} />
              </div>
              <div>
                <Label>Cor</Label>
                <Input type="color" value={stageColor} onChange={(e) => setStageColor(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setStageOpen(false)}>Cancelar</Button>
              <Button onClick={() => mCreateStage.mutate()} disabled={!stageName.trim()}>
                Criar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={!!dealOpen} onOpenChange={(o) => !o && setDealOpen(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Novo negócio</DialogTitle>
            </DialogHeader>
            <div className="grid gap-3">
              <div>
                <Label>Título</Label>
                <Input value={deal.title} onChange={(e) => setDeal({ ...deal, title: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label>Valor (R$)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={deal.value}
                    onChange={(e) => setDeal({ ...deal, value: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Contato</Label>
                  <Select
                    value={deal.contact_id || "__none"}
                    onValueChange={(v) => setDeal({ ...deal, contact_id: v === "__none" ? "" : v })}
                  >
                    <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none">Sem contato</SelectItem>
                      {contacts.map((c: any) => (
                        <SelectItem key={c.id} value={c.id}>{c.name} — {c.phone}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <Label>Observações</Label>
                <Textarea
                  rows={3}
                  value={deal.notes}
                  onChange={(e) => setDeal({ ...deal, notes: e.target.value })}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDealOpen(null)}>Cancelar</Button>
              <Button onClick={() => mCreateDeal.mutate()} disabled={!deal.title.trim()}>
                Criar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AppShell>
  );
}
