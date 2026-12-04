import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertSuperAdmin(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase
    .from("users")
    .select("role")
    .eq("id", context.userId)
    .maybeSingle();
  if (error || !data || data.role !== "super_admin") {
    throw new Error("Apenas super administradores podem executar esta ação");
  }
}

export const getPlatformSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context as any);
    const { data, error } = await context.supabase
      .from("platform_settings")
      .select("evolution_url, evolution_api_key, updated_at")
      .eq("id", true)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return {
      evolution_url: data?.evolution_url ?? "",
      evolution_api_key: data?.evolution_api_key ?? "",
      configured: Boolean(data?.evolution_url && data?.evolution_api_key),
      updated_at: data?.updated_at ?? null,
    };
  });

const updateSchema = z.object({
  evolution_url: z.string().trim().url("URL inválida").max(500).or(z.literal("")),
  evolution_api_key: z.string().trim().max(500),
});

export const updatePlatformSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => updateSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context as any);
    const { error } = await context.supabase
      .from("platform_settings")
      .update({
        evolution_url: data.evolution_url || null,
        evolution_api_key: data.evolution_api_key || null,
        updated_by: String(context.userId),
      })
      .eq("id", true);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const clearPlatformEvolution = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context as any);
    const { error } = await context.supabase
      .from("platform_settings")
      .update({ evolution_url: null, evolution_api_key: null, updated_by: String(context.userId) })
      .eq("id", true);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ---------- API oficial da Meta (app global da plataforma) ----------
export const getMetaPlatformSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context as any);
    const { data, error } = await context.supabase
      .from("platform_settings")
      .select("meta_app_secret, meta_verify_token, meta_graph_version")
      .eq("id", true)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const { metaWebhookUrl } = await import("@/lib/whatsapp/meta.server");
    return {
      app_secret: (data as any)?.meta_app_secret ?? "",
      verify_token: (data as any)?.meta_verify_token ?? "",
      graph_version: (data as any)?.meta_graph_version ?? "v21.0",
      webhook_url: metaWebhookUrl(),
      configured: Boolean((data as any)?.meta_app_secret && (data as any)?.meta_verify_token),
    };
  });

const metaSchema = z.object({
  app_secret: z.string().trim().max(200),
  verify_token: z.string().trim().max(200),
  graph_version: z.string().trim().regex(/^v\d+\.\d+$/, "Versão no formato v21.0"),
});

export const updateMetaPlatformSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => metaSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context as any);
    // Upsert: a linha singleton pode ainda não existir se a Evolution nunca foi configurada.
    const { error } = await context.supabase.from("platform_settings").upsert({
      id: true,
      meta_app_secret: data.app_secret || null,
      meta_verify_token: data.verify_token || null,
      meta_graph_version: data.graph_version,
      updated_by: String(context.userId),
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
