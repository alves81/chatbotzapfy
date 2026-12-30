import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { inChunks } from "@/lib/in-chunks";

async function getCompanyId(supabase: any, userId: string) {
  const { data } = await supabase.from("users").select("company_id").eq("id", userId).maybeSingle();
  if (!data?.company_id) throw new Error("Perfil não encontrado");
  return data.company_id as string;
}

const rangeSchema = z.object({
  from: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  to: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
});

function toIsoStart(d?: string) {
  if (!d) return null;
  return new Date(`${d}T00:00:00.000Z`).toISOString();
}
function toIsoEnd(d?: string) {
  if (!d) return null;
  return new Date(`${d}T23:59:59.999Z`).toISOString();
}

// ============ CAMPAIGN REPORT ============
export const campaignsReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => rangeSchema.parse(v ?? {}))
  .handler(async ({ context, data }) => {
    const company_id = await getCompanyId(context.supabase, context.userId);
    let q = context.supabase
      .from("campaigns")
      .select("id, name, status, total_count:total_recipients, sent_count, error_count, created_at, started_at, completed_at")
      .eq("company_id", company_id)
      .order("created_at", { ascending: false });
    const s = toIsoStart(data.from || undefined);
    const e = toIsoEnd(data.to || undefined);
    if (s) q = q.gte("created_at", s);
    if (e) q = q.lte("created_at", e);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    const list = (rows ?? []).map((r: any) => {
      const total = r.total_count ?? 0;
      const sent = r.sent_count ?? 0;
      const err = r.error_count ?? 0;
      const rate = total > 0 ? Math.round((sent / total) * 1000) / 10 : 0;
      return { ...r, delivery_rate: rate, pending: Math.max(0, total - sent - err) };
    });
    const totals = list.reduce(
      (acc, r) => ({
        campaigns: acc.campaigns + 1,
        total: acc.total + (r.total_count ?? 0),
        sent: acc.sent + (r.sent_count ?? 0),
        error: acc.error + (r.error_count ?? 0),
      }),
      { campaigns: 0, total: 0, sent: 0, error: 0 },
    );
    return { list, totals };
  });

export const campaignRecipients = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ campaign_id: z.string().uuid() }).parse(v))
  .handler(async ({ context, data }) => {
    const company_id = await getCompanyId(context.supabase, context.userId);
    const { data: rows, error } = await context.supabase
      .from("campaign_recipients")
      .select("id, status, error_message, sent_at, resolved_message, contacts(name, phone)")
      .eq("company_id", company_id)
      .eq("campaign_id", data.campaign_id)
      .order("sent_at", { ascending: false, nullsFirst: false })
      .limit(2000);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

// ============ OPERATORS REPORT ============
export const operatorsReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => rangeSchema.parse(v ?? {}))
  .handler(async ({ context, data }) => {
    const company_id = await getCompanyId(context.supabase, context.userId);
    const s = toIsoStart(data.from || undefined);
    const e = toIsoEnd(data.to || undefined);

    const { data: users, error: usersErr } = await context.supabase
      .from("users")
      .select("id, name, email, role, is_active")
      .eq("company_id", company_id);
    if (usersErr) throw new Error(usersErr.message);

    // Conversations assigned + messages sent (from_me=true) grouped by assigned user
    let convQ = context.supabase
      .from("conversations")
      .select("assigned_user_id, id, created_at, status")
      .eq("company_id", company_id);
    if (s) convQ = convQ.gte("created_at", s);
    if (e) convQ = convQ.lte("created_at", e);
    const { data: convs } = await convQ;

    // Campaigns created by each user
    let campQ = context.supabase
      .from("campaigns")
      .select("id, created_by, sent_count, created_at")
      .eq("company_id", company_id);
    if (s) campQ = campQ.gte("created_at", s);
    if (e) campQ = campQ.lte("created_at", e);
    const { data: camps } = await campQ;

    const rows = (users ?? []).map((u: any) => {
      const assigned = (convs ?? []).filter((c: any) => c.assigned_user_id === u.id);
      const openConv = assigned.filter((c: any) => c.status === "open").length;
      const closedConv = assigned.filter((c: any) => c.status === "closed").length;
      const userCamps = (camps ?? []).filter((c: any) => c.created_by === u.id);
      const msgsSent = userCamps.reduce((s: number, c: any) => s + (c.sent_count ?? 0), 0);
      return {
        user_id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        is_active: u.is_active,
        conversations: assigned.length,
        conversations_open: openConv,
        conversations_closed: closedConv,
        campaigns: userCamps.length,
        campaign_messages_sent: msgsSent,
      };
    });
    return rows;
  });

// ============ CONTACTS REPORT ============
export const contactsReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => rangeSchema.parse(v ?? {}))
  .handler(async ({ context, data }) => {
    const company_id = await getCompanyId(context.supabase, context.userId);
    const s = toIsoStart(data.from || undefined);
    const e = toIsoEnd(data.to || undefined);

    let q = context.supabase
      .from("contacts")
      .select("id, name, phone, city, state, created_at")
      .eq("company_id", company_id)
      .order("created_at", { ascending: false })
      .limit(5000);
    if (s) q = q.gte("created_at", s);
    if (e) q = q.lte("created_at", e);
    const { data: contacts, error } = await q;
    if (error) throw new Error(error.message);

    // By day
    const byDay = new Map<string, number>();
    for (const c of contacts ?? []) {
      const day = String(c.created_at).slice(0, 10);
      byDay.set(day, (byDay.get(day) ?? 0) + 1);
    }
    const daily = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, count]) => ({ date, count }));

    // By city
    const byCity = new Map<string, number>();
    for (const c of contacts ?? []) {
      const key = (c.city ?? "—").trim() || "—";
      byCity.set(key, (byCity.get(key) ?? 0) + 1);
    }
    const cities = [...byCity.entries()].sort((a, b) => b[1] - a[1]).map(([city, count]) => ({ city, count }));

    // By tag
    const contactIds = (contacts ?? []).map((c: any) => c.id);
    let tagsAgg: { tag: string; color: string; count: number }[] = [];
    if (contactIds.length) {
      const links = await inChunks<any>(contactIds, (ids) =>
        context.supabase.from("contact_tags").select("tag_id, tags(name, color)").in("contact_id", ids),
      );
      const map = new Map<string, { tag: string; color: string; count: number }>();
      for (const l of links) {
        const t = l.tags;
        if (!t?.name) continue;
        const k = t.name as string;
        const cur = map.get(k) ?? { tag: k, color: t.color ?? "#888", count: 0 };
        cur.count += 1;
        map.set(k, cur);
      }
      tagsAgg = [...map.values()].sort((a, b) => b.count - a.count);
    }

    return {
      total: contacts?.length ?? 0,
      daily,
      cities: cities.slice(0, 50),
      tags: tagsAgg,
      list: (contacts ?? []).slice(0, 500),
    };
  });
