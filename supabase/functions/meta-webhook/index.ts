// Webhook da WhatsApp Cloud API (API oficial da Meta).
//   GET  → verificação do webhook (hub.mode / hub.verify_token / hub.challenge)
//   POST → mensagens recebidas e status (sent/delivered/read/failed), assinado com X-Hub-Signature-256
// A instância é achada por metadata.phone_number_id. Regras de negócio em ../_shared/inbound.ts.
import { CORS, INSTANCE_COLUMNS, json, storeInbound, supabase, updateMessageStatus } from "../_shared/inbound.ts";
import { getGraphVersion } from "../_shared/send.ts";
import { parseMetaWebhook, verifySignature, type MetaInboundMessage } from "../_shared/meta-parse.ts";

async function getMetaSettings() {
  const { data } = await supabase
    .from("platform_settings")
    .select("meta_app_secret, meta_verify_token")
    .eq("id", true)
    .maybeSingle();
  return { appSecret: (data as any)?.meta_app_secret ?? "", verifyToken: (data as any)?.meta_verify_token ?? "" };
}

async function downloadMedia(instance: any, mediaId: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  try {
    const v = await getGraphVersion();
    const auth = { Authorization: `Bearer ${instance.meta_access_token}` };
    const metaRes = await fetch(`https://graph.facebook.com/${v}/${encodeURIComponent(mediaId)}`, { headers: auth });
    if (!metaRes.ok) {
      console.warn("meta media lookup HTTP", metaRes.status, await metaRes.text().catch(() => ""));
      return null;
    }
    const info: any = await metaRes.json();
    if (!info?.url) return null;
    const fileRes = await fetch(info.url, { headers: auth });
    if (!fileRes.ok) {
      console.warn("meta media download HTTP", fileRes.status);
      return null;
    }
    return { bytes: new Uint8Array(await fileRes.arrayBuffer()), mime: info.mime_type ?? fileRes.headers.get("content-type") ?? "" };
  } catch (e) {
    console.warn("meta media download failed:", e);
    return null;
  }
}

async function handleMessage(instance: any, m: MetaInboundMessage) {
  await storeInbound(
    instance,
    {
      remoteId: m.remoteId,
      fromMe: false,
      phone: m.from,
      remoteJid: m.from,
      isGroup: false,
      contactName: m.name,
      message_type: m.message_type,
      content: m.content,
      caption: m.caption,
      media_mime_type: m.mime,
      file_name: m.fileName,
      timestamp: m.timestamp,
      quotedRemoteId: m.quotedRemoteId,
    },
    {
      mediaFolder: "meta",
      resolveMedia: m.mediaId && instance.meta_access_token ? () => downloadMedia(instance, m.mediaId!) : undefined,
    },
  );
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });

  if (req.method === "GET") {
    const url = new URL(req.url);
    const { verifyToken } = await getMetaSettings();
    const ok =
      url.searchParams.get("hub.mode") === "subscribe" &&
      !!verifyToken &&
      url.searchParams.get("hub.verify_token") === verifyToken;
    if (!ok) return json({ error: "forbidden" }, 403);
    return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const raw = await req.text();
  const { appSecret } = await getMetaSettings();
  if (!appSecret) {
    console.error("meta_app_secret não configurado; rejeitando");
    return json({ error: "webhook not configured" }, 401);
  }
  if (!(await verifySignature(raw, req.headers.get("x-hub-signature-256"), appSecret))) {
    return json({ error: "invalid signature" }, 401);
  }

  let payload: any;
  try {
    payload = JSON.parse(raw);
  } catch {
    return json({ error: "invalid json" }, 400);
  }

  const events = parseMetaWebhook(payload);
  const byPnid = new Map<string, typeof events>();
  for (const e of events) byPnid.set(e.phoneNumberId, [...(byPnid.get(e.phoneNumberId) ?? []), e]);

  for (const [pnid, list] of byPnid) {
    const { data: instance } = await supabase
      .from("instances")
      .select(INSTANCE_COLUMNS)
      .eq("provider", "meta")
      .eq("meta_phone_number_id", pnid)
      .maybeSingle();
    const eventType = list.some((e) => e.kind === "message") ? "MESSAGES_UPSERT" : "MESSAGES_UPDATE";
    if (!instance) {
      await supabase.from("webhook_events").insert({
        instance_name: `meta:${pnid}`,
        event_type: eventType,
        success: false,
        error_message: "unknown_instance",
        payload,
      });
      console.warn("meta webhook for unknown phone_number_id:", pnid);
      continue;
    }

    let success = true;
    let errorMessage: string | null = null;
    try {
      for (const e of list) {
        if (e.kind === "message") await handleMessage(instance, e);
        else await updateMessageStatus((instance as any).company_id, e.remoteId, e.status, e.error);
      }
    } catch (err) {
      success = false;
      errorMessage = err instanceof Error ? err.message : String(err);
      console.error("meta webhook handler error:", errorMessage);
    }

    const now = new Date().toISOString();
    await supabase.from("webhook_events").insert({
      company_id: (instance as any).company_id,
      instance_id: (instance as any).id,
      instance_name: (instance as any).instance_name,
      event_type: eventType,
      success,
      error_message: errorMessage,
      payload,
    });
    const patch: Record<string, unknown> = { webhook_last_event_at: now };
    if (success) Object.assign(patch, { status: "connected", last_activity: now });
    await supabase.from("instances").update(patch).eq("id", (instance as any).id);
  }

  // A Meta reenvia se não receber 200; erros ficam em webhook_events.
  return json({ ok: true });
});
