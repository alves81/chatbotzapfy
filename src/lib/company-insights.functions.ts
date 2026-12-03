import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const VIEW_ROLES = ["super_admin", "admin", "supervisor"];

async function me(supabase: any, userId: string) {
  const { data } = await supabase.from("users").select("company_id, role").eq("id", userId).maybeSingle();
  if (!data?.company_id) throw new Error("Perfil não encontrado");
  if (!VIEW_ROLES.includes(data.role)) throw new Error("Sem permissão");
  return data as { company_id: string; role: string };
}

/** Companies the caller may inspect: all for super_admin, own otherwise. */
async function allowedCompanies(profile: { company_id: string; role: string }) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let q = supabaseAdmin.from("companies").select("id, name").order("name");
  if (profile.role !== "super_admin") q = q.eq("id", profile.company_id);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return { admin: supabaseAdmin, companies: (data ?? []) as { id: string; name: string }[] };
}

export const listInsightCompanies = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const p = await me(context.supabase, String(context.userId));
    const { companies } = await allowedCompanies(p);
    return { companies, own: p.company_id };
  });

export const getCompanyOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { company_id: string }) => z.object({ company_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const p = await me(context.supabase, String(context.userId));
    const { admin, companies } = await allowedCompanies(p);
    if (!companies.some((c) => c.id === data.company_id)) throw new Error("Sem permissão para esta empresa");
    const cid = data.company_id;
    const since = new Date(Date.now() - 30 * 86400000).toISOString();
    const count = async (table: string, f: (q: any) => any) => {
      const { count } = await f(admin.from(table as any).select("id", { count: "exact", head: true }).eq("company_id", cid));
      return count ?? 0;
    };
    const [contacts, pending, open, closed, inbound, outbound, convs, msgs] = await Promise.all([
      count("contacts", (q) => q),
      count("conversations", (q) => q.eq("status", "pending")),
      count("conversations", (q) => q.eq("status", "open")),
      count("conversations", (q) => q.eq("status", "closed")),
      count("messages", (q) => q.eq("from_me", false).gte("timestamp", since)),
      count("messages", (q) => q.eq("from_me", true).gte("timestamp", since)),
      admin.from("conversations").select("id, status, last_message, last_message_at, is_group, contacts(name, phone), instances(name)")
        .eq("company_id", cid).order("last_message_at", { ascending: false, nullsFirst: false }).limit(25),
      admin.from("messages").select("id, conversation_id, from_me, message_type, content, caption, transcript, timestamp, conversations(contacts(name, phone))")
        .eq("company_id", cid).order("timestamp", { ascending: false }).limit(40),
    ]);
    const { data: recentContacts } = await admin.from("contacts").select("id, name, phone, created_at")
      .eq("company_id", cid).order("created_at", { ascending: false }).limit(15);
    return {
      kpis: { contacts, pending, open, closed, inbound30: inbound, outbound30: outbound },
      conversations: ((convs.data ?? []) as any[]).map((c) => ({
        id: c.id as string, status: c.status as string, last_message: c.last_message as string | null,
        last_message_at: c.last_message_at as string | null, is_group: !!c.is_group,
        name: (c.contacts?.name ?? c.contacts?.phone ?? "Sem nome") as string, instance: (c.instances?.name ?? null) as string | null,
      })),
      messages: ((msgs.data ?? []) as any[]).map((m) => ({
        id: m.id as string, conversation_id: m.conversation_id as string, from_me: !!m.from_me,
        type: String(m.message_type ?? "text"), text: (m.content ?? m.caption ?? m.transcript ?? null) as string | null,
        timestamp: m.timestamp as string, name: (m.conversations?.contacts?.name ?? m.conversations?.contacts?.phone ?? "Sem nome") as string,
      })),
      contacts: ((recentContacts ?? []) as any[]).map((c) => ({ id: c.id as string, name: c.name as string | null, phone: c.phone as string, created_at: c.created_at as string })),
    };
  });

export const getConversationMetrics = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { days: number }) => z.object({ days: z.number().int().min(1).max(365) }).parse(d))
  .handler(async ({ data, context }) => {
    const p = await me(context.supabase, String(context.userId));
    const { admin, companies } = await allowedCompanies(p);
    const since = new Date(Date.now() - data.days * 86400000).toISOString();
    const rows = await Promise.all(companies.map(async (c) => {
      const cnt = async (table: string, f: (q: any) => any) => {
        const { count } = await f(admin.from(table as any).select("id", { count: "exact", head: true }).eq("company_id", c.id));
        return count ?? 0;
      };
      const act = (a: string) => cnt("activity_logs", (q) => q.eq("action", a).gte("created_at", since));
      const [received, created, opened, closed, transferred, inbound, outbound, fwd] = await Promise.all([
        act("conversation_received"),
        cnt("conversations", (q) => q.gte("created_at", since)),
        act("conversation_opened"), act("conversation_closed"), act("conversation_transferred"),
        cnt("messages", (q) => q.eq("from_me", false).gte("timestamp", since)),
        cnt("messages", (q) => q.eq("from_me", true).gte("timestamp", since)),
        admin.from("activity_logs").select("details").eq("company_id", c.id).eq("action", "messages_forwarded").gte("created_at", since).limit(5000),
      ]);
      const forwarded = ((fwd.data ?? []) as any[]).reduce((s, r) => s + Number(r.details?.messages ?? 0), 0);
      return { company_id: c.id, company: c.name, received, created, opened, closed, transferred, forwarded, inbound, outbound };
    }));
    return { rows, since };
  });
