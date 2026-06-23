import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function getProfile(supabase: any, userId: string) {
  const { data } = await supabase
    .from("users")
    .select("company_id, role")
    .eq("id", userId)
    .maybeSingle();
  if (!data?.company_id) throw new Error("Perfil não encontrado");
  return data as { company_id: string; role: string };
}

const DEFAULT_STAGES = [
  { name: "Novo lead", color: "#3b82f6", position: 0 },
  { name: "Em contato", color: "#a855f7", position: 1 },
  { name: "Proposta enviada", color: "#f59e0b", position: 2 },
  { name: "Negociação", color: "#06b6d4", position: 3 },
  { name: "Ganho", color: "#16a34a", position: 4 },
  { name: "Perdido", color: "#ef4444", position: 5 },
];

export const listPipeline = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    let { data: stages } = await context.supabase
      .from("pipeline_stages")
      .select("id, name, color, position")
      .order("position");
    if (!stages || stages.length === 0) {
      const seed = DEFAULT_STAGES.map((s) => ({ ...s, company_id: profile.company_id }));
      const { data: inserted } = await context.supabase
        .from("pipeline_stages")
        .insert(seed)
        .select("id, name, color, position");
      stages = inserted ?? [];
    }
    const { data: deals, error } = await context.supabase
      .from("deals")
      .select(
        "id, title, value, pipeline_stage_id, assigned_user_id, contact_id, conversation_id, notes, created_at, contacts(name, phone)"
      )
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return { stages: stages ?? [], deals: deals ?? [] };
  });

export const createStage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { name: string; color?: string }) =>
    z.object({ name: z.string().min(1).max(60), color: z.string().optional() }).parse(input)
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    const { data: max } = await context.supabase
      .from("pipeline_stages")
      .select("position")
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    const position = (max?.position ?? -1) + 1;
    const { error } = await context.supabase.from("pipeline_stages").insert({
      company_id: profile.company_id,
      name: data.name,
      color: data.color ?? "#64748b",
      position,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteStage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: dealsInStage } = await context.supabase
      .from("deals")
      .select("id")
      .eq("pipeline_stage_id", data.id)
      .limit(1);
    if (dealsInStage && dealsInStage.length > 0)
      throw new Error("Mova ou remova os negócios desta etapa antes de excluí-la");
    const { error } = await context.supabase.from("pipeline_stages").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const createDeal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: {
      title: string;
      value?: number;
      pipeline_stage_id: string;
      contact_id?: string | null;
      notes?: string;
    }) =>
      z
        .object({
          title: z.string().min(1).max(160),
          value: z.number().nonnegative().optional(),
          pipeline_stage_id: z.string().uuid(),
          contact_id: z.string().uuid().nullable().optional(),
          notes: z.string().max(2000).optional(),
        })
        .parse(input)
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    const { error } = await context.supabase.from("deals").insert({
      company_id: profile.company_id,
      title: data.title,
      value: data.value ?? null,
      pipeline_stage_id: data.pipeline_stage_id,
      contact_id: data.contact_id ?? null,
      notes: data.notes ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const moveDeal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string; to_stage_id: string }) =>
    z.object({ id: z.string().uuid(), to_stage_id: z.string().uuid() }).parse(input)
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    const { data: current } = await context.supabase
      .from("deals")
      .select("pipeline_stage_id")
      .eq("id", data.id)
      .maybeSingle();
    const from = current?.pipeline_stage_id ?? null;
    const { error } = await context.supabase
      .from("deals")
      .update({ pipeline_stage_id: data.to_stage_id })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    if (from !== data.to_stage_id) {
      await context.supabase.from("deal_history").insert({
        company_id: profile.company_id,
        deal_id: data.id,
        from_stage_id: from,
        to_stage_id: data.to_stage_id,
        moved_by_user_id: context.userId,
      });
    }
    return { ok: true };
  });

export const deleteDeal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await context.supabase.from("deal_history").delete().eq("deal_id", data.id);
    const { error } = await context.supabase.from("deals").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
