import { createFileRoute } from "@tanstack/react-router";
import { ConfirmAction } from "@/components/confirm-action";
import { friendlyError } from "@/lib/friendly-error";
import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import {
  Plus,
  Search,
  Upload,
  Trash2,
  Pencil,
  Tag as TagIcon,
  Sliders,
  Users,
  Loader2,
  ChevronLeft,
  ChevronRight,
  X,
  Download,
} from "lucide-react";
import { AppShell, PageHeader } from "@/components/app-shell";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import {
  listContacts,
  getContact,
  createContact,
  updateContact,
  deleteContact,
  bulkTagContacts,
  bulkDeleteContacts,
  bulkImportContacts,
} from "@/lib/contacts.functions";
import { listTags, createTag, deleteTag } from "@/lib/tags.functions";
import {
  listCustomFields,
  createCustomField,
  deleteCustomField,
} from "@/lib/custom-fields.functions";
import { useAuth } from "@/components/auth-provider";
import {
  COUNTRIES,
  buildStoredPhone,
  detectCountry,
  findCountryByDial,
  isLegacyBrazilian,
  contactDisplayName,
  formatPhoneDisplay,
  stripDial,
} from "@/lib/phone";


export const Route = createFileRoute("/_authenticated/contacts")({ component: ContactsPage });

type Tag = { id: string; name: string; color: string };
type CustomField = {
  id: string;
  name: string;
  field_key: string;
  field_type: "text" | "number" | "date" | "select";
  options: string[] | null;
};

const CANONICAL_FIELDS = [
  { key: "name", label: "Nome", required: true },
  { key: "phone", label: "Telefone", required: true },
  { key: "email", label: "E-mail", required: false },
  { key: "cpf_cnpj", label: "CPF/CNPJ", required: false },
  { key: "company_name", label: "Empresa", required: false },
  { key: "city", label: "Cidade", required: false },
  { key: "state", label: "Estado", required: false },
  { key: "birth_date", label: "Nascimento (AAAA-MM-DD)", required: false },
  { key: "notes", label: "Observações", required: false },
] as const;

function ContactsPage() {
  const { hasAnyRole } = useAuth();
  const canManage = hasAnyRole(["super_admin", "admin", "supervisor", "operator"]);
  const canDelete = hasAnyRole(["super_admin", "admin", "supervisor"]);

  return (
    <AppShell title="Contatos">
      <Tabs defaultValue="list" className="space-y-4">
        <PageHeader
          title="Contatos"
          description="Cadastre, segmente e importe contatos da sua empresa."
          actions={
            <TabsList>
              <TabsTrigger value="list">
                <Users className="mr-1.5 h-3.5 w-3.5" />
                Lista
              </TabsTrigger>
              <TabsTrigger value="tags">
                <TagIcon className="mr-1.5 h-3.5 w-3.5" />
                Tags
              </TabsTrigger>
              <TabsTrigger value="fields">
                <Sliders className="mr-1.5 h-3.5 w-3.5" />
                Campos
              </TabsTrigger>
              <TabsTrigger value="import">
                <Upload className="mr-1.5 h-3.5 w-3.5" />
                Importar
              </TabsTrigger>
            </TabsList>
          }
        />

        <TabsContent value="list" className="space-y-4">
          <ContactsList canManage={canManage} canDelete={canDelete} />
        </TabsContent>
        <TabsContent value="tags" className="space-y-4">
          <TagsManager />
        </TabsContent>
        <TabsContent value="fields" className="space-y-4">
          <CustomFieldsManager />
        </TabsContent>
        <TabsContent value="import" className="space-y-4">
          <ImportWizard />
        </TabsContent>
      </Tabs>
    </AppShell>
  );
}

/* -------------------- LIST + CRUD -------------------- */

function ContactsList({ canManage, canDelete }: { canManage: boolean; canDelete: boolean }) {
  const qc = useQueryClient();
  const listFn = useServerFn(listContacts);
  const tagsFn = useServerFn(listTags);
  const delFn = useServerFn(deleteContact);
  const bulkTagFn = useServerFn(bulkTagContacts);
  const bulkDelFn = useServerFn(bulkDeleteContacts);

  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkTag, setBulkTag] = useState("");
  const [debounced, setDebounced] = useState("");
  const [tagId, setTagId] = useState<string>("");
  const [page, setPage] = useState(1);
  const pageSize = 25;

  useMemoDebounce(search, 300, setDebounced);

  const { data: tags = [] } = useQuery({ queryKey: ["tags"], queryFn: () => tagsFn() });
  const { data, isLoading } = useQuery({
    queryKey: ["contacts", debounced, tagId, page],
    queryFn: () =>
      listFn({
        data: {
          search: debounced || undefined,
          tag_id: tagId || undefined,
          page,
          page_size: pageSize,
        },
      }),
  });

  const [editorOpen, setEditorOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [delId, setDelId] = useState<string | null>(null);

  const remove = useMutation({
    mutationFn: (id: string) => delFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Contato removido");
      setDelId(null);
      void qc.invalidateQueries({ queryKey: ["contacts"] });
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const rows: any[] = data?.rows ?? [];
  const allOnPage = rows.length > 0 && rows.every((c) => selected.has(c.id));
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const c of rows) {
        if (allOnPage) next.delete(c.id);
        else next.add(c.id);
      }
      return next;
    });
  const n = selected.size;
  const plural = (k: number) => `${k} ${k === 1 ? "contato" : "contatos"}`;

  const tagMut = useMutation({
    mutationFn: (mode: "add" | "remove") =>
      bulkTagFn({ data: { ids: [...selected], tag_id: bulkTag, mode } }),
    onSuccess: (r, mode) => {
      toast.success(mode === "add" ? `Tag aplicada em ${plural(r.count)}` : `Tag retirada de ${plural(r.count)}`);
      void qc.invalidateQueries({ queryKey: ["contacts"] });
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível alterar as tags. Tente de novo.")),
  });
  const bulkDel = useMutation({
    mutationFn: () => bulkDelFn({ data: { ids: [...selected] } }),
    onSuccess: (r) => {
      toast.success(`${plural(r.count)} ${r.count === 1 ? "excluído" : "excluídos"}`);
      setSelected(new Set());
      void qc.invalidateQueries({ queryKey: ["contacts"] });
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível excluir. Tente de novo.")),
  });

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Buscar por nome, telefone ou e-mail"
            className="pl-8"
          />
        </div>
        <Select
          value={tagId || "all"}
          onValueChange={(v) => {
            setTagId(v === "all" ? "" : v);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-[200px]">
            <SelectValue placeholder="Todas as tags" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as tags</SelectItem>
            {(tags as Tag[]).map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {canManage && (
          <Button
            onClick={() => {
              setEditId(null);
              setEditorOpen(true);
            }}
          >
            <Plus className="mr-2 h-4 w-4" />
            Novo contato
          </Button>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          {n > 0 && (
            <div
              role="toolbar"
              aria-label="Ações nos contatos selecionados"
              className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-1/2 z-40 md:bottom-4 flex w-[min(760px,calc(100%-2rem))] -translate-x-1/2 flex-wrap items-center gap-2 rounded-lg border bg-background px-4 py-2 text-sm shadow-lg"
            >
              <span className="font-medium">{plural(n)} selecionado{n === 1 ? "" : "s"}</span>
              <Select value={bulkTag || undefined} onValueChange={setBulkTag}>
                <SelectTrigger className="h-8 w-[180px] bg-background" aria-label="Tag para aplicar ou retirar">
                  <SelectValue placeholder="Escolha uma tag" />
                </SelectTrigger>
                <SelectContent>
                  {(tags as Tag[]).map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button size="sm" variant="outline" disabled={!bulkTag || tagMut.isPending} onClick={() => tagMut.mutate("add")}>
                Aplicar tag
              </Button>
              <Button size="sm" variant="outline" disabled={!bulkTag || tagMut.isPending} onClick={() => tagMut.mutate("remove")}>
                Retirar tag
              </Button>
              {canDelete && (
                <ConfirmAction
                  title={`Excluir ${plural(n)}?`}
                  description="Esta ação não pode ser desfeita. As tags e os campos personalizados desses contatos também serão removidos."
                  confirmLabel="Excluir"
                  onConfirm={() => bulkDel.mutate()}
                >
                  <Button size="sm" variant="outline" className="text-destructive" disabled={bulkDel.isPending}>
                    Excluir
                  </Button>
                </ConfirmAction>
              )}
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected(new Set())}>
                Limpar seleção
              </Button>
            </div>
          )}
          {isLoading ? (
            <div className="grid place-items-center py-16">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
            </div>
          ) : (data?.rows ?? []).length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              Nenhum contato encontrado.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={allOnPage}
                      onCheckedChange={toggleAll}
                      aria-label="Selecionar todos os contatos desta página"
                    />
                  </TableHead>
                  <TableHead>Nome</TableHead>
                  <TableHead>Telefone</TableHead>
                  <TableHead>E-mail</TableHead>
                  <TableHead>Tags</TableHead>
                  <TableHead className="w-[100px] text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(data?.rows ?? []).map((c: any) => (
                  <TableRow key={c.id} data-state={selected.has(c.id) ? "selected" : undefined}>
                    <TableCell>
                      <Checkbox
                        checked={selected.has(c.id)}
                        onCheckedChange={() => toggle(c.id)}
                        aria-label={`Selecionar ${contactDisplayName(c.name, c.phone)}`}
                      />
                    </TableCell>
                    <TableCell className="font-medium">{contactDisplayName(c.name, c.phone)}</TableCell>
                    <TableCell className="whitespace-nowrap text-sm tabular-nums">{formatPhoneDisplay(c.phone)}</TableCell>
                    <TableCell className="text-muted-foreground">{c.email ?? "—"}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {(c.tags as Tag[]).map((t) => (
                          <Badge
                            key={t.id}
                            variant="outline"
                            style={{ borderColor: t.color, color: t.color }}
                            className="text-xs"
                          >
                            {t.name}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Editar ${contactDisplayName(c.name, c.phone)}`}
                        title="Editar"
                        onClick={() => {
                          setEditId(c.id);
                          setEditorOpen(true);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      {canDelete && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="text-muted-foreground hover:text-destructive"
                          aria-label={`Excluir ${contactDisplayName(c.name, c.phone)}`}
                          title="Excluir"
                          onClick={() => setDelId(c.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          {total} {total === 1 ? "contato" : "contatos"}
        </span>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span>
            Página {page} de {totalPages}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <ContactEditor
        open={editorOpen}
        onOpenChange={setEditorOpen}
        contactId={editId}
        onSaved={() => {
          setEditorOpen(false);
          void qc.invalidateQueries({ queryKey: ["contacts"] });
        }}
      />

      <AlertDialog open={!!delId} onOpenChange={(o) => !o && setDelId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover contato?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. Tags e valores customizados serão removidos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={() => delId && remove.mutate(delId)}>
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* -------------------- EDITOR -------------------- */

function ContactEditor({
  open,
  onOpenChange,
  contactId,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  contactId: string | null;
  onSaved: () => void;
}) {
  const getFn = useServerFn(getContact);
  const tagsFn = useServerFn(listTags);
  const fieldsFn = useServerFn(listCustomFields);
  const createFn = useServerFn(createContact);
  const updateFn = useServerFn(updateContact);

  const { data: tags = [] } = useQuery({ queryKey: ["tags"], queryFn: () => tagsFn() });
  const { data: fields = [] } = useQuery({
    queryKey: ["custom_fields"],
    queryFn: () => fieldsFn(),
  });

  const { data: loaded } = useQuery({
    queryKey: ["contact", contactId],
    queryFn: () => getFn({ data: { id: contactId! } }),
    enabled: open && !!contactId,
  });

  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    cpf_cnpj: "",
    company_name: "",
    city: "",
    state: "",
    birth_date: "",
    notes: "",
    username: "",
    bsuid: "",
  });
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});

  // Reset on open / data change
  useMemoEffect(() => {
    if (!open) return;
    if (contactId && loaded) {
      const c: any = loaded.contact;
      setForm({
        name: c.name ?? "",
        phone: c.phone ?? "",
        email: c.email ?? "",
        cpf_cnpj: c.cpf_cnpj ?? "",
        company_name: c.company_name ?? "",
        city: c.city ?? "",
        state: c.state ?? "",
        birth_date: c.birth_date ?? "",
        notes: c.notes ?? "",
        username: c.username ?? "",
        bsuid: c.bsuid ?? "",
      });
      setTagIds(loaded.tag_ids);
      setValues(loaded.custom_values);
    } else if (!contactId) {
      setForm({
        name: "",
        phone: "",
        email: "",
        cpf_cnpj: "",
        company_name: "",
        city: "",
        state: "",
        birth_date: "",
        notes: "",
        username: "",
        bsuid: "",
      });
      setTagIds([]);
      setValues({});
    }
  }, [open, contactId, loaded]);

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        ...form,
        tag_ids: tagIds,
        custom_values: values,
      };
      if (contactId) return updateFn({ data: { ...payload, id: contactId } });
      return createFn({ data: payload });
    },
    onSuccess: () => {
      toast.success(contactId ? "Contato atualizado" : "Contato criado");
      onSaved();
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{contactId ? "Editar contato" : "Novo contato"}</DialogTitle>
          <DialogDescription>
            Preencha os dados. Telefone é único por empresa.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 max-h-[60vh] overflow-y-auto pr-1">
          <Field label="Nome *">
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              maxLength={120}
            />
          </Field>
          <Field label="Telefone *">
            <PhoneInput
              value={form.phone}
              onChange={(v) => setForm({ ...form, phone: v })}
            />
          </Field>
          <Field label="E-mail">
            <Input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              maxLength={160}
            />
          </Field>
          <Field label="CPF/CNPJ">
            <Input
              value={form.cpf_cnpj}
              onChange={(e) => setForm({ ...form, cpf_cnpj: e.target.value })}
              maxLength={20}
            />
          </Field>
          <Field label="Empresa">
            <Input
              value={form.company_name}
              onChange={(e) => setForm({ ...form, company_name: e.target.value })}
              maxLength={160}
            />
          </Field>
          <Field label="Cidade">
            <Input
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              maxLength={80}
            />
          </Field>
          <Field label="Estado">
            <Input
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
              maxLength={40}
            />
          </Field>
          <Field label="Nascimento">
            <Input
              type="date"
              value={form.birth_date}
              onChange={(e) => setForm({ ...form, birth_date: e.target.value })}
            />
          </Field>
          <div className="sm:col-span-2">
            <Label>Observações</Label>
            <Textarea
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              maxLength={2000}
              rows={3}
            />
          </div>

          <div className="sm:col-span-2 rounded-md border bg-muted/30 p-3">
            <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
              Identificadores WhatsApp
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Nome de usuário (@)">
                <Input
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  placeholder="@username"
                  maxLength={120}
                />
              </Field>
              <Field label="BSUID">
                <Input
                  value={form.bsuid}
                  onChange={(e) => setForm({ ...form, bsuid: e.target.value })}
                  placeholder="Business-Scoped User ID"
                  maxLength={120}
                />
              </Field>
            </div>
          </div>


          <div className="sm:col-span-2">
            <Label>Tags</Label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {(tags as Tag[]).length === 0 && (
                <p className="text-xs text-muted-foreground">
                  Nenhuma tag cadastrada. Use a aba "Tags".
                </p>
              )}
              {(tags as Tag[]).map((t) => {
                const active = tagIds.includes(t.id);
                return (
                  <button
                    type="button"
                    key={t.id}
                    onClick={() =>
                      setTagIds((prev) =>
                        active ? prev.filter((x) => x !== t.id) : [...prev, t.id],
                      )
                    }
                    className={`rounded-full border px-2.5 py-0.5 text-xs transition ${
                      active ? "text-white" : "text-muted-foreground hover:bg-accent"
                    }`}
                    style={{
                      borderColor: t.color,
                      backgroundColor: active ? t.color : "transparent",
                    }}
                  >
                    {t.name}
                  </button>
                );
              })}
            </div>
          </div>

          {(fields as CustomField[]).length > 0 && (
            <div className="sm:col-span-2 space-y-3 rounded-lg border bg-muted/30 p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Campos personalizados
              </p>
              {(fields as CustomField[]).map((f) => (
                <Field key={f.id} label={f.name}>
                  {f.field_type === "select" ? (
                    <Select
                      value={values[f.id] ?? ""}
                      onValueChange={(v) => setValues({ ...values, [f.id]: v })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="—" />
                      </SelectTrigger>
                      <SelectContent>
                        {(f.options ?? []).map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      type={f.field_type === "number" ? "number" : f.field_type === "date" ? "date" : "text"}
                      value={values[f.id] ?? ""}
                      onChange={(e) => setValues({ ...values, [f.id]: e.target.value })}
                      maxLength={2000}
                    />
                  )}
                </Field>
              ))}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            onClick={() => save.mutate()}
            disabled={save.isPending || form.name.trim().length < 1 || form.phone.trim().length < 1}
          >
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}

function PhoneInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const country = useMemo(() => detectCountry(value) ?? findCountryByDial("55")!, [value]);
  const local = useMemo(() => stripDial(value, country), [value, country]);
  const legacy = isLegacyBrazilian(value);
  return (
    <div className="space-y-1">
      <div className="flex gap-2">
        <Select
          value={country.code}
          onValueChange={(code) => {
            const next = COUNTRIES.find((c) => c.code === code) ?? country;
            onChange(buildStoredPhone(next, local));
          }}
        >
          <SelectTrigger className="w-[140px]">
            <SelectValue>
              <span className="tabular-nums">
                {country.flag} +{country.dial}
              </span>
            </SelectValue>
          </SelectTrigger>
          <SelectContent className="max-h-64">
            {COUNTRIES.map((c) => (
              <SelectItem key={c.code} value={c.code}>
                {c.flag} {c.name} (+{c.dial})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          className="flex-1"
          value={local}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "").slice(0, 15);
            onChange(digits ? buildStoredPhone(country, digits) : "");
          }}
          placeholder={country.code === "BR" ? "11999999999" : "número local"}
          inputMode="numeric"
        />
      </div>
      {legacy && (
        <p className="text-xs text-[#b45309] dark:text-warning">
          Este contato foi salvo sem código de país. Selecione o país e salve novamente para
          garantir o envio internacional correto.
        </p>
      )}
    </div>
  );
}



/* -------------------- TAGS MANAGER -------------------- */

function TagsManager() {
  const qc = useQueryClient();
  const tagsFn = useServerFn(listTags);
  const createFn = useServerFn(createTag);
  const deleteFn = useServerFn(deleteTag);

  const { data: tags = [], isLoading } = useQuery({ queryKey: ["tags"], queryFn: () => tagsFn() });

  const [name, setName] = useState("");
  const [color, setColor] = useState("#3b82f6");

  const add = useMutation({
    mutationFn: () => createFn({ data: { name: name.trim(), color } }),
    onSuccess: () => {
      toast.success("Tag criada");
      setName("");
      void qc.invalidateQueries({ queryKey: ["tags"] });
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const del = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Tag removida");
      void qc.invalidateQueries({ queryKey: ["tags"] });
      void qc.invalidateQueries({ queryKey: ["contacts"] });
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  return (
    <Card>
      <CardContent className="space-y-4 p-4">
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[200px]">
            <Label className="text-xs">Nome da tag</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              placeholder="Ex: Cliente VIP"
            />
          </div>
          <div>
            <Label className="text-xs">Cor</Label>
            <Input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-10 w-16 p-1"
            />
          </div>
          <Button onClick={() => add.mutate()} disabled={add.isPending || name.trim().length < 1}>
            <Plus className="mr-2 h-4 w-4" /> Adicionar
          </Button>
        </div>

        {isLoading ? (
          <Loader2 className="mx-auto my-6 h-5 w-5 animate-spin text-primary" />
        ) : (tags as Tag[]).length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma tag.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {(tags as Tag[]).map((t) => (
              <div
                key={t.id}
                className="flex items-center gap-2 rounded-full border px-3 py-1 text-xs"
                style={{ borderColor: t.color, color: t.color }}
              >
                <span>{t.name}</span>
                <button onClick={() => del.mutate(t.id)} className="opacity-70 hover:opacity-100">
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/* -------------------- CUSTOM FIELDS MANAGER -------------------- */

function CustomFieldsManager() {
  const qc = useQueryClient();
  const fieldsFn = useServerFn(listCustomFields);
  const createFn = useServerFn(createCustomField);
  const deleteFn = useServerFn(deleteCustomField);

  const { data: fields = [], isLoading } = useQuery({
    queryKey: ["custom_fields"],
    queryFn: () => fieldsFn(),
  });

  const [name, setName] = useState("");
  const [type, setType] = useState<"text" | "number" | "date" | "select">("text");
  const [optionsRaw, setOptionsRaw] = useState("");

  const add = useMutation({
    mutationFn: () =>
      createFn({
        data: {
          name: name.trim(),
          field_type: type,
          options:
            type === "select"
              ? optionsRaw.split(",").map((s) => s.trim()).filter(Boolean)
              : undefined,
        },
      }),
    onSuccess: () => {
      toast.success("Campo criado");
      setName("");
      setOptionsRaw("");
      void qc.invalidateQueries({ queryKey: ["custom_fields"] });
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const del = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Campo removido");
      void qc.invalidateQueries({ queryKey: ["custom_fields"] });
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  return (
    <Card>
      <CardContent className="space-y-4 p-4">
        <div className="grid gap-2 sm:grid-cols-[1fr_140px_auto]">
          <div>
            <Label className="text-xs">Nome</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              placeholder="Ex: Plano contratado"
            />
          </div>
          <div>
            <Label className="text-xs">Tipo</Label>
            <Select value={type} onValueChange={(v) => setType(v as any)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="text">Texto</SelectItem>
                <SelectItem value="number">Número</SelectItem>
                <SelectItem value="date">Data</SelectItem>
                <SelectItem value="select">Lista</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end">
            <Button onClick={() => add.mutate()} disabled={add.isPending || !name.trim()}>
              <Plus className="mr-2 h-4 w-4" /> Adicionar
            </Button>
          </div>
        </div>
        {type === "select" && (
          <div>
            <Label className="text-xs">Opções (separadas por vírgula)</Label>
            <Input
              value={optionsRaw}
              onChange={(e) => setOptionsRaw(e.target.value)}
              placeholder="Bronze, Prata, Ouro"
            />
          </div>
        )}

        {isLoading ? (
          <Loader2 className="mx-auto my-6 h-5 w-5 animate-spin text-primary" />
        ) : (fields as CustomField[]).length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nenhum campo.</p>
        ) : (
          <div className="divide-y rounded-lg border">
            {(fields as CustomField[]).map((f) => (
              <div key={f.id} className="flex items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{f.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {f.field_type}
                    {f.field_type === "select" && f.options ? ` · ${f.options.join(", ")}` : ""}
                  </p>
                </div>
                <ConfirmAction
                  title={`Excluir o campo "${f.name}"?`}
                  description="Os valores preenchidos nesse campo nos contatos deixam de aparecer. Não dá para desfazer."
                  onConfirm={() => del.mutate(f.id)}
                >
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive"
                    aria-label={`Excluir campo ${f.name}`}
                    title="Excluir"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </ConfirmAction>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/* -------------------- IMPORT WIZARD -------------------- */

function ImportWizard() {
  const qc = useQueryClient();
  const importFn = useServerFn(bulkImportContacts);
  const tagsFn = useServerFn(listTags);
  const { data: tags = [] } = useQuery({ queryKey: ["tags"], queryFn: () => tagsFn() });

  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string>("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({}); // canonicalKey -> headerName
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [updateExisting, setUpdateExisting] = useState(true);
  const [parsing, setParsing] = useState(false);

  const reset = () => {
    setFileName("");
    setHeaders([]);
    setRows([]);
    setMapping({});
    setTagIds([]);
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleFile = async (file: File) => {
    setParsing(true);
    setFileName(file.name);
    try {
      const ext = file.name.toLowerCase().split(".").pop();
      let parsedRows: Record<string, string>[] = [];
      let parsedHeaders: string[] = [];

      if (ext === "xlsx" || ext === "xls") {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: false }) as string[][];
        parsedHeaders = (json[0] ?? []).map((h) => String(h).trim()).filter(Boolean);
        parsedRows = json.slice(1).map((arr) => {
          const obj: Record<string, string> = {};
          parsedHeaders.forEach((h, i) => (obj[h] = String(arr[i] ?? "").trim()));
          return obj;
        });
      } else {
        const text = await file.text();
        const res = Papa.parse<Record<string, string>>(text, {
          header: true,
          skipEmptyLines: true,
          delimiter: ext === "txt" ? guessDelimiter(text) : "",
        });
        parsedHeaders = (res.meta.fields ?? []).map((h) => h.trim()).filter(Boolean);
        parsedRows = (res.data as any[]).map((r) => {
          const obj: Record<string, string> = {};
          for (const h of parsedHeaders) obj[h] = String(r[h] ?? "").trim();
          return obj;
        });
      }

      if (parsedHeaders.length === 0 || parsedRows.length === 0) {
        toast.error("Arquivo vazio ou sem cabeçalho válido");
        reset();
        return;
      }

      setHeaders(parsedHeaders);
      setRows(parsedRows);
      // auto-mapping by header similarity
      const auto: Record<string, string> = {};
      for (const f of CANONICAL_FIELDS) {
        const match = parsedHeaders.find((h) => normalize(h) === normalize(f.label) || normalize(h) === f.key);
        if (match) auto[f.key] = match;
      }
      setMapping(auto);
    } catch (e: any) {
      toast.error(`Falha ao ler arquivo: ${e.message}`);
      reset();
    } finally {
      setParsing(false);
    }
  };

  const importMutation = useMutation({
    mutationFn: () => {
      const mapped = rows.map((r) => {
        const out: any = {};
        for (const f of CANONICAL_FIELDS) {
          const src = mapping[f.key];
          out[f.key] = src ? r[src] ?? "" : "";
        }
        return out;
      });
      return importFn({
        data: { rows: mapped, tag_ids: tagIds.length ? tagIds : undefined, update_existing: updateExisting },
      });
    },
    onSuccess: (res) => {
      toast.success(
        `Importação: ${res.created} criados, ${res.updated} atualizados, ${res.skipped} ignorados`,
      );
      void qc.invalidateQueries({ queryKey: ["contacts"] });
      reset();
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const canImport = !!mapping.name && !!mapping.phone && rows.length > 0;
  const preview = useMemo(() => rows.slice(0, 5), [rows]);

  return (
    <Card>
      <CardContent className="space-y-5 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.txt,.xlsx,.xls"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
          />
          <Button onClick={() => fileRef.current?.click()} disabled={parsing}>
            {parsing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
            Selecionar arquivo
          </Button>
          {fileName && (
            <span className="text-sm text-muted-foreground">
              {fileName} · {rows.length} linhas
            </span>
          )}
          <Button variant="ghost" size="sm" onClick={downloadTemplate}>
            <Download className="mr-1.5 h-3.5 w-3.5" /> Modelo CSV
          </Button>
        </div>

        {headers.length > 0 && (
          <>
            <div>
              <p className="mb-2 text-sm font-medium">Mapeamento de colunas</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {CANONICAL_FIELDS.map((f) => (
                  <div key={f.key} className="flex items-center gap-2">
                    <Label className="w-44 text-xs">
                      {f.label}
                      {f.required && <span className="text-destructive"> *</span>}
                    </Label>
                    <Select
                      value={mapping[f.key] ?? "__none"}
                      onValueChange={(v) =>
                        setMapping((m) => {
                          const next = { ...m };
                          if (v === "__none") delete next[f.key];
                          else next[f.key] = v;
                          return next;
                        })
                      }
                    >
                      <SelectTrigger className="flex-1">
                        <SelectValue placeholder="—" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none">— Ignorar —</SelectItem>
                        {headers.map((h) => (
                          <SelectItem key={h} value={h}>
                            {h}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium">Opções</p>
              <div className="flex flex-wrap items-start gap-4">
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={updateExisting}
                    onCheckedChange={(v) => setUpdateExisting(!!v)}
                  />
                  Atualizar contatos existentes (dedupe por telefone)
                </label>
                <div className="space-y-1">
                  <Label className="text-xs">Aplicar tags</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {(tags as Tag[]).length === 0 && (
                      <span className="text-xs text-muted-foreground">Sem tags</span>
                    )}
                    {(tags as Tag[]).map((t) => {
                      const active = tagIds.includes(t.id);
                      return (
                        <button
                          type="button"
                          key={t.id}
                          onClick={() =>
                            setTagIds((p) =>
                              active ? p.filter((x) => x !== t.id) : [...p, t.id],
                            )
                          }
                          className="rounded-full border px-2.5 py-0.5 text-xs"
                          style={{
                            borderColor: t.color,
                            color: active ? "#fff" : t.color,
                            backgroundColor: active ? t.color : "transparent",
                          }}
                        >
                          {t.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium">Pré-visualização (5 primeiras)</p>
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {CANONICAL_FIELDS.map((f) => (
                        <TableHead key={f.key}>{f.label}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.map((r, i) => (
                      <TableRow key={i}>
                        {CANONICAL_FIELDS.map((f) => (
                          <TableCell key={f.key} className="text-xs">
                            {mapping[f.key] ? r[mapping[f.key]] ?? "" : ""}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={reset}>
                Cancelar
              </Button>
              <Button
                onClick={() => importMutation.mutate()}
                disabled={!canImport || importMutation.isPending}
              >
                {importMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Importar {rows.length} contatos
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/* -------------------- helpers -------------------- */

function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function guessDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).slice(0, 5).join("\n");
  const counts = { ",": 0, ";": 0, "\t": 0, "|": 0 } as Record<string, number>;
  for (const ch of Object.keys(counts)) counts[ch] = (sample.match(new RegExp(`\\${ch}`, "g")) ?? []).length;
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
}

function downloadTemplate() {
  const headers = CANONICAL_FIELDS.map((f) => f.label).join(",");
  const sample =
    "João Silva,5511999999999,joao@exemplo.com,12345678900,ACME Ltda,São Paulo,SP,1990-05-12,Contato principal";
  const blob = new Blob([`${headers}\n${sample}\n`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "modelo-contatos.csv";
  a.click();
  URL.revokeObjectURL(url);
}

/* tiny stable hooks to keep file self-contained */
import { useEffect } from "react";
function useMemoEffect(fn: () => void, deps: any[]) {
  useEffect(fn, deps);
}
function useMemoDebounce<T>(value: T, ms: number, setter: (v: T) => void) {
  useEffect(() => {
    const t = setTimeout(() => setter(value), ms);
    return () => clearTimeout(t);
  }, [value, ms, setter]);
}
