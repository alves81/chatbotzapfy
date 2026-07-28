import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Plus, Pencil, Building2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { listCompanies, createCompany, updateCompany } from "@/lib/company.functions";

type Company = {
  id: string;
  name: string;
  cnpj: string | null;
  address: string | null;
  logo_url: string | null;
  plan: string;
  created_at: string;
};

type Form = { name: string; cnpj: string; address: string; plan: string };

const EMPTY: Form = { name: "", cnpj: "", address: "", plan: "free" };

export function CompaniesCard() {
  const qc = useQueryClient();
  const listFn = useServerFn(listCompanies);
  const createFn = useServerFn(createCompany);
  const updateFn = useServerFn(updateCompany);

  const { data, isLoading } = useQuery({
    queryKey: ["companies-admin"],
    queryFn: () => listFn() as Promise<{ companies: Company[]; role: string; myCompanyId: string | null }>,
  });

  const isSuper = data?.role === "super_admin";
  const [editing, setEditing] = useState<Company | null>(null);
  const [creating, setCreating] = useState(false);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["companies-admin"] });
    void qc.invalidateQueries({ queryKey: ["companies-select"] });
    void qc.invalidateQueries({ queryKey: ["my-company"] });
  };

  const create = useMutation({
    mutationFn: (f: Form) =>
      createFn({ data: { name: f.name, cnpj: f.cnpj || null, address: f.address || null, plan: f.plan || undefined } }),
    onSuccess: () => { toast.success("Empresa criada"); setCreating(false); invalidate(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const update = useMutation({
    mutationFn: (f: Form & { id: string }) =>
      updateFn({ data: { id: f.id, name: f.name, cnpj: f.cnpj || null, address: f.address || null, plan: f.plan || undefined } }),
    onSuccess: () => { toast.success("Empresa atualizada"); setEditing(null); invalidate(); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <div>
            <CardTitle>Empresas</CardTitle>
            <CardDescription>
              {isSuper
                ? "Crie e edite qualquer empresa da plataforma. Depois vincule usuários a ela na tela de Usuários."
                : "Você pode editar apenas a sua empresa."}
            </CardDescription>
          </div>
          {isSuper && (
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus className="mr-2 h-4 w-4" /> Nova empresa
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="grid place-items-center py-8"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
        ) : (data?.companies ?? []).length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma empresa encontrada.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>CNPJ</TableHead>
                  <TableHead>Plano</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(data?.companies ?? []).map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">
                      <span className="flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-muted-foreground" />
                        {c.name}
                        {c.id === data?.myCompanyId && <Badge variant="outline" className="text-xs">sua</Badge>}
                      </span>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{c.cnpj ?? "—"}</TableCell>
                    <TableCell><Badge variant="secondary" className="capitalize">{c.plan}</Badge></TableCell>
                    <TableCell className="text-right">
                      <Button size="icon" variant="ghost" title="Editar" onClick={() => setEditing(c)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>

      <CompanyDialog
        open={creating}
        title="Nova empresa"
        description="Crie uma empresa e depois vincule usuários a ela na tela de Usuários."
        initial={EMPTY}
        showPlan={!!isSuper}
        loading={create.isPending}
        onClose={() => setCreating(false)}
        onSubmit={(f) => create.mutate(f)}
      />

      <CompanyDialog
        open={!!editing}
        title={`Editar ${editing?.name ?? ""}`}
        description="Atualize os dados cadastrais da empresa."
        initial={{
          name: editing?.name ?? "",
          cnpj: editing?.cnpj ?? "",
          address: editing?.address ?? "",
          plan: editing?.plan ?? "free",
        }}
        showPlan={!!isSuper}
        loading={update.isPending}
        onClose={() => setEditing(null)}
        onSubmit={(f) => editing && update.mutate({ ...f, id: editing.id })}
      />
    </Card>
  );
}

function CompanyDialog({
  open, title, description, initial, showPlan, loading, onClose, onSubmit,
}: {
  open: boolean;
  title: string;
  description: string;
  initial: Form;
  showPlan: boolean;
  loading: boolean;
  onClose: () => void;
  onSubmit: (f: Form) => void;
}) {
  const [form, setForm] = useState<Form>(initial);

  useEffect(() => {
    if (open) setForm(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial.name, initial.cnpj, initial.address, initial.plan]);

  if (!open) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid gap-2">
            <Label>Nome da empresa</Label>
            <Input value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="grid gap-2">
            <Label>CNPJ</Label>
            <Input value={form.cnpj} maxLength={20} placeholder="00.000.000/0000-00" onChange={(e) => setForm({ ...form, cnpj: e.target.value })} />
          </div>
          <div className="grid gap-2">
            <Label>Endereço</Label>
            <Textarea rows={2} maxLength={255} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          {showPlan && (
            <div className="grid gap-2">
              <Label>Plano</Label>
              <Input value={form.plan} maxLength={30} onChange={(e) => setForm({ ...form, plan: e.target.value })} placeholder="free" />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button disabled={loading || form.name.trim().length < 2} onClick={() => onSubmit(form)}>
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
