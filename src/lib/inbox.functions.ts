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

export const listConversations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { status?: string; q?: string; mine?: boolean } | undefined) =>
    z
      .object({
        status: z.enum(["open", "pending", "closed", "all"]).optional(),
        q: z.string().optional(),
        mine: z.boolean().optional(),
      })
      .parse(input ?? {})
  )
  .handler(async ({ data, context }) => {
    let q = context.supabase
      .from("conversations")
      .select(
        "id, status, unread_count, last_message, last_message_at, assigned_user_id, queue_id, contact_id, instance_id, contacts(name, phone), instances(name), queues(name, color)"
      )
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(200);
    if (data.status && data.status !== "all") q = q.eq("status", data.status);
    if (data.mine) q = q.eq("assigned_user_id", context.userId);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    let list = rows ?? [];
    if (data.q) {
      const s = data.q.toLowerCase();
      list = list.filter(
        (r: any) =>
          (r.contacts?.name ?? "").toLowerCase().includes(s) ||
          (r.contacts?.phone ?? "").toLowerCase().includes(s) ||
          (r.last_message ?? "").toLowerCase().includes(s)
      );
    }
    return list;
  });

export const getConversation = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("conversations")
      .select(
        "id, status, unread_count, assigned_user_id, queue_id, contact_id, instance_id, contacts(id, name, phone, email, notes), instances(id, name, instance_name, status)"
      )
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Conversa não encontrada");
    return row;
  });

export const getMessages = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { conversation_id: string }) =>
    z.object({ conversation_id: z.string().uuid() }).parse(input)
  )
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("messages")
      .select(
        "id, from_me, message_type, content, media_url, media_mime_type, file_name, caption, status, timestamp, created_at"
      )
      .eq("conversation_id", data.conversation_id)
      .order("timestamp", { ascending: true })
      .limit(500);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const markConversationRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await context.supabase.from("conversations").update({ unread_count: 0 }).eq("id", data.id);
    return { ok: true };
  });

export const sendInboxMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { conversation_id: string; text: string }) =>
    z
      .object({ conversation_id: z.string().uuid(), text: z.string().min(1).max(4000) })
      .parse(input)
  )
  .handler(async ({ data, context }) => {
    const { data: conv, error } = await context.supabase
      .from("conversations")
      .select(
        "id, company_id, contact_id, instance_id, contacts(phone, name), instances(instance_name)"
      )
      .eq("id", data.conversation_id)
      .maybeSingle();
    if (error || !conv) throw new Error("Conversa não encontrada");
    const phone = (conv as any).contacts?.phone;
    const instanceName = (conv as any).instances?.instance_name;
    if (!phone) throw new Error("Contato sem telefone");
    if (!instanceName) throw new Error("Instância indisponível");

    const digits = String(phone).replace(/\D/g, "");
    const number = digits.length === 10 || digits.length === 11 ? `55${digits}` : digits;

    const { evolution, getEvolutionConfig } = await import("@/lib/evolution.server");
    const cfg = await getEvolutionConfig();
    let res: any = null;
    try {
      res = await evolution.sendText(cfg, instanceName, number, data.text);
    } catch (e) {
      throw new Error(e instanceof Error ? e.message : "Falha ao enviar");
    }
    const remoteId: string | null = res?.key?.id ?? res?.messageId ?? null;

    // Insert immediately so the UI shows it; webhook dedupes by remote_message_id.
    await context.supabase.from("messages").insert({
      company_id: (conv as any).company_id,
      conversation_id: data.conversation_id,
      from_me: true,
      message_type: "text",
      content: data.text,
      status: "sent",
      remote_message_id: remoteId,
      timestamp: new Date().toISOString(),
    });
    await context.supabase
      .from("conversations")
      .update({ last_message: data.text.slice(0, 200), last_message_at: new Date().toISOString() })
      .eq("id", data.conversation_id);

    return { ok: true };
  });

export const assignConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string; user_id?: string | null; queue_id?: string | null }) =>
    z
      .object({
        id: z.string().uuid(),
        user_id: z.string().uuid().nullable().optional(),
        queue_id: z.string().uuid().nullable().optional(),
      })
      .parse(input)
  )
  .handler(async ({ data, context }) => {
    const patch: any = {};
    if (data.user_id !== undefined) patch.assigned_user_id = data.user_id;
    if (data.queue_id !== undefined) patch.queue_id = data.queue_id;
    const { error } = await context.supabase.from("conversations").update(patch).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const setConversationStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string; status: "open" | "pending" | "closed" }) =>
    z
      .object({ id: z.string().uuid(), status: z.enum(["open", "pending", "closed"]) })
      .parse(input)
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("conversations")
      .update({ status: data.status })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listNotes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { conversation_id: string }) =>
    z.object({ conversation_id: z.string().uuid() }).parse(input)
  )
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("internal_notes")
      .select("id, content, user_id, created_at")
      .eq("conversation_id", data.conversation_id)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    const userIds = Array.from(new Set((rows ?? []).map((r) => r.user_id).filter((id): id is string => !!id)));
    let names: Record<string, string> = {};
    if (userIds.length > 0) {
      const { data: us } = await context.supabase
        .from("users")
        .select("id, name")
        .in("id", userIds);
      names = Object.fromEntries((us ?? []).map((u) => [u.id, u.name]));
    }
    return (rows ?? []).map((r) => ({ ...r, users: { name: r.user_id ? names[r.user_id] ?? "" : "" } }));
  });

export const addNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { conversation_id: string; content: string }) =>
    z
      .object({ conversation_id: z.string().uuid(), content: z.string().min(1).max(2000) })
      .parse(input)
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    const { error } = await context.supabase.from("internal_notes").insert({
      company_id: profile.company_id,
      conversation_id: data.conversation_id,
      user_id: context.userId,
      content: data.content,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listTeamUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("users")
      .select("id, name, role")
      .eq("is_active", true)
      .order("name");
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const listQueuesForSelect = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("queues")
      .select("id, name, color")
      .order("name");
    if (error) throw new Error(error.message);
    return data ?? [];
  });
