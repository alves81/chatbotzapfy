import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Foto de perfil por conversa. Só as conversas que o usuário enxerga (RLS); a API oficial não fornece foto. */
export const listContactPhotos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("conversations")
      .select("id, remote_jid, contacts(phone), instances!inner(instance_name, status, provider)")
      .eq("instances.provider", "evolution")
      .eq("instances.status", "connected")
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(1000);
    if (error) throw new Error(error.message);
    const byInstance = new Map<string, any[]>();
    for (const row of (data ?? []) as any[]) {
      const name = row.instances?.instance_name;
      if (name) byInstance.set(name, [...(byInstance.get(name) ?? []), row]);
    }
    const { photosForInstance } = await import("@/lib/contact-photos.server");
    // Uma instância com problema não esconde as fotos das outras.
    const results = await Promise.allSettled([...byInstance].map(([name, rows]) => photosForInstance(name, rows)));
    const photos: Record<string, string> = {};
    let pending = false;
    for (const r of results) {
      if (r.status !== "fulfilled") continue;
      Object.assign(photos, r.value.photos);
      pending ||= r.value.pending;
    }
    return { photos, pending };
  });
