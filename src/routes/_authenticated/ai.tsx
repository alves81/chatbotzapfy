import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Sparkles, Save } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getAiConfig, updateAiConfig } from "@/lib/ai.functions";

export const Route = createFileRoute("/_authenticated/ai")({ component: Page });

const MODELS = [
  { value: "google/gemini-2.5-flash", label: "Gemini 2.5 Flash (rápido, grátis até 06/10/2025)" },
  { value: "google/gemini-2.5-flash-lite", label: "Gemini 2.5 Flash Lite (mais barato)" },
  { value: "google/gemini-2.5-pro", label: "Gemini 2.5 Pro (mais capaz)" },
  { value: "openai/gpt-5-mini", label: "GPT-5 mini" },
  { value: "openai/gpt-5", label: "GPT-5" },
];

function Page() {
  const fetchCfg = useServerFn(getAiConfig);
  const saveCfg = useServerFn(updateAiConfig);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["ai-config"], queryFn: () => fetchCfg() });

  const [form, setForm] = useState({
    enabled: false,
    agent_name: "Assistente IA",
    default_model: "google/gemini-2.5-flash",
    system_prompt: "",
    temperature: 0.7,
    max_tokens: 512,
    history_limit: 10,
  });

  useEffect(() => {
    if (data) {
      setForm({
        enabled: !!data.enabled,
        agent_name: data.agent_name ?? "Assistente IA",
        default_model: data.default_model ?? "google/gemini-2.5-flash",
        system_prompt: data.system_prompt ?? "",
        temperature: Number(data.temperature ?? 0.7),
        max_tokens: Number(data.max_tokens ?? 512),
        history_limit: Number(data.history_limit ?? 10),
      });
    }
  }, [data]);

  const mut = useMutation({
    mutationFn: (payload: typeof form) => saveCfg({ data: payload }),
    onSuccess: () => {
      toast.success("Configurações salvas");
      qc.invalidateQueries({ queryKey: ["ai-config"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Erro ao salvar"),
  });

  return (
    <AppShell title="IA">
      <div className="mx-auto w-full max-w-3xl space-y-6">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-md bg-primary/10 text-primary">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold">Agente de IA</h1>
            <p className="text-sm text-muted-foreground">
              Quando nenhum chatbot corresponder à mensagem recebida, a IA responde automaticamente.
            </p>
          </div>
        </div>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-4">
              <div>
                <CardTitle>Status</CardTitle>
                <CardDescription>Ligar ou desligar respostas automáticas.</CardDescription>
              </div>
              <Switch
                checked={form.enabled}
                onCheckedChange={(v) => setForm((f) => ({ ...f, enabled: v }))}
                disabled={isLoading}
              />
            </div>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Agente</CardTitle>
            <CardDescription>Identidade e comportamento da IA.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="agent_name">Nome do agente</Label>
              <Input
                id="agent_name"
                value={form.agent_name}
                onChange={(e) => setForm((f) => ({ ...f, agent_name: e.target.value }))}
                placeholder="Ex.: Sofia, atendente da Zapfy"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="model">Modelo</Label>
              <Select
                value={form.default_model}
                onValueChange={(v) => setForm((f) => ({ ...f, default_model: v }))}
              >
                <SelectTrigger id="model">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MODELS.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="prompt">Prompt / Persona</Label>
              <Textarea
                id="prompt"
                rows={8}
                value={form.system_prompt}
                onChange={(e) => setForm((f) => ({ ...f, system_prompt: e.target.value }))}
                placeholder="Descreva o papel, o tom e as regras do agente..."
              />
              <p className="text-xs text-muted-foreground">
                Dica: use variáveis como <code>{"{{nome}}"}</code> não são substituídas aqui — o
                agente recebe o histórico da conversa como contexto.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Parâmetros</CardTitle>
            <CardDescription>Ajustes finos de geração.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Temperatura</Label>
                <span className="text-sm text-muted-foreground">{form.temperature.toFixed(2)}</span>
              </div>
              <Slider
                min={0}
                max={2}
                step={0.05}
                value={[form.temperature]}
                onValueChange={([v]) => setForm((f) => ({ ...f, temperature: v }))}
              />
              <p className="text-xs text-muted-foreground">
                Baixa = mais objetiva. Alta = mais criativa.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="max_tokens">Máx. tokens por resposta</Label>
                <Input
                  id="max_tokens"
                  type="number"
                  min={64}
                  max={4096}
                  value={form.max_tokens}
                  onChange={(e) => setForm((f) => ({ ...f, max_tokens: Number(e.target.value) }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="history_limit">Mensagens de histórico</Label>
                <Input
                  id="history_limit"
                  type="number"
                  min={0}
                  max={50}
                  value={form.history_limit}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, history_limit: Number(e.target.value) }))
                  }
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button onClick={() => mut.mutate(form)} disabled={mut.isPending || isLoading}>
            <Save className="mr-2 h-4 w-4" />
            {mut.isPending ? "Salvando..." : "Salvar configurações"}
          </Button>
        </div>
      </div>
    </AppShell>
  );
}
