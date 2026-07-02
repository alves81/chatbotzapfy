import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Zap, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  listKeywordResponses,
  createKeywordResponse,
  updateKeywordResponse,
  deleteKeywordResponse,
  listInstancesLite,
  testAiConfigAccess,
} from "@/lib/automations.functions";

export const Route = createFileRoute("/_authenticated/automations")({ component: Page });

type Row = {
  id: string;
  keyword: string;
  match_type: string;
  response_text: string | null;
  response_media_url: string | null;
  instance_id: string | null;
  is_active: boolean;
  instances?: { id: string; name: string } | null;
};

const MATCH_LABELS: Record<string, string> = {
  contains: "Contém",
  exact: "Igual",
  starts_with: "Começa com",
  regex: "Regex",
};

function Page() {
  const qc = useQueryClient();
  const fetchList = useServerFn(listKeywordResponses);
  const fetchInsts = useServerFn(listInstancesLite);
  const testAccess = useServerFn(testAiConfigAccess);
  const createFn = useServerFn(createKeywordResponse);
  const updateFn = useServerFn(updateKeywordResponse);
  const deleteFn = useServerFn(deleteKeywordResponse);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["keyword-responses"],
    queryFn: () => fetchList() as Promise<Row[]>,
  });
  const { data: instances = [] } = useQuery({
    queryKey: ["instances-lite"],
    queryFn: () => fetchInsts() as Promise<{ id: string; name: string }[]>,
  });

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState({
    keyword: "",
    match_type: "contains" as "contains" | "exact" | "starts_with" | "regex",
    response_text: "",
    response_media_url: "",
    instance_id: "" as string,
    is_active: true,
  });

  function openNew() {
    setEditing(null);
    setForm({
      keyword: "",
      match_type: "contains",
      response_text: "",
      response_media_url: "",
      instance_id: "",
      is_active: true,
    });
    setOpen(true);
  }
  function openEdit(r: Row) {
    setEditing(r);
    setForm({
      keyword: r.keyword,
      match_type: (r.match_type as any) ?? "contains",
      response_text: r.response_text ?? "",
      response_media_url: r.response_media_url ?? "",
      instance_id: r.instance_id ?? "",
      is_active: r.is_active,
    });
    setOpen(true);
  }

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        keyword: form.keyword,
        match_type: form.match_type,
        response_text: form.response_text || null,
        response_media_url: form.response_media_url || null,
        instance_id: form.instance_id || null,
        is_active: form.is_active,
      };
      if (editing) return updateFn({ data: { id: editing.id, ...payload } });
      return createFn({ data: payload });
    },
    onSuccess: () => {
      toast.success(editing ? "Automação atualizada" : "Automação criada");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["keyword-responses"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Erro ao salvar"),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Removido");
      qc.invalidateQueries({ queryKey: ["keyword-responses"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Erro ao remover"),
  });

  const toggleActive = useMutation({
    mutationFn: (r: Row) => updateFn({ data: { id: r.id, is_active: !r.is_active } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["keyword-responses"] }),
  });

  const check = useMutation({
    mutationFn: () => testAccess(),
    onSuccess: (res: any) => {
      const rls = res?.rls?.ok ? "OK" : `ERRO (${res?.rls?.error})`;
      const svc = res?.service_role?.ok ? "OK" : `ERRO (${res?.service_role?.error})`;
      toast.success(`ai_config → RLS: ${rls} | service_role: ${svc}`);
      console.log("ai_config access test:", res);
    },
    onError: (e: any) => toast.error(`Falha: ${e?.message ?? e}`),
  });

  return (
    <AppShell title="Automações">
      <div className="mx-auto w-full max-w-6xl space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-md bg-primary/10 text-primary">
              <Zap className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold">Respostas por palavra-chave</h1>
              <p className="text-sm text-muted-foreground">
                Dispara uma resposta automática quando a mensagem recebida casa com a palavra-chave.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => check.mutate()} disabled={check.isPending}>
              <ShieldCheck className="mr-2 h-4 w-4" />
              {check.isPending ? "Testando..." : "Testar ai_config"}
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button onClick={openNew}>
                  <Plus className="mr-2 h-4 w-4" />
                  Nova automação
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-lg">
                <DialogHeader>
                  <DialogTitle>{editing ? "Editar automação" : "Nova automação"}</DialogTitle>
                </DialogHeader>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="keyword">Palavra-chave</Label>
                    <Input
                      id="keyword"
                      value={form.keyword}
                      onChange={(e) => setForm((f) => ({ ...f, keyword: e.target.value }))}
                      placeholder="ex.: preço, horário, oi"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label>Tipo de correspondência</Label>
                      <Select
                        value={form.match_type}
                        onValueChange={(v) => setForm((f) => ({ ...f, match_type: v as any }))}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="contains">Contém</SelectItem>
                          <SelectItem value="exact">Igual</SelectItem>
                          <SelectItem value="starts_with">Começa com</SelectItem>
                          <SelectItem value="regex">Regex</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Instância</Label>
                      <Select
                        value={form.instance_id || "all"}
                        onValueChange={(v) =>
                          setForm((f) => ({ ...f, instance_id: v === "all" ? "" : v }))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Todas" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todas as instâncias</SelectItem>
                          {instances.map((i) => (
                            <SelectItem key={i.id} value={i.id}>
                              {i.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="response_text">Resposta</Label>
                    <Textarea
                      id="response_text"
                      rows={5}
                      value={form.response_text}
                      onChange={(e) => setForm((f) => ({ ...f, response_text: e.target.value }))}
                      placeholder="Mensagem enviada automaticamente..."
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="media">URL de mídia (opcional)</Label>
                    <Input
                      id="media"
                      value={form.response_media_url}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, response_media_url: e.target.value }))
                      }
                      placeholder="https://..."
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-md border p-3">
                    <div>
                      <Label>Ativa</Label>
                      <p className="text-xs text-muted-foreground">
                        Só automações ativas são executadas.
                      </p>
                    </div>
                    <Switch
                      checked={form.is_active}
                      onCheckedChange={(v) => setForm((f) => ({ ...f, is_active: v }))}
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setOpen(false)}>
                    Cancelar
                  </Button>
                  <Button
                    onClick={() => save.mutate()}
                    disabled={!form.keyword.trim() || save.isPending}
                  >
                    {save.isPending ? "Salvando..." : "Salvar"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Automações configuradas</CardTitle>
            <CardDescription>
              Executam antes da IA. Ordem: chatbot ativo → palavra-chave → IA de fallback.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <p className="text-sm text-muted-foreground">Carregando...</p>
            ) : rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma automação criada ainda.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Palavra-chave</TableHead>
                    <TableHead>Match</TableHead>
                    <TableHead>Instância</TableHead>
                    <TableHead>Resposta</TableHead>
                    <TableHead>Ativa</TableHead>
                    <TableHead className="w-24"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">{r.keyword}</TableCell>
                      <TableCell>
                        <Badge variant="secondary">{MATCH_LABELS[r.match_type] ?? r.match_type}</Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {r.instances?.name ?? "Todas"}
                      </TableCell>
                      <TableCell className="max-w-[280px] truncate text-sm text-muted-foreground">
                        {r.response_text ?? (r.response_media_url ? "[mídia]" : "—")}
                      </TableCell>
                      <TableCell>
                        <Switch
                          checked={r.is_active}
                          onCheckedChange={() => toggleActive.mutate(r)}
                        />
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button size="icon" variant="ghost" onClick={() => openEdit(r)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => remove.mutate(r.id)}
                            disabled={remove.isPending}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
