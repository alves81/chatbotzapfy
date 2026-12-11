import { createFileRoute } from "@tanstack/react-router";
import { ConfirmAction } from "@/components/confirm-action";
import { friendlyError } from "@/lib/friendly-error";
import { recipientStatusLabel } from "@/lib/labels";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import {
  CalendarClock,
  CheckCircle2,
  Megaphone,
  PauseCircle,
  Plus,
  RefreshCcw,
  Search,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, PageHeader } from "@/components/app-shell";
import { HowItWorks } from "@/components/how-it-works";
import { plural } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  cancelCampaign,
  createCampaign,
  deleteCampaign,
  getCampaign,
  listCampaignContactOptions,
  listCampaigns,
} from "@/lib/campaigns.functions";
import { listInstances } from "@/lib/instances.functions";
import { listTags } from "@/lib/tags.functions";
import { listTemplates } from "@/lib/templates.functions";

export const Route = createFileRoute("/_authenticated/campaigns")({ component: Page });

type Campaign = Awaited<ReturnType<typeof listCampaigns>>[number];

const statusMap: Record<string, { label: string; className: string; icon: typeof CalendarClock }> = {
  draft: { label: "Rascunho", className: "bg-muted text-muted-foreground", icon: PauseCircle },
  scheduled: { label: "Agendada", className: "bg-accent text-accent-foreground dark:text-primary", icon: CalendarClock },
  running: { label: "Enviando", className: "bg-primary/10 text-primary", icon: Send },
  completed: { label: "Concluída", className: "bg-muted text-muted-foreground", icon: CheckCircle2 },
  paused: { label: "Pausada", className: "bg-warning/15 text-[#b45309] dark:text-warning", icon: PauseCircle },
  cancelled: { label: "Cancelada", className: "bg-destructive/15 text-destructive", icon: XCircle },
};

function Page() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const fetchCampaigns = useServerFn(listCampaigns);
  const fetchCampaign = useServerFn(getCampaign);
  const fetchInstances = useServerFn(listInstances);
  const fetchTags = useServerFn(listTags);
  const fetchTemplates = useServerFn(listTemplates);
  const fetchContacts = useServerFn(listCampaignContactOptions);
  const createCampaignFn = useServerFn(createCampaign);
  const cancelCampaignFn = useServerFn(cancelCampaign);
  const deleteCampaignFn = useServerFn(deleteCampaign);

  const campaignsQuery = useQuery({ queryKey: ["campaigns"], queryFn: () => fetchCampaigns() });
  const instancesQuery = useQuery({ queryKey: ["instances"], queryFn: () => fetchInstances() });
  const tagsQuery = useQuery({ queryKey: ["tags"], queryFn: () => fetchTags() });
  const templatesQuery = useQuery({ queryKey: ["templates"], queryFn: () => fetchTemplates() });
  const contactsQuery = useQuery({ queryKey: ["campaign-contacts"], queryFn: () => fetchContacts() });
  const detailQuery = useQuery({
    queryKey: ["campaign", selectedId],
    queryFn: () => fetchCampaign({ data: { id: selectedId! } }),
    enabled: !!selectedId,
  });

  const createMutation = useMutation({
    mutationFn: createCampaignFn,
    onSuccess: (result) => {
      toast.success(`Campanha criada com ${result.total} destinatários`);
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["campaigns"] });
    },
    onError: (err) => toast.error(friendlyError(err, "Não foi possível criar a campanha")),
  });
  const cancelMutation = useMutation({
    mutationFn: cancelCampaignFn,
    onSuccess: () => {
      toast.success("Campanha cancelada");
      void queryClient.invalidateQueries({ queryKey: ["campaigns"] });
      void queryClient.invalidateQueries({ queryKey: ["campaign", selectedId] });
    },
    onError: (err) => toast.error(friendlyError(err, "Não foi possível cancelar")),
  });
  const deleteMutation = useMutation({
    mutationFn: deleteCampaignFn,
    onSuccess: () => {
      toast.success("Campanha removida");
      setSelectedId(null);
      void queryClient.invalidateQueries({ queryKey: ["campaigns"] });
    },
    onError: (err) => toast.error(friendlyError(err, "Não foi possível remover")),
  });

  const campaigns = campaignsQuery.data ?? [];
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return campaigns;
    return campaigns.filter((c) => c.name.toLowerCase().includes(term) || c.description?.toLowerCase().includes(term));
  }, [campaigns, search]);
  const selected = detailQuery.data?.campaign;

  return (
    <AppShell title="Campanhas">
      <div className="flex h-[calc(100vh-8rem)] min-h-[620px] flex-col gap-4">
        <PageHeader
          title="Disparos em massa"
          description="Segmente contatos, aplique modelos e acompanhe cada envio agendado."
          actions={
            <>
            <HowItWorks
              title="Como funciona uma campanha"
              steps={[
                <>Clique em <b>Nova campanha</b>, escolha o número que vai enviar e um <b>modelo</b> ou uma mensagem própria.</>,
                <>Escolha os destinatários: todos os contatos, os de uma <b>tag</b> ou uma seleção manual.</>,
                <>Defina quando enviar, o <b>intervalo</b> entre mensagens e o <b>limite por dia</b>. Intervalos maiores protegem o número de bloqueio.</>,
                <>Acompanhe em <b>Detalhes</b> quem recebeu, quem leu e quem deu erro. Dá para cancelar enquanto ainda houver envios pendentes.</>,
              ]}
              note="Números na API oficial da Meta só enviam campanhas com modelos aprovados pela Meta."
            />
            <Button variant="outline" size="sm" onClick={() => void campaignsQuery.refetch()}>
              <RefreshCcw className="mr-2 h-4 w-4" /> Atualizar
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button size="sm"><Plus className="mr-2 h-4 w-4" /> Nova campanha</Button>
              </DialogTrigger>
              <CampaignForm
                contacts={contactsQuery.data ?? []}
                instances={instancesQuery.data ?? []}
                tags={tagsQuery.data ?? []}
                templates={templatesQuery.data ?? []}
                loading={createMutation.isPending}
                onSubmit={(payload) => createMutation.mutate({ data: payload })}
              />
            </Dialog>
            </>
          }
        />

        <div className="grid flex-1 gap-4 overflow-hidden xl:grid-cols-[minmax(0,1.25fr)_420px]">
          <Card className="overflow-hidden">
            <CardHeader className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="flex items-center gap-2 text-base"><Megaphone className="h-4 w-4" /> Campanhas</CardTitle>
                <div className="relative w-full max-w-xs">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input className="pl-9" placeholder="Buscar campanha..." value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
              </div>
            </CardHeader>
            <CardContent className="overflow-auto p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Campanha</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Progresso</TableHead>
                    <TableHead>Agendada</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((campaign) => (
                    <CampaignRow
                      key={campaign.id}
                      campaign={campaign}
                      selected={selectedId === campaign.id}
                      onSelect={() => setSelectedId(campaign.id)}
                      onCancel={() => cancelMutation.mutate({ data: { id: campaign.id } })}
                    />
                  ))}
                  {!filtered.length && (
                    <TableRow>
                      <TableCell colSpan={5} className="h-32 text-center text-muted-foreground">
                        Nenhuma campanha encontrada.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader>
              <CardTitle className="text-base">Detalhes</CardTitle>
            </CardHeader>
            <CardContent className="h-full overflow-auto">
              {!selectedId ? (
                <div className="flex h-72 items-center justify-center rounded-md border border-dashed text-sm text-muted-foreground">
                  Selecione uma campanha para ver destinatários.
                </div>
              ) : detailQuery.isLoading ? (
                <div className="text-sm text-muted-foreground">Carregando...</div>
              ) : selected ? (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="font-semibold">{selected.name}</h2>
                        <p className="text-sm text-muted-foreground">{selected.description || "Sem descrição"}</p>
                      </div>
                      <StatusBadge status={selected.status} />
                    </div>
                    <p className="text-xs text-muted-foreground">Criada em {formatDate(selected.created_at)}</p>
                  </div>
                  <CampaignProgress campaign={selected} />
                  <div className="flex gap-2">
                    {["draft", "scheduled", "running", "paused"].includes(selected.status) && (
                      <ConfirmAction
                        title={`Cancelar a campanha "${selected.name}"?`}
                        description="Os envios que ainda não saíram não serão feitos. As mensagens já enviadas continuam com os clientes."
                        confirmLabel="Cancelar campanha"
                        onConfirm={() => cancelMutation.mutate({ data: { id: selected.id } })}
                      >
                        <Button variant="outline" size="sm">
                          <XCircle className="mr-2 h-4 w-4" /> Cancelar campanha
                        </Button>
                      </ConfirmAction>
                    )}
                    <ConfirmAction
                      title={`Remover a campanha "${selected.name}"?`}
                      description="A campanha e o histórico de envios dela saem dos relatórios. Não dá para desfazer."
                      confirmLabel="Remover"
                      onConfirm={() => deleteMutation.mutate({ data: { id: selected.id } })}
                    >
                      <Button variant="outline" size="sm" className="text-muted-foreground hover:text-destructive">
                        <Trash2 className="mr-2 h-4 w-4" /> Remover
                      </Button>
                    </ConfirmAction>
                  </div>
                  <Separator />
                  <div className="space-y-2">
                    <h3 className="text-sm font-medium">Destinatários</h3>
                    <div className="space-y-2">
                      {(detailQuery.data?.recipients ?? []).map((recipient: any) => (
                        <div key={recipient.id} className="rounded-md border p-3 text-sm">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-medium">{recipient.contacts?.name || recipient.contacts?.phone || "Contato"}</div>
                              <div className="text-xs text-muted-foreground">{recipient.contacts?.phone}</div>
                            </div>
                            <Badge variant="outline">{recipientStatusLabel(recipient.status)}</Badge>
                          </div>
                          <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{recipient.resolved_message}</p>
                          {recipient.error_message && <p className="mt-2 text-xs text-destructive">{recipient.error_message}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-sm text-muted-foreground">Campanha não encontrada.</div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}

function CampaignRow({ campaign, selected, onSelect, onCancel }: { campaign: Campaign; selected: boolean; onSelect: () => void; onCancel: () => void }) {
  const progress = progressValue(campaign);
  return (
    <TableRow className={selected ? "bg-muted/60" : undefined} onClick={onSelect}>
      <TableCell>
        <div className="font-medium">{campaign.name}</div>
        <div className="text-xs text-muted-foreground">
          {campaign.instances?.name || "Instância"} · {campaign.templates?.name || "Mensagem manual"}
        </div>
      </TableCell>
      <TableCell><StatusBadge status={campaign.status} /></TableCell>
      <TableCell className="min-w-48">
        <div className="mb-1 flex justify-between text-xs text-muted-foreground">
          <span className="tabular-nums">{campaign.sent_count ?? 0}/{campaign.total_recipients ?? 0} · {progress}%</span>
          <span className={(campaign.error_count ?? 0) > 0 ? "text-destructive" : undefined}>
            {plural(campaign.error_count ?? 0, "erro", "erros")}
          </span>
        </div>
        <Progress value={progress} className="h-2" />
      </TableCell>
      <TableCell className="text-sm text-muted-foreground">{formatDate(campaign.scheduled_at)}</TableCell>
      <TableCell className="text-right">
        {["draft", "scheduled", "running", "paused"].includes(campaign.status) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              onCancel();
            }}
          >
            Cancelar
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
}

function CampaignForm({
  contacts,
  instances,
  tags,
  templates,
  loading,
  onSubmit,
}: {
  contacts: Array<{ id: string; name: string | null; phone: string }>;
  instances: Array<{ id: string; name: string }>;
  tags: Array<{ id: string; name: string }>;
  templates: Array<{ id: string; name: string; body: string }>;
  loading: boolean;
  onSubmit: (payload: any) => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [instanceId, setInstanceId] = useState("");
  const [templateId, setTemplateId] = useState("manual");
  const [message, setMessage] = useState("");
  const [recipientType, setRecipientType] = useState<"all" | "tag" | "manual">("all");
  const [tagId, setTagId] = useState("");
  const [selectedContacts, setSelectedContacts] = useState<string[]>([]);
  const [scheduledAt, setScheduledAt] = useState("");
  const [delayMin, setDelayMin] = useState(10);
  const [delayMax, setDelayMax] = useState(30);
  const [dailyLimit, setDailyLimit] = useState(500);
  const [windowStart, setWindowStart] = useState("08:00");
  const [windowEnd, setWindowEnd] = useState("20:00");
  const [contactSearch, setContactSearch] = useState("");

  const filteredContacts = contacts.filter((contact) => {
    const term = contactSearch.trim().toLowerCase();
    if (!term) return true;
    return contact.name?.toLowerCase().includes(term) || contact.phone.includes(term);
  });
  const selectedTemplate = templates.find((template) => template.id === templateId);

  function submit() {
    onSubmit({
      name,
      description: description || null,
      instance_id: instanceId,
      template_id: templateId === "manual" ? null : templateId,
      message: templateId === "manual" ? message : null,
      recipient_type: recipientType,
      recipient_tag_id: recipientType === "tag" ? tagId : null,
      contact_ids: recipientType === "manual" ? selectedContacts : null,
      scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : null,
      delay_min: delayMin,
      delay_max: delayMax,
      daily_limit: dailyLimit,
      allowed_start_time: windowStart || null,
      allowed_end_time: windowEnd || null,
    });
  }

  return (
    <DialogContent className="max-h-[90vh] overflow-auto sm:max-w-3xl">
      <DialogHeader><DialogTitle>Nova campanha</DialogTitle></DialogHeader>
      <Tabs defaultValue="setup" className="space-y-4">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="setup">Configuração</TabsTrigger>
          <TabsTrigger value="audience">Público</TabsTrigger>
          <TabsTrigger value="schedule">Agendamento</TabsTrigger>
        </TabsList>

        <TabsContent value="setup" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label>Nome</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Black Friday VIP" />
            </div>
            <div className="space-y-2">
              <Label>Instância</Label>
              <Select value={instanceId} onValueChange={setInstanceId}>
                <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>{instances.map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label>Descrição</Label>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Objetivo ou observação interna" />
          </div>
          <div className="space-y-2">
            <Label>Modelo</Label>
            <Select value={templateId} onValueChange={setTemplateId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="manual">Mensagem manual</SelectItem>
                {templates.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {templateId === "manual" ? (
            <div className="space-y-2">
              <Label>Mensagem</Label>
              <Textarea rows={6} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Use {{nome}} e {{telefone}} para personalizar." />
            </div>
          ) : (
            <div className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">{selectedTemplate?.body}</div>
          )}
        </TabsContent>

        <TabsContent value="audience" className="space-y-4">
          <div className="space-y-2">
            <Label>Destinatários</Label>
            <Select value={recipientType} onValueChange={(v: "all" | "tag" | "manual") => setRecipientType(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os contatos</SelectItem>
                <SelectItem value="tag">Por tag</SelectItem>
                <SelectItem value="manual">Seleção manual</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {recipientType === "tag" && (
            <div className="space-y-2">
              <Label>Tag</Label>
              <Select value={tagId} onValueChange={setTagId}>
                <SelectTrigger><SelectValue placeholder="Selecione uma tag" /></SelectTrigger>
                <SelectContent>{tags.map((tag) => <SelectItem key={tag.id} value={tag.id}>{tag.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          {recipientType === "manual" && (
            <div className="space-y-3">
              <Input placeholder="Buscar contato..." value={contactSearch} onChange={(e) => setContactSearch(e.target.value)} />
              <div className="max-h-72 overflow-auto rounded-md border">
                {filteredContacts.map((contact) => (
                  <label key={contact.id} className="flex cursor-pointer items-center gap-3 border-b p-3 text-sm last:border-b-0">
                    <input
                      type="checkbox"
                      checked={selectedContacts.includes(contact.id)}
                      onChange={(e) =>
                        setSelectedContacts((prev) => (e.target.checked ? [...prev, contact.id] : prev.filter((id) => id !== contact.id)))
                      }
                    />
                    <span className="flex-1"><strong>{contact.name || contact.phone}</strong><br /><span className="text-xs text-muted-foreground">{contact.phone}</span></span>
                  </label>
                ))}
              </div>
              <div className="text-xs text-muted-foreground">{selectedContacts.length} selecionados</div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="schedule" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label>Início</Label>
              <Input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Limite diário</Label>
              <Input type="number" min={1} value={dailyLimit} onChange={(e) => setDailyLimit(Number(e.target.value))} />
            </div>
            <div className="space-y-2">
              <Label>Intervalo mínimo (min.)</Label>
              <Input type="number" min={0} value={delayMin} onChange={(e) => setDelayMin(Number(e.target.value))} />
            </div>
            <div className="space-y-2">
              <Label>Intervalo máximo (min.)</Label>
              <Input type="number" min={0} value={delayMax} onChange={(e) => setDelayMax(Number(e.target.value))} />
            </div>
            <div className="space-y-2">
              <Label>Enviar a partir de</Label>
              <Input type="time" value={windowStart} onChange={(e) => setWindowStart(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Enviar até</Label>
              <Input type="time" value={windowEnd} onChange={(e) => setWindowEnd(e.target.value)} />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Fora desse horário ou depois do limite diário, os envios continuam no dia seguinte. Deixe os horários em
            branco para enviar a qualquer hora.
          </p>
          <Button disabled={loading} className="w-full" onClick={submit}>
            <Send className="mr-2 h-4 w-4" /> {loading ? "Criando..." : "Criar campanha"}
          </Button>
        </TabsContent>
      </Tabs>
    </DialogContent>
  );
}

function StatusBadge({ status }: { status: string }) {
  const entry = statusMap[status] ?? statusMap.draft;
  const Icon = entry.icon;
  return <Badge className={entry.className}><Icon className="mr-1 h-3 w-3" />{entry.label}</Badge>;
}

function CampaignProgress({ campaign }: { campaign: { sent_count: number | null; total_recipients: number | null; error_count: number | null } }) {
  return (
    <div className="space-y-2 rounded-md border p-3">
      <div className="flex justify-between text-sm"><span>Progresso</span><span>{Math.round(progressValue(campaign))}%</span></div>
      <Progress value={progressValue(campaign)} className="h-2" />
      <div className="grid grid-cols-3 gap-2 text-center text-xs text-muted-foreground">
        <div><strong className="block text-foreground">{campaign.total_recipients ?? 0}</strong>Total</div>
        <div><strong className="block text-foreground">{campaign.sent_count ?? 0}</strong>Enviados</div>
        <div><strong className="block text-foreground">{campaign.error_count ?? 0}</strong>Erros</div>
      </div>
    </div>
  );
}

function progressValue(campaign: { sent_count?: number | null; total_recipients?: number | null }) {
  if (!campaign.total_recipients) return 0;
  return Math.min(100, Math.round(((campaign.sent_count ?? 0) / campaign.total_recipients) * 100));
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}