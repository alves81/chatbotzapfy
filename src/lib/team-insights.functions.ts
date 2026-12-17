import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const VIEW_ROLES = ["super_admin", "admin", "supervisor"];
export const NOTIFY_ACTIONS = ["conversation_received", "conversation_closed", "messages_forwarded", "conversation_transferred"];

async function ctx(supabase: any, userId: string, companyId?: string | null, needView = true) {
  const { data: p } = await supabase.from("users").select("company_id, role").eq("id", userId).maybeSingle();
  if (!p?.company_id) throw new Error("Perfil não encontrado");
  if (needView && !VIEW_ROLES.includes(p.role)) throw new Error("Sem permissão");
  const cid = companyId ?? p.company_id;
  if (cid !== p.company_id && p.role !== "super_admin") throw new Error("Sem permissão para esta empresa");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return { admin: supabaseAdmin, cid: cid as string };
}

/** Contacts whose last conversation activity is older than `days` (or never). */
export const getInactiveContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { company_id: string; days: number }) => z.object({ company_id: z.string().uuid(), days: z.number().int().min(1).max(3650) }).parse(d))
  .handler(async ({ data, context }) => {
    const { admin, cid } = await ctx(context.supabase, String(context.userId), data.company_id);
    const [{ data: contacts }, { data: convs }] = await Promise.all([
      admin.from("contacts").select("id, name, phone, created_at").eq("company_id", cid).limit(5000),
      admin.from("conversations").select("contact_id, last_message_at, created_at, is_group").eq("company_id", cid).limit(10000),
    ]);
    const agg = new Map<string, { last: string | null; count: number }>();
    for (const c of (convs ?? []) as any[]) {
      const e = agg.get(c.contact_id) ?? { last: null, count: 0 };
      const t = c.last_message_at ?? c.created_at;
      e.count++; if (!e.last || t > e.last) e.last = t;
      agg.set(c.contact_id, e);
    }
    const cutoff = new Date(Date.now() - data.days * 86400000).toISOString();
    const rows = ((contacts ?? []) as any[]).map((c) => ({ id: c.id as string, name: (c.name ?? null) as string | null, phone: c.phone as string, last: agg.get(c.id)?.last ?? null, conversations: agg.get(c.id)?.count ?? 0 }))
      .filter((r) => !r.last || r.last < cutoff)
      .sort((a, b) => (a.last ?? "").localeCompare(b.last ?? ""));
    return { rows: rows.slice(0, 500), total: rows.length };
  });

/** Per-attendant: active hours, conversations assumed/closed, avg first-response time. */
export const getAttendantStats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { company_id?: string | null; days: number }) => z.object({ company_id: z.string().uuid().nullish(), days: z.number().int().min(1).max(365) }).parse(d))
  .handler(async ({ data, context }) => {
    const { admin, cid } = await ctx(context.supabase, String(context.userId), data.company_id);
    const since = new Date(Date.now() - data.days * 86400000).toISOString();
    const [{ data: users }, { data: logs }, { data: convs }] = await Promise.all([
      admin.from("users").select("id, name, email, role, is_active").eq("company_id", cid),
      admin.from("activity_logs").select("user_id, action, created_at").eq("company_id", cid).not("user_id", "is", null).gte("created_at", since).order("created_at").limit(20000),
      admin.from("conversations").select("id, assigned_user_id").eq("company_id", cid).not("assigned_user_id", "is", null).limit(5000),
    ]);
    const convUser = new Map(((convs ?? []) as any[]).map((c) => [c.id, c.assigned_user_id as string]));
    const ids = [...convUser.keys()];
    const msgs: any[] = [];
    for (let i = 0; i < ids.length && msgs.length < 30000; i += 200) {
      const { data: m } = await admin.from("messages").select("conversation_id, from_me, timestamp").in("conversation_id", ids.slice(i, i + 200)).gte("timestamp", since).order("timestamp").limit(10000);
      msgs.push(...(m ?? []));
    }
    const stats = new Map<string, { assumed: number; closed: number; transferred: number; days: Map<string, [number, number]>; rt: number[] }>();
    const get = (u: string) => { let s = stats.get(u); if (!s) { s = { assumed: 0, closed: 0, transferred: 0, days: new Map(), rt: [] }; stats.set(u, s); } return s; };
    for (const l of (logs ?? []) as any[]) {
      const s = get(l.user_id); const t = Date.parse(l.created_at); const d = l.created_at.slice(0, 10);
      const r = s.days.get(d); s.days.set(d, r ? [Math.min(r[0], t), Math.max(r[1], t)] : [t, t]);
      if (l.action === "conversation_opened") s.assumed++;
      if (l.action === "conversation_closed") s.closed++;
      if (l.action === "conversation_transferred") s.transferred++;
    }
    const pending = new Map<string, number>();
    for (const m of msgs) {
      const u = convUser.get(m.conversation_id); if (!u) continue;
      const t = Date.parse(m.timestamp);
      const s = get(u); const d = String(m.timestamp).slice(0, 10);
      if (!m.from_me) { if (!pending.has(m.conversation_id)) pending.set(m.conversation_id, t); continue; }
      const r = s.days.get(d); s.days.set(d, r ? [Math.min(r[0], t), Math.max(r[1], t)] : [t, t]);
      const p = pending.get(m.conversation_id);
      if (p !== undefined) { s.rt.push(t - p); pending.delete(m.conversation_id); }
    }
    const rows = ((users ?? []) as any[]).map((u) => {
      const s = stats.get(u.id);
      const ms = s ? [...s.days.values()].reduce((a, [x, y]) => a + (y - x), 0) : 0;
      const rt = s?.rt ?? [];
      return { id: u.id as string, name: (u.name ?? u.email) as string, role: u.role as string, active: !!u.is_active,
        hours: Math.round((ms / 3600000) * 10) / 10, activeDays: s?.days.size ?? 0,
        assumed: s?.assumed ?? 0, closed: s?.closed ?? 0, transferred: s?.transferred ?? 0,
        responses: rt.length, avgResponseMin: rt.length ? Math.round(rt.reduce((a, b) => a + b, 0) / rt.length / 6000) / 10 : null };
    });
    return { rows };
  });

export const listNotifications = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { only_unread?: boolean; limit?: number; show_groups?: boolean }) => z.object({ only_unread: z.boolean().optional(), show_groups: z.boolean().optional(), limit: z.number().int().min(1).max(500).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const uid = String(context.userId);
    const { admin, cid } = await ctx(context.supabase, uid, null, false);
    const { data: logs, error } = await admin.from("activity_logs").select("id, action, entity_id, details, created_at, user_id")
      .eq("company_id", cid).in("action", NOTIFY_ACTIONS).order("created_at", { ascending: false }).limit(data.limit ?? 200);
    if (error) throw new Error(error.message);
    const list = (logs ?? []) as any[];
    const { data: reads } = await context.supabase.from("notification_reads").select("log_id").eq("user_id", uid).in("log_id", list.map((l) => l.id).concat("00000000-0000-0000-0000-000000000000"));
    const read = new Set(((reads ?? []) as any[]).map((r) => r.log_id));
    const convIds = [...new Set(list.filter((l) => l.entity_id).map((l) => l.entity_id))];
    const names = new Map<string, string>();
    const groups = new Set<string>();
    if (convIds.length) {
      const { data: cs } = await admin.from("conversations").select("id, is_group, contacts(name, phone)").in("id", convIds);
      for (const c of (cs ?? []) as any[]) if (c.is_group) groups.add(c.id);
      for (const c of (cs ?? []) as any[]) names.set(c.id, c.contacts?.name ?? c.contacts?.phone ?? "Conversa");
    }
    const userIds = [...new Set(list.map((l) => l.user_id).filter(Boolean))];
    const unames = new Map<string, string>();
    if (userIds.length) {
      const { data: us } = await admin.from("users").select("id, name, email").in("id", userIds);
      for (const u of (us ?? []) as any[]) unames.set(u.id, u.name ?? u.email);
    }
    // Com os grupos ocultos, só continuam os avisos de ação da equipe (encaminhar, transferir).
    const hidden = (l: any) => !data.show_groups && groups.has(l.entity_id) && ["conversation_received", "conversation_closed"].includes(l.action);
    const rows = list.filter((l) => !hidden(l)).map((l) => ({ id: l.id as string, action: l.action as string, conversation_id: (l.entity_id ?? null) as string | null,
      conversation: l.entity_id ? names.get(l.entity_id) ?? null : null, user: l.user_id ? unames.get(l.user_id) ?? null : null,
      messages: Number(l.details?.messages ?? 0) || null, created_at: l.created_at as string, read: read.has(l.id) }))
      .filter((r) => !data.only_unread || !r.read);
    return { rows, unread: rows.filter((r) => !r.read).length };
  });

export const markNotificationsRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { ids: string[] }) => z.object({ ids: z.array(z.string().uuid()).max(500) }).parse(d))
  .handler(async ({ data, context }) => {
    const uid = String(context.userId);
    if (!data.ids.length) return { ok: true };
    const { error } = await context.supabase.from("notification_reads").upsert(data.ids.map((log_id) => ({ user_id: uid, log_id })), { ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
