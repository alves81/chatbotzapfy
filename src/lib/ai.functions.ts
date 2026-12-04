import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireRole, MANAGER_ROLES } from "@/lib/authz";

async function getCompanyId(supabase: any, userId: string) {
  const { data } = await supabase.from("users").select("company_id").eq("id", userId).maybeSingle();
  if (!data?.company_id) throw new Error("Perfil não encontrado");
  return data.company_id as string;
}

export const getAiConfig = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { supabase, userId } = context;
    const company_id = await getCompanyId(supabase, userId);
    const { data } = await supabase
      .from("ai_config")
      .select("id, company_id, enabled, agent_name, default_model, system_prompt, temperature, max_tokens, history_limit, created_at, updated_at")
      .eq("company_id", company_id)
      .maybeSingle();
    if (data) return data;
    // Seed defaults
    const { data: created, error } = await supabase
      .from("ai_config")
      .insert({
        company_id,
        enabled: false,
        agent_name: "Assistente IA",
        default_model: "google/gemini-2.5-flash",
        system_prompt:
          "Você é um assistente de atendimento cordial e objetivo. Responda de forma clara, curta e útil. Se não souber a resposta, diga que vai encaminhar para um atendente humano.",
        temperature: 0.7,
        max_tokens: 512,
        history_limit: 10,
      })
      .select("id, company_id, enabled, agent_name, default_model, system_prompt, temperature, max_tokens, history_limit, created_at, updated_at")
      .single();
    if (error) throw new Error(error.message);
    return created;
  });

const aiConfigSchema = z.object({
  enabled: z.boolean(),
  agent_name: z.string().trim().min(1).max(80),
  default_model: z.string().trim().min(1).max(120),
  system_prompt: z.string().trim().max(4000).nullable().optional(),
  temperature: z.number().min(0).max(2),
  max_tokens: z.number().int().min(64).max(4096),
  history_limit: z.number().int().min(0).max(50),
});

export const updateAiConfig = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => aiConfigSchema.parse(v))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { supabase, userId } = context;
    const company_id = await getCompanyId(supabase, userId);
    const { error } = await supabase
      .from("ai_config")
      .upsert({ company_id, ...data }, { onConflict: "company_id" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
