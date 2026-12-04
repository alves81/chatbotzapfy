import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireRole, MANAGER_ROLES } from "@/lib/authz";

async function getCompanyId(supabase: any, userId: string) {
  const { data } = await supabase.from("users").select("company_id").eq("id", userId).maybeSingle();
  if (!data?.company_id) throw new Error("Perfil não encontrado");
  return data.company_id as string;
}

// ==================== KEYWORD RESPONSES (Automações) ====================

const keywordSchema = z.object({
  keyword: z.string().trim().min(1).max(200),
  match_type: z.enum(["contains", "exact", "starts_with", "regex"]).default("contains"),
  response_text: z.string().trim().max(4000).nullable().optional(),
  response_media_url: z.string().trim().max(2000).nullable().optional(),
  instance_id: z.string().uuid().nullable().optional(),
  is_active: z.boolean().default(true),
});

export const listKeywordResponses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { data, error } = await context.supabase
      .from("keyword_responses")
      .select("*, instances(id, name)")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const createKeywordResponse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => keywordSchema.parse(v))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const company_id = await getCompanyId(context.supabase, context.userId);
    const { data: row, error } = await context.supabase
      .from("keyword_responses")
      .insert({ ...data, company_id })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const updateKeywordResponse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ id: z.string().uuid() }).merge(keywordSchema.partial()).parse(v))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { id, ...patch } = data;
    const { error } = await context.supabase.from("keyword_responses").update(patch).eq("id", id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteKeywordResponse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ id: z.string().uuid() }).parse(v))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { error } = await context.supabase.from("keyword_responses").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listInstancesLite = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { data } = await context.supabase.from("instances").select("id, name");
    return data ?? [];
  });

