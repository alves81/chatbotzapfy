// Envio de template aprovado da Meta (usado por inbox, nova conversa e agendamentos). Só servidor.
import type { Sender } from "@/lib/whatsapp/sender.server";
import { buildTemplateComponents, renderTemplateBody, type TemplateContext } from "@/lib/whatsapp/meta-templates";

export async function loadApprovedTemplate(supabase: any, templateId: string) {
  const { data: t, error } = await supabase
    .from("templates")
    .select("id, source, meta_name, meta_language, meta_status, meta_components, meta_variables, media_url")
    .eq("id", templateId)
    .maybeSingle();
  if (error || !t) throw new Error("Template não encontrado");
  if (t.source !== "meta" || !t.meta_name || !t.meta_language) {
    throw new Error("Este template não é um template aprovado da Meta. Sincronize os templates da Meta.");
  }
  if (String(t.meta_status).toUpperCase() !== "APPROVED") {
    throw new Error(`Template "${t.meta_name}" não está aprovado pela Meta (status: ${t.meta_status ?? "desconhecido"}).`);
  }
  return t;
}

export async function sendApprovedTemplate(
  supabase: any,
  sender: Sender,
  to: string,
  templateId: string,
  ctx: TemplateContext,
): Promise<{ remoteId: string | null; body: string }> {
  const t = await loadApprovedTemplate(supabase, templateId);
  const components = buildTemplateComponents(t.meta_components, t.meta_variables, ctx, t.media_url);
  const { remoteId } = await sender.sendTemplate(to, { name: t.meta_name, language: t.meta_language, components });
  return { remoteId, body: renderTemplateBody(t.meta_components, t.meta_variables, ctx) || `[template ${t.meta_name}]` };
}
