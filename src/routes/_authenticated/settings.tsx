import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Building2, Loader2, Upload } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/components/auth-provider";
import { supabase } from "@/integrations/supabase/client";
import { getMyCompany, updateMyCompany } from "@/lib/company.functions";
import { CompaniesCard } from "@/components/companies-card";

import { getPlatformSettings, updatePlatformSettings, clearPlatformEvolution } from "@/lib/platform.functions";

export const Route = createFileRoute("/_authenticated/settings")({ component: SettingsPage });

function SettingsPage() {
  const { profile, hasAnyRole, loading } = useAuth();
  const qc = useQueryClient();
  const getFn = useServerFn(getMyCompany);
  const updateFn = useServerFn(updateMyCompany);

  const { data, isLoading } = useQuery({
    queryKey: ["my-company"],
    queryFn: () => getFn() as Promise<{ company: { id: string; name: string; cnpj: string | null; address: string | null; logo_url: string | null; plan: string } | null; role: string }>,
  });

  const [form, setForm] = useState({ name: "", cnpj: "", address: "", logo_url: "" });
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (data?.company) {
      setForm({
        name: data.company.name ?? "",
        cnpj: data.company.cnpj ?? "",
        address: data.company.address ?? "",
        logo_url: data.company.logo_url ?? "",
      });
    }
  }, [data?.company]);

  const update = useMutation({
    mutationFn: (payload: typeof form) =>
      updateFn({
        data: {
          name: payload.name,
          cnpj: payload.cnpj || null,
          address: payload.address || null,
          logo_url: payload.logo_url || null,
        },
      }),
    onSuccess: () => {
      toast.success("Configurações salvas");
      void qc.invalidateQueries({ queryKey: ["my-company"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  async function handleLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !profile?.company_id) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Logo deve ter no máximo 2MB");
      return;
    }
    setUploading(true);
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "png";
    const path = `${profile.company_id}/logo-${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage.from("logos").upload(path, file, {
      upsert: true,
      contentType: file.type,
    });
    if (upErr) {
      setUploading(false);
      toast.error(upErr.message);
      return;
    }
    const { data: signed } = await supabase.storage.from("logos").createSignedUrl(path, 60 * 60 * 24 * 365);
    setUploading(false);
    if (signed?.signedUrl) {
      setForm((f) => ({ ...f, logo_url: signed.signedUrl }));
      toast.success("Logo enviado. Clique em salvar para confirmar.");
    }
  }

  if (loading) return null;
  if (!hasAnyRole(["super_admin", "admin"])) return <Navigate to="/dashboard" replace />;

  return (
    <AppShell title="Configurações">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Configurações da empresa</h2>
          <p className="text-sm text-muted-foreground">Dados cadastrais e identidade visual.</p>
        </div>

        {isLoading ? (
          <div className="grid place-items-center py-20">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : (
          <>
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Dados gerais</CardTitle>
                    <CardDescription>Estas informações aparecem para sua equipe.</CardDescription>
                  </div>
                  <Badge variant="outline" className="capitalize">{data?.company?.plan ?? "free"}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="flex items-center gap-4">
                  <div className="grid h-20 w-20 place-items-center overflow-hidden rounded-xl border bg-muted">
                    {form.logo_url ? (
                      <img src={form.logo_url} alt="Logo" className="h-full w-full object-contain" />
                    ) : (
                      <Building2 className="h-8 w-8 text-muted-foreground" />
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="logo">Logotipo</Label>
                    <div className="flex items-center gap-2">
                      <Button asChild size="sm" variant="outline" disabled={uploading}>
                        <label htmlFor="logo" className="cursor-pointer">
                          {uploading ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          ) : (
                            <Upload className="mr-2 h-4 w-4" />
                          )}
                          Enviar imagem
                        </label>
                      </Button>
                      <input
                        id="logo"
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        className="hidden"
                        onChange={handleLogo}
                      />
                      <span className="text-xs text-muted-foreground">PNG, JPG ou SVG, máx. 2MB</span>
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="name">Nome da empresa</Label>
                    <Input
                      id="name"
                      value={form.name}
                      onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                      maxLength={120}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="cnpj">CNPJ</Label>
                    <Input
                      id="cnpj"
                      value={form.cnpj}
                      onChange={(e) => setForm((f) => ({ ...f, cnpj: e.target.value }))}
                      placeholder="00.000.000/0000-00"
                      maxLength={20}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="address">Endereço</Label>
                  <Textarea
                    id="address"
                    value={form.address}
                    onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                    rows={2}
                    maxLength={255}
                  />
                </div>

                <div className="flex justify-end">
                  <Button onClick={() => update.mutate(form)} disabled={update.isPending || form.name.trim().length < 2}>
                    {update.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Salvar alterações
                  </Button>
                </div>
              </CardContent>
            </Card>

            <CompaniesCard />

            <EvolutionCredentialsCard />


          </>
        )}
      </div>
    </AppShell>
  );
}

function EvolutionCredentialsCard() {
  const { hasRole } = useAuth();
  const qc = useQueryClient();
  const getFn = useServerFn(getPlatformSettings);
  const updateFn = useServerFn(updatePlatformSettings);
  const clearFn = useServerFn(clearPlatformEvolution);
  const isSuper = hasRole("super_admin");

  const { data, isLoading } = useQuery({
    queryKey: ["platform-settings"],
    queryFn: () => getFn() as Promise<{ evolution_url: string; evolution_api_key: string; configured: boolean; updated_at: string | null }>,
    enabled: isSuper,
  });

  const [url, setUrl] = useState("");
  const [key, setKey] = useState("");
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    if (data) {
      setUrl(data.evolution_url ?? "");
      setKey(data.evolution_api_key ?? "");
    }
  }, [data]);

  const save = useMutation({
    mutationFn: () => updateFn({ data: { evolution_url: url.trim(), evolution_api_key: key.trim() } }),
    onSuccess: () => {
      toast.success("Credenciais Evolution salvas");
      void qc.invalidateQueries({ queryKey: ["platform-settings"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const clear = useMutation({
    mutationFn: () => clearFn(),
    onSuccess: () => {
      toast.success("Credenciais removidas");
      setUrl("");
      setKey("");
      void qc.invalidateQueries({ queryKey: ["platform-settings"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!isSuper) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Integração Evolution API</CardTitle>
          <CardDescription>Apenas o super administrador pode editar as credenciais globais.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>Integração Evolution API</CardTitle>
            <CardDescription>Credenciais globais da plataforma. Aplicam-se a todas as empresas.</CardDescription>
          </div>
          <Badge variant={data?.configured ? "default" : "outline"}>
            {data?.configured ? "Configurada" : "Não configurada"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <div className="grid place-items-center py-6"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
        ) : (
          <>
            <div className="space-y-2">
              <Label htmlFor="evo_url">URL da API</Label>
              <Input id="evo_url" placeholder="https://evolution.seu-host.com" value={url} onChange={(e) => setUrl(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="evo_key">API Key</Label>
              <div className="flex gap-2">
                <Input id="evo_key" type={showKey ? "text" : "password"} value={key} onChange={(e) => setKey(e.target.value)} placeholder="sua-api-key" />
                <Button type="button" variant="outline" size="sm" onClick={() => setShowKey((v) => !v)}>{showKey ? "Ocultar" : "Mostrar"}</Button>
              </div>
            </div>
            <div className="flex justify-between">
              <Button variant="ghost" onClick={() => clear.mutate()} disabled={clear.isPending || (!url && !key)}>
                Remover credenciais
              </Button>
              <Button onClick={() => save.mutate()} disabled={save.isPending || !url.trim() || !key.trim()}>
                {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Salvar
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

