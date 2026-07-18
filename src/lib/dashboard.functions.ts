import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function getCompanyId(supabase: any, userId: string): Promise<string> {
  const { data } = await supabase.from("users").select("company_id").eq("id", userId).maybeSingle();
  if (!data?.company_id) throw new Error("Perfil não encontrado");
  return data.company_id as string;
}

export const getDashboardStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const companyId = await getCompanyId(context.supabase, context.userId);
    const sb = context.supabase;

    // Start of today (server time in UTC — good enough for dashboard tile)
    const startToday = new Date();
    startToday.setUTCHours(0, 0, 0, 0);
    const isoStartToday = startToday.toISOString();

    const [
      instancesConnected,
      instancesTotal,
      contactsCount,
      conversationsToday,
      pendingCount,
      openCount,
      closedTodayCount,
      messagesInToday,
      messagesOutToday,
      campaignsActive,
      schedulesPending,
    ] = await Promise.all([
      sb.from("instances").select("id", { count: "exact", head: true }).eq("company_id", companyId).eq("status", "connected"),
      sb.from("instances").select("id", { count: "exact", head: true }).eq("company_id", companyId),
      sb.from("contacts").select("id", { count: "exact", head: true }).eq("company_id", companyId),
      sb.from("conversations").select("id", { count: "exact", head: true }).eq("company_id", companyId).gte("last_message_at", isoStartToday),
      sb.from("conversations").select("id", { count: "exact", head: true }).eq("company_id", companyId).eq("status", "pending"),
      sb.from("conversations").select("id", { count: "exact", head: true }).eq("company_id", companyId).eq("status", "open"),
      sb.from("conversations").select("id", { count: "exact", head: true }).eq("company_id", companyId).eq("status", "closed").gte("updated_at", isoStartToday),
      sb.from("messages").select("id", { count: "exact", head: true }).eq("company_id", companyId).eq("from_me", false).gte("created_at", isoStartToday),
      sb.from("messages").select("id", { count: "exact", head: true }).eq("company_id", companyId).eq("from_me", true).gte("created_at", isoStartToday),
      sb.from("campaigns").select("id", { count: "exact", head: true }).eq("company_id", companyId).in("status", ["running", "scheduled"]),
      sb.from("schedules").select("id", { count: "exact", head: true }).eq("company_id", companyId).eq("status", "pending"),
    ]);

    return {
      instances: { connected: instancesConnected.count ?? 0, total: instancesTotal.count ?? 0 },
      contacts: contactsCount.count ?? 0,
      conversations_today: conversationsToday.count ?? 0,
      pending: pendingCount.count ?? 0,
      open: openCount.count ?? 0,
      closed_today: closedTodayCount.count ?? 0,
      messages_in_today: messagesInToday.count ?? 0,
      messages_out_today: messagesOutToday.count ?? 0,
      campaigns_active: campaignsActive.count ?? 0,
      schedules_pending: schedulesPending.count ?? 0,
    };
  });

export const getRecentActivity = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const companyId = await getCompanyId(context.supabase, context.userId);
    const { data } = await context.supabase
      .from("conversations")
      .select("id, status, last_message, last_message_at, unread_count, is_group, contacts(name, phone), instances(name)")
      .eq("company_id", companyId)
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(8);
    return data ?? [];
  });
