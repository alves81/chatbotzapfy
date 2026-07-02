import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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
    const { id, ...patch } = data;
    const { error } = await context.supabase.from("keyword_responses").update(patch).eq("id", id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteKeywordResponse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ id: z.string().uuid() }).parse(v))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.from("keyword_responses").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listInstancesLite = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase.from("instances").select("id, name");
    return data ?? [];
  });

// ==================== TEST: ai_config access ====================
export const testAiConfigAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const company_id = await getCompanyId(context.supabase, context.userId);
    // Read via RLS (as the authenticated user)
    const rls = await context.supabase.from("ai_config").select("*").eq("company_id", company_id).maybeSingle();
    // Read via service_role (bypassing RLS) to compare
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = await supabaseAdmin.from("ai_config").select("*").eq("company_id", company_id).maybeSingle();
    return {
      company_id,
      rls: rls.error ? { ok: false, error: rls.error.message } : { ok: true, found: !!rls.data, row: rls.data },
      service_role: admin.error
        ? { ok: false, error: admin.error.message }
        : { ok: true, found: !!admin.data, row: admin.data },
    };
  });
