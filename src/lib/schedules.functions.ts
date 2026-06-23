import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const scheduleSchema = z.object({
  contact_id: z.string().uuid(),
  instance_id: z.string().uuid(),
  template_id: z.string().uuid().optional().nullable(),
  message: z.string().trim().max(4000).optional().nullable(),
  schedule_type: z.enum(["once", "daily", "weekly", "monthly"]),
  scheduled_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  scheduled_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  weekly_days: z.array(z.number().int().min(0).max(6)).optional().nullable(),
  monthly_day: z.number().int().min(1).max(31).optional().nullable(),
});

const updateSchema = scheduleSchema.extend({
  id: z.string().uuid(),
  status: z.enum(["pending", "sent", "error", "cancelled"]).optional(),
});

async function getProfile(supabase: any, userId: string) {
  const { data } = await supabase
    .from("users")
    .select("company_id, role")
    .eq("id", userId)
    .maybeSingle();
  if (!data?.company_id) throw new Error("Perfil não encontrado");
  return data as { company_id: string; role: string };
}

/**
 * Compute the next UTC timestamp the schedule should fire.
 * scheduled_time is interpreted as UTC (HH:MM[:SS]).
 */
export function computeNextRunAt(input: {
  schedule_type: "once" | "daily" | "weekly" | "monthly";
  scheduled_date?: string | null;
  scheduled_time: string;
  weekly_days?: number[] | null;
  monthly_day?: number | null;
  from?: Date;
}): Date | null {
  const [hh, mm, ss] = input.scheduled_time.split(":").map((n) => parseInt(n, 10) || 0);
  const now = input.from ?? new Date();

  if (input.schedule_type === "once") {
    if (!input.scheduled_date) return null;
    const [y, m, d] = input.scheduled_date.split("-").map((n) => parseInt(n, 10));
    return new Date(Date.UTC(y, m - 1, d, hh, mm, ss || 0));
  }
  if (input.schedule_type === "daily") {
    const candidate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hh, mm, ss || 0));
    if (candidate.getTime() <= now.getTime()) candidate.setUTCDate(candidate.getUTCDate() + 1);
    return candidate;
  }
  if (input.schedule_type === "weekly") {
    const days = (input.weekly_days ?? []).filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
    if (!days.length) return null;
    for (let offset = 0; offset < 8; offset++) {
      const c = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset, hh, mm, ss || 0));
      if (days.includes(c.getUTCDay()) && c.getTime() > now.getTime()) return c;
    }
    return null;
  }
  if (input.schedule_type === "monthly") {
    const day = input.monthly_day ?? 1;
    const monthsToTry = [0, 1, 2];
    for (const offset of monthsToTry) {
      const target = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, day, hh, mm, ss || 0));
      if (target.getUTCDate() !== day) continue; // invalid day for month
      if (target.getTime() > now.getTime()) return target;
    }
    return null;
  }
  return null;
}

export const listSchedules = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("schedules")
      .select(
        "id, contact_id, instance_id, template_id, message, schedule_type, scheduled_date, scheduled_time, weekly_days, monthly_day, status, next_run_at, created_at, contacts(name, phone), templates(name), instances(name)"
      )
      .order("next_run_at", { ascending: true, nullsFirst: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const createSchedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => scheduleSchema.parse(input))
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    if (!data.template_id && !data.message) {
      throw new Error("Selecione um modelo ou digite uma mensagem");
    }
    const next = computeNextRunAt(data);
    if (!next) throw new Error("Não foi possível calcular o próximo horário do agendamento");

    const payload = {
      company_id: profile.company_id,
      contact_id: data.contact_id,
      instance_id: data.instance_id,
      template_id: data.template_id || null,
      message: data.message || null,
      schedule_type: data.schedule_type,
      scheduled_date: data.scheduled_date || null,
      scheduled_time: data.scheduled_time,
      weekly_days: data.weekly_days ?? null,
      monthly_day: data.monthly_day ?? null,
      status: "pending" as const,
      next_run_at: next.toISOString(),
      created_by: String(context.userId),
    };

    const { data: row, error } = await context.supabase
      .from("schedules")
      .insert(payload)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const updateSchedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => updateSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { id, status, ...rest } = data;
    if (!rest.template_id && !rest.message) throw new Error("Selecione um modelo ou digite uma mensagem");
    const next = computeNextRunAt(rest);
    const { error } = await context.supabase
      .from("schedules")
      .update({
        ...rest,
        template_id: rest.template_id || null,
        message: rest.message || null,
        weekly_days: rest.weekly_days ?? null,
        monthly_day: rest.monthly_day ?? null,
        scheduled_date: rest.scheduled_date || null,
        next_run_at: next ? next.toISOString() : null,
        ...(status ? { status } : {}),
      })
      .eq("id", id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteSchedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("schedules").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const cancelSchedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("schedules")
      .update({ status: "cancelled", next_run_at: null })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listScheduleExecutions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { schedule_id: string }) => ({ schedule_id: z.string().uuid().parse(input.schedule_id) }))
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("schedule_executions")
      .select("id, executed_at, status, details")
      .eq("schedule_id", data.schedule_id)
      .order("executed_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

/** Helpers for selects */
export const listContactsForSelect = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("contacts")
      .select("id, name, phone")
      .order("name", { ascending: true })
      .limit(500);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const listInstancesForSelect = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("instances")
      .select("id, name, status")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });
