import { useState } from "react";
import { friendlyError } from "@/lib/friendly-error";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Send, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { listApprovedMetaTemplates } from "@/lib/templates.functions";
import { sendInboxTemplate } from "@/lib/inbox.functions";

/** Aviso + envio de template aprovado quando a janela de 24h da Meta está fechada. */
export function MetaTemplateSender({
  conversationId,
  instanceId,
  onSent,
}: {
  conversationId: string;
  instanceId: string;
  onSent: () => void;
}) {
  const listFn = useServerFn(listApprovedMetaTemplates);
  const sendFn = useServerFn(sendInboxTemplate);
  const [templateId, setTemplateId] = useState("");
  const { data: templates = [], isLoading } = useQuery({
    queryKey: ["meta-approved-templates", instanceId],
    queryFn: () => listFn({ data: { instance_id: instanceId } }),
  });
  const send = useMutation({
    mutationFn: () => sendFn({ data: { conversation_id: conversationId, template_id: templateId } }),
    onSuccess: () => {
      toast.success("Template enviado");
      setTemplateId("");
      onSent();
    },
    onError: (e: Error) => toast.error(friendlyError(e, "Não foi possível concluir. Tente de novo.")),
  });
  const selected = (templates as any[]).find((t) => t.id === templateId);

  return (
    <div className="mb-2 space-y-2 rounded-md border border-warning/40 bg-warning/10 p-2 text-xs">
      <p className="flex items-center gap-1 font-medium">
        <ShieldCheck className="h-3.5 w-3.5" /> Janela de 24h fechada (API oficial da Meta)
      </p>
      <p className="text-muted-foreground">
        O cliente não escreve há mais de 24h. Só é possível enviar um template aprovado; quando ele responder, a conversa livre volta.
      </p>
      <div className="flex gap-2">
        <Select value={templateId} onValueChange={setTemplateId} disabled={isLoading}>
          <SelectTrigger className="h-8 flex-1 bg-background">
            <SelectValue placeholder={templates.length ? "Escolha um template aprovado…" : "Nenhum template aprovado (sincronize em Modelos)"} />
          </SelectTrigger>
          <SelectContent>
            {(templates as any[]).map((t) => (
              <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button size="sm" className="h-8" onClick={() => send.mutate()} disabled={!templateId || send.isPending}>
          {send.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
        </Button>
      </div>
      {selected && <p className="whitespace-pre-wrap rounded bg-background p-2 text-muted-foreground">{selected.body}</p>}
    </div>
  );
}
