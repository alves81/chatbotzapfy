import { createServerFn } from "@tanstack/react-start";
import { readInstanceQr } from "@/lib/instance-qr";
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
      .select("id, name, instance_name, status, phone_number, last_activity, webhook_last_event_at, created_at, provider, meta_phone_number_id, meta_waba_id, meta_display_phone")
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

async function requireAdminProfile(context: { supabase: any; userId: unknown }) {
  const { data: profile, error } = await context.supabase
    .from("users")
    .select("company_id, role")
    .eq("id", String(context.userId))
    .maybeSingle();
  if (error || !profile?.company_id) throw new Error("Perfil não encontrado");
  if (!["super_admin", "admin"].includes(profile.role)) throw new Error("Apenas administradores podem gerenciar instâncias");
  return profile as { company_id: string; role: string };
}

async function loadInstance(supabase: any, id: string) {
  const { data: inst, error } = await supabase
    .from("instances")
    .select("id, instance_name, provider")
    .eq("id", id)
    .maybeSingle();
  if (error || !inst) throw new Error("Instância não encontrada");
  return inst as { id: string; instance_name: string; provider: string };
}

function assertEvolution(inst: { provider: string }) {
  if (inst.provider === "meta") throw new Error("Ação disponível só para instâncias Evolution (QR Code).");
}

const metaCredsSchema = z.object({
  phone_number_id: z.string().trim().regex(/^\d{5,30}$/, "Phone Number ID inválido (só números)"),
  waba_id: z.string().trim().regex(/^\d{5,30}$/, "WABA ID inválido (só números)"),
  access_token: z.string().trim().min(20, "Token inválido").max(1000),
});

async function validateMetaCreds(token: string, phoneNumberId: string) {
  const { meta, translateMetaError } = await import("@/lib/whatsapp/meta.server");
  try {
    return await meta.phoneNumber(token, phoneNumberId);
  } catch (e) {
    throw new Error(translateMetaError(e));
  }
}

/** Cria instância da API oficial da Meta (sem QR): valida o número na Graph API antes de gravar. */
export const createMetaInstance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { name: string; phone_number_id: string; waba_id: string; access_token: string }) =>
    metaCredsSchema.extend({ name: nameSchema }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const profile = await requireAdminProfile(context);
    const info = await validateMetaCreds(data.access_token, data.phone_number_id);
    const display = info.display_phone_number ?? null;

    const { data: inst, error } = await context.supabase
      .from("instances")
      .insert({
        company_id: profile.company_id,
        name: data.name,
        instance_name: toSlug(data.name, profile.company_id),
        provider: "meta",
        meta_phone_number_id: data.phone_number_id,
        meta_waba_id: data.waba_id,
        meta_display_phone: display,
        phone_number: display ? display.replace(/\D/g, "") : null,
        status: "connected",
      })
      .select("id, name, instance_name, status")
      .single();
    if (error) {
      if (error.code === "23505") throw new Error("Este número da Meta já está cadastrado em outra instância.");
      throw new Error(error.message);
    }
    // O token não tem GRANT para o usuário: grava com service role.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: tErr } = await supabaseAdmin.from("instances").update({ meta_access_token: data.access_token }).eq("id", inst.id);
    if (tErr) {
      await context.supabase.from("instances").delete().eq("id", inst.id);
      throw new Error(tErr.message);
    }
    return { instance: inst, verified_name: info.verified_name ?? null };
  });

/** Troca as credenciais de uma instância Meta (ex.: token renovado). */
export const updateMetaCredentials = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string; phone_number_id: string; waba_id: string; access_token: string }) =>
    metaCredsSchema.extend({ id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireAdminProfile(context);
    const inst = await loadInstance(context.supabase, data.id); // RLS: só da própria empresa
    if (inst.provider !== "meta") throw new Error("Esta instância não é da API oficial da Meta.");
    const info = await validateMetaCreds(data.access_token, data.phone_number_id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("instances")
      .update({
        meta_phone_number_id: data.phone_number_id,
        meta_waba_id: data.waba_id,
        meta_access_token: data.access_token,
        meta_display_phone: info.display_phone_number ?? null,
        status: "connected",
        last_activity: new Date().toISOString(),
      })
      .eq("id", inst.id);
    if (error) throw new Error(error.code === "23505" ? "Este número da Meta já está cadastrado em outra instância." : error.message);
    return { ok: true };
  });

/** URL do webhook e verify token para colar no app da Meta. */
export const getMetaWebhookInfo = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdminProfile(context);
    const { getMetaSettings, metaWebhookUrl } = await import("@/lib/whatsapp/meta.server");
    const s = await getMetaSettings();
    return { url: metaWebhookUrl(), verify_token: s.verifyToken ?? "", app_configured: Boolean(s.appSecret && s.verifyToken) };
  });

export const configureWebhook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    const { evolution, getEvolutionConfig, getWebhookUrl } = await import("@/lib/evolution.server");
    const cfg = await getEvolutionConfig();
    const inst = await loadInstance(context.supabase, data.id);
    assertEvolution(inst);
    const token = process.env.EVOLUTION_WEBHOOK_TOKEN;
    await evolution.setWebhook(cfg, inst.instance_name, getWebhookUrl(), token);
    return { ok: true, url: getWebhookUrl() };
  });

export const getInstanceQR = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string; renew?: boolean }) => ({
    id: z.string().uuid().parse(input.id),
    renew: z.boolean().optional().parse(input.renew) ?? false,
  }))
  .handler(async ({ data, context }) => {
    const inst = await loadInstance(context.supabase, data.id);
    assertEvolution(inst);
    const { evolution, getEvolutionConfig, mapState } = await import("@/lib/evolution.server");
    const cfg = await getEvolutionConfig();

    const { qrcode, state } = await readInstanceQr({
      getState: async () => (await evolution.connectionState(cfg, inst.instance_name)).instance?.state,
      connect: async () => (await evolution.connect(cfg, inst.instance_name)).base64,
      renew: data.renew,
    });

    const newStatus = mapState(state);
    if (!data.renew || newStatus === "connected") {
      await context.supabase
        .from("instances")
        .update({ status: newStatus, last_activity: new Date().toISOString() })
        .eq("id", inst.id);
    }

    return { qrcode, status: newStatus };
  });

export const refreshInstanceStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    const inst = await loadInstance(context.supabase, data.id);
    let newStatus: "connected" | "connecting" | "disconnected";
    if (inst.provider === "meta") {
      // Meta não tem sessão: "conectada" = token e número válidos na Graph API.
      const { loadSendInstance } = await import("@/lib/whatsapp/sender.server");
      const row = await loadSendInstance(inst.id);
      const { meta } = await import("@/lib/whatsapp/meta.server");
      newStatus = await meta
        .phoneNumber(String(row.meta_access_token ?? ""), String(row.meta_phone_number_id ?? ""))
        .then(() => "connected" as const)
        .catch(() => "disconnected" as const);
    } else {
      const { evolution, getEvolutionConfig, mapState } = await import("@/lib/evolution.server");
      const cfg = await getEvolutionConfig();
      const state = await evolution.connectionState(cfg, inst.instance_name);
      newStatus = mapState(state.instance?.state);
    }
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
    const inst = await loadInstance(context.supabase, data.id);
    assertEvolution(inst);
    const { evolution, getEvolutionConfig } = await import("@/lib/evolution.server");
    const cfg = await getEvolutionConfig();
    await evolution.logout(cfg, inst.instance_name).catch(() => null);
    await context.supabase.from("instances").update({ status: "disconnected" }).eq("id", data.id);
    return { ok: true };
  });

export const deleteInstance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    const { data: profile } = await context.supabase
      .from("users")
      .select("role")
      .eq("id", String(context.userId))
      .maybeSingle();
    if (!profile || !["super_admin", "admin"].includes(profile.role))
      throw new Error("Apenas administradores podem remover instâncias");

    const inst = await loadInstance(context.supabase, data.id);
    if (inst.provider !== "meta") {
      const { evolution, getEvolutionConfig } = await import("@/lib/evolution.server");
      const cfg = await getEvolutionConfig();
      await evolution.logout(cfg, inst.instance_name).catch(() => null);
      await evolution.delete(cfg, inst.instance_name).catch(() => null);
    }
    const { error } = await context.supabase.from("instances").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
