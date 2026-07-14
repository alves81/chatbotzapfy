import { createFileRoute } from "@tanstack/react-router";

/**
 * Called by pg_cron every minute.
 * Fetches all pending schedules whose next_run_at <= now() and sends them via Evolution.
 * After sending, sets status to "sent" (for "once") or recomputes next_run_at (for recurring).
 */
export const Route = createFileRoute("/api/public/hooks/run-schedules")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const provided =
          request.headers.get("x-cron-secret") ||
          request.headers.get("authorization")?.replace("Bearer ", "") ||
          "";
        if (!provided) {
          return new Response(JSON.stringify({ error: "unauthorized" }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          });
        }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: okSecret, error: rpcErr } = await (supabaseAdmin as any).rpc("verify_cron_secret", { p_secret: provided });
        if (rpcErr || okSecret !== true) {
          return new Response(JSON.stringify({ error: "unauthorized" }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          });
        }

        const { evolution, getEvolutionConfig } = await import("@/lib/evolution.server");
        const { computeNextRunAt } = await import("@/lib/schedules.functions");

        const nowIso = new Date().toISOString();
        const { data: due, error } = await supabaseAdmin
          .from("schedules")
          .select(
            "id, company_id, contact_id, campaign_id, instance_id, template_id, message, schedule_type, scheduled_date, scheduled_time, weekly_days, monthly_day, status, next_run_at"
          )
          .eq("status", "pending")
          .not("next_run_at", "is", null)
          .lte("next_run_at", nowIso)
          .limit(50);

        if (error) {
          return new Response(JSON.stringify({ error: error.message }), { status: 500 });
        }
        if (!due || due.length === 0) {
          return new Response(JSON.stringify({ processed: 0 }), { headers: { "Content-Type": "application/json" } });
        }

        let cfg;
        try {
          cfg = await getEvolutionConfig();
        } catch (e) {
          return new Response(
            JSON.stringify({ error: e instanceof Error ? e.message : "evolution not configured" }),
            { status: 503, headers: { "Content-Type": "application/json" } }
          );
        }

        let ok = 0;
        let fail = 0;

        for (const s of due) {
          let sendError: string | null = null;
          let sentText = "";
          try {
            // Resolve contact + instance + message body
            const [contactRes, instRes, tplRes] = await Promise.all([
              supabaseAdmin.from("contacts").select("phone, name").eq("id", s.contact_id!).maybeSingle(),
              supabaseAdmin.from("instances").select("instance_name").eq("id", s.instance_id!).maybeSingle(),
              s.template_id
                ? supabaseAdmin.from("templates").select("body").eq("id", s.template_id).maybeSingle()
                : Promise.resolve({ data: null, error: null } as any),
            ]);
            const contact = contactRes.data;
            const inst = instRes.data;
            const tpl = tplRes.data as { body: string } | null;
            if (!contact?.phone) throw new Error("Contato sem telefone");
            if (!inst?.instance_name) throw new Error("Instância não encontrada");

            let text = (tpl?.body ?? s.message ?? "").toString();
            text = text
              .replaceAll("{{nome}}", contact.name ?? "")
              .replaceAll("{{name}}", contact.name ?? "")
              .replaceAll("{{telefone}}", contact.phone ?? "")
              .replaceAll("{{phone}}", contact.phone ?? "");
            if (!text.trim()) throw new Error("Mensagem vazia");
            sentText = text;

            // Build WhatsApp number honoring stored country code / retro-compat.
            const { toWaNumber } = await import("@/lib/phone");
            const number = toWaNumber(contact.phone);
            const { translateEvolutionError } = await import("@/lib/evolution-errors");
            try {
              await evolution.sendText(cfg, inst.instance_name, number, text);
            } catch (err) {
              throw new Error(translateEvolutionError(err));
            }
            ok++;
          } catch (e) {
            sendError = e instanceof Error ? e.message : String(e);
            fail++;
          }

          // Log execution
          await supabaseAdmin.from("schedule_executions").insert({
            company_id: s.company_id,
            schedule_id: s.id,
            status: sendError ? "error" : "success",
            details: sendError,
          });

          // Update schedule
          if (s.schedule_type === "once") {
            await supabaseAdmin
              .from("schedules")
              .update({
                status: sendError ? "error" : "sent",
                next_run_at: null,
              })
              .eq("id", s.id);
          } else {
            const next = computeNextRunAt({
              schedule_type: s.schedule_type as any,
              scheduled_date: s.scheduled_date,
              scheduled_time: s.scheduled_time!,
              weekly_days: (s.weekly_days as number[] | null) ?? null,
              monthly_day: s.monthly_day,
              from: new Date(),
            });
            await supabaseAdmin
              .from("schedules")
              .update({
                next_run_at: next ? next.toISOString() : null,
                status: "pending",
              })
              .eq("id", s.id);
          }

          const schedule = s as typeof s & { campaign_id?: string | null };
          if (schedule.campaign_id && schedule.contact_id) {
            await supabaseAdmin
              .from("campaign_recipients")
              .update({
                status: sendError ? "error" : "sent",
                error_message: sendError,
                sent_at: sendError ? null : new Date().toISOString(),
                ...(sentText ? { resolved_message: sentText } : {}),
              })
              .eq("campaign_id", schedule.campaign_id)
              .eq("contact_id", schedule.contact_id);

            const [{ count: sentCount }, { count: errorCount }, { count: pendingCount }] = await Promise.all([
              supabaseAdmin
                .from("campaign_recipients")
                .select("id", { count: "exact", head: true })
                .eq("campaign_id", schedule.campaign_id)
                .in("status", ["sent", "delivered", "read"]),
              supabaseAdmin
                .from("campaign_recipients")
                .select("id", { count: "exact", head: true })
                .eq("campaign_id", schedule.campaign_id)
                .eq("status", "error"),
              supabaseAdmin
                .from("campaign_recipients")
                .select("id", { count: "exact", head: true })
                .eq("campaign_id", schedule.campaign_id)
                .eq("status", "pending"),
            ]);
            const remaining = pendingCount ?? 0;
            await supabaseAdmin
              .from("campaigns")
              .update({
                status: remaining === 0 ? (errorCount ? "error" : "completed") : "running",
                sent_count: sentCount ?? 0,
                error_count: errorCount ?? 0,
                started_at: new Date().toISOString(),
                completed_at: remaining === 0 ? new Date().toISOString() : null,
              })
              .eq("id", schedule.campaign_id);
          }
        }

        return new Response(JSON.stringify({ processed: due.length, ok, fail }), {
          headers: { "Content-Type": "application/json" },
        });
      },
    },
  },
});
