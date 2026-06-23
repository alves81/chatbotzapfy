import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Sparkles, FileText } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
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
} from "@/lib/templates.functions";

export const Route = createFileRoute("/_authenticated/templates")({ component: Page });

type Tpl = {
  id: string;
  name: string;
  category: string | null;
  body: string;
  media_type: "text" | "image" | "document" | "audio";
  media_url: string | null;
};

function Page() {
  const qc = useQueryClient();
  const list = useServerFn(listTemplates);
  const create = useServerFn(createTemplate);
  const update = useServerFn(updateTemplate);
  const del = useServerFn(deleteTemplate);
  const seed = useServerFn(seedTemplateExamples);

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
    onError: (e: any) => toast.error(e?.message ?? "Erro ao salvar"),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => {
      toast.success("Modelo removido");
      qc.invalidateQueries({ queryKey: ["templates"] });
      setConfirmDel(null);
    },
    onError: (e: any) => toast.error(e?.message ?? "Erro ao remover"),
  });

  const seedMut = useMutation({
    mutationFn: () => seed(),
    onSuccess: (r: any) => {
      toast.success(`${r.inserted} modelos de exemplo criados`);
      qc.invalidateQueries({ queryKey: ["templates"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Erro"),
  });

  return (
    <AppShell
      title="Modelos"
      actions={
        <>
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
    >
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
                    {t.category && <Badge variant="secondary" className="mt-1">{t.category}</Badge>}
                  </div>
                  <div className="flex gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => {
                        setEditing(t);
                        setOpen(true);
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => setConfirmDel(t.id)}>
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

      <AlertDialog open={!!confirmDel} onOpenChange={(o) => !o && setConfirmDel(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover modelo?</AlertDialogTitle>
            <AlertDialogDescription>Esta ação não pode ser desfeita.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmDel && delMut.mutate(confirmDel)}>
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
