import { createFileRoute } from "@tanstack/react-router";

/** Tempo máximo de uma rodada; menor que o intervalo do cron (1 min). */
const RUN_BUDGET_MS = 45_000;
/** Validade da reserva: se o processo cair no meio do envio, o agendamento volta a ficar disponível depois disso. */
const LOCK_MS = 15 * 60_000;

/**
 * Called by pg_cron every minute.
 * Fetches all pending schedules whose next_run_at <= now() and sends them via the instance provider
 * (Evolution: text; Meta Cloud API: approved template required).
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

        const { getEvolutionConfig } = await import("@/lib/evolution.server");
        const { getSender } = await import("@/lib/whatsapp/sender.server");
        const { sendApprovedTemplate } = await import("@/lib/whatsapp/templates.server");
        const { computeNextRunAt } = await import("@/lib/schedules.functions");
        const { recordScheduledMessage } = await import("@/lib/scheduled-message.server");

        const nowIso = new Date().toISOString();
        const { data: due, error } = await supabaseAdmin
          .from("schedules")
          .select("id, instance_id")
          .eq("status", "pending")
          .not("next_run_at", "is", null)
          .lte("next_run_at", nowIso)
          .or(`locked_until.is.null,locked_until.lt.${nowIso}`)
          .order("next_run_at")
          .limit(50);

        if (error) {
          return new Response(JSON.stringify({ error: error.message }), { status: 500 });
        }
        if (!due || due.length === 0) {
          return new Response(JSON.stringify({ processed: 0 }), { headers: { "Content-Type": "application/json" } });
        }

        const instIds = [...new Set(due.map((d) => d.instance_id).filter(Boolean))] as string[];
        const { data: instRows } = await supabaseAdmin
          .from("instances")
          .select("id, provider, instance_name, meta_phone_number_id, meta_access_token, evolution_url, evolution_apikey")
          .in("id", instIds.length ? instIds : ["00000000-0000-0000-0000-000000000000"]);
        const instById = new Map((instRows ?? []).map((r: any) => [r.id, r]));
        try {
          if ((instRows ?? []).some((r: any) => r.provider !== "meta" && !(r.evolution_url && r.evolution_apikey))) await getEvolutionConfig();
        } catch (e) {
          return new Response(
            JSON.stringify({ error: e instanceof Error ? e.message : "evolution not configured" }),
            { status: 503, headers: { "Content-Type": "application/json" } }
          );
        }

        let ok = 0;
        let fail = 0;
        const startedAt = Date.now();

        for (const candidate of due) {
          // O cron roda a cada minuto: o que sobrar fica para a próxima rodada.
          if (Date.now() - startedAt > RUN_BUDGET_MS) break;

          // Reserva atômica: outra rodada pode ter lido o mesmo agendamento; só quem reserva envia.
          const claimedAt = Date.now();
          const claimIso = new Date(claimedAt).toISOString();
          const { data: s, error: claimErr } = await supabaseAdmin
            .from("schedules")
            .update({ locked_until: new Date(claimedAt + LOCK_MS).toISOString() })
            .eq("id", candidate.id)
            .eq("status", "pending")
            .lte("next_run_at", claimIso)
            .or(`locked_until.is.null,locked_until.lt.${claimIso}`)
            .select(
              "id, company_id, contact_id, campaign_id, instance_id, template_id, message, schedule_type, scheduled_date, scheduled_time, weekly_days, monthly_day, status, next_run_at"
            )
            .maybeSingle();
          if (claimErr) {
            console.error("run-schedules: falha ao reservar", candidate.id, claimErr.message);
            continue;
          }
          if (!s) continue;

          let sendError: string | null = null;
          let sentText = "";
          let remoteId: string | null = null;
          try {
            // Resolve contact + instance + message body
            const [contactRes, tplRes] = await Promise.all([
              supabaseAdmin.from("contacts").select("phone, name").eq("id", s.contact_id!).maybeSingle(),
              s.template_id
                ? supabaseAdmin.from("templates").select("body, source").eq("id", s.template_id).maybeSingle()
                : Promise.resolve({ data: null, error: null } as any),
            ]);
            const contact = contactRes.data;
            const inst = instById.get(candidate.instance_id!) as any;
            const tpl = tplRes.data as { body: string; source: string } | null;
            if (!contact?.phone) throw new Error("Contato sem telefone");
            if (!inst) throw new Error("Instância não encontrada");
            const sender = await getSender(inst);
            const { toWaNumber } = await import("@/lib/phone");
            const number = toWaNumber(contact.phone);

            if (inst.provider === "meta" || tpl?.source === "meta") {
              if (!s.template_id || tpl?.source !== "meta") {
                throw new Error("Instância da API oficial da Meta só envia agendamentos com template aprovado da Meta.");
              }
              const r = await sendApprovedTemplate(supabaseAdmin, sender, number, s.template_id, {
                nome: contact.name,
                telefone: contact.phone,
              });
              sentText = r.body;
              remoteId = r.remoteId;
            } else {
              let text = (tpl?.body ?? s.message ?? "").toString();
              text = text
                .replaceAll("{{nome}}", contact.name ?? "")
                .replaceAll("{{name}}", contact.name ?? "")
                .replaceAll("{{telefone}}", contact.phone ?? "")
                .replaceAll("{{phone}}", contact.phone ?? "");
              if (!text.trim()) throw new Error("Mensagem vazia");
              sentText = text;
              ({ remoteId } = await sender.sendText(number, text));
            }
            ok++;
            await recordScheduledMessage(supabaseAdmin, {
              company_id: s.company_id,
              instance_id: candidate.instance_id!,
              contact_id: s.contact_id!,
              phone: contact.phone,
              message_type: tpl?.source === "meta" ? "template" : "text",
              content: sentText,
              remote_message_id: remoteId,
            });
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
                locked_until: null,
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
                locked_until: null,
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
                ...(remoteId ? { remote_message_id: remoteId } : {}),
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

        return new Response(JSON.stringify({ processed: ok + fail, ok, fail }), {
          headers: { "Content-Type": "application/json" },
        });
      },
    },
  },
});
