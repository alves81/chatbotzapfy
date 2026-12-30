import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useTheme } from "@/components/theme-provider";
import { ErrorState } from "@/components/error-state";
import { friendlyError } from "@/lib/friendly-error";
import { flowStatusLabel, triggerTypeLabel } from "@/lib/labels";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useUpdateGuard } from "@/lib/auto-update";
import { toast } from "sonner";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  type Node,
  type Edge,
  type Connection,
  type NodeChange,
  type EdgeChange,
  Handle,
  Position,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Plus, Trash2, Save, ArrowLeft, MessageSquare, HelpCircle, GitBranch, Clock, Users, Play, Square, Pencil } from "lucide-react";
import { AppShell, PageHeader } from "@/components/app-shell";
import { HowItWorks } from "@/components/how-it-works";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
import {
  createFlow,
  deleteFlow,
  getFlow,
  listFlows,
  listInstancesLite,
  listQueuesLite,
  saveFlowGraph,
  updateFlow,
} from "@/lib/chatbots.functions";

type Search = { edit?: string };

export const Route = createFileRoute("/_authenticated/chatbots")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    edit: typeof s.edit === "string" ? s.edit : undefined,
  }),
  component: Page,
});

function Page() {
  const { edit } = Route.useSearch();
  return (
    <AppShell title={edit ? "Editor de fluxo" : "Chatbots"}>
      {edit ? <FlowEditor flowId={edit} /> : <FlowList />}
    </AppShell>
  );
}

// ============ LIST ============
function FlowList() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const list = useServerFn(listFlows);
  const create = useServerFn(createFlow);
  const remove = useServerFn(deleteFlow);
  const update = useServerFn(updateFlow);
  const insts = useServerFn(listInstancesLite);

  const { data: flows = [] } = useQuery({ queryKey: ["flows"], queryFn: () => list() });
  const { data: instances = [] } = useQuery({ queryKey: ["insts-lite"], queryFn: () => insts() });

  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [triggerType, setTriggerType] = useState<"keyword" | "any_message" | "first_message" | "out_of_hours">("keyword");
  const [hoursStart, setHoursStart] = useState("08:00");
  const [hoursEnd, setHoursEnd] = useState("18:00");
  const [hoursDays, setHoursDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [triggerValue, setTriggerValue] = useState("");
  const [instanceId, setInstanceId] = useState<string>("");
  const [delId, setDelId] = useState<string | null>(null);

  const createMut = useMutation({
    mutationFn: (d: any) => create({ data: d }),
    onSuccess: (f: any) => {
      qc.invalidateQueries({ queryKey: ["flows"] });
      setOpen(false);
      setName("");
      setTriggerValue("");
      nav({ to: "/chatbots", search: { edit: f.id } });
    },
    onError: (e: any) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const toggleMut = useMutation({
    mutationFn: (d: any) => update({ data: d }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["flows"] }),
    onError: (e: any) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["flows"] });
      setDelId(null);
      toast.success("Fluxo removido");
    },
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Fluxos de chatbot"
        description="Automatize atendimentos com fluxos visuais."
        actions={
          <>
            <HowItWorks
              title="Como funciona o chatbot"
              steps={[
                <>Crie um fluxo e escolha o <b>gatilho</b>: palavra-chave, primeira mensagem do contato, qualquer mensagem ou fora do horário de atendimento.</>,
                <>No editor, ligue os blocos a partir do <b>Início</b>: enviar mensagem, pergunta, condição, aguardar, transferir para fila e fim.</>,
                <>Na <b>Condição</b>, o texto de cada ligação é a palavra que o cliente precisa digitar (ex.: "1", "boleto"). Uma ligação sem texto vale para qualquer outra resposta.</>,
                <>Use <b>Transferir p/ fila</b> para passar a conversa a um atendente. Depois disso o bot para de responder.</>,
                <>Deixe o fluxo como <b>Ativo</b> para ele começar a responder.</>,
              ]}
              note="As respostas do bot aparecem na conversa com o rótulo “Bot”."
            />
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4 mr-1" /> Novo fluxo
            </Button>
          </>
        }
      />

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {flows.map((f: any) => (
          <Card key={f.id}>
            <CardContent className="p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-medium">{f.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {f.instances?.name ?? "Todas instâncias"} • Gatilho: {triggerTypeLabel(f.trigger_type)}
                    {f.trigger_value ? ` (${triggerValueText(f.trigger_type, f.trigger_value)})` : ""}
                  </div>
                </div>
                <Badge variant={f.status === "active" ? "default" : "secondary"}>{flowStatusLabel(f.status)}</Badge>
              </div>
              <div className="flex gap-2 pt-2">
                <Button size="sm" variant="outline" onClick={() => nav({ to: "/chatbots", search: { edit: f.id } })}>
                  <Pencil className="h-3 w-3 mr-1" /> Editar
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    toggleMut.mutate({ id: f.id, status: f.status === "active" ? "paused" : "active" })
                  }
                >
                  {f.status === "active" ? <Square className="h-3 w-3 mr-1" /> : <Play className="h-3 w-3 mr-1" />}
                  {f.status === "active" ? "Pausar" : "Ativar"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setDelId(f.id)}>
                  <Trash2 className="h-3 w-3 text-destructive" />
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
        {!flows.length && (
          <div className="col-span-full text-center text-muted-foreground py-12">
            Nenhum fluxo criado. Clique em "Novo fluxo" para começar.
          </div>
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo fluxo</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Nome</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Boas-vindas" />
            </div>
            <div>
              <Label>Instância (opcional)</Label>
              <Select value={instanceId || "all"} onValueChange={(v) => setInstanceId(v === "all" ? "" : v)}>
                <SelectTrigger>
                  <SelectValue placeholder="Todas as instâncias" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as instâncias</SelectItem>
                  {instances.map((i: any) => (
                    <SelectItem key={i.id} value={i.id}>
                      {i.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Gatilho</Label>
              <Select value={triggerType} onValueChange={(v: any) => setTriggerType(v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="keyword">Palavra-chave</SelectItem>
                  <SelectItem value="first_message">Primeira mensagem do contato</SelectItem>
                  <SelectItem value="any_message">Qualquer mensagem</SelectItem>
                  <SelectItem value="out_of_hours">Fora do horário de atendimento</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {triggerType === "out_of_hours" && (
              <div className="space-y-2">
                <Label>Horário de atendimento</Label>
                <div className="flex items-center gap-2">
                  <Input type="time" value={hoursStart} onChange={(e) => setHoursStart(e.target.value)} aria-label="Abre às" />
                  <span className="text-sm text-muted-foreground">até</span>
                  <Input type="time" value={hoursEnd} onChange={(e) => setHoursEnd(e.target.value)} aria-label="Fecha às" />
                </div>
                <div className="flex flex-wrap gap-1" role="group" aria-label="Dias de atendimento">
                  {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d, i) => {
                    const on = hoursDays.includes(i);
                    return (
                      <Button
                        key={d}
                        type="button"
                        size="sm"
                        variant={on ? "default" : "outline"}
                        aria-pressed={on}
                        onClick={() => setHoursDays((p) => (on ? p.filter((x) => x !== i) : [...p, i].sort()))}
                      >
                        {d}
                      </Button>
                    );
                  })}
                </div>
                <p className="text-xs text-muted-foreground">
                  O fluxo responde mensagens que chegarem fora desse horário (fuso de Brasília), no máximo uma vez a cada 6 horas
                  por contato.
                </p>
              </div>
            )}
            {triggerType === "keyword" && (
              <div>
                <Label>Palavra-chave (uma ou várias separadas por vírgula)</Label>
                <Input
                  value={triggerValue}
                  onChange={(e) => setTriggerValue(e.target.value)}
                  placeholder="oi, olá, menu"
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              disabled={
                !name.trim() ||
                createMut.isPending ||
                (triggerType === "out_of_hours" && (!hoursDays.length || hoursEnd <= hoursStart))
              }
              onClick={() =>
                createMut.mutate({
                  name: name.trim(),
                  instance_id: instanceId || null,
                  trigger_type: triggerType,
                  trigger_value:
                    triggerType === "out_of_hours"
                      ? `${hoursStart}-${hoursEnd}|${hoursDays.join(",")}`
                      : triggerValue.trim() || null,
                })
              }
            >
              Criar e editar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!delId} onOpenChange={(o) => !o && setDelId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir fluxo?</AlertDialogTitle>
            <AlertDialogDescription>
              Todas as sessões, blocos e conexões deste fluxo serão apagados.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={() => delId && delMut.mutate(delId)}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
/** "08:00-18:00|1,2,3,4,5" → "atende 08:00–18:00, seg a sex". */
function triggerValueText(type: string | null, value: string): string {
  if (type !== "out_of_hours") return value;
  const [range, days] = value.split("|");
  const list = (days ?? "").split(",").filter(Boolean).map(Number);
  const seq = list.length > 2 && list.every((d, i) => i === 0 || d === list[i - 1] + 1);
  const dayText = !list.length || list.length === 7 ? "todos os dias" : seq ? `${WEEKDAYS[list[0]]} a ${WEEKDAYS[list[list.length - 1]]}` : list.map((d) => WEEKDAYS[d]).join(", ");
  return `atende ${(range ?? "").replace("-", "–")}, ${dayText}`;
}

// ============ EDITOR ============
const BLOCK_META: Record<string, { label: string; icon: any; color: string }> = {
  start: { label: "Início", icon: Play, color: "bg-[#2e9e4f]" },
  send_text: { label: "Enviar mensagem", icon: MessageSquare, color: "bg-[#1e5bb8]" },
  question: { label: "Pergunta", icon: HelpCircle, color: "bg-[#f07d1a]" },
  condition: { label: "Condição", icon: GitBranch, color: "bg-purple-500" },
  delay: { label: "Aguardar", icon: Clock, color: "bg-slate-500" },
  transfer: { label: "Transferir p/ fila", icon: Users, color: "bg-pink-500" },
  end: { label: "Fim", icon: Square, color: "bg-[#d7262f]" },
};

function BlockNode({ data, id }: { data: any; id: string }) {
  const meta = BLOCK_META[data.type] ?? BLOCK_META.send_text;
  const Icon = meta.icon;
  const preview =
    data.type === "send_text" || data.type === "question"
      ? (data.config?.text ?? "").slice(0, 60)
      : data.type === "condition"
      ? `Palavras: ${(data.config?.keywords ?? []).join(", ")}`
      : data.type === "delay"
      ? `${data.config?.seconds ?? 5}s`
      : data.type === "transfer"
      ? data.config?.queue_name ?? "(fila)"
      : "";
  return (
    <div
      className={`rounded-md border bg-card shadow-sm min-w-[180px] ${data.selected ? "ring-2 ring-primary" : ""}`}
      onClick={() => data.onSelect(id)}
    >
      {data.type !== "start" && <Handle type="target" position={Position.Top} />}
      <div className={`px-3 py-2 text-white text-xs font-medium flex items-center gap-2 rounded-t-md ${meta.color}`}>
        <Icon className="h-3 w-3" /> {meta.label}
      </div>
      {preview && <div className="px-3 py-2 text-xs text-muted-foreground line-clamp-3">{preview}</div>}
      {data.type !== "end" && data.type !== "transfer" && <Handle type="source" position={Position.Bottom} />}
    </div>
  );
}

const nodeTypes = { block: BlockNode };

function FlowEditor({ flowId }: { flowId: string }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const getFlowFn = useServerFn(getFlow);
  const saveFn = useServerFn(saveFlowGraph);
  const updateFn = useServerFn(updateFlow);
  const queuesFn = useServerFn(listQueuesLite);

  const { theme } = useTheme();
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["flow", flowId], queryFn: () => getFlowFn({ data: { id: flowId } }) });
  const { data: queues = [] } = useQuery({ queryKey: ["queues-lite"], queryFn: () => queuesFn() });

  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  useUpdateGuard(dirty);

  useEffect(() => {
    if (!data) return;
    const ns: Node[] = data.blocks.map((b: any) => ({
      id: b.id,
      type: "block",
      position: { x: Number(b.position_x), y: Number(b.position_y) },
      data: { type: b.type, config: b.config ?? {}, onSelect: (id: string) => setSelected(id) },
    }));
    const es: Edge[] = data.connections.map((c: any) => ({
      id: c.id,
      source: c.from_block_id,
      target: c.to_block_id,
      label: c.condition_value ?? undefined,
      data: { option_label: c.option_label ?? "" },
    }));
    setNodes(ns);
    setEdges(es);
  }, [data]);

  const onNodesChange = useCallback((changes: NodeChange[]) => {
    setNodes((n) => applyNodeChanges(changes, n));
    if (changes.some((c) => c.type === "position" || c.type === "remove")) setDirty(true);
  }, []);
  const onEdgesChange = useCallback((changes: EdgeChange[]) => {
    setEdges((e) => applyEdgeChanges(changes, e));
    setDirty(true);
  }, []);
  const onConnect = useCallback((c: Connection) => {
    setEdges((e) => addEdge({ ...c, id: `${c.source}-${c.target}-${Date.now()}` }, e));
    setDirty(true);
  }, []);

  const addBlock = (type: string) => {
    const id = `new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setNodes((n) => [
      ...n,
      {
        id,
        type: "block",
        position: { x: 250 + Math.random() * 100, y: 250 + Math.random() * 100 },
        data: { type, config: {}, onSelect: (id: string) => setSelected(id) },
      },
    ]);
    setDirty(true);
  };

  const updateBlockConfig = (id: string, patch: any) => {
    setNodes((n) => n.map((x) => (x.id === id ? { ...x, data: { ...x.data, config: { ...(x.data as any).config, ...patch } } } : x)));
    setDirty(true);
  };

  const deleteSelected = () => {
    if (!selected) return;
    setNodes((n) => n.filter((x) => x.id !== selected));
    setEdges((e) => e.filter((x) => x.source !== selected && x.target !== selected));
    setSelected(null);
    setDirty(true);
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      const blocks = nodes.map((n) => ({
        id: n.id.startsWith("new-") ? undefined : n.id,
        type: (n.data as any).type,
        config: (n.data as any).config ?? {},
        position_x: n.position.x,
        position_y: n.position.y,
      }));
      // Rebuild id map for edges: map "new-*" temp ids by keeping n.id reference
      // saveFlowGraph handles idMap only for updated blocks; new blocks won't get ids matched by tempId.
      // Workaround: send edges with the actual node ids we assigned; on server we accept only real UUIDs.
      // We do a two-phase: first save without new edges, then reload and rebuild edges keyed by new ids.
      // Simpler: post edges using node.id (temp for new) — server filters those out. Then reload flow.
      // Ligações com blocos ainda sem UUID vão na segunda gravação (onSuccess); aqui o servidor as recusaria.
      const connections = edges
        .filter((e) => !e.source.startsWith("new-") && !e.target.startsWith("new-"))
        .map((e) => ({
          from_block_id: e.source,
          to_block_id: e.target,
          condition_value: (e.label as string) ?? null,
          option_label: ((e.data as any)?.option_label as string) || null,
        }));
      return saveFn({ data: { flow_id: flowId, blocks, connections } });
    },
    onSuccess: async () => {
      // Reload to hydrate real UUIDs; then save again if there were pending edges from new nodes
      const hasTemp = nodes.some((n) => n.id.startsWith("new-"));
      await qc.invalidateQueries({ queryKey: ["flow", flowId] });
      if (hasTemp && edges.length) {
        // second pass to persist edges between newly-created blocks
        const fresh = await getFlowFn({ data: { id: flowId } });
        const tempToReal = new Map<string, string>();
        // match by position (best effort) — pair temp nodes to fresh blocks not present before
        const freshIds = new Set(fresh.blocks.map((b: any) => b.id));
        const oldRealIds = new Set(nodes.filter((n) => !n.id.startsWith("new-")).map((n) => n.id));
        const newFreshBlocks = fresh.blocks.filter((b: any) => !oldRealIds.has(b.id));
        const tempNodes = nodes.filter((n) => n.id.startsWith("new-"));
        for (const t of tempNodes) {
          const match = newFreshBlocks.find(
            (b: any) => Math.abs(Number(b.position_x) - t.position.x) < 1 && Math.abs(Number(b.position_y) - t.position.y) < 1,
          );
          if (match) tempToReal.set(t.id, match.id);
        }
        const blocks2 = fresh.blocks.map((b: any) => ({
          id: b.id,
          type: b.type,
          config: b.config ?? {},
          position_x: Number(b.position_x),
          position_y: Number(b.position_y),
        }));
        const connections2 = edges
          .map((e) => ({
            from_block_id: tempToReal.get(e.source) ?? e.source,
            to_block_id: tempToReal.get(e.target) ?? e.target,
            condition_value: (e.label as string) ?? null,
            option_label: ((e.data as any)?.option_label as string) || null,
          }))
          .filter((c) => freshIds.has(c.from_block_id) && freshIds.has(c.to_block_id));
        await saveFn({ data: { flow_id: flowId, blocks: blocks2, connections: connections2 } });
        await qc.invalidateQueries({ queryKey: ["flow", flowId] });
      }
      setDirty(false);
      toast.success("Fluxo salvo");
    },
    onError: (e: any) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const activate = useMutation({
    mutationFn: () => updateFn({ data: { id: flowId, status: data?.flow.status === "active" ? "paused" : "active" } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["flow", flowId] }),
  });

  const selectedNode = nodes.find((n) => n.id === selected);
  const selectedConfig = (selectedNode?.data as any)?.config ?? {};
  const selectedType = (selectedNode?.data as any)?.type;

  if (error) return <ErrorState error={error} what="o fluxo" onRetry={() => refetch()} />;
  if (isLoading || !data) return <div className="text-muted-foreground">Carregando…</div>;

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)]">
      <div className="flex items-center justify-between mb-3 gap-2">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => nav({ to: "/chatbots", search: {} })}>
            <ArrowLeft className="h-4 w-4 mr-1" /> Voltar
          </Button>
          <div>
            <div className="font-semibold">{data.flow.name}</div>
            <div className="text-xs text-muted-foreground">
              Gatilho: {triggerTypeLabel(data.flow.trigger_type)}
              {data.flow.trigger_value ? ` — ${triggerValueText(data.flow.trigger_type, data.flow.trigger_value)}` : ""}
            </div>
          </div>
          <Badge variant={data.flow.status === "active" ? "default" : "secondary"}>{flowStatusLabel(data.flow.status)}</Badge>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => activate.mutate()}>
            {data.flow.status === "active" ? "Pausar" : "Ativar"}
          </Button>
          <Button size="sm" onClick={() => saveMut.mutate()} disabled={!dirty || saveMut.isPending}>
            <Save className="h-4 w-4 mr-1" /> Salvar {dirty && "*"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-[200px_1fr_280px] gap-3 flex-1 min-h-0">
        {/* Palette */}
        <Card>
          <CardContent className="p-3 space-y-2">
            <div className="text-xs font-medium text-muted-foreground mb-2">Blocos</div>
            {Object.entries(BLOCK_META)
              .filter(([t]) => t !== "start")
              .map(([type, m]) => {
                const Icon = m.icon;
                return (
                  <button
                    key={type}
                    onClick={() => addBlock(type)}
                    className="w-full flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm hover:bg-accent"
                  >
                    <span className={`inline-flex h-6 w-6 items-center justify-center rounded ${m.color} text-white`}>
                      <Icon className="h-3 w-3" />
                    </span>
                    {m.label}
                  </button>
                );
              })}
          </CardContent>
        </Card>

        {/* Canvas */}
        <div className="border rounded-md bg-muted/20 relative">
          <ReactFlowProvider>
            <ReactFlow
              nodes={nodes.map((n) => ({ ...n, data: { ...n.data, selected: n.id === selected } }))}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              nodeTypes={nodeTypes}
              onPaneClick={() => setSelected(null)}
              fitView
              fitViewOptions={{ padding: 0.25 }}
              colorMode={theme === "dark" ? "dark" : "light"}
            >
              <Background />
              <Controls />
              <MiniMap zoomable pannable nodeColor="var(--color-primary)" maskColor={theme === "dark" ? "rgb(21 24 26 / 0.7)" : "rgb(245 246 244 / 0.7)"} />
            </ReactFlow>
          </ReactFlowProvider>
        </div>

        {/* Inspector */}
        <Card>
          <CardContent className="p-3 space-y-3">
            {!selectedNode && (
              <div className="text-xs text-muted-foreground">
                Clique em um bloco para editar. Arraste da bolinha inferior de um bloco à superior de outro para conectar.
              </div>
            )}
            {selectedNode && (
              <>
                <div className="flex items-center justify-between">
                  <div className="font-medium text-sm">{BLOCK_META[selectedType]?.label ?? selectedType}</div>
                  {selectedType !== "start" && (
                    <Button size="sm" variant="ghost" onClick={deleteSelected}>
                      <Trash2 className="h-3 w-3 text-destructive" />
                    </Button>
                  )}
                </div>

                {(selectedType === "send_text" || selectedType === "question") && (
                  <div>
                    <Label>Mensagem</Label>
                    <Textarea
                      value={selectedConfig.text ?? ""}
                      onChange={(e) => updateBlockConfig(selectedNode.id, { text: e.target.value })}
                      rows={5}
                      placeholder="Use {{nome}} para o nome do contato"
                    />
                  </div>
                )}
                {selectedType === "question" && (
                  <div>
                    <Label>Salvar resposta em variável</Label>
                    <Input
                      value={selectedConfig.save_var ?? ""}
                      onChange={(e) => updateBlockConfig(selectedNode.id, { save_var: e.target.value })}
                      placeholder="ex: nome, email"
                    />
                  </div>
                )}
                {selectedType === "condition" && (
                  <div>
                    <Label>Palavras-chave (separe conexões com o valor)</Label>
                    <Textarea
                      value={(selectedConfig.keywords ?? []).join(", ")}
                      onChange={(e) =>
                        updateBlockConfig(selectedNode.id, {
                          keywords: e.target.value
                            .split(",")
                            .map((k) => k.trim())
                            .filter(Boolean),
                        })
                      }
                      rows={3}
                      placeholder="sim, não, talvez"
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Dica: clique em uma conexão que sai deste bloco e escreva a palavra no campo abaixo.
                    </p>
                  </div>
                )}
                {selectedType === "delay" && (
                  <div>
                    <Label>Segundos</Label>
                    <Input
                      type="number"
                      min={1}
                      max={3600}
                      value={selectedConfig.seconds ?? 5}
                      onChange={(e) => updateBlockConfig(selectedNode.id, { seconds: Number(e.target.value) })}
                    />
                  </div>
                )}
                {selectedType === "transfer" && (
                  <div>
                    <Label>Fila</Label>
                    <Select
                      value={selectedConfig.queue_id ?? ""}
                      onValueChange={(v) => {
                        const q = queues.find((x: any) => x.id === v);
                        updateBlockConfig(selectedNode.id, { queue_id: v, queue_name: q?.name });
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Selecione" />
                      </SelectTrigger>
                      <SelectContent>
                        {queues.map((q: any) => (
                          <SelectItem key={q.id} value={q.id}>
                            {q.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </>
            )}

            {selected && edges.some((e) => e.source === selected) && (
              <div className="pt-3 border-t">
                <Label className="text-xs">Conexões que saem</Label>
                <div className="space-y-2 mt-1">
                  {edges
                    .filter((e) => e.source === selected)
                    .map((e) => (
                      <div key={e.id} className="space-y-1">
                        <Input
                          aria-label="Condição da conexão"
                          placeholder="condição (opcional)"
                          value={(e.label as string) ?? ""}
                          onChange={(ev) => {
                            setEdges((eds) => eds.map((x) => (x.id === e.id ? { ...x, label: ev.target.value } : x)));
                            setDirty(true);
                          }}
                        />
                        {selectedType === "condition" && !!e.label && (
                          <Input
                            aria-label={`Nome da opção ${e.label}`}
                            placeholder="nome da opção, ex.: 2ª via do boleto"
                            maxLength={60}
                            value={((e.data as any)?.option_label as string) ?? ""}
                            onChange={(ev) => {
                              const option_label = ev.target.value;
                              setEdges((eds) => eds.map((x) => (x.id === e.id ? { ...x, data: { ...x.data, option_label } } : x)));
                              setDirty(true);
                            }}
                          />
                        )}
                      </div>
                    ))}
                </div>
                {selectedType === "condition" && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Preencha a condição e dê um nome à opção: o atendente verá "Escolheu: …" na resposta do cliente.
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
