import { useEffect, useMemo, useRef, useState } from "react";
import { defaultInstance } from "@/lib/default-instance";
import { keepIfDirty } from "@/lib/keep-dialog";
import { friendlyError } from "@/lib/friendly-error";
import { plural } from "@/lib/utils";
import { QueueChip } from "@/components/queue-chip";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { getContact, updateContact } from "@/lib/contacts.functions";
import { listTags } from "@/lib/tags.functions";
import { listCustomFields } from "@/lib/custom-fields.functions";
import {
  transferConversation,
  transferConversations,
  undoTransfer,
  undoTransfers,
  startNewConversation,
  searchContactsInbox,
  listInstancesForInbox,
} from "@/lib/inbox.functions";
import { COUNTRIES, findCountryByDial } from "@/lib/phone";
import { listApprovedMetaTemplates } from "@/lib/templates.functions";

/* -------------------- Save/Edit Contact Modal -------------------- */

const contactForm = (current: any) => {
  const c = current?.contact;
  return {
    form: {
      name: c?.name ?? "",
      email: c?.email ?? "",
      city: c?.city ?? "",
      company_name: c?.company_name ?? "",
      cpf_cnpj: c?.cpf_cnpj ?? "",
      notes: c?.notes ?? "",
    },
    tagIds: (current?.tag_ids ?? []) as string[],
    customValues: (current?.custom_values ?? {}) as Record<string, string>,
  };
};

export function SaveContactModal({
  open,
  onOpenChange,
  contactId,
  title,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  contactId: string;
  title: string;
  onSaved: () => void;
}) {
  const getContactFn = useServerFn(getContact);
  const updateContactFn = useServerFn(updateContact);
  const listTagsFn = useServerFn(listTags);
  const listCustomFieldsFn = useServerFn(listCustomFields);

  const { data: current } = useQuery({
    queryKey: ["inbox-save-contact", contactId, open],
    queryFn: () => getContactFn({ data: { id: contactId } }),
    enabled: open && !!contactId,
  });
  const { data: allTags = [] } = useQuery({
    queryKey: ["tags-select"],
    queryFn: () => listTagsFn(),
    enabled: open,
  });
  const { data: customFields = [] } = useQuery({
    queryKey: ["custom-fields-select"],
    queryFn: () => listCustomFieldsFn(),
    enabled: open,
  });

  const [form, setForm] = useState({
    name: "",
    email: "",
    city: "",
    company_name: "",
    cpf_cnpj: "",
    notes: "",
  });
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const phone = (current as any)?.contact?.phone ?? "";

  useEffect(() => {
    if (!current) return;
    const loaded = contactForm(current);
    setForm(loaded.form);
    setTagIds(loaded.tagIds);
    setCustomValues(loaded.customValues);
  }, [current]);
  const dirty = !!current && JSON.stringify({ form, tagIds, customValues }) !== JSON.stringify(contactForm(current));

  const mut = useMutation({
    mutationFn: () =>
      updateContactFn({
        data: {
          id: contactId,
          name: form.name,
          phone,
          email: form.email,
          city: form.city,
          company_name: form.company_name,
          cpf_cnpj: form.cpf_cnpj,
          notes: form.notes,
          tag_ids: tagIds,
          custom_values: customValues,
        } as any,
      }),
    onSuccess: () => {
      toast.success("Contato salvo");
      onSaved();
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(friendlyError(e, "Falha ao salvar")),
  });

  const toggleTag = (id: string) =>
    setTagIds((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg" {...keepIfDirty(dirty)}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="contact-name" className="text-xs">Nome</Label>
              <Input id="contact-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="contact-phone" className="text-xs">Telefone</Label>
              <Input id="contact-phone" value={phone} disabled />
            </div>
            <div>
              <Label htmlFor="contact-email" className="text-xs">E-mail</Label>
              <Input id="contact-email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="contact-document" className="text-xs">CPF/CNPJ</Label>
              <Input id="contact-document"
                value={form.cpf_cnpj}
                onChange={(e) => setForm({ ...form, cpf_cnpj: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="contact-city" className="text-xs">Cidade</Label>
              <Input id="contact-city"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="contact-company" className="text-xs">Empresa</Label>
              <Input id="contact-company"
                value={form.company_name}
                onChange={(e) => setForm({ ...form, company_name: e.target.value })}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="contact-notes" className="text-xs">Observações</Label>
            <Textarea id="contact-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>
          {allTags.length > 0 && (
            <div>
              <Label className="text-xs">Tags</Label>
              <div className="flex flex-wrap gap-1">
                {(allTags as any[]).map((t) => {
                  const on = tagIds.includes(t.id);
                  return (
                    <button
                      type="button"
                      key={t.id}
                      onClick={() => toggleTag(t.id)}
                      aria-pressed={on}
                      className="rounded-full"
                    >
                      <Badge
                        variant={on ? "default" : "outline"}
                        style={
                          on
                            ? { backgroundColor: t.color, borderColor: t.color }
                            : { borderColor: t.color, color: t.color }
                        }
                      >
                        {t.name}
                      </Badge>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {customFields.length > 0 && (
            <div className="grid gap-2">
              <Label className="text-xs">Campos personalizados</Label>
              {(customFields as any[]).map((f) => (
                <div key={f.id} className="grid grid-cols-[120px_1fr] items-center gap-2">
                  <span className="text-xs text-muted-foreground">{f.name}</span>
                  {f.field_type === "select" ? (
                    <Select
                      value={customValues[f.id] ?? ""}
                      onValueChange={(v) =>
                        setCustomValues((prev) => ({ ...prev, [f.id]: v }))
                      }
                    >
                      <SelectTrigger className="h-8" aria-label={f.name}>
                        <SelectValue placeholder="—" />
                      </SelectTrigger>
                      <SelectContent>
                        {(f.options ?? []).map((o: string) => (
                          <SelectItem key={o} value={o}>
                            {o}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      className="h-8"
                      aria-label={f.name}
                      type={f.field_type === "number" ? "number" : f.field_type === "date" ? "date" : "text"}
                      value={customValues[f.id] ?? ""}
                      onChange={(e) =>
                        setCustomValues((prev) => ({ ...prev, [f.id]: e.target.value }))
                      }
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={mut.isPending}>
            Cancelar
          </Button>
          <Button
            onClick={() => mut.mutate()}
            disabled={mut.isPending || !form.name.trim()}
          >
            {mut.isPending ? "Salvando…" : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Tempo para clicar em "Desfazer" nos avisos do atendimento. */
export const UNDO_MS = 10_000;

/* -------------------- Transfer Modal -------------------- */

export function TransferModal({
  open,
  onOpenChange,
  conversationIds,
  bulk = false,
  withOthers = 0,
  current,
  users,
  queues,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  conversationIds: string[];
  /** Conversas selecionadas na lista, em vez da que está aberta. */
  bulk?: boolean;
  /** Quantas das selecionadas já são de outro atendente. */
  withOthers?: number;
  /** Responsável e fila de agora, que não servem de destino. */
  current?: { user: string | null; queue: string | null };
  users: { id: string; name: string }[];
  queues: { id: string; name: string; color: string }[];
  onDone: (result: "moved" | "undone") => void;
}) {
  const [conversationId] = conversationIds;
  // Ao concluir, a seleção é limpa antes de a janela terminar de fechar: o título mantém a quantidade.
  const countRef = useRef(0);
  if (open) countRef.current = conversationIds.length;
  const transferFn = useServerFn(transferConversation);
  const undoFn = useServerFn(undoTransfer);
  const transferManyFn = useServerFn(transferConversations);
  const undoManyFn = useServerFn(undoTransfers);
  const [mode, setMode] = useState<"user" | "queue">("user");
  const [target, setTarget] = useState<string>("");
  const [comment, setComment] = useState("");

  useEffect(() => {
    if (open) {
      setMode("user");
      setTarget("");
      setComment("");
    }
  }, [open]);

  const mut = useMutation({
    mutationFn: () =>
      transferFn({
        data: {
          id: conversationId,
          ...(mode === "user"
            ? { target_user_id: target || null }
            : { target_queue_id: target || null }),
          comment: comment.trim() || undefined,
        },
      }),
    onSuccess: ({ previous }) => {
      const name = (mode === "user" ? users : queues).find((t) => t.id === target)?.name;
      toast.success(mode === "user" ? `Conversa transferida para ${name}` : `Conversa transferida para a fila ${name}`, {
        duration: UNDO_MS,
        action: {
          label: "Desfazer",
          onClick: () =>
            undoFn({
              data: {
                id: conversationId,
                kind: mode,
                from: mode === "user" ? previous.user_id : previous.queue_id,
                to: target,
              },
            })
              .then(() => toast.success("Transferência desfeita"))
              .catch((e: unknown) => toast.error(friendlyError(e, "Não foi possível desfazer")))
              .finally(() => onDone("undone")),
        },
      });
      onDone("moved");
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(friendlyError(e, "Falha ao transferir")),
  });

  const manyMut = useMutation({
    mutationFn: () =>
      transferManyFn({ data: { ids: conversationIds, kind: mode, to: target, comment: comment.trim() || undefined } }),
    onSuccess: ({ moved }) => {
      const kind = mode;
      const to = target;
      const name = (kind === "user" ? users : queues).find((t) => t.id === to)?.name;
      const place = kind === "user" ? name : `a fila ${name}`;
      const same = conversationIds.length - moved.length;
      if (!moved.length) toast.info(kind === "user" ? `As selecionadas já estavam com ${name}` : `As selecionadas já estavam na fila ${name}`);
      else
        toast.success(`${plural(moved.length, "conversa transferida", "conversas transferidas")} para ${place}`, {
          description: same > 0 ? `${plural(same, "já estava", "já estavam")} lá.` : undefined,
          duration: UNDO_MS,
          action: {
            label: "Desfazer",
            onClick: () =>
              undoManyFn({ data: { kind, to, moved } })
                .then(({ undone }) => {
                  const left = moved.length - undone;
                  toast.success(`${plural(undone, "conversa voltou", "conversas voltaram")} para onde ${undone === 1 ? "estava" : "estavam"}`, {
                    description: left > 0 ? `${plural(left, "já tinha", "já tinham")} mudado depois e ${left === 1 ? "ficou como está" : "ficaram como estão"}.` : undefined,
                  });
                })
                .catch((e: unknown) => toast.error(friendlyError(e, "Não foi possível desfazer")))
                .finally(() => onDone("undone")),
          },
        });
      onDone("moved");
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(friendlyError(e, "Falha ao transferir")),
  });
  const busy = mut.isPending || manyMut.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" {...keepIfDirty(!!target || !!comment.trim())}>
        <DialogHeader>
          <DialogTitle>{bulk ? `Transferir ${plural(countRef.current, "conversa", "conversas")}` : "Transferir conversa"}</DialogTitle>
          {bulk && withOthers > 0 && (
            <DialogDescription>
              {withOthers === 1 ? "1 delas já é de outro atendente." : `${withOthers} delas já são de outro atendente.`}
              {mode === "user" && " Ao transferir, o responsável muda."}
            </DialogDescription>
          )}
        </DialogHeader>
        <div className="grid gap-3">
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={mode === "user" ? "default" : "outline"}
              onClick={() => {
                setMode("user");
                setTarget("");
              }}
            >
              Para atendente
            </Button>
            <Button
              size="sm"
              variant={mode === "queue" ? "default" : "outline"}
              onClick={() => {
                setMode("queue");
                setTarget("");
              }}
            >
              Para fila
            </Button>
          </div>
          <div>
            <Label htmlFor="transfer-target" className="text-xs">
              {mode === "user" ? "Atendente" : "Fila"}
            </Label>
            <Select value={target} onValueChange={setTarget}>
              <SelectTrigger id="transfer-target">
                <SelectValue placeholder="Selecione…" />
              </SelectTrigger>
              <SelectContent>
                {mode === "user"
                  ? users.map((u) => (
                      <SelectItem key={u.id} value={u.id} disabled={u.id === current?.user}>
                        {u.name}
                        {u.id === current?.user && " (responsável atual)"}
                      </SelectItem>
                    ))
                  : queues.map((q) => (
                      <SelectItem key={q.id} value={q.id} disabled={q.id === current?.queue}>
                        <QueueChip queue={q.id === current?.queue ? { ...q, name: `${q.name} (fila atual)` } : q} className="text-sm font-normal" />
                      </SelectItem>
                    ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="transfer-reason" className="text-xs">Motivo (opcional)</Label>
            <Textarea id="transfer-reason"
              rows={2}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Ex.: cliente precisa de suporte técnico"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancelar
          </Button>
          <Button onClick={() => (bulk ? manyMut : mut).mutate()} disabled={!target || busy}>
            {busy ? "Transferindo…" : "Transferir"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------- New Conversation Modal -------------------- */

const LAST_INSTANCE_KEY = "inbox:new-instance:";

export function NewConversationModal({
  open,
  onOpenChange,
  userId,
  currentInstanceId,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  userId: string | null;
  /** Número da conversa aberta na tela. */
  currentInstanceId: string | null;
  onCreated: (conversationId: string) => void;
}) {
  const listInstancesFn = useServerFn(listInstancesForInbox);
  const searchFn = useServerFn(searchContactsInbox);
  const startFn = useServerFn(startNewConversation);
  const metaTplFn = useServerFn(listApprovedMetaTemplates);

  const { data: instances = [] } = useQuery({
    queryKey: ["inbox-instances"],
    queryFn: () => listInstancesFn(),
    enabled: open,
  });

  const connected = useMemo(
    () =>
      (instances as any[]).filter(
        (i) => String(i.status ?? "").toLowerCase() === "connected" || (i.status ?? "") === "open",
      ),
    [instances],
  );

  const [instanceId, setInstanceId] = useState<string>("");
  const [mode, setMode] = useState<"search" | "manual">("search");
  const [q, setQ] = useState("");
  const [selectedContact, setSelectedContact] = useState<{
    id: string;
    name: string | null;
    phone: string;
  } | null>(null);
  const [countryCode, setCountryCode] = useState<string>("BR");
  const [manualLocal, setManualLocal] = useState("");
  const [text, setText] = useState("");
  const [templateId, setTemplateId] = useState("");
  const isMeta = (instances as any[]).find((i) => i.id === instanceId)?.provider === "meta";

  const { data: metaTemplates = [] } = useQuery({
    queryKey: ["meta-approved-templates", instanceId],
    queryFn: () => metaTplFn({ data: { instance_id: instanceId } }),
    enabled: open && isMeta,
  });

  useEffect(() => {
    setTemplateId("");
  }, [instanceId]);

  useEffect(() => {
    if (open) {
      setInstanceId("");
      setMode("search");
      setQ("");
      setSelectedContact(null);
      setCountryCode("BR");
      setManualLocal("");
      setText("");
    }
  }, [open]);

  // Depois da limpeza acima. Refaz a escolha se o número escolhido desconectar com a janela aberta.
  useEffect(() => {
    if (!open || !connected.length || connected.some((i) => i.id === instanceId)) return;
    let last: string | null = null;
    try {
      last = window.localStorage.getItem(LAST_INSTANCE_KEY + userId);
    } catch {
      // Sem acesso ao armazenamento: segue pela conversa aberta.
    }
    setInstanceId(defaultInstance(connected.map((i) => i.id), last, currentInstanceId) ?? "");
  }, [open, connected, instanceId, userId, currentInstanceId]);

  const { data: results = [] } = useQuery({
    queryKey: ["inbox-contact-search", q],
    queryFn: () => searchFn({ data: { q } }),
    enabled: open && mode === "search",
  });

  const country = useMemo(
    () => COUNTRIES.find((c) => c.code === countryCode) ?? findCountryByDial("55")!,
    [countryCode],
  );
  const manualDigits = manualLocal.replace(/\D/g, "");
  const validManual = useMemo(() => {
    if (mode !== "manual") return true;
    // full international digits must be 10..15
    const total = country.dial.length + manualDigits.length;
    return total >= 10 && total <= 15;
  }, [mode, manualDigits, country]);

  const useTemplate = isMeta && !!templateId;
  const canSend =
    !!instanceId && (useTemplate || !!text.trim()) &&
    (mode === "search" ? !!selectedContact : validManual && !!manualDigits);

  const mut = useMutation({
    mutationFn: () =>
      startFn({
        data: {
          instance_id: instanceId,
          ...(useTemplate ? { template_id: templateId } : { text: text.trim() }),
          ...(mode === "search"
            ? { contact_id: selectedContact?.id ?? null }
            : { phone: `+${country.dial}${manualDigits}` }),
        },
      }),
    onSuccess: (r: any) => {
      toast.success("Conversa criada");
      try {
        window.localStorage.setItem(LAST_INSTANCE_KEY + userId, instanceId);
      } catch {
        // Só perde a lembrança do número.
      }
      onCreated(r.conversation_id);
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(friendlyError(e, "Falha ao iniciar conversa")),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-lg"
        {...keepIfDirty(!!(text.trim() || q.trim() || manualLocal || selectedContact || templateId))}
      >
        <DialogHeader>
          <DialogTitle>Nova conversa</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div>
            <Label htmlFor="new-instance" className="text-xs">Número de WhatsApp</Label>
            <Select value={instanceId} onValueChange={setInstanceId}>
              <SelectTrigger id="new-instance">
                <SelectValue placeholder="Selecione o número" />
              </SelectTrigger>
              <SelectContent>
                {connected.length === 0 && (
                  <div className="px-2 py-1.5 text-xs text-muted-foreground">
                    Nenhum número conectado
                  </div>
                )}
                {connected.map((i: any) => (
                  <SelectItem key={i.id} value={i.id}>
                    {i.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex gap-2">
            <Button
              size="sm"
              variant={mode === "search" ? "default" : "outline"}
              onClick={() => setMode("search")}
            >
              Buscar contato
            </Button>
            <Button
              size="sm"
              variant={mode === "manual" ? "default" : "outline"}
              onClick={() => setMode("manual")}
            >
              Digitar número
            </Button>
          </div>

          {mode === "search" ? (
            <div>
              <Input
                placeholder="Buscar por nome, telefone ou e-mail…"
                aria-label="Buscar contato"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              <div className="mt-2 max-h-48 overflow-y-auto rounded border">
                {(results as any[]).length === 0 && (
                  <p className="p-3 text-center text-xs text-muted-foreground">
                    Nenhum contato encontrado.
                  </p>
                )}
                {(results as any[]).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedContact(c)}
                    aria-pressed={selectedContact?.id === c.id}
                    className={`flex w-full items-center justify-between border-b px-3 py-2 text-left text-sm hover:bg-accent ${
                      selectedContact?.id === c.id ? "bg-accent" : ""
                    }`}
                  >
                    <span>{c.name ?? c.phone}</span>
                    <span className="text-xs text-muted-foreground">{c.phone}</span>
                  </button>
                ))}
              </div>
              {selectedContact && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Selecionado: {selectedContact.name ?? selectedContact.phone} ·{" "}
                  {selectedContact.phone}
                </p>
              )}
            </div>
          ) : (
            <div>
              <Label htmlFor="new-number" className="text-xs">Número (com país)</Label>
              <div className="flex gap-2">
                <Select value={countryCode} onValueChange={setCountryCode}>
                  <SelectTrigger className="w-[140px]" aria-label="País">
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
                <Input id="new-number"
                  className="flex-1"
                  placeholder={countryCode === "BR" ? "11987654321" : "número local"}
                  value={manualLocal}
                  inputMode="numeric"
                  onChange={(e) => setManualLocal(e.target.value.replace(/\D/g, "").slice(0, 15))}
                />
              </div>
              {!validManual && manualDigits && (
                <p className="mt-1 text-xs text-destructive">
                  Número inválido. Verifique o país e o número local.
                </p>
              )}
            </div>
          )}

          {isMeta && (
            <div>
              <Label htmlFor="new-template" className="text-xs">Template aprovado (API oficial da Meta)</Label>
              <Select value={templateId || "__none"} onValueChange={(v) => setTemplateId(v === "__none" ? "" : v)}>
                <SelectTrigger id="new-template">
                  <SelectValue placeholder="Escolha um template" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">Sem template (só se o cliente escreveu nas últimas 24h)</SelectItem>
                  {(metaTemplates as any[]).map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-xs text-muted-foreground">
                A Meta só permite iniciar conversa com template aprovado. Texto livre vale apenas dentro da janela de 24h.
              </p>
              {useTemplate && (
                <p className="mt-2 whitespace-pre-wrap rounded border bg-muted/40 p-2 text-xs">
                  {(metaTemplates as any[]).find((t) => t.id === templateId)?.body}
                </p>
              )}
            </div>
          )}

          {!useTemplate && (
          <div>
            <Label htmlFor="new-text" className="text-xs">Primeira mensagem</Label>
            <Textarea id="new-text"
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Escreva a mensagem…"
            />
          </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={mut.isPending}>
            Cancelar
          </Button>
          <Button onClick={() => mut.mutate()} disabled={!canSend || mut.isPending}>
            {mut.isPending ? "Enviando…" : connected.length > 1 && instanceId ? `Enviar por ${connected.find((i) => i.id === instanceId)?.name ?? "…"}` : "Enviar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
