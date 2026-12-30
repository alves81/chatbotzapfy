import { createFileRoute, Navigate } from "@tanstack/react-router";
import { friendlyError } from "@/lib/friendly-error";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Plus, KeyRound, Trash2, Pencil, ShieldCheck, ShieldOff, Smartphone } from "lucide-react";
import { AppShell, PageHeader } from "@/components/app-shell";
import { Card, CardContent } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Switch } from "@/components/ui/switch";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/components/auth-provider";
import {
  listUsers, inviteUser, updateUser, deleteUser, resetUserPassword, listCompaniesForSelect,
  listUserInstances, setUserInstances, disableUserMfa,
} from "@/lib/users.functions";
import { Checkbox } from "@/components/ui/checkbox";

export const Route = createFileRoute("/_authenticated/users")({ component: Page });

type UserRow = {
  id: string;
  name: string;
  email: string;
  role: "super_admin" | "admin" | "supervisor" | "operator";
  is_active: boolean;
  company_id: string | null;
  companies?: { name: string } | null;
  created_at: string;
  mfa: boolean;
};

const ROLES = [
  { value: "super_admin", label: "Super Admin" },
  { value: "admin", label: "Admin" },
  { value: "supervisor", label: "Supervisor" },
  { value: "operator", label: "Atendente" },
] as const;

/** Papéis que o gestor logado pode atribuir (validado também no servidor). */
function assignableRoles(isSuper: boolean) {
  return isSuper ? ROLES : ROLES.filter((r) => r.value === "operator" || r.value === "supervisor");
}

function Page() {
  const { hasAnyRole, hasRole, loading, profile } = useAuth();
  const qc = useQueryClient();
  const listFn = useServerFn(listUsers);
  const inviteFn = useServerFn(inviteUser);
  const updateFn = useServerFn(updateUser);
  const deleteFn = useServerFn(deleteUser);
  const resetFn = useServerFn(resetUserPassword);
  const companiesFn = useServerFn(listCompaniesForSelect);
  const listInstFn = useServerFn(listUserInstances);
  const setInstFn = useServerFn(setUserInstances);
  const disableMfaFn = useServerFn(disableUserMfa);

  const isSuper = hasRole("super_admin");

  const { data, isLoading } = useQuery({
    queryKey: ["users-admin"],
    queryFn: () => listFn() as Promise<{ users: UserRow[]; me: { id: string; role: string; company_id: string | null } }>,
    enabled: !loading && hasAnyRole(["super_admin", "admin"]),
  });

  const { data: companies = [] } = useQuery({
    queryKey: ["companies-select"],
    queryFn: () => companiesFn() as Promise<{ id: string; name: string }[]>,
    enabled: !loading && hasAnyRole(["super_admin", "admin"]),
  });


  const [search, setSearch] = useState("");
  const [openInvite, setOpenInvite] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [resetting, setResetting] = useState<UserRow | null>(null);
  const [deleting, setDeleting] = useState<UserRow | null>(null);
  const [unlocking, setUnlocking] = useState<UserRow | null>(null);
  const [linking, setLinking] = useState<UserRow | null>(null);

  const rows = useMemo(() => {
    const all = data?.users ?? [];
    const s = search.trim().toLowerCase();
    if (!s) return all;
    return all.filter((u) => u.name.toLowerCase().includes(s) || u.email.toLowerCase().includes(s));
  }, [data?.users, search]);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["users-admin"] });

  const invite = useMutation({
    mutationFn: (payload: { name: string; email: string; password: string; role: UserRow["role"]; company_id: string | null }) =>
      inviteFn({ data: payload }),
    onSuccess: () => { toast.success("Usuário criado"); setOpenInvite(false); invalidate(); },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const update = useMutation({
    mutationFn: (payload: Partial<UserRow> & { id: string }) =>
      updateFn({ data: payload as any }),
    onSuccess: () => { toast.success("Atualizado"); setEditing(null); invalidate(); },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => { toast.success("Usuário removido"); setDeleting(null); invalidate(); },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const reset = useMutation({
    mutationFn: (payload: { id: string; password: string }) => resetFn({ data: payload }),
    onSuccess: () => { toast.success("Senha redefinida"); setResetting(null); },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const disableMfa = useMutation({
    mutationFn: (id: string) => disableMfaFn({ data: { id } }),
    onSuccess: () => { toast.success("Duas etapas desligadas"); setUnlocking(null); invalidate(); },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  if (loading) return null;
  if (!hasAnyRole(["super_admin", "admin"])) return <Navigate to="/dashboard" replace />;

  return (
    <AppShell title="Usuários">
      <div className="space-y-6">
        <PageHeader
          title="Gestão de usuários"
          description={
            isSuper
              ? "Você é super administrador e gerencia todos os usuários da plataforma."
              : "Você gerencia apenas os atendentes e supervisores criados por você."
          }
          actions={<Button size="sm" onClick={() => setOpenInvite(true)}><Plus className="mr-2 h-4 w-4" /> Novo usuário</Button>}
        />

        <Card>
          <CardContent className="space-y-4 pt-6">
            <Input placeholder="Buscar por nome ou e-mail" value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-sm" />
            {isLoading ? (
              <div className="grid place-items-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
            ) : rows.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">Nenhum usuário encontrado.</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nome</TableHead>
                      <TableHead>E-mail</TableHead>
                      <TableHead>Papel</TableHead>
                      {isSuper && <TableHead>Empresa</TableHead>}
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((u) => (
                      <TableRow key={u.id}>
                        <TableCell className="font-medium flex items-center gap-2">
                          {u.role === "super_admin" && <ShieldCheck className="h-4 w-4 text-primary" />}
                          {u.name}
                          {u.id === profile?.id && <Badge variant="outline" className="ml-1 text-xs">você</Badge>}
                          {u.mfa && <Badge variant="secondary" className="text-xs" title="Login em duas etapas ativado">2 etapas</Badge>}
                        </TableCell>
                        <TableCell className="text-muted-foreground">{u.email}</TableCell>
                        <TableCell><Badge variant="secondary">{ROLES.find((r) => r.value === u.role)?.label ?? u.role}</Badge></TableCell>
                        {isSuper && <TableCell className="text-muted-foreground text-sm">{u.companies?.name ?? "—"}</TableCell>}
                        <TableCell>
                          <Switch
                            checked={u.is_active}
                            disabled={u.id === profile?.id || update.isPending}
                            onCheckedChange={(v) => update.mutate({ id: u.id, is_active: v })}
                          />
                        </TableCell>
                        <TableCell className="text-right space-x-1">
                          <Button size="icon" variant="ghost" onClick={() => setEditing(u)} title="Editar"><Pencil className="h-4 w-4" /></Button>
                          <Button size="icon" variant="ghost" onClick={() => setLinking(u)} title="Instâncias"><Smartphone className="h-4 w-4" /></Button>
                          <Button size="icon" variant="ghost" onClick={() => setResetting(u)} title="Redefinir senha"><KeyRound className="h-4 w-4" /></Button>
                          {u.mfa && u.id !== profile?.id && (
                            <Button size="icon" variant="ghost" onClick={() => setUnlocking(u)} title="Desligar duas etapas" aria-label={`Desligar duas etapas de ${u.name}`}><ShieldOff className="h-4 w-4" /></Button>
                          )}
                          <Button size="icon" variant="ghost" onClick={() => setDeleting(u)} disabled={u.id === profile?.id} title="Remover">
                            <Trash2 className="h-4 w-4" />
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
      </div>

      <InviteDialog
        open={openInvite}
        onOpenChange={setOpenInvite}
        isSuper={isSuper}
        companies={companies}
        myCompanyId={data?.me.company_id ?? profile?.company_id ?? null}

        loading={invite.isPending}
        onSubmit={(payload) => invite.mutate(payload)}
      />

      <EditDialog
        user={editing}
        onClose={() => setEditing(null)}
        isSuper={isSuper}
        companies={companies}
        myCompanyId={data?.me.company_id ?? null}
        loading={update.isPending}
        onSubmit={(patch) => update.mutate(patch as any)}
      />


      <ResetPasswordDialog
        user={resetting}
        onClose={() => setResetting(null)}
        loading={reset.isPending}
        onSubmit={(password) => resetting && reset.mutate({ id: resetting.id, password })}
      />

      <InstancesDialog
        user={linking}
        onClose={() => setLinking(null)}
        load={(id) => listInstFn({ data: { id } }) as Promise<{ instances: LinkInstance[] }>}
        save={(id, instanceIds) => setInstFn({ data: { id, instanceIds } })}
      />

      <AlertDialog open={!!unlocking} onOpenChange={(o) => !o && setUnlocking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desligar login em duas etapas</AlertDialogTitle>
            <AlertDialogDescription>
              {unlocking?.name} voltará a entrar só com a senha. Use quando a pessoa perdeu ou trocou o celular, e confirme antes que o pedido é mesmo dela.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => unlocking && disableMfa.mutate(unlocking.id)}>
              {disableMfa.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Desligar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover usuário</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.name} ({deleting?.email}) será removido permanentemente. Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleting && remove.mutate(deleting.id)} className={buttonVariants({ variant: "destructive" })}>
              {remove.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}

function InviteDialog({
  open, onOpenChange, isSuper, companies, myCompanyId, loading, onSubmit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  isSuper: boolean;
  companies: { id: string; name: string }[];
  myCompanyId: string | null;
  loading: boolean;
  onSubmit: (p: { name: string; email: string; password: string; role: UserRow["role"]; company_id: string | null }) => void;
}) {
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "operator" as UserRow["role"], company_id: "" });
  const reset = () => setForm({ name: "", email: "", password: "", role: "operator", company_id: "" });
  const myCompanyName = companies.find((c) => c.id === myCompanyId)?.name;

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Novo usuário</DialogTitle>
          <DialogDescription>O usuário poderá entrar imediatamente com o e-mail e senha definidos.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid gap-2">
            <Label>Nome</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="grid gap-2">
            <Label>E-mail</Label>
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="grid gap-2">
            <Label>Senha provisória</Label>
            <Input type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="mín. 6 caracteres" />
          </div>
          <div className="grid gap-2">
            <Label>Papel</Label>
            <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v as UserRow["role"] })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {assignableRoles(isSuper).map((r) => (
                  <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label>Empresa</Label>
            {isSuper ? (
              <>
                <Select value={form.company_id} onValueChange={(v) => setForm({ ...form, company_id: v })}>
                  <SelectTrigger><SelectValue placeholder="(minha empresa)" /></SelectTrigger>
                  <SelectContent>
                    {companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                {companies.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    Nenhuma empresa cadastrada. Crie uma em Configurações → Empresas.
                  </p>
                )}
              </>
            ) : (
              <>
                <Input value={myCompanyName ?? "Sua empresa"} disabled />
                <p className="text-xs text-muted-foreground">
                  Você só pode criar usuários dentro da sua própria empresa.
                </p>
              </>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button
            disabled={loading || form.name.length < 2 || !form.email.includes("@") || form.password.length < 6}
            onClick={() => onSubmit({ ...form, company_id: isSuper ? form.company_id || null : myCompanyId })}
          >
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Criar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({
  user, onClose, isSuper, companies, myCompanyId, loading, onSubmit,
}: {
  user: UserRow | null;
  onClose: () => void;
  isSuper: boolean;
  companies: { id: string; name: string }[];
  myCompanyId: string | null;
  loading: boolean;
  onSubmit: (p: { id: string; name?: string; role?: UserRow["role"]; company_id?: string }) => void;
}) {
  const [name, setName] = useState(user?.name ?? "");
  const [role, setRole] = useState<UserRow["role"]>(user?.role ?? "operator");
  const [companyId, setCompanyId] = useState<string>(user?.company_id ?? "");

  // sync when user changes
  useMemo(() => {
    if (user) { setName(user.name); setRole(user.role); setCompanyId(user.company_id ?? ""); }
  }, [user]);

  if (!user) return null;
  const myCompanyName = companies.find((c) => c.id === myCompanyId)?.name;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar {user.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid gap-2">
            <Label>Nome</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label>Papel</Label>
            <Select value={role} onValueChange={(v) => setRole(v as UserRow["role"])}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {assignableRoles(isSuper).map((r) => (
                  <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label>Empresa</Label>
            {isSuper ? (
              <Select value={companyId} onValueChange={setCompanyId}>
                <SelectTrigger><SelectValue placeholder="Selecione a empresa" /></SelectTrigger>
                <SelectContent>
                  {companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            ) : (
              <>
                <Input value={myCompanyName ?? "Sua empresa"} disabled />
                <p className="text-xs text-muted-foreground">
                  Somente o super administrador pode mover usuários entre empresas.
                </p>
              </>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button
            disabled={loading || name.length < 2}
            onClick={() =>
              onSubmit({ id: user.id, name, role, ...(isSuper && companyId ? { company_id: companyId } : {}) })
            }
          >
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


function ResetPasswordDialog({
  user, onClose, loading, onSubmit,
}: {
  user: UserRow | null;
  onClose: () => void;
  loading: boolean;
  onSubmit: (password: string) => void;
}) {
  const [pw, setPw] = useState("");
  if (!user) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Redefinir senha de {user.name}</DialogTitle>
          <DialogDescription>Defina uma nova senha. O usuário poderá entrar imediatamente com ela.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label>Nova senha</Label>
          <Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="mín. 6 caracteres" />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button disabled={loading || pw.length < 6} onClick={() => onSubmit(pw)}>
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Redefinir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type LinkInstance = { id: string; name: string; status: string; phone_number: string | null; linked: boolean };

function InstancesDialog({
  user, onClose, load, save,
}: {
  user: UserRow | null;
  onClose: () => void;
  load: (id: string) => Promise<{ instances: LinkInstance[] }>;
  save: (id: string, instanceIds: string[]) => Promise<unknown>;
}) {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string[] | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["user-instances", user?.id],
    queryFn: () => load(user!.id),
    enabled: !!user,
  });

  const list = data?.instances ?? [];
  const current = selected ?? list.filter((i) => i.linked).map((i) => i.id);

  const mutation = useMutation({
    mutationFn: () => save(user!.id, current),
    onSuccess: () => {
      toast.success("Instâncias atualizadas");
      qc.invalidateQueries({ queryKey: ["user-instances"] });
      setSelected(null);
      onClose();
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  if (!user) return null;
  const toggle = (id: string) =>
    setSelected(current.includes(id) ? current.filter((x) => x !== id) : [...current, id]);

  return (
    <Dialog open onOpenChange={(o) => { if (!o) { setSelected(null); onClose(); } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Instâncias de {user.name}</DialogTitle>
          <DialogDescription>Selecione quais instâncias este usuário pode utilizar.</DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <div className="grid place-items-center py-8"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
        ) : list.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma instância disponível.</p>
        ) : (
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {list.map((i) => (
              <label key={i.id} className="flex cursor-pointer items-center gap-3 rounded-md border p-3">
                <Checkbox checked={current.includes(i.id)} onCheckedChange={() => toggle(i.id)} />
                <span className="flex-1 text-sm font-medium">{i.name}</span>
                <Badge variant="secondary" className="text-xs">{i.status}</Badge>
              </label>
            ))}
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => { setSelected(null); onClose(); }}>Cancelar</Button>
          <Button disabled={mutation.isPending || isLoading} onClick={() => mutation.mutate()}>
            {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
