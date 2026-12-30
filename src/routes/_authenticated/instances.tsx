import { createFileRoute } from "@tanstack/react-router";
import { ConfirmAction } from "@/components/confirm-action";
import { friendlyError } from "@/lib/friendly-error";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Smartphone,
  Plus,
  QrCode,
  RefreshCw,
  Power,
  Trash2,
  Loader2,
  CheckCircle2,
  CircleAlert,
  Clock,
  Webhook,
  Copy,
  PlayCircle,
  KeyRound,
  ShieldCheck,
} from "lucide-react";
import { AppShell, PageHeader } from "@/components/app-shell";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useAuth } from "@/components/auth-provider";
import {
  listInstances,
  createInstance,
  getInstanceQR,
  refreshInstanceStatus,
  disconnectInstance,
  deleteInstance,
  configureWebhook,
  createMetaInstance,
  updateMetaCredentials,
  getMetaWebhookInfo,
} from "@/lib/instances.functions";
import { getWebhookInfo, listWebhookEvents, testWebhook } from "@/lib/webhooks.functions";

export const Route = createFileRoute("/_authenticated/instances")({ component: InstancesPage });

type InstanceRow = {
  id: string;
  name: string;
  instance_name: string;
  status: string;
  phone_number: string | null;
  last_activity: string | null;
  webhook_last_event_at: string | null;
  created_at: string;
  provider: "evolution" | "meta";
  meta_phone_number_id: string | null;
  meta_waba_id: string | null;
  meta_display_phone: string | null;
};

type MetaForm = { name: string; phone_number_id: string; waba_id: string; access_token: string };
const EMPTY_META: MetaForm = { name: "", phone_number_id: "", waba_id: "", access_token: "" };

function ProviderBadge({ provider }: { provider: string }) {
  return provider === "meta" ? (
    <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary">
      <ShieldCheck className="mr-1 h-3 w-3" /> API oficial
    </Badge>
  ) : (
    <Badge variant="outline" className="text-muted-foreground">
      <QrCode className="mr-1 h-3 w-3" /> QR (Evolution)
    </Badge>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <div className="flex items-center gap-2">
        <Input readOnly value={value} className="font-mono text-xs" />
        <Button
          size="sm"
          variant="outline"
          disabled={!value}
          onClick={() => {
            navigator.clipboard.writeText(value);
            toast.success(`${label} copiado`);
          }}
        >
          <Copy className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function MetaFields({ form, setForm, withName }: { form: MetaForm; setForm: (f: MetaForm) => void; withName: boolean }) {
  const set = (k: keyof MetaForm) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  return (
    <div className="space-y-3">
      {withName && (
        <div className="space-y-1">
          <Label htmlFor="meta-name">Nome</Label>
          <Input id="meta-name" value={form.name} onChange={set("name")} placeholder="Ex: Comercial oficial" maxLength={60} />
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="meta-pnid">Phone Number ID</Label>
          <Input id="meta-pnid" value={form.phone_number_id} onChange={set("phone_number_id")} inputMode="numeric" placeholder="1234567890" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="meta-waba">WhatsApp Business Account ID</Label>
          <Input id="meta-waba" value={form.waba_id} onChange={set("waba_id")} inputMode="numeric" placeholder="1234567890" />
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="meta-token">Token de acesso permanente (usuário do sistema)</Label>
        <Input id="meta-token" type="password" autoComplete="off" value={form.access_token} onChange={set("access_token")} placeholder="EAAG..." />
        <p className="text-[11px] text-muted-foreground">
          Os IDs ficam em developers.facebook.com → seu app → WhatsApp → Configuração da API. O token é validado na Meta antes de salvar.
        </p>
      </div>
    </div>
  );
}

const metaFormValid = (f: MetaForm, withName: boolean) =>
  (!withName || f.name.trim().length >= 2) && /^\d{5,}$/.test(f.phone_number_id.trim()) && /^\d{5,}$/.test(f.waba_id.trim()) && f.access_token.trim().length >= 20;

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string; icon: typeof CheckCircle2 }> = {
    connected: { label: "Conectado", cls: "bg-success/15 text-success border-success/30", icon: CheckCircle2 },
    connecting: { label: "Conectando", cls: "bg-warning/15 text-warning border-warning/30", icon: Clock },
    disconnected: { label: "Desconectado", cls: "bg-muted text-muted-foreground border-border", icon: CircleAlert },
  };
  const cfg = map[status] ?? map.disconnected;
  const Icon = cfg.icon;
  return (
    <Badge variant="outline" className={cfg.cls}>
      <Icon className="mr-1 h-3 w-3" /> {cfg.label}
    </Badge>
  );
}

function WebhookStatusBadge({ at }: { at: string | null }) {
  if (!at) return <Badge variant="outline" title="O WhatsApp ainda não enviou nenhum evento para o Zapin" className="bg-muted text-muted-foreground border-border"><Webhook className="mr-1 h-3 w-3" />Sem eventos</Badge>;
  const mins = (Date.now() - new Date(at).getTime()) / 60000;
  if (mins < 10) return <Badge variant="outline" title="Recebendo eventos (último há menos de 10 min)" className="bg-success/15 text-success border-success/30"><Webhook className="mr-1 h-3 w-3" />Ativo</Badge>;
  if (mins < 60 * 24) return <Badge variant="outline" title={`Sem eventos há ${Math.round(mins >= 60 ? mins / 60 : mins)} ${mins >= 60 ? "h" : "min"}. Normal fora do horário de movimento.`} className="bg-warning/15 text-warning border-warning/30"><Webhook className="mr-1 h-3 w-3" />Ocioso</Badge>;
  return <Badge variant="outline" title="Sem eventos há mais de 24 h. Verifique a conexão do número." className="bg-muted text-muted-foreground border-border"><Webhook className="mr-1 h-3 w-3" />Inativo</Badge>;
}



function InstancesPage() {
  const { hasAnyRole } = useAuth();
  const canManage = hasAnyRole(["super_admin", "admin"]);
  const qc = useQueryClient();
  const listFn = useServerFn(listInstances);
  const createFn = useServerFn(createInstance);
  const qrFn = useServerFn(getInstanceQR);
  const refreshFn = useServerFn(refreshInstanceStatus);
  const disconnectFn = useServerFn(disconnectInstance);
  const deleteFn = useServerFn(deleteInstance);
  const webhookFn = useServerFn(configureWebhook);
  const wInfoFn = useServerFn(getWebhookInfo);
  const wEventsFn = useServerFn(listWebhookEvents);
  const wTestFn = useServerFn(testWebhook);
  const createMetaFn = useServerFn(createMetaInstance);
  const updateMetaFn = useServerFn(updateMetaCredentials);
  const metaInfoFn = useServerFn(getMetaWebhookInfo);

  const { data: instances = [], isLoading } = useQuery({
    queryKey: ["instances"],
    queryFn: () => listFn() as Promise<InstanceRow[]>,
    refetchInterval: 15000,
  });

  const { data: webhookInfo } = useQuery({
    queryKey: ["webhook-info"],
    queryFn: () => wInfoFn(),
  });

  const { data: webhookEvents = [] } = useQuery({
    queryKey: ["webhook-events"],
    queryFn: () => wEventsFn({ data: { limit: 30 } }),
    refetchInterval: 10000,
  });


  const { data: metaInfo } = useQuery({
    queryKey: ["meta-webhook-info"],
    queryFn: () => metaInfoFn(),
    enabled: canManage,
  });

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [provider, setProvider] = useState<"evolution" | "meta">("evolution");
  const [metaForm, setMetaForm] = useState<MetaForm>(EMPTY_META);
  const [credsInstance, setCredsInstance] = useState<InstanceRow | null>(null);
  const [credsForm, setCredsForm] = useState<MetaForm>(EMPTY_META);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrInstance, setQrInstance] = useState<InstanceRow | null>(null);
  const [qrImage, setQrImage] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: (name: string) => createFn({ data: { name } }),
    onSuccess: (res) => {
      toast.success("Instância criada");
      setCreateOpen(false);
      setNewName("");
      void qc.invalidateQueries({ queryKey: ["instances"] });
      if (res.qrcode) {
        setQrImage(res.qrcode);
        setQrInstance(res.instance as InstanceRow);
        setQrOpen(true);
      }
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const createMeta = useMutation({
    mutationFn: (f: MetaForm) => createMetaFn({ data: f }),
    onSuccess: (res) => {
      toast.success(res.verified_name ? `Instância criada: ${res.verified_name}` : "Instância da Meta criada");
      setCreateOpen(false);
      setMetaForm(EMPTY_META);
      void qc.invalidateQueries({ queryKey: ["instances"] });
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const updateCreds = useMutation({
    mutationFn: (f: MetaForm & { id: string }) => updateMetaFn({ data: f }),
    onSuccess: () => {
      toast.success("Credenciais da Meta atualizadas");
      setCredsInstance(null);
      void qc.invalidateQueries({ queryKey: ["instances"] });
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const openQr = useMutation({
    mutationFn: (inst: InstanceRow) => qrFn({ data: { id: inst.id } }),
    onSuccess: (res, inst) => {
      if (res.status === "connected") {
        void qc.invalidateQueries({ queryKey: ["instances"] });
        setQrOpen(false);
        toast.success(`"${inst.name}" já está conectada`, { description: "Para trocar de celular, desconecte antes." });
        return;
      }
      setQrInstance(inst);
      setQrImage(res.qrcode);
      setQrOpen(true);
      void qc.invalidateQueries({ queryKey: ["instances"] });
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  // Com a janela aberta, relê o código (ele vence em segundos) e fecha sozinha ao conectar.
  const { data: qrLive } = useQuery({
    queryKey: ["instance-qr", qrInstance?.id, qrOpen],
    queryFn: () => qrFn({ data: { id: qrInstance!.id, renew: true } }),
    enabled: qrOpen && !!qrInstance && !openQr.isPending,
    refetchInterval: 4000,
    gcTime: 0,
    retry: false,
  });
  useEffect(() => {
    if (!qrOpen || !qrLive) return;
    if (qrLive.status === "connected") {
      setQrOpen(false);
      toast.success(`"${qrInstance?.name ?? "Instância"}" conectada`);
      void qc.invalidateQueries({ queryKey: ["instances"] });
    } else if (qrLive.qrcode || qrLive.status === "disconnected") {
      setQrImage(qrLive.qrcode);
    }
  }, [qrLive, qrOpen, qrInstance?.name, qc]);
  const qrExpired = !qrImage && !openQr.isPending && qrLive?.status === "disconnected";

  const refresh = useMutation({
    mutationFn: (id: string) => refreshFn({ data: { id } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["instances"] });
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const nameOf = (id: string) => instances.find((i) => i.id === id)?.name ?? "instância";

  const disconnect = useMutation({
    mutationFn: (id: string) => disconnectFn({ data: { id } }),
    onSuccess: (_res, id) => {
      toast.success(`"${nameOf(id)}" desconectada`);
      void qc.invalidateQueries({ queryKey: ["instances"] });
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: (_res, id) => {
      toast.success(`"${nameOf(id)}" removida`);
      void qc.invalidateQueries({ queryKey: ["instances"] });
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const configWebhook = useMutation({
    mutationFn: (id: string) => webhookFn({ data: { id } }),
    onSuccess: (_res, id) => toast.success(`Webhook configurado para "${nameOf(id)}"`),
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });

  const testWh = useMutation({
    mutationFn: (id: string) => wTestFn({ data: { instance_id: id } }),
    onSuccess: (res, id) => {
      if (res.ok) toast.success(`Webhook OK em "${nameOf(id)}" (${res.status})`);
      else toast.error(`Webhook falhou em "${nameOf(id)}" (${res.status})`);
      void qc.invalidateQueries({ queryKey: ["webhook-events"] });
      void qc.invalidateQueries({ queryKey: ["instances"] });
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });


  const copyUrl = () => {
    if (!webhookInfo?.url) return;
    navigator.clipboard.writeText(webhookInfo.url);
    toast.success("URL copiada");
  };


  return (
    <AppShell title="Instâncias">
      <div className="space-y-6">
        <PageHeader
          title="Instâncias do WhatsApp"
          description="Conecte números por QR Code (Evolution API) ou pela API oficial da Meta (WhatsApp Cloud API)."
          actions={
            canManage && (
              <Button onClick={() => setCreateOpen(true)} size="sm">
                <Plus className="mr-2 h-4 w-4" /> Nova instância
              </Button>
            )
          }
        />

        {isLoading ? (
          <div className="grid place-items-center py-20">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : instances.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <div className="grid h-12 w-12 place-items-center rounded-full bg-primary/10 text-primary">
                <Smartphone className="h-6 w-6" />
              </div>
              <div>
                <p className="font-medium">Nenhuma instância ainda</p>
                <p className="text-sm text-muted-foreground">
                  Crie sua primeira instância para conectar um número.
                </p>
              </div>
              {canManage && (
                <Button onClick={() => setCreateOpen(true)} size="sm">
                  <Plus className="mr-2 h-4 w-4" /> Criar instância
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {instances.map((inst) => (
              <Card key={inst.id} className="overflow-hidden">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle className="truncate text-base">{inst.name}</CardTitle>
                      <CardDescription className="truncate font-mono text-xs">
                        {inst.instance_name}
                      </CardDescription>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <ProviderBadge provider={inst.provider} />
                      <StatusBadge status={inst.status} />
                      <WebhookStatusBadge at={inst.webhook_last_event_at} />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="text-xs text-muted-foreground">
                    {inst.meta_display_phone || inst.phone_number ? (
                      <span className="font-medium text-foreground">{inst.meta_display_phone || inst.phone_number}</span>
                    ) : (
                      "Sem número conectado"
                    )}
                  </div>
                  {inst.webhook_last_event_at && (
                    <p className="text-xs text-muted-foreground">
                      Último evento: {new Date(inst.webhook_last_event_at).toLocaleString("pt-BR")}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    {(() => {
                      // Loading isolado por instância: só o card clicado mostra carregando.
                      const qrBusy = openQr.isPending && openQr.variables?.id === inst.id;
                      const refreshBusy = refresh.isPending && refresh.variables === inst.id;
                      const webhookBusy = configWebhook.isPending && configWebhook.variables === inst.id;
                      const testBusy = testWh.isPending && testWh.variables === inst.id;
                      const disconnectBusy = disconnect.isPending && disconnect.variables === inst.id;
                      const removeBusy = remove.isPending && remove.variables === inst.id;
                      const isMeta = inst.provider === "meta";
                      return (
                        <>
                          {isMeta && canManage && (
                            <Button
                              size="sm"
                              variant="default"
                              onClick={() => {
                                setCredsInstance(inst);
                                setCredsForm({
                                  name: inst.name,
                                  phone_number_id: inst.meta_phone_number_id ?? "",
                                  waba_id: inst.meta_waba_id ?? "",
                                  access_token: "",
                                });
                              }}
                            >
                              <KeyRound className="mr-1.5 h-3.5 w-3.5" /> Credenciais
                            </Button>
                          )}
                          {!isMeta && (
                          <Button
                            size="sm"
                            variant="default"
                            onClick={() => openQr.mutate(inst)}
                            disabled={qrBusy}
                          >
                            {qrBusy ? (
                              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <QrCode className="mr-1.5 h-3.5 w-3.5" />
                            )}
                            {inst.status === "connected" ? "Reconectar" : "QR Code"}
                          </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => refresh.mutate(inst.id)}
                            disabled={refreshBusy}
                            title="Atualizar status desta instância"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${refreshBusy ? "animate-spin" : ""}`} />
                          </Button>
                          {canManage && !isMeta && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => configWebhook.mutate(inst.id)}
                              disabled={webhookBusy}
                              title="Reconfigurar webhook desta instância na Evolution"
                            >
                              {webhookBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Webhook className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          )}
                          {canManage && !isMeta && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => testWh.mutate(inst.id)}
                              disabled={testBusy}
                              title="Testar webhook desta instância (evento sintético)"
                            >
                              {testBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <PlayCircle className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          )}

                          {inst.status === "connected" && canManage && !isMeta && (
                            <ConfirmAction
                              title={`Desconectar "${inst.name}"?`}
                              description="O número para de enviar e receber mensagens no Zapin até ser conectado de novo pelo QR Code no celular."
                              confirmLabel="Desconectar"
                              onConfirm={() => disconnect.mutate(inst.id)}
                            >
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={disconnectBusy}
                              title="Desligar apenas esta instância"
                            >
                              {disconnectBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Power className="h-3.5 w-3.5" />
                              )}
                            </Button>
                            </ConfirmAction>
                          )}
                          {canManage && removeBusy && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin self-center text-destructive" />
                          )}
                        </>
                      );
                    })()}

                    {canManage && (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive">
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Remover instância?</AlertDialogTitle>
                            <AlertDialogDescription>
                              {inst.provider === "meta"
                                ? "Remove a instância do Zapin. O número continua cadastrado na sua conta da Meta."
                                : "Isso desconecta o número e remove a instância da Evolution. Esta ação não pode ser desfeita."}
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancelar</AlertDialogCancel>
                            <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={() => remove.mutate(inst.id)}>
                              Remover
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {/* Webhook URL + events */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Webhook className="h-4 w-4" /> Webhook da Evolution (QR Code)
            </CardTitle>
            <CardDescription>URL única para todas as instâncias desta plataforma.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2">
              <Input readOnly value={webhookInfo?.url ?? ""} className="font-mono text-xs" />
              <Button size="sm" variant="outline" onClick={copyUrl} disabled={!webhookInfo?.url}>
                <Copy className="h-4 w-4" />
              </Button>
            </div>
            <div>
              <p className="mb-2 text-xs font-medium uppercase text-muted-foreground">Últimos eventos</p>
              {webhookEvents.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nenhum evento recebido ainda.</p>
              ) : (
                <div className="max-h-72 space-y-1 overflow-y-auto rounded border">
                  {webhookEvents.map((e: any) => (
                    <div key={e.id} className="flex items-start gap-2 border-b px-3 py-2 text-xs last:border-0">
                      <span className={`mt-0.5 inline-block h-2 w-2 shrink-0 rounded-full ${e.success ? "bg-success" : "bg-destructive"}`} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-medium">{e.event_type}</span>
                          <span className="text-muted-foreground">{new Date(e.created_at).toLocaleString("pt-BR")}</span>
                        </div>
                        <div className="text-muted-foreground truncate">
                          {e.instance_name ?? "—"}
                          {e.error_message && <span className="text-destructive"> · {e.error_message}</span>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {canManage && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="h-4 w-4" /> Webhook da API oficial da Meta
              </CardTitle>
              <CardDescription>
                Cole estes dados no app da Meta: WhatsApp → Configuração → Webhook, e assine o campo <b>messages</b>.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {metaInfo && !metaInfo.app_configured && (
                <Alert>
                  <AlertDescription>
                    O app da Meta ainda não foi configurado pelo super administrador (Configurações → API oficial da Meta). Sem isso o webhook recusa os eventos.
                  </AlertDescription>
                </Alert>
              )}
              <CopyField label="URL de callback" value={metaInfo?.url ?? ""} />
              <CopyField label="Token de verificação" value={metaInfo?.verify_token ?? ""} />
            </CardContent>
          </Card>
        )}
      </div>

      {/* Create dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Nova instância</DialogTitle>
            <DialogDescription>
              {provider === "meta"
                ? "Número da API oficial da Meta (WhatsApp Cloud API). Não usa QR Code."
                : "Dê um nome de identificação. O número será vinculado ao escanear o QR Code."}
            </DialogDescription>
          </DialogHeader>
          <Tabs value={provider} onValueChange={(v) => setProvider(v as "evolution" | "meta")}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="evolution"><QrCode className="mr-1.5 h-3.5 w-3.5" /> QR Code (Evolution)</TabsTrigger>
              <TabsTrigger value="meta"><ShieldCheck className="mr-1.5 h-3.5 w-3.5" /> API oficial da Meta</TabsTrigger>
            </TabsList>
          </Tabs>
          {provider === "evolution" ? (
            <div className="space-y-2 py-2">
              <Label htmlFor="inst-name">Nome</Label>
              <Input
                id="inst-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ex: Comercial SP"
                maxLength={60}
              />
            </div>
          ) : (
            <div className="space-y-3 py-2">
              <MetaFields form={metaForm} setForm={setMetaForm} withName />
              {metaInfo && !metaInfo.app_configured && (
                <Alert>
                  <AlertDescription className="text-xs">
                    O app da Meta ainda não foi configurado (Configurações → API oficial da Meta). Você pode criar a instância, mas as mensagens recebidas só chegam depois disso.
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            {provider === "evolution" ? (
              <Button
                onClick={() => create.mutate(newName)}
                disabled={create.isPending || newName.trim().length < 2}
              >
                {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Criar
              </Button>
            ) : (
              <Button onClick={() => createMeta.mutate(metaForm)} disabled={createMeta.isPending || !metaFormValid(metaForm, true)}>
                {createMeta.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Validar e criar
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Meta credentials dialog */}
      <Dialog open={!!credsInstance} onOpenChange={(o) => !o && setCredsInstance(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Credenciais da Meta</DialogTitle>
            <DialogDescription>
              {credsInstance?.name}: informe o token novamente para salvar (por segurança ele não é exibido).
            </DialogDescription>
          </DialogHeader>
          <MetaFields form={credsForm} setForm={setCredsForm} withName={false} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCredsInstance(null)}>Cancelar</Button>
            <Button
              onClick={() => credsInstance && updateCreds.mutate({ ...credsForm, id: credsInstance.id })}
              disabled={updateCreds.isPending || !metaFormValid(credsForm, false)}
            >
              {updateCreds.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Validar e salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* QR dialog */}
      <Dialog open={qrOpen} onOpenChange={setQrOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Escaneie o QR Code</DialogTitle>
            <DialogDescription>
              Abra WhatsApp → Aparelhos conectados → Conectar aparelho. O código se renova sozinho e a janela fecha ao conectar.
              {qrInstance && <span className="block mt-1 font-medium text-foreground">{qrInstance.name}</span>}
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-center py-4">
            {qrImage ? (
              <img
                src={qrImage.startsWith("data:") ? qrImage : `data:image/png;base64,${qrImage}`}
                alt="QR Code"
                className="h-64 w-64 rounded-lg border bg-white p-2"
              />
            ) : qrExpired ? (
              <div className="flex h-64 w-64 flex-col items-center justify-center gap-2 rounded-lg border bg-muted px-4 text-center text-sm text-muted-foreground">
                O código venceu. Clique em Gerar novo código.
              </div>
            ) : (
              <div className="flex h-64 w-64 flex-col items-center justify-center gap-2 rounded-lg border bg-muted text-center text-sm text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" />
                Gerando QR Code...
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => qrInstance && openQr.mutate(qrInstance)}
              disabled={openQr.isPending}
            >
              <RefreshCw className={`mr-2 h-4 w-4 ${openQr.isPending ? "animate-spin" : ""}`} />
              Gerar novo código
            </Button>
            <Button onClick={() => setQrOpen(false)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
