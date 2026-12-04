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

/** Detailed audit list: parses payload for friendly fields (JID, participant, pushName). */
export const listWebhookEventsDetailed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { instance_id?: string; only_errors?: boolean; limit?: number }) => ({
    instance_id: input.instance_id ? z.string().uuid().parse(input.instance_id) : undefined,
    only_errors: !!input.only_errors,
    limit: Math.min(Math.max(input.limit ?? 100, 1), 300),
  }))
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, String(context.userId), ADMIN_ROLES);
    let q = context.supabase
      .from("webhook_events")
      .select("id, instance_id, instance_name, event_type, success, error_message, payload, created_at")
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (data.instance_id) q = q.eq("instance_id", data.instance_id);
    if (data.only_errors) q = q.eq("success", false);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return (rows ?? []).map((r: any) => {
      const p = r.payload ?? {};
      const d = p.data ?? {};
      const key = d.key ?? {};
      const remoteJid: string | null = key.remoteJid ?? null;
      const participant: string | null = key.participant ?? null;
      const pushName: string | null = d.pushName ?? null;
      const fromMe: boolean | null = typeof key.fromMe === "boolean" ? key.fromMe : null;
      const isGroup = !!remoteJid && remoteJid.endsWith("@g.us");
      const messageType: string | null = d.messageType ?? (d.message ? Object.keys(d.message)[0] ?? null : null);
      return {
        id: r.id,
        instance_id: r.instance_id,
        instance_name: r.instance_name,
        event_type: r.event_type,
        success: r.success,
        error_message: r.error_message,
        created_at: r.created_at,
        remote_jid: remoteJid,
        participant_jid: participant,
        participant_name: pushName,
        from_me: fromMe,
        is_group: isGroup,
        message_type: messageType,
      };
    });
  });

/**
 * Consolidates duplicate group conversations (same instance_id + remote_jid + is_group=true)
 * by keeping the oldest one and moving messages/notes/deals to it, then deleting the extras.
 * Safe: uses RLS-scoped context.supabase; only affects the caller's company data.
 */
export const consolidateGroupConversations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireRole(context.supabase, String(context.userId), ADMIN_ROLES);
    await getProfile(context.supabase, String(context.userId));
    const { data: groups, error } = await context.supabase
      .from("conversations")
      .select("id, instance_id, remote_jid, created_at, last_message_at, unread_count")
      .eq("is_group", true)
      .not("remote_jid", "is", null)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);

    const buckets = new Map<string, any[]>();
    for (const g of groups ?? []) {
      const k = `${g.instance_id}::${g.remote_jid}`;
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k)!.push(g);
    }

    let mergedConversations = 0;
    let movedMessages = 0;
    let removedConversations = 0;

    for (const list of buckets.values()) {
      if (list.length < 2) continue;
      const keeper = list[0];
      const dupes = list.slice(1);
      for (const d of dupes) {
        const { count } = await context.supabase
          .from("messages")
          .select("id", { count: "exact", head: true })
          .eq("conversation_id", d.id);
        movedMessages += count ?? 0;

        await context.supabase.from("messages").update({ conversation_id: keeper.id }).eq("conversation_id", d.id);
        await context.supabase.from("internal_notes").update({ conversation_id: keeper.id }).eq("conversation_id", d.id);
        await context.supabase.from("deals").update({ conversation_id: keeper.id }).eq("conversation_id", d.id);
        await context.supabase.from("conversations").delete().eq("id", d.id);
        removedConversations += 1;
      }
      // Refresh keeper's last_message / last_message_at from actual messages.
      const { data: last } = await context.supabase
        .from("messages")
        .select("content, timestamp")
        .eq("conversation_id", keeper.id)
        .order("timestamp", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (last) {
        await context.supabase
          .from("conversations")
          .update({ last_message: last.content, last_message_at: last.timestamp })
          .eq("id", keeper.id);
      }
      mergedConversations += 1;
    }

    return { mergedConversations, movedMessages, removedConversations };
  });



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
    await requireRole(context.supabase, String(context.userId), ADMIN_ROLES);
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
