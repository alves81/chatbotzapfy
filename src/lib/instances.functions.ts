import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const nameSchema = z
  .string()
  .trim()
  .min(2, "Mínimo 2 caracteres")
  .max(60, "Máximo 60 caracteres")
  .regex(/^[a-zA-Z0-9 _-]+$/, "Use apenas letras, números, espaço, _ ou -");

function toSlug(name: string, companyId: string) {
  const base = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${companyId.slice(0, 8)}-${base || "instance"}`;
}

export const listInstances = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("instances")
      .select("id, name, instance_name, status, phone_number, last_activity, webhook_last_event_at, created_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const createInstance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { name: string }) => ({ name: nameSchema.parse(input.name) }))
  .handler(async ({ data, context }) => {
    const { evolution, getEvolutionConfig } = await import("@/lib/evolution.server");
    const cfg = await getEvolutionConfig();

    // Get user's company
    const { data: profile, error: pErr } = await context.supabase
      .from("users")
      .select("company_id, role")
      .eq("id", String(context.userId))
      .maybeSingle();
    if (pErr || !profile || !profile.company_id) throw new Error("Perfil não encontrado");
    if (!["super_admin", "admin"].includes(profile.role))
      throw new Error("Apenas administradores podem criar instâncias");

    const instanceName = toSlug(data.name, profile.company_id);

    // Insert DB record first
    const { data: inst, error: insErr } = await context.supabase
      .from("instances")
      .insert({
        company_id: profile.company_id,
        name: data.name,
        instance_name: instanceName,
        status: "connecting",
      })
      .select("id, name, instance_name, status")
      .single();
    if (insErr) throw new Error(insErr.message);

    // Create on Evolution
    try {
      const res = await evolution.createInstance(cfg, instanceName);
      // Configure webhook so inbound messages reach our edge function
      try {
        const { getWebhookUrl } = await import("@/lib/evolution.server");
        const token = process.env.EVOLUTION_WEBHOOK_TOKEN;
        await evolution.setWebhook(cfg, instanceName, getWebhookUrl(), token);
      } catch (e) {
        console.warn("setWebhook failed:", e instanceof Error ? e.message : e);
      }
      return {
        instance: inst,
        qrcode: res.qrcode?.base64 ?? null,
      };
    } catch (e) {
      // rollback DB row if Evolution failed
      await context.supabase.from("instances").delete().eq("id", inst.id);
      throw e;
    }
  });

export const configureWebhook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    const { evolution, getEvolutionConfig, getWebhookUrl } = await import("@/lib/evolution.server");
    const cfg = await getEvolutionConfig();
    const { data: inst, error } = await context.supabase
      .from("instances")
      .select("id, instance_name")
      .eq("id", data.id)
      .maybeSingle();
    if (error || !inst) throw new Error("Instância não encontrada");
    const token = process.env.EVOLUTION_WEBHOOK_TOKEN;
    await evolution.setWebhook(cfg, inst.instance_name, getWebhookUrl(), token);
    return { ok: true, url: getWebhookUrl() };
  });

export const getInstanceQR = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    const { evolution, getEvolutionConfig, mapState } = await import("@/lib/evolution.server");
    const cfg = await getEvolutionConfig();

    const { data: inst, error } = await context.supabase
      .from("instances")
      .select("id, instance_name")
      .eq("id", data.id)
      .maybeSingle();
    if (error || !inst) throw new Error("Instância não encontrada");

    const [conn, state] = await Promise.all([
      evolution.connect(cfg, inst.instance_name).catch(() => ({ base64: undefined as string | undefined })),
      evolution.connectionState(cfg, inst.instance_name).catch(() => ({ instance: { state: "close" } })),
    ]);

    const newStatus = mapState(state.instance?.state);
    await context.supabase
      .from("instances")
      .update({ status: newStatus, last_activity: new Date().toISOString() })
      .eq("id", inst.id);

    return { qrcode: conn.base64 ?? null, status: newStatus };
  });

export const refreshInstanceStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    const { evolution, getEvolutionConfig, mapState } = await import("@/lib/evolution.server");
    const cfg = await getEvolutionConfig();
    const { data: inst, error } = await context.supabase
      .from("instances")
      .select("id, instance_name")
      .eq("id", data.id)
      .maybeSingle();
    if (error || !inst) throw new Error("Instância não encontrada");
    const state = await evolution.connectionState(cfg, inst.instance_name);
    const newStatus = mapState(state.instance?.state);
    await context.supabase
      .from("instances")
      .update({ status: newStatus, last_activity: new Date().toISOString() })
      .eq("id", inst.id);
    return { status: newStatus };
  });

export const disconnectInstance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    const { evolution, getEvolutionConfig } = await import("@/lib/evolution.server");
    const cfg = await getEvolutionConfig();
    const { data: inst } = await context.supabase
      .from("instances")
      .select("instance_name")
      .eq("id", data.id)
      .maybeSingle();
    if (!inst) throw new Error("Instância não encontrada");
    await evolution.logout(cfg, inst.instance_name).catch(() => null);
    await context.supabase.from("instances").update({ status: "disconnected" }).eq("id", data.id);
    return { ok: true };
  });

export const deleteInstance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    const { evolution, getEvolutionConfig } = await import("@/lib/evolution.server");
    const cfg = await getEvolutionConfig();
    const { data: profile } = await context.supabase
      .from("users")
      .select("role")
      .eq("id", String(context.userId))
      .maybeSingle();
    if (!profile || !["super_admin", "admin"].includes(profile.role))
      throw new Error("Apenas administradores podem remover instâncias");

    const { data: inst } = await context.supabase
      .from("instances")
      .select("instance_name")
      .eq("id", data.id)
      .maybeSingle();
    if (!inst) throw new Error("Instância não encontrada");

    await evolution.logout(cfg, inst.instance_name).catch(() => null);
    await evolution.delete(cfg, inst.instance_name).catch(() => null);
    const { error } = await context.supabase.from("instances").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
