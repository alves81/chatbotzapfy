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
      .select("id, name, category, body, media_type, media_url, created_at, updated_at")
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
