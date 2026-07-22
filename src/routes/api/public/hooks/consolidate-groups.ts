import { createFileRoute } from "@tanstack/react-router";

/**
 * Called hourly by pg_cron.
 * Merges duplicate group conversations (same instance_id + remote_jid + is_group=true)
 * into the oldest one, moving messages/notes/deals over and deleting the extras.
 * Logs a summary line to activity_logs per company that had merges.
 */
export const Route = createFileRoute("/api/public/hooks/consolidate-groups")({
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
        const { data: okSecret, error: rpcErr } = await (supabaseAdmin as any).rpc(
          "verify_cron_secret",
          { p_secret: provided },
        );
        if (rpcErr || okSecret !== true) {
          return new Response(JSON.stringify({ error: "unauthorized" }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          });
        }

        const { data: groups, error } = await supabaseAdmin
          .from("conversations")
          .select("id, company_id, instance_id, remote_jid, created_at")
          .eq("is_group", true)
          .not("remote_jid", "is", null)
          .order("created_at", { ascending: true });
        if (error) {
          return new Response(JSON.stringify({ error: error.message }), { status: 500 });
        }

        const buckets = new Map<string, any[]>();
        for (const g of groups ?? []) {
          const k = `${g.instance_id}::${g.remote_jid}`;
          if (!buckets.has(k)) buckets.set(k, []);
          buckets.get(k)!.push(g);
        }

        const perCompany = new Map<string, { merged: number; moved: number; removed: number }>();
        let totalMerged = 0;
        let totalMoved = 0;
        let totalRemoved = 0;

        for (const list of buckets.values()) {
          if (list.length < 2) continue;
          const keeper = list[0];
          const dupes = list.slice(1);
          const bump = perCompany.get(keeper.company_id) ?? { merged: 0, moved: 0, removed: 0 };
          for (const d of dupes) {
            const { count } = await supabaseAdmin
              .from("messages")
              .select("id", { count: "exact", head: true })
              .eq("conversation_id", d.id);
            const moved = count ?? 0;
            await supabaseAdmin.from("messages").update({ conversation_id: keeper.id }).eq("conversation_id", d.id);
            await supabaseAdmin.from("internal_notes").update({ conversation_id: keeper.id }).eq("conversation_id", d.id);
            await supabaseAdmin.from("deals").update({ conversation_id: keeper.id }).eq("conversation_id", d.id);
            await supabaseAdmin.from("conversations").delete().eq("id", d.id);
            bump.moved += moved;
            bump.removed += 1;
            totalMoved += moved;
            totalRemoved += 1;
          }
          bump.merged += 1;
          totalMerged += 1;
          perCompany.set(keeper.company_id, bump);

          const { data: last } = await supabaseAdmin
            .from("messages")
            .select("content, timestamp")
            .eq("conversation_id", keeper.id)
            .order("timestamp", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (last) {
            await supabaseAdmin
              .from("conversations")
              .update({ last_message: last.content, last_message_at: last.timestamp })
              .eq("id", keeper.id);
          }
        }

        for (const [company_id, stats] of perCompany.entries()) {
          await supabaseAdmin.from("activity_logs").insert({
            company_id,
            action: "consolidate_groups",
            entity_type: "conversation",
            details: {
              source: "cron",
              merged_groups: stats.merged,
              moved_messages: stats.moved,
              removed_conversations: stats.removed,
              at: new Date().toISOString(),
            },
          } as any);
        }

        return new Response(
          JSON.stringify({
            merged_groups: totalMerged,
            moved_messages: totalMoved,
            removed_conversations: totalRemoved,
            companies_affected: perCompany.size,
          }),
          { headers: { "Content-Type": "application/json" } },
        );
      },
    },
  },
});
