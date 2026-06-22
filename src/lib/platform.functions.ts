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
