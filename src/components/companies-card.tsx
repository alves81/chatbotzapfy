import { useEffect, useMemo, useState } from "react";
import { friendlyError } from "@/lib/friendly-error";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Loader2, Plus, Pencil, Building2, Check, ArrowLeft, ArrowRight, AlertCircle, History,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { listCompanies, createCompany, updateCompany, listCompanyAudit } from "@/lib/company.functions";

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
type Change = { field: string; label: string; from: string | null; to: string | null };

const EMPTY: Form = { name: "", cnpj: "", address: "", plan: "free" };
const PLANS = ["free", "starter", "pro", "enterprise"];

const STEPS = [
  { title: "Identificação", hint: "Nome da empresa que aparecerá no sistema." },
  { title: "Documentos", hint: "CNPJ e endereço (opcionais, mas recomendados)." },
  { title: "Plano e revisão", hint: "Confira tudo antes de criar." },
];

/** Valida o passo atual e devolve mensagens de erro por campo. */
function validateStep(step: number, f: Form): Record<string, string> {
  const e: Record<string, string> = {};
  if (step === 0) {
    if (f.name.trim().length < 2) e.name = "Informe um nome com pelo menos 2 caracteres.";
    if (f.name.trim().length > 120) e.name = "O nome deve ter no máximo 120 caracteres.";
  }
  if (step === 1) {
    const digits = f.cnpj.replace(/\D/g, "");
    if (f.cnpj.trim() && digits.length !== 14) e.cnpj = "O CNPJ deve conter 14 dígitos.";
    if (f.address.length > 255) e.address = "O endereço deve ter no máximo 255 caracteres.";
  }
  return e;
}

function fmt(v: string | null) {
  return v === null || v === "" ? "—" : v;
}

export function CompaniesCard() {
  const qc = useQueryClient();
  const listFn = useServerFn(listCompanies);
  const createFn = useServerFn(createCompany);
  const updateFn = useServerFn(updateCompany);
  const auditFn = useServerFn(listCompanyAudit);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["companies-admin"],
    queryFn: () => listFn() as Promise<{ companies: Company[]; role: string; myCompanyId: string | null }>,
  });

  const { data: audit = [], isLoading: auditLoading } = useQuery({
    queryKey: ["companies-audit"],
    queryFn: () =>
      auditFn() as Promise<
        { id: string; action: string; company_id: string; company_name: string | null; changes: Change[]; actor: string; created_at: string }[]
      >,
  });

  const isSuper = data?.role === "super_admin";
  const [editing, setEditing] = useState<Company | null>(null);
  const [creating, setCreating] = useState(false);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["companies-admin"] });
    void qc.invalidateQueries({ queryKey: ["companies-audit"] });
    void qc.invalidateQueries({ queryKey: ["companies-select"] });
    void qc.invalidateQueries({ queryKey: ["my-company"] });
  };

  const create = useMutation({
    mutationFn: (f: Form) =>
      createFn({ data: { name: f.name.trim(), cnpj: f.cnpj.trim() || null, address: f.address.trim() || null, plan: f.plan || undefined } }),
    onSuccess: () => { toast.success("Empresa criada com sucesso"); setCreating(false); invalidate(); },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const update = useMutation({
    mutationFn: (f: Form & { id: string }) =>
      updateFn({ data: { id: f.id, name: f.name.trim(), cnpj: f.cnpj.trim() || null, address: f.address.trim() || null, plan: f.plan || undefined } }),
    onSuccess: () => { toast.success("Empresa atualizada"); setEditing(null); invalidate(); },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const companies = data?.companies ?? [];

  return (
    <div className="space-y-5">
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
          ) : isError ? (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 py-8 text-center">
              <AlertCircle className="h-6 w-6 text-destructive" />
              <p className="text-sm text-destructive">{(error as Error)?.message ?? "Não foi possível carregar as empresas."}</p>
              <Button size="sm" variant="outline" onClick={() => void refetch()}>Tentar novamente</Button>
            </div>
          ) : companies.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-10 text-center">
              <Building2 className="h-7 w-7 text-muted-foreground" />
              <div>
                <p className="text-sm font-medium">Nenhuma empresa cadastrada</p>
                <p className="text-sm text-muted-foreground">
                  {isSuper
                    ? "Crie a primeira empresa em 3 passos e depois vincule usuários a ela."
                    : "Seu usuário ainda não está vinculado a uma empresa. Peça ao super administrador."}
                </p>
              </div>
              {isSuper && (
                <Button size="sm" onClick={() => setCreating(true)}>
                  <Plus className="mr-2 h-4 w-4" /> Criar primeira empresa
                </Button>
              )}
            </div>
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
                  {companies.map((c) => (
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
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4 text-muted-foreground" /> Histórico de alterações
          </CardTitle>
          <CardDescription>Quem criou ou editou empresas e quais campos mudaram.</CardDescription>
        </CardHeader>
        <CardContent>
          {auditLoading ? (
            <div className="grid place-items-center py-6"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
          ) : audit.length === 0 ? (
            <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
              Nenhuma alteração registrada ainda. Criações e edições de empresas aparecerão aqui.
            </p>
          ) : (
            <ul className="space-y-3">
              {audit.map((a) => (
                <li key={a.id} className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Badge variant={a.action === "company_created" ? "default" : "secondary"}>
                      {a.action === "company_created" ? "Criada" : "Editada"}
                    </Badge>
                    <span className="font-medium">{a.company_name ?? "Empresa"}</span>
                    <span className="text-muted-foreground">por {a.actor}</span>
                    <span className="ml-auto text-xs text-muted-foreground">
                      {new Date(a.created_at).toLocaleString("pt-BR")}
                    </span>
                  </div>
                  {a.changes.length > 0 && (
                    <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                      {a.changes.map((c) => (
                        <li key={c.field}>
                          <span className="font-medium text-foreground">{c.label}:</span>{" "}
                          <span className="line-through">{fmt(c.from)}</span> → <span className="text-foreground">{fmt(c.to)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <CreateCompanyWizard
        open={creating}
        loading={create.isPending}
        onClose={() => setCreating(false)}
        onSubmit={(f) => create.mutate(f)}
      />

      <EditCompanyDialog
        company={editing}
        showPlan={!!isSuper}
        loading={update.isPending}
        onClose={() => setEditing(null)}
        onSubmit={(f) => editing && update.mutate({ ...f, id: editing.id })}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Criação em passos                                                          */
/* -------------------------------------------------------------------------- */

function CreateCompanyWizard({
  open, loading, onClose, onSubmit,
}: {
  open: boolean;
  loading: boolean;
  onClose: () => void;
  onSubmit: (f: Form) => void;
}) {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) { setStep(0); setForm(EMPTY); setErrors({}); }
  }, [open]);

  if (!open) return null;

  const next = () => {
    const e = validateStep(step, form);
    setErrors(e);
    if (Object.keys(e).length) return;
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  const submit = () => {
    const e = { ...validateStep(0, form), ...validateStep(1, form) };
    setErrors(e);
    if (Object.keys(e).length) {
      setStep(e.name ? 0 : 1);
      toast.error("Corrija os campos destacados antes de criar a empresa.");
      return;
    }
    onSubmit(form);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nova empresa — passo {step + 1} de {STEPS.length}</DialogTitle>
          <DialogDescription>{STEPS[step].hint}</DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2">
          {STEPS.map((s, i) => (
            <div key={s.title} className="flex flex-1 items-center gap-2">
              <div
                className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-medium ${
                  i < step ? "bg-primary text-primary-foreground" : i === step ? "border-2 border-primary text-primary" : "border text-muted-foreground"
                }`}
              >
                {i < step ? <Check className="h-3 w-3" /> : i + 1}
              </div>
              <span className={`hidden text-xs sm:block ${i === step ? "font-medium" : "text-muted-foreground"}`}>{s.title}</span>
              {i < STEPS.length - 1 && <div className="h-px flex-1 bg-border" />}
            </div>
          ))}
        </div>

        <Separator />

        <div className="space-y-3">
          {step === 0 && (
            <div className="grid gap-2">
              <Label>Nome da empresa *</Label>
              <Input
                value={form.name}
                maxLength={120}
                placeholder="Ex.: Conecta Fibra Ltda"
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
              {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
              <p className="text-xs text-muted-foreground">Este nome aparece na lista de usuários e nos relatórios.</p>
            </div>
          )}

          {step === 1 && (
            <>
              <div className="grid gap-2">
                <Label>CNPJ</Label>
                <Input
                  value={form.cnpj}
                  maxLength={20}
                  placeholder="00.000.000/0000-00"
                  onChange={(e) => setForm({ ...form, cnpj: e.target.value })}
                />
                {errors.cnpj && <p className="text-xs text-destructive">{errors.cnpj}</p>}
              </div>
              <div className="grid gap-2">
                <Label>Endereço</Label>
                <Textarea rows={2} maxLength={255} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
                {errors.address && <p className="text-xs text-destructive">{errors.address}</p>}
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="grid gap-2">
                <Label>Plano</Label>
                <Select value={form.plan} onValueChange={(v) => setForm({ ...form, plan: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PLANS.map((p) => <SelectItem key={p} value={p} className="capitalize">{p}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="rounded-lg border bg-muted/40 p-3 text-sm">
                <p className="mb-2 font-medium">Revisão</p>
                <dl className="space-y-1 text-muted-foreground">
                  <div className="flex justify-between gap-4"><dt>Nome</dt><dd className="text-foreground">{fmt(form.name)}</dd></div>
                  <div className="flex justify-between gap-4"><dt>CNPJ</dt><dd className="text-foreground">{fmt(form.cnpj)}</dd></div>
                  <div className="flex justify-between gap-4"><dt>Endereço</dt><dd className="text-foreground">{fmt(form.address)}</dd></div>
                  <div className="flex justify-between gap-4"><dt>Plano</dt><dd className="capitalize text-foreground">{fmt(form.plan)}</dd></div>
                </dl>
              </div>
              <p className="text-xs text-muted-foreground">
                Após criar, vincule usuários a esta empresa na tela de Usuários.
              </p>
            </>
          )}
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="ghost" onClick={step === 0 ? onClose : () => setStep((s) => s - 1)}>
            {step === 0 ? "Cancelar" : <><ArrowLeft className="mr-2 h-4 w-4" /> Voltar</>}
          </Button>
          {step < STEPS.length - 1 ? (
            <Button onClick={next}>Continuar <ArrowRight className="ml-2 h-4 w-4" /></Button>
          ) : (
            <Button disabled={loading} onClick={submit}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Criar empresa
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/*  Edição com prévia/confirmação                                              */
/* -------------------------------------------------------------------------- */

function EditCompanyDialog({
  company, showPlan, loading, onClose, onSubmit,
}: {
  company: Company | null;
  showPlan: boolean;
  loading: boolean;
  onClose: () => void;
  onSubmit: (f: Form) => void;
}) {
  const initial: Form = useMemo(
    () => ({
      name: company?.name ?? "",
      cnpj: company?.cnpj ?? "",
      address: company?.address ?? "",
      plan: company?.plan ?? "free",
    }),
    [company],
  );

  const [form, setForm] = useState<Form>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);

  useEffect(() => { setForm(initial); setErrors({}); setConfirming(false); }, [initial]);

  const changes: Change[] = useMemo(() => {
    if (!company) return [];
    const labels: [keyof Form, string, string | null][] = [
      ["name", "Nome", company.name],
      ["cnpj", "CNPJ", company.cnpj],
      ["address", "Endereço", company.address],
      ...(showPlan ? ([["plan", "Plano", company.plan]] as [keyof Form, string, string | null][]) : []),
    ];
    return labels
      .map(([field, label, from]) => ({ field, label, from: from ?? null, to: (form[field] || "").trim() || null }))
      .filter((c) => (c.from ?? null) !== (c.to ?? null)) as Change[];
  }, [company, form, showPlan]);

  if (!company) return null;

  const review = () => {
    const e = { ...validateStep(0, form), ...validateStep(1, form) };
    setErrors(e);
    if (Object.keys(e).length) return;
    if (changes.length === 0) { toast.info("Nenhuma alteração para salvar."); return; }
    setConfirming(true);
  };

  const planChange = changes.find((c) => c.field === "plan");

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        {!confirming ? (
          <>
            <DialogHeader>
              <DialogTitle>Editar {company.name}</DialogTitle>
              <DialogDescription>Revise e confirme as alterações antes de salvar.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="grid gap-2">
                <Label>Nome da empresa *</Label>
                <Input value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
              </div>
              <div className="grid gap-2">
                <Label>CNPJ</Label>
                <Input value={form.cnpj} maxLength={20} placeholder="00.000.000/0000-00" onChange={(e) => setForm({ ...form, cnpj: e.target.value })} />
                {errors.cnpj && <p className="text-xs text-destructive">{errors.cnpj}</p>}
              </div>
              <div className="grid gap-2">
                <Label>Endereço</Label>
                <Textarea rows={2} maxLength={255} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
                {errors.address && <p className="text-xs text-destructive">{errors.address}</p>}
              </div>
              {showPlan && (
                <div className="grid gap-2">
                  <Label>Plano</Label>
                  <Select value={form.plan} onValueChange={(v) => setForm({ ...form, plan: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {PLANS.map((p) => <SelectItem key={p} value={p} className="capitalize">{p}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">Alterações de plano exigem confirmação.</p>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={onClose}>Cancelar</Button>
              <Button disabled={loading || changes.length === 0} onClick={review}>Revisar alterações</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Confirmar alterações</DialogTitle>
              <DialogDescription>Estas mudanças serão aplicadas em {company.name} e registradas no histórico.</DialogDescription>
            </DialogHeader>
            {planChange && (
              <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
                <AlertCircle className="mt-0.5 h-4 w-4 text-[#b45309] dark:text-warning" />
                <p>
                  O plano será alterado de <strong className="capitalize">{fmt(planChange.from)}</strong> para{" "}
                  <strong className="capitalize">{fmt(planChange.to)}</strong>. Isso afeta os limites da empresa.
                </p>
              </div>
            )}
            <ul className="space-y-2 rounded-lg border p-3 text-sm">
              {changes.map((c) => (
                <li key={c.field} className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{c.label}:</span>
                  <span className="text-muted-foreground line-through">{fmt(c.from)}</span>
                  <ArrowRight className="h-3 w-3 text-muted-foreground" />
                  <span>{fmt(c.to)}</span>
                </li>
              ))}
            </ul>
            <DialogFooter className="gap-2 sm:justify-between">
              <Button variant="ghost" onClick={() => setConfirming(false)}>
                <ArrowLeft className="mr-2 h-4 w-4" /> Voltar e editar
              </Button>
              <Button disabled={loading} onClick={() => onSubmit(form)}>
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Confirmar e salvar
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
