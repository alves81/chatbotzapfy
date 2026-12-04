import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireRole, ADMIN_ROLES } from "@/lib/authz";

async function getProfile(supabase: any, userId: string) {
  const { data } = await supabase
    .from("users")
    .select("company_id, role")
    .eq("id", userId)
    .maybeSingle();
  if (!data?.company_id) throw new Error("Perfil não encontrado");
  return data as { company_id: string; role: string };
}

export const listQueues = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireRole(context.supabase, String(context.userId), ADMIN_ROLES);
    const { data: queues, error } = await context.supabase
      .from("queues")
      .select("id, name, color, created_at")
      .order("name");
    if (error) throw new Error(error.message);
    const { data: members } = await context.supabase
      .from("queue_users")
      .select("queue_id, user_id, users(name, role)");
    return { queues: queues ?? [], members: members ?? [] };
  });

export const createQueue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { name: string; color?: string }) =>
    z.object({ name: z.string().min(1).max(60), color: z.string().optional() }).parse(input)
  )
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, String(context.userId), ADMIN_ROLES);
    const profile = await getProfile(context.supabase, String(context.userId));
    const { error } = await context.supabase.from("queues").insert({
      company_id: profile.company_id,
      name: data.name,
      color: data.color ?? "#3b82f6",
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteQueue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, String(context.userId), ADMIN_ROLES);
    await context.supabase.from("queue_users").delete().eq("queue_id", data.id);
    const { error } = await context.supabase.from("queues").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const addQueueMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { queue_id: string; user_id: string }) =>
    z.object({ queue_id: z.string().uuid(), user_id: z.string().uuid() }).parse(input)
  )
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, String(context.userId), ADMIN_ROLES);
    const profile = await getProfile(context.supabase, String(context.userId));
    const { error } = await context.supabase.from("queue_users").insert({
      company_id: profile.company_id,
      queue_id: data.queue_id,
      user_id: data.user_id,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const removeQueueMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { queue_id: string; user_id: string }) =>
    z.object({ queue_id: z.string().uuid(), user_id: z.string().uuid() }).parse(input)
  )
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, String(context.userId), ADMIN_ROLES);
    const { error } = await context.supabase
      .from("queue_users")
      .delete()
      .eq("queue_id", data.queue_id)
      .eq("user_id", data.user_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
