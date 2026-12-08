import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireRole, MANAGER_ROLES } from "@/lib/authz";

const schema = {
  name: z.string().trim().min(1).max(120),
  category: z.string().trim().max(60).optional().or(z.literal("")),
  body: z.string().trim().min(1).max(4000),
  media_type: z.enum(["text", "image", "document", "audio"]).default("text"),
  media_url: z.string().trim().url().optional().or(z.literal("")),
};
const createSchema = z.object(schema);
const updateSchema = createSchema.extend({ id: z.string().uuid() });

async function getProfile(supabase: any, userId: string) {
  const { data } = await supabase
    .from("users")
    .select("company_id, role")
    .eq("id", userId)
    .maybeSingle();
  if (!data?.company_id) throw new Error("Perfil não encontrado");
  return data as { company_id: string; role: string };
}

function clean<T extends Record<string, any>>(o: T): T {
  const out: any = { ...o };
  for (const k of Object.keys(out)) if (out[k] === "") out[k] = null;
  return out;
}

export const listTemplates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { data, error } = await context.supabase
      .from("templates")
      .select("id, name, category, body, media_type, media_url, created_at, updated_at, source, meta_name, meta_language, meta_status, meta_category, meta_waba_id, meta_components, meta_variables")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const createTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => createSchema.parse(input))
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const profile = await getProfile(context.supabase, String(context.userId));
    const payload = clean({ ...data, company_id: profile.company_id });
    const { data: row, error } = await context.supabase
      .from("templates")
      .insert(payload)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const updateTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => updateSchema.parse(input))
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { id, ...rest } = data;
    const { data: cur } = await context.supabase.from("templates").select("source").eq("id", id).maybeSingle();
    if ((cur as any)?.source === "meta") throw new Error("Templates da Meta são editados na Meta; aqui só as variáveis e a mídia.");
    const { error } = await context.supabase
      .from("templates")
      .update(clean(rest))
      .eq("id", id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { error } = await context.supabase.from("templates").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const seedTemplateExamples = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const profile = await getProfile(context.supabase, String(context.userId));
    const samples = [
      {
        name: "Boas-vindas",
        category: "Saudação",
        body: "Olá {{nome}}! 👋 Seja bem-vindo(a). Estamos felizes em ter você por aqui. Como podemos ajudar?",
        media_type: "text" as const,
      },
      {
        name: "Confirmação de agendamento",
        category: "Agendamento",
        body: "Olá {{nome}}, confirmamos seu agendamento para {{data}} às {{hora}}. Caso precise reagendar, é só responder esta mensagem.",
        media_type: "text" as const,
      },
      {
        name: "Promoção do dia",
        category: "Marketing",
        body: "🔥 {{nome}}, só hoje: 20% OFF em todos os produtos! Use o cupom HOJE20 e aproveite. ➡️ Responda SIM que enviamos o link.",
        media_type: "text" as const,
      },
    ];
    const rows = samples.map((s) => ({ ...s, company_id: profile.company_id }));
    const { error, data } = await context.supabase
      .from("templates")
      .insert(rows)
      .select("id");
    if (error) throw new Error(error.message);
    return { inserted: data?.length ?? 0 };
  });

// ---------- Templates aprovados da Meta ----------
const variableSchema = z.object({
  source: z.enum(["nome", "telefone", "fixo"]),
  value: z.string().max(500).optional(),
});

/** Variáveis {{1}}, {{2}}… e mídia do cabeçalho de um template da Meta. */
export const updateMetaTemplateSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        meta_variables: z.array(variableSchema).max(30),
        media_url: z.string().trim().url().optional().or(z.literal("")),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { error } = await context.supabase
      .from("templates")
      .update({ meta_variables: data.meta_variables, media_url: data.media_url || null })
      .eq("id", data.id)
      .eq("source", "meta");
    if (error) throw new Error(error.message);
    return { ok: true };
  });

function headerMediaType(components: any[]): "image" | "document" | "text" {
  const f = String(components.find((c) => String(c?.type).toUpperCase() === "HEADER")?.format ?? "").toUpperCase();
  return f === "IMAGE" ? "image" : f === "DOCUMENT" ? "document" : "text";
}

/** Busca os templates da conta (WABA) da instância na Meta e grava/atualiza na tabela templates. */
export const syncMetaTemplates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { instance_id: string }) => ({ instance_id: z.string().uuid().parse(input.instance_id) }))
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const profile = await getProfile(context.supabase, String(context.userId));
    // RLS confirma que a instância é da empresa; o token vem com service role.
    const { data: inst } = await context.supabase
      .from("instances")
      .select("id, provider, meta_waba_id")
      .eq("id", data.instance_id)
      .maybeSingle();
    if (!inst) throw new Error("Instância não encontrada");
    if ((inst as any).provider !== "meta" || !(inst as any).meta_waba_id) {
      throw new Error("Escolha uma instância da API oficial da Meta com WABA ID.");
    }
    const { loadSendInstance } = await import("@/lib/whatsapp/sender.server");
    const row = await loadSendInstance(data.instance_id);
    const { meta, translateMetaError } = await import("@/lib/whatsapp/meta.server");
    const wabaId = String((inst as any).meta_waba_id);
    let remote;
    try {
      remote = await meta.templates(String(row.meta_access_token ?? ""), wabaId);
    } catch (e) {
      throw new Error(translateMetaError(e));
    }

    const { data: existing } = await context.supabase
      .from("templates")
      .select("id, meta_template_id")
      .eq("company_id", profile.company_id)
      .eq("source", "meta")
      .eq("meta_waba_id", wabaId);
    const byMetaId = new Map((existing ?? []).map((t: any) => [t.meta_template_id, t.id]));

    let inserted = 0;
    let updated = 0;
    for (const t of remote) {
      const comps = Array.isArray(t.components) ? (t.components as any[]) : [];
      const body = String(comps.find((c) => String(c?.type).toUpperCase() === "BODY")?.text ?? "").slice(0, 4000) || `[${t.name}]`;
      const fields = {
        name: `${t.name} (${t.language})`.slice(0, 120),
        category: String(t.category ?? "").slice(0, 60) || null,
        body,
        media_type: headerMediaType(comps),
        source: "meta",
        meta_template_id: String(t.id),
        meta_name: t.name,
        meta_language: t.language,
        meta_status: t.status,
        meta_category: t.category,
        meta_waba_id: wabaId,
        meta_components: comps,
      };
      const id = byMetaId.get(String(t.id));
      if (id) {
        const { error } = await context.supabase.from("templates").update(fields).eq("id", id);
        if (error) throw new Error(error.message);
        byMetaId.delete(String(t.id));
        updated++;
      } else {
        const { error } = await context.supabase.from("templates").insert({ ...fields, company_id: profile.company_id });
        if (error) throw new Error(error.message);
        inserted++;
      }
    }
    // Apagados na Meta: mantém o registro (histórico de campanhas), mas deixa de ser utilizável.
    const gone = [...byMetaId.values()];
    if (gone.length) await context.supabase.from("templates").update({ meta_status: "DELETED" }).in("id", gone);
    return { inserted, updated, removed: gone.length, total: remote.length };
  });

/** Templates aprovados utilizáveis por uma instância Meta (para a conversa e nova conversa). */
export const listApprovedMetaTemplates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { instance_id: string }) => ({ instance_id: z.string().uuid().parse(input.instance_id) }))
  .handler(async ({ data, context }) => {
    const { data: inst } = await context.supabase
      .from("instances")
      .select("meta_waba_id, provider")
      .eq("id", data.instance_id)
      .maybeSingle();
    if (!inst || (inst as any).provider !== "meta") return [];
    const { data: rows, error } = await context.supabase
      .from("templates")
      .select("id, name, body, meta_name, meta_language, meta_category")
      .eq("source", "meta")
      .eq("meta_waba_id", (inst as any).meta_waba_id)
      .eq("meta_status", "APPROVED")
      .order("name");
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

// Respostas rápidas do atendimento ("/" no campo de mensagem): modelos de texto locais.
// Usa o cliente com RLS, sem exigir papel de gestor; se a política não liberar, volta vazio.
export const listQuickReplies = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("templates")
      .select("id, name, body, media_type, source")
      .order("name", { ascending: true });
    if (error) return [];
    return (data ?? [])
      .filter((t: any) => t.source !== "meta" && (!t.media_type || t.media_type === "text") && t.body)
      .map((t: any) => ({ id: t.id as string, name: t.name as string, body: t.body as string }));
  });
