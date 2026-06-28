// Evolution API webhook receiver.
// Configured URL (Evolution side): https://<project>.supabase.co/functions/v1/evolution-webhook
//
// Events handled:
//   - MESSAGES_UPSERT      → upsert contact + conversation, insert message
//   - MESSAGES_UPDATE      → update message status (sent/delivered/read)
//   - CONNECTION_UPDATE    → update instances.status / phone_number
//   - QRCODE_UPDATED       → update instances.status = 'connecting' (QR available)
//
// Auth: optional global secret. If EVOLUTION_WEBHOOK_TOKEN is set, request must
// send it via header `apikey` or `authorization: Bearer …`. The event is always
// validated against an existing instance row before any write.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS },
  });
}

function digitsOnly(s: unknown): string {
  return String(s ?? "").replace(/\D/g, "");
}

// Extract phone digits from a jid like "5511999999999@s.whatsapp.net"
function phoneFromJid(jid: string | undefined | null): string {
  if (!jid) return "";
  const left = jid.split("@")[0] ?? "";
  // Strip any device suffix like ":1"
  return digitsOnly(left.split(":")[0]);
}

// Map Evolution message payload → our message_type + content + media fields
function extractMessage(msg: any): {
  message_type: string;
  content: string | null;
  media_url: string | null;
  media_mime_type: string | null;
  file_name: string | null;
  caption: string | null;
} {
  const m = msg?.message ?? {};
  if (m.conversation) {
    return { message_type: "text", content: m.conversation, media_url: null, media_mime_type: null, file_name: null, caption: null };
  }
  if (m.extendedTextMessage?.text) {
    return { message_type: "text", content: m.extendedTextMessage.text, media_url: null, media_mime_type: null, file_name: null, caption: null };
  }
  if (m.imageMessage) {
    return { message_type: "image", content: null, media_url: m.imageMessage.url ?? null, media_mime_type: m.imageMessage.mimetype ?? "image/jpeg", file_name: null, caption: m.imageMessage.caption ?? null };
  }
  if (m.videoMessage) {
    return { message_type: "video", content: null, media_url: m.videoMessage.url ?? null, media_mime_type: m.videoMessage.mimetype ?? "video/mp4", file_name: null, caption: m.videoMessage.caption ?? null };
  }
  if (m.audioMessage) {
    return { message_type: "audio", content: null, media_url: m.audioMessage.url ?? null, media_mime_type: m.audioMessage.mimetype ?? "audio/ogg", file_name: null, caption: null };
  }
  if (m.documentMessage) {
    return { message_type: "document", content: null, media_url: m.documentMessage.url ?? null, media_mime_type: m.documentMessage.mimetype ?? null, file_name: m.documentMessage.fileName ?? null, caption: m.documentMessage.caption ?? null };
  }
  if (m.stickerMessage) {
    return { message_type: "sticker", content: null, media_url: m.stickerMessage.url ?? null, media_mime_type: m.stickerMessage.mimetype ?? "image/webp", file_name: null, caption: null };
  }
  if (m.locationMessage) {
    const lm = m.locationMessage;
    return { message_type: "location", content: `${lm.degreesLatitude},${lm.degreesLongitude}`, media_url: null, media_mime_type: null, file_name: null, caption: lm.name ?? null };
  }
  return { message_type: "unknown", content: JSON.stringify(m).slice(0, 1000), media_url: null, media_mime_type: null, file_name: null, caption: null };
}

function mapStatus(s: string | number | undefined): string | null {
  if (s === undefined || s === null) return null;
  const v = String(s).toUpperCase();
  if (v === "READ" || v === "4") return "read";
  if (v === "DELIVERY_ACK" || v === "3") return "delivered";
  if (v === "SERVER_ACK" || v === "2" || v === "SENT") return "sent";
  if (v === "PENDING" || v === "1") return "pending";
  if (v === "ERROR" || v === "0") return "error";
  return null;
}

function mapConnState(s: string | undefined): string {
  if (s === "open") return "connected";
  if (s === "connecting") return "connecting";
  return "disconnected";
}

async function findInstance(instanceName: string) {
  if (!instanceName) return null;
  const { data } = await supabase
    .from("instances")
    .select("id, company_id, instance_name")
    .eq("instance_name", instanceName)
    .maybeSingle();
  return data;
}

async function ensureContact(company_id: string, phone: string, name: string | null) {
  if (!phone) return null;
  const { data: existing } = await supabase
    .from("contacts")
    .select("id, name")
    .eq("company_id", company_id)
    .eq("phone", phone)
    .maybeSingle();
  if (existing) {
    // Patch missing name once
    if (!existing.name && name) {
      await supabase.from("contacts").update({ name }).eq("id", existing.id);
    }
    return existing.id as string;
  }
  const { data: created, error } = await supabase
    .from("contacts")
    .insert({ company_id, phone, name: name ?? phone })
    .select("id")
    .single();
  if (error) {
    console.error("ensureContact insert failed:", error.message);
    return null;
  }
  return created.id as string;
}

async function ensureConversation(company_id: string, instance_id: string, contact_id: string) {
  const { data: existing } = await supabase
    .from("conversations")
    .select("id")
    .eq("company_id", company_id)
    .eq("instance_id", instance_id)
    .eq("contact_id", contact_id)
    .maybeSingle();
  if (existing) return existing.id as string;
  const { data: created, error } = await supabase
    .from("conversations")
    .insert({ company_id, instance_id, contact_id, status: "open", unread_count: 0 })
    .select("id")
    .single();
  if (error) {
    console.error("ensureConversation insert failed:", error.message);
    return null;
  }
  return created.id as string;
}

async function handleMessagesUpsert(instance: { id: string; company_id: string }, data: any) {
  // Evolution sends either a single message or { messages: [...] }
  const items: any[] = Array.isArray(data?.messages) ? data.messages : [data];
  for (const msg of items) {
    if (!msg?.key) continue;
    // Evolution may send fromMe as boolean or as a string. Treat only true/"true"
    // as outbound; "false" must remain inbound so the UI can style and notify.
    const rawFromMe = msg.key.fromMe;
    const fromMe: boolean = rawFromMe === true || String(rawFromMe).toLowerCase() === "true";
    const remoteJid: string = msg.key.remoteJid ?? "";
    if (remoteJid.endsWith("@g.us") || remoteJid === "status@broadcast") continue; // skip groups / status

    const phone = phoneFromJid(remoteJid);
    if (!phone) continue;
    const pushName: string | null = msg.pushName ?? null;

    const contactId = await ensureContact(instance.company_id, phone, fromMe ? null : pushName);
    if (!contactId) continue;
    const convId = await ensureConversation(instance.company_id, instance.id, contactId);
    if (!convId) continue;

    const ext = extractMessage(msg);
    const tsSec: number | undefined = msg.messageTimestamp;
    const ts = tsSec ? new Date(Number(tsSec) * 1000).toISOString() : new Date().toISOString();

    // Idempotency by remote_message_id
    if (msg.key.id) {
      const { data: dup } = await supabase
        .from("messages")
        .select("id")
        .eq("conversation_id", convId)
        .eq("remote_message_id", msg.key.id)
        .maybeSingle();
      if (dup) continue;
    }

    const { error: msgErr } = await supabase.from("messages").insert({
      company_id: instance.company_id,
      conversation_id: convId,
      from_me: fromMe,
      message_type: ext.message_type,
      content: ext.content,
      media_url: ext.media_url,
      media_mime_type: ext.media_mime_type,
      file_name: ext.file_name,
      caption: ext.caption,
      status: fromMe ? "sent" : "received",
      remote_message_id: msg.key.id ?? null,
      timestamp: ts,
    });
    if (msgErr) {
      console.error("insert message failed:", msgErr.message);
      continue;
    }

    const preview = (ext.content ?? ext.caption ?? `[${ext.message_type}]`).slice(0, 200);
    const convPatch: any = { last_message: preview, last_message_at: ts };
    if (!fromMe) {
      // Increment unread
      const { data: cur } = await supabase
        .from("conversations")
        .select("unread_count")
        .eq("id", convId)
        .maybeSingle();
      convPatch.unread_count = (cur?.unread_count ?? 0) + 1;
    }
    await supabase.from("conversations").update(convPatch).eq("id", convId);
  }
}

async function handleMessagesUpdate(instance: { id: string; company_id: string }, data: any) {
  const items: any[] = Array.isArray(data) ? data : Array.isArray(data?.messages) ? data.messages : [data];
  for (const upd of items) {
    const id: string | undefined = upd?.key?.id ?? upd?.keyId ?? upd?.messageId;
    if (!id) continue;
    const status = mapStatus(upd.status ?? upd.update?.status);
    if (!status) continue;
    await supabase
      .from("messages")
      .update({ status })
      .eq("company_id", instance.company_id)
      .eq("remote_message_id", id);
  }
}

async function handleConnectionUpdate(instance: { id: string }, data: any) {
  const state = data?.state ?? data?.connection ?? data?.status;
  const patch: any = { status: mapConnState(state), last_activity: new Date().toISOString() };
  const wid = data?.wuid ?? data?.user?.id ?? data?.number;
  if (wid) patch.phone_number = phoneFromJid(String(wid));
  await supabase.from("instances").update(patch).eq("id", instance.id);
}

async function handleQrUpdate(instance: { id: string }) {
  await supabase
    .from("instances")
    .update({ status: "connecting", last_activity: new Date().toISOString() })
    .eq("id", instance.id);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  // Mandatory shared-secret check — reject if token is not configured or does not match.
  const expected = Deno.env.get("EVOLUTION_WEBHOOK_TOKEN");
  if (!expected) {
    console.error("EVOLUTION_WEBHOOK_TOKEN is not configured; rejecting request");
    return json({ error: "webhook not configured" }, 401);
  }
  const provided =
    req.headers.get("apikey") ||
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    "";
  if (provided !== expected) return json({ error: "unauthorized" }, 401);


  let payload: any = null;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }

  // Evolution payload shape: { event, instance, data, ... }
  const event: string = String(payload?.event ?? "").toUpperCase().replace(/\./g, "_");
  const instanceName: string = payload?.instance ?? payload?.instanceName ?? "";
  const data = payload?.data ?? payload;

  const instance = await findInstance(instanceName);
  if (!instance) {
    await supabase.from("webhook_events").insert({
      instance_name: instanceName,
      event_type: event || "UNKNOWN",
      success: false,
      error_message: "unknown_instance",
      payload,
    });
    console.warn("webhook for unknown instance:", instanceName, "event:", event);
    return json({ ok: true, ignored: "unknown_instance" });
  }

  let success = true;
  let errorMessage: string | null = null;
  try {
    switch (event) {
      case "MESSAGES_UPSERT":
        await handleMessagesUpsert(instance as any, data);
        break;
      case "MESSAGES_UPDATE":
        await handleMessagesUpdate(instance as any, data);
        break;
      case "CONNECTION_UPDATE":
        await handleConnectionUpdate(instance, data);
        break;
      case "QRCODE_UPDATED":
        await handleQrUpdate(instance);
        break;
      default:
        // Acknowledge unhandled events but still log them.
        break;
    }
  } catch (e) {
    success = false;
    errorMessage = e instanceof Error ? e.message : String(e);
    console.error("webhook handler error:", errorMessage);
  }

  await supabase.from("webhook_events").insert({
    company_id: (instance as any).company_id,
    instance_id: (instance as any).id,
    instance_name: instanceName,
    event_type: event || "UNKNOWN",
    success,
    error_message: errorMessage,
    payload,
  });

  await supabase
    .from("instances")
    .update({ webhook_last_event_at: new Date().toISOString() })
    .eq("id", (instance as any).id);

  if (!success) return json({ error: errorMessage }, 500);
  return json({ ok: true });
});

