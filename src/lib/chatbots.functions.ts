import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireRole, MANAGER_ROLES } from "@/lib/authz";

async function getProfile(supabase: any, userId: string) {
  const { data } = await supabase.from("users").select("company_id, role").eq("id", userId).maybeSingle();
  if (!data?.company_id) throw new Error("Perfil não encontrado");
  return data as { company_id: string; role: string };
}

export const listFlows = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { supabase, userId } = context;
    await getProfile(supabase, userId);
    const { data, error } = await supabase
      .from("chatbot_flows")
      .select("*, instances(id, name)")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const getFlow = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ id: z.string().uuid() }).parse(v))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { supabase } = context;
    const [flow, blocks, conns] = await Promise.all([
      supabase.from("chatbot_flows").select("*").eq("id", data.id).maybeSingle(),
      supabase.from("chatbot_blocks").select("*").eq("flow_id", data.id),
      supabase.from("chatbot_connections").select("*").eq("flow_id", data.id),
    ]);
    if (flow.error) throw new Error(flow.error.message);
    if (!flow.data) throw new Error("Fluxo não encontrado");
    return { flow: flow.data, blocks: blocks.data ?? [], connections: conns.data ?? [] };
  });

const flowInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional().nullable(),
  instance_id: z.string().uuid().optional().nullable(),
  trigger_type: z.enum(["keyword", "any_message", "first_message", "out_of_hours"]).default("keyword"),
  trigger_value: z.string().trim().max(200).optional().nullable(),
  status: z.enum(["draft", "active", "paused"]).default("draft"),
});

export const createFlow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => flowInputSchema.parse(v))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { supabase, userId } = context;
    const prof = await getProfile(supabase, userId);
    const { data: flow, error } = await supabase
      .from("chatbot_flows")
      .insert({ ...data, company_id: prof.company_id })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    // Seed a start block (sem ele o fluxo nunca dispara: desfaz o fluxo se falhar)
    const { error: startErr } = await supabase.from("chatbot_blocks").insert({
      company_id: prof.company_id,
      flow_id: flow.id,
      type: "start",
      config: {},
      position_x: 100,
      position_y: 100,
    });
    if (startErr) {
      await supabase.from("chatbot_flows").delete().eq("id", flow.id);
      throw new Error(startErr.message);
    }
    return flow;
  });

export const updateFlow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ id: z.string().uuid() }).merge(flowInputSchema.partial()).parse(v))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { supabase } = context;
    const { id, ...patch } = data;
    const { error } = await supabase.from("chatbot_flows").update(patch).eq("id", id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteFlow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ id: z.string().uuid() }).parse(v))
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { supabase } = context;
    await supabase.from("chatbot_connections").delete().eq("flow_id", data.id);
    await supabase.from("chatbot_blocks").delete().eq("flow_id", data.id);
    await supabase.from("chatbot_sessions").delete().eq("flow_id", data.id);
    const { error } = await supabase.from("chatbot_flows").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const blockSchema = z.object({
  id: z.string().uuid().optional(),
  type: z.enum(["start", "send_text", "question", "condition", "delay", "transfer", "end"]),
  config: z.record(z.string(), z.any()).default({}),
  position_x: z.number(),
  position_y: z.number(),
});
const connectionSchema = z.object({
  from_block_id: z.string().uuid(),
  to_block_id: z.string().uuid(),
  condition_value: z.string().max(200).optional().nullable(),
  option_label: z.string().trim().max(60).optional().nullable(),
});

export const saveFlowGraph = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) =>
    z
      .object({
        flow_id: z.string().uuid(),
        blocks: z.array(blockSchema),
        connections: z.array(connectionSchema),
      })
      .parse(v),
  )
  .handler(async ({ context, data }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { supabase, userId } = context;
    const prof = await getProfile(supabase, userId);

    // Check flow ownership
    const { data: flow } = await supabase
      .from("chatbot_flows")
      .select("id, company_id")
      .eq("id", data.flow_id)
      .maybeSingle();
    if (!flow || flow.company_id !== prof.company_id) throw new Error("Fluxo não encontrado");

    // Get existing block ids
    const { data: existing } = await supabase.from("chatbot_blocks").select("id").eq("flow_id", data.flow_id);
    const existingIds = new Set((existing ?? []).map((b: any) => b.id));
    const keepIds = new Set<string>();
    const idMap = new Map<string, string>(); // tempId -> realId

    // Upsert blocks
    for (const b of data.blocks) {
      if (b.id && existingIds.has(b.id)) {
        keepIds.add(b.id);
        await supabase
          .from("chatbot_blocks")
          .update({ type: b.type, config: b.config, position_x: b.position_x, position_y: b.position_y })
          .eq("id", b.id);
        idMap.set(b.id, b.id);
      } else {
        const { data: created, error } = await supabase
          .from("chatbot_blocks")
          .insert({
            company_id: prof.company_id,
            flow_id: data.flow_id,
            type: b.type,
            config: b.config,
            position_x: b.position_x,
            position_y: b.position_y,
          })
          .select("id")
          .single();
        if (error) throw new Error(error.message);
        keepIds.add(created.id);
        if (b.id) idMap.set(b.id, created.id);
      }
    }
    // Delete removed
    const toDelete = [...existingIds].filter((id) => !keepIds.has(id));
    if (toDelete.length) await supabase.from("chatbot_blocks").delete().in("id", toDelete);

    // Replace connections
    await supabase.from("chatbot_connections").delete().eq("flow_id", data.flow_id);
    if (data.connections.length) {
      const rows = data.connections
        .map((c) => ({
          company_id: prof.company_id,
          flow_id: data.flow_id,
          from_block_id: idMap.get(c.from_block_id) ?? c.from_block_id,
          to_block_id: idMap.get(c.to_block_id) ?? c.to_block_id,
          condition_value: c.condition_value ?? null,
          option_label: c.option_label || null,
        }))
        .filter((r) => keepIds.has(r.from_block_id) && keepIds.has(r.to_block_id));
      if (rows.length) {
        const { error } = await supabase.from("chatbot_connections").insert(rows);
        if (error) throw new Error(error.message);
      }
    }
    return { ok: true };
  });

export const listInstancesLite = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { data } = await context.supabase.from("instances").select("id, name, instance_name");
    return data ?? [];
  });

export const listQueuesLite = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { data } = await context.supabase.from("queues").select("id, name");
    return data ?? [];
  });
