import { createFileRoute } from "@tanstack/react-router";
import { friendlyError } from "@/lib/friendly-error";
import { templateCategoryLabel } from "@/lib/labels";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Sparkles, FileText, RefreshCw, ShieldCheck } from "lucide-react";
import { AppShell, PageHeader } from "@/components/app-shell";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  listTemplates,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  seedTemplateExamples,
  syncMetaTemplates,
  updateMetaTemplateSettings,
} from "@/lib/templates.functions";
import { listInstances } from "@/lib/instances.functions";
import { countBodyVariables, headerMediaFormat, type TemplateVariable } from "@/lib/whatsapp/meta-templates";

export const Route = createFileRoute("/_authenticated/templates")({ component: Page });

type Tpl = {
  id: string;
  name: string;
  category: string | null;
  body: string;
  media_type: "text" | "image" | "document" | "audio";
  media_url: string | null;
};

type MetaTpl = Tpl & {
  source: "meta";
  meta_name: string;
  meta_language: string;
  meta_status: string | null;
  meta_components: unknown;
  meta_variables: TemplateVariable[] | null;
};

const STATUS_LABEL: Record<string, { label: string; cls: string; help: string }> = {
  APPROVED: { label: "Aprovado", cls: "bg-success/15 text-success border-success/30", help: "Liberado pela Meta. Pode ser usado em campanhas e fora da janela de 24h." },
  PENDING: { label: "Em análise", cls: "bg-warning/15 text-warning border-warning/30", help: "A Meta está revisando. Costuma levar de alguns minutos a 24h. Clique em Sincronizar para atualizar." },
  REJECTED: { label: "Rejeitado", cls: "bg-destructive/15 text-destructive border-destructive/30", help: "A Meta recusou o texto. Ajuste o conteúdo (sem promessas enganosas ou dados sensíveis) e envie de novo." },
  PAUSED: { label: "Pausado", cls: "bg-warning/15 text-warning border-warning/30", help: "Pausado pela Meta por baixa qualidade (muitos bloqueios ou denúncias). Volta sozinho ou após ajuste." },
  DISABLED: { label: "Desativado", cls: "bg-muted text-muted-foreground", help: "Desativado pela Meta. Crie um novo modelo." },
  DELETED: { label: "Removido na Meta", cls: "bg-muted text-muted-foreground", help: "Excluído na conta da Meta. Não pode mais ser enviado." },
};

function MetaTemplateDialog({ tpl, onClose }: { tpl: MetaTpl | null; onClose: () => void }) {
  const qc = useQueryClient();
  const save = useServerFn(updateMetaTemplateSettings);
  const count = tpl ? countBodyVariables(tpl.meta_components) : 0;
  const media = tpl ? headerMediaFormat(tpl.meta_components) : null;
  const [vars, setVars] = useState<TemplateVariable[]>([]);
  const [mediaUrl, setMediaUrl] = useState("");
  const [loadedId, setLoadedId] = useState<string | null>(null);
  if (tpl && loadedId !== tpl.id) {
    setLoadedId(tpl.id);
    const cur = Array.isArray(tpl.meta_variables) ? tpl.meta_variables : [];
    setVars(Array.from({ length: count }, (_, i) => cur[i] ?? { source: "nome" }));
    setMediaUrl(tpl.media_url ?? "");
  }
  const mut = useMutation({
    mutationFn: () => save({ data: { id: tpl!.id, meta_variables: vars, media_url: mediaUrl.trim() } }),
    onSuccess: () => {
      toast.success("Template atualizado");
      qc.invalidateQueries({ queryKey: ["templates"] });
      onClose();
    },
    onError: (e: any) => toast.error(friendlyError(e, "Erro ao salvar")),
  });
  return (
    <Dialog open={!!tpl} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tpl?.meta_name} ({tpl?.meta_language})</DialogTitle>
        </DialogHeader>
        {tpl && (
          <div className="space-y-3">
            <p className="whitespace-pre-wrap rounded border bg-muted/40 p-3 text-xs">{tpl.body}</p>
            {count === 0 && <p className="text-xs text-muted-foreground">Este template não tem variáveis.</p>}
            {vars.map((v, i) => (
              <div key={i} className="grid grid-cols-[3rem_1fr_1fr] items-center gap-2">
                <code className="text-xs">{`{{${i + 1}}}`}</code>
                <Select
                  value={v.source}
                  onValueChange={(src) => setVars(vars.map((x, j) => (j === i ? { source: src as TemplateVariable["source"], value: x.value } : x)))}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="nome">Nome do contato</SelectItem>
                    <SelectItem value="telefone">Telefone do contato</SelectItem>
                    <SelectItem value="fixo">Texto fixo</SelectItem>
                  </SelectContent>
                </Select>
                {v.source === "fixo" ? (
                  <Input value={v.value ?? ""} onChange={(e) => setVars(vars.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
                ) : <span />}
              </div>
            ))}
            {media && (
              <div>
                <Label>URL da mídia do cabeçalho ({media === "image" ? "imagem" : media === "video" ? "vídeo" : "documento"})</Label>
                <Input value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} placeholder="https://..." />
              </div>
            )}
            <p className="text-[11px] text-muted-foreground">O texto do template é editado e aprovado na Meta; aqui você define o que preenche cada variável.</p>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => mut.mutate()} disabled={mut.isPending}>Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Page() {
  const qc = useQueryClient();
  const list = useServerFn(listTemplates);
  const create = useServerFn(createTemplate);
  const update = useServerFn(updateTemplate);
  const del = useServerFn(deleteTemplate);
  const seed = useServerFn(seedTemplateExamples);
  const syncFn = useServerFn(syncMetaTemplates);
  const listInst = useServerFn(listInstances);
  const { data: metaInstances = [] } = useQuery({
    queryKey: ["instances", "meta"],
    queryFn: async () => ((await listInst()) as any[]).filter((i) => i.provider === "meta" && i.meta_waba_id),
  });
  const [metaEditing, setMetaEditing] = useState<MetaTpl | null>(null);
  const syncMut = useMutation({
    mutationFn: async () => {
      // Uma sincronização por conta (WABA) basta.
      const seen = new Set<string>();
      const totals = { inserted: 0, updated: 0, removed: 0 };
      for (const i of metaInstances) {
        if (seen.has(i.meta_waba_id)) continue;
        seen.add(i.meta_waba_id);
        const r = await syncFn({ data: { instance_id: i.id } });
        totals.inserted += r.inserted;
        totals.updated += r.updated;
        totals.removed += r.removed;
      }
      return totals;
    },
    onSuccess: (r) => {
      toast.success(`Templates da Meta: ${r.inserted} novos, ${r.updated} atualizados${r.removed ? `, ${r.removed} removidos` : ""}`);
      qc.invalidateQueries({ queryKey: ["templates"] });
    },
    onError: (e: any) => toast.error(friendlyError(e, "Erro ao sincronizar")),
  });

  const { data: templates = [], isLoading } = useQuery({
    queryKey: ["templates"],
    queryFn: () => list(),
  });

  const [editing, setEditing] = useState<Tpl | null>(null);
  const [open, setOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  const reset = () => {
    setEditing(null);
    setOpen(false);
  };

  const saveMut = useMutation({
    mutationFn: async (form: Tpl) => {
      if (form.id) {
        return update({ data: form as any });
      } else {
        return create({ data: form as any });
      }
    },
    onSuccess: () => {
      toast.success("Modelo salvo");
      qc.invalidateQueries({ queryKey: ["templates"] });
      reset();
    },
    onError: (e: any) => toast.error(friendlyError(e, "Erro ao salvar")),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => {
      toast.success("Modelo removido");
      qc.invalidateQueries({ queryKey: ["templates"] });
      setConfirmDel(null);
    },
    onError: (e: any) => toast.error(friendlyError(e, "Erro ao remover")),
  });

  const seedMut = useMutation({
    mutationFn: () => seed(),
    onSuccess: (r: any) => {
      toast.success(`${r.inserted} modelos de exemplo criados`);
      qc.invalidateQueries({ queryKey: ["templates"] });
    },
    onError: (e: any) => toast.error(friendlyError(e, "Erro")),
  });

  return (
    <AppShell title="Modelos">
      <div className="space-y-6">
        <PageHeader
          title="Modelos de mensagem"
          description="Textos prontos para campanhas, agendamentos e conversas fora da janela de 24h."
          actions={
            <>
              {metaInstances.length > 0 && (
                <Button variant="outline" size="sm" onClick={() => syncMut.mutate()} disabled={syncMut.isPending}>
                  <RefreshCw className={`h-4 w-4 ${syncMut.isPending ? "animate-spin" : ""}`} /> Sincronizar da Meta
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={() => seedMut.mutate()} disabled={seedMut.isPending}>
                <Sparkles className="h-4 w-4" /> Modelos de exemplo
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setEditing({ id: "", name: "", category: "", body: "", media_type: "text", media_url: "" } as any);
                  setOpen(true);
                }}
              >
                <Plus className="h-4 w-4" /> Novo modelo
              </Button>
            </>
          }
        />
        <div className="grid gap-4">
          {isLoading && <p className="text-sm text-muted-foreground">Carregando...</p>}
          {!isLoading && templates.length === 0 && (
            <Card>
              <CardContent className="p-10 text-center">
                <FileText className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  Nenhum modelo ainda. Crie um novo ou clique em <b>Modelos de exemplo</b>.
                </p>
              </CardContent>
            </Card>
          )}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {templates.map((t: any) => (
              <Card key={t.id}>
                <CardContent className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-medium leading-tight">{t.name}</h3>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {t.source === "meta" && (
                          <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary">
                            <ShieldCheck className="mr-1 h-3 w-3" /> Meta
                          </Badge>
                        )}
                        {t.source === "meta" && (
                          <Badge variant="outline" className={STATUS_LABEL[t.meta_status]?.cls ?? ""} title={STATUS_LABEL[t.meta_status]?.help}>
                            {STATUS_LABEL[t.meta_status]?.label ?? t.meta_status ?? "?"}
                          </Badge>
                        )}
                        {t.category && <Badge variant="secondary">{templateCategoryLabel(t.category)}</Badge>}
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Editar modelo ${t.name}`}
                        title="Editar"
                        onClick={() => {
                          if (t.source === "meta") return setMetaEditing(t);
                          setEditing(t);
                          setOpen(true);
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button size="icon" variant="ghost" onClick={() => setConfirmDel(t.id)} aria-label={`Excluir modelo ${t.name}`} title="Excluir">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <p className="line-clamp-4 whitespace-pre-wrap text-xs text-muted-foreground">{t.body}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>

        <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : reset())}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editing?.id ? "Editar modelo" : "Novo modelo"}</DialogTitle>
            </DialogHeader>
            {editing && (
              <div className="space-y-3">
                <div>
                  <Label>Nome</Label>
                  <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>Categoria</Label>
                    <Input
                      value={editing.category ?? ""}
                      onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>Tipo</Label>
                    <Select
                      value={editing.media_type}
                      onValueChange={(v) => setEditing({ ...editing, media_type: v as any })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="text">Texto</SelectItem>
                        <SelectItem value="image">Imagem</SelectItem>
                        <SelectItem value="document">Documento</SelectItem>
                        <SelectItem value="audio">Áudio</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                {editing.media_type !== "text" && (
                  <div>
                    <Label>URL da mídia</Label>
                    <Input
                      value={editing.media_url ?? ""}
                      onChange={(e) => setEditing({ ...editing, media_url: e.target.value })}
                      placeholder="https://..."
                    />
                  </div>
                )}
                <div>
                  <Label>Mensagem</Label>
                  <Textarea
                    rows={6}
                    value={editing.body}
                    onChange={(e) => setEditing({ ...editing, body: e.target.value })}
                    placeholder="Use {{nome}} para inserir o nome do contato"
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    Variáveis disponíveis: <code>{"{{nome}}"}</code>
                  </p>
                </div>
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={reset}>Cancelar</Button>
              <Button onClick={() => editing && saveMut.mutate(editing)} disabled={saveMut.isPending}>
                Salvar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <MetaTemplateDialog tpl={metaEditing} onClose={() => setMetaEditing(null)} />

        <AlertDialog open={!!confirmDel} onOpenChange={(o) => !o && setConfirmDel(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remover modelo?</AlertDialogTitle>
              <AlertDialogDescription>Esta ação não pode ser desfeita.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={() => confirmDel && delMut.mutate(confirmDel)}>
                Remover
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </AppShell>
  );
}
