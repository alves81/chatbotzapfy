import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireRole, MANAGER_ROLES } from "@/lib/authz";

const campaignSchema = z
  .object({
    name: z.string().trim().min(1, "Nome obrigatório").max(120),
    description: z.string().trim().max(500).optional().nullable(),
    instance_id: z.string().uuid("Selecione uma instância"),
    template_id: z.string().uuid().optional().nullable(),
    message: z.string().trim().max(4000).optional().nullable(),
    recipient_type: z.enum(["all", "tag", "manual"]),
    recipient_tag_id: z.string().uuid().optional().nullable(),
    contact_ids: z.array(z.string().uuid()).max(5000).optional().nullable(),
    scheduled_at: z.string().datetime().optional().nullable(),
    delay_min: z.number().int().min(0).max(3600).default(10),
    delay_max: z.number().int().min(0).max(7200).default(30),
    daily_limit: z.number().int().min(1).max(10000).default(500),
    allowed_start_time: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
    allowed_end_time: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
  })
  .refine((v) => !!v.template_id || !!v.message?.trim(), "Selecione um modelo ou digite uma mensagem")
  .refine((v) => v.delay_max >= v.delay_min, "Intervalo máximo deve ser maior ou igual ao mínimo")
  .refine(
    (v) => !v.allowed_start_time || !v.allowed_end_time || v.allowed_end_time > v.allowed_start_time,
    "O fim da janela de envio deve ser depois do início",
  )
  .refine((v) => v.recipient_type !== "tag" || !!v.recipient_tag_id, "Selecione uma tag")
  .refine((v) => v.recipient_type !== "manual" || !!v.contact_ids?.length, "Selecione contatos");

async function getProfile(supabase: any, userId: string) {
  const { data } = await supabase.from("users").select("company_id, role").eq("id", userId).maybeSingle();
  if (!data?.company_id) throw new Error("Perfil não encontrado");
  return data as { company_id: string; role: string };
}

function resolveText(body: string, contact: { name: string | null; phone: string }) {
  return body
    .replaceAll("{{nome}}", contact.name ?? "")
    .replaceAll("{{name}}", contact.name ?? "")
    .replaceAll("{{telefone}}", contact.phone ?? "")
    .replaceAll("{{phone}}", contact.phone ?? "");
}


export const listCampaigns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { data, error } = await context.supabase
      .from("campaigns")
      .select(
        "id, name, description, status, recipient_type, total_recipients, sent_count, error_count, scheduled_at, started_at, completed_at, delay_min, delay_max, daily_limit, created_at, instances(name), templates(name)",
      )
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const getCampaign = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { data: campaign, error } = await context.supabase
      .from("campaigns")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error || !campaign) throw new Error("Campanha não encontrada");

    const { data: recipients, error: recErr } = await context.supabase
      .from("campaign_recipients")
      .select("id, status, error_message, sent_at, resolved_message, contacts(name, phone)")
      .eq("campaign_id", data.id)
      .order("created_at", { ascending: true })
      .limit(500);
    if (recErr) throw new Error(recErr.message);
    return { campaign, recipients: recipients ?? [] };
  });

export const listCampaignContactOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { data, error } = await context.supabase
      .from("contacts")
      .select("id, name, phone")
      .order("name", { ascending: true })
      .limit(1000);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const createCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => campaignSchema.parse(input))
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const profile = await getProfile(context.supabase, String(context.userId));

    const { assertTemplateFitsInstance } = await import("@/lib/whatsapp/templates.server");
    await assertTemplateFitsInstance(context.supabase, data.instance_id, data.template_id);

    let baseMessage = data.message?.trim() ?? "";
    if (data.template_id) {
      const { data: tpl, error: tplErr } = await context.supabase
        .from("templates")
        .select("body")
        .eq("id", data.template_id)
        .maybeSingle();
      if (tplErr || !tpl?.body) throw new Error("Modelo não encontrado");
      baseMessage = tpl.body;
    }
    if (!baseMessage.trim()) throw new Error("Mensagem vazia");

    let contactsQuery = context.supabase
      .from("contacts")
      .select("id, name, phone")
      .eq("company_id", profile.company_id)
      .order("name", { ascending: true });

    if (data.recipient_type === "manual") {
      contactsQuery = contactsQuery.in("id", data.contact_ids ?? []);
    }
    if (data.recipient_type === "tag") {
      const { data: links, error: linksErr } = await context.supabase
        .from("contact_tags")
        .select("contact_id")
        .eq("company_id", profile.company_id)
        .eq("tag_id", data.recipient_tag_id!);
      if (linksErr) throw new Error(linksErr.message);
      const ids = Array.from(new Set((links ?? []).map((l: any) => l.contact_id)));
      if (ids.length === 0) throw new Error("Nenhum contato encontrado para esta tag");
      contactsQuery = contactsQuery.in("id", ids);
    }

    const { data: contacts, error: contactsErr } = await contactsQuery.limit(5000);
    if (contactsErr) throw new Error(contactsErr.message);
    const uniqueContacts = Array.from(new Map((contacts ?? []).map((c: any) => [c.id, c])).values()) as Array<{
      id: string;
      name: string | null;
      phone: string;
    }>;
    if (!uniqueContacts.length) throw new Error("Nenhum destinatário encontrado");

    const start = data.scheduled_at ? new Date(data.scheduled_at) : new Date(Date.now() + 60_000);
    const { data: campaign, error: campErr } = await context.supabase
      .from("campaigns")
      .insert({
        company_id: profile.company_id,
        name: data.name,
        description: data.description || null,
        instance_id: data.instance_id,
        template_id: data.template_id || null,
        message: data.template_id ? null : baseMessage,
        recipient_type: data.recipient_type,
        recipient_tag_id: data.recipient_type === "tag" ? data.recipient_tag_id : null,
        status: "scheduled",
        delay_min: data.delay_min,
        delay_max: data.delay_max,
        daily_limit: data.daily_limit,
        allowed_start_time: data.allowed_start_time || null,
        allowed_end_time: data.allowed_end_time || null,
        total_recipients: uniqueContacts.length,
        scheduled_at: start.toISOString(),
        created_by: String(context.userId),
      })
      .select("id")
      .single();
    if (campErr) throw new Error(campErr.message);

    const { planCampaignSchedule } = await import("@/lib/campaign-plan");
    const times = planCampaignSchedule(start, uniqueContacts.length, {
      delayMin: data.delay_min,
      delayMax: data.delay_max,
      dailyLimit: data.daily_limit,
      windowStart: data.allowed_start_time,
      windowEnd: data.allowed_end_time,
    });
    const schedules = uniqueContacts.map((contact, index) => ({
      company_id: profile.company_id,
      contact_id: contact.id,
      campaign_id: campaign.id,
      instance_id: data.instance_id,
      template_id: data.template_id || null,
      message: data.template_id ? null : baseMessage,
      schedule_type: "once",
      scheduled_date: null,
      scheduled_time: null,
      weekly_days: null,
      monthly_day: null,
      status: "pending",
      next_run_at: times[index].toISOString(),
      created_by: String(context.userId),
    }));
    const { data: insertedSchedules, error: schedErr } = await context.supabase
      .from("schedules")
      .insert(schedules)
      .select("id, contact_id");
    if (schedErr) throw new Error(schedErr.message);

    const scheduleByContact = new Map((insertedSchedules ?? []).map((s: any) => [s.contact_id, s.id]));
    const recipients = uniqueContacts.map((contact) => ({
      company_id: profile.company_id,
      campaign_id: campaign.id,
      contact_id: contact.id,
      schedule_id: scheduleByContact.get(contact.id) ?? null,
      resolved_message: resolveText(baseMessage, contact),
      status: "pending",
    }));
    const { error: recErr } = await context.supabase.from("campaign_recipients").insert(recipients);
    if (recErr) throw new Error(recErr.message);

    return { id: campaign.id, total: uniqueContacts.length };
  });

export const cancelCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { error } = await context.supabase
      .from("campaigns")
      .update({ status: "cancelled", completed_at: new Date().toISOString() })
      .eq("id", data.id)
      .in("status", ["draft", "scheduled", "running", "paused"]);
    if (error) throw new Error(error.message);

    await context.supabase
      .from("schedules")
      .update({ status: "cancelled", next_run_at: null })
      .eq("campaign_id", data.id)
      .eq("status", "pending");
    await context.supabase
      .from("campaign_recipients")
      .update({ status: "cancelled" })
      .eq("campaign_id", data.id)
      .eq("status", "pending");
    return { ok: true };
  });

export const deleteCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { error } = await context.supabase.from("campaigns").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });