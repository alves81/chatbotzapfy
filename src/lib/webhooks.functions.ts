import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getWebhookInfo = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { getWebhookUrl } = await import("@/lib/evolution.server");
    return { url: getWebhookUrl() };
  });

export const listWebhookEvents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { instance_id?: string; limit?: number }) => ({
    instance_id: input.instance_id ? z.string().uuid().parse(input.instance_id) : undefined,
    limit: Math.min(Math.max(input.limit ?? 30, 1), 100),
  }))
  .handler(async ({ data, context }) => {
    let q = context.supabase
      .from("webhook_events")
      .select("id, instance_id, instance_name, event_type, success, error_message, created_at")
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (data.instance_id) q = q.eq("instance_id", data.instance_id);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const testWebhook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { instance_id: string }) => ({
    instance_id: z.string().uuid().parse(input.instance_id),
  }))
  .handler(async ({ data, context }) => {
    const { data: inst, error } = await context.supabase
      .from("instances")
      .select("id, instance_name")
      .eq("id", data.instance_id)
      .maybeSingle();
    if (error || !inst) throw new Error("Instância não encontrada");
    const { getWebhookUrl } = await import("@/lib/evolution.server");
    const url = getWebhookUrl();
    const token = process.env.EVOLUTION_WEBHOOK_TOKEN;
    const payload = {
      event: "CONNECTION_UPDATE",
      instance: inst.instance_name,
      data: { state: "open", _test: true },
    };
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { apikey: token, authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    const text = await res.text().catch(() => "");
    return { ok: res.ok, status: res.status, body: text.slice(0, 500), url };
  });
