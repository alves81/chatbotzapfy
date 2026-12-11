// Evolution API webhook receiver.
// Events handled:
//   - MESSAGES_UPSERT      → upsert contact + conversation, download media to Storage, insert message
//   - MESSAGES_UPDATE      → update message status (sent/delivered/read)
//   - CONNECTION_UPDATE    → update instances.status / phone_number
//   - QRCODE_UPDATED       → update instances.status = 'connecting' (QR available)
// Regras de negócio (contato, conversa, chatbot…) ficam em ../_shared/inbound.ts.
import {
  b64ToBytes,
  CORS,
  digitsOnly,
  INSTANCE_COLUMNS,
  json,
  storeInbound,
  supabase,
  updateMessageStatus,
} from "../_shared/inbound.ts";
import { getGlobalEvolution } from "../_shared/send.ts";

function phoneFromJid(jid: string | undefined | null): string {
  if (!jid) return "";
  const left = jid.split("@")[0] ?? "";
  return digitsOnly(left.split(":")[0]);
}

/** stanzaId da mensagem citada: a Evolution põe o contextInfo na raiz ou dentro do nó do tipo. */
function quotedIdOf(msg: any): string | null {
  const direct = msg?.contextInfo?.stanzaId;
  if (direct) return String(direct);
  for (const node of Object.values(msg?.message ?? {})) {
    const id = (node as any)?.contextInfo?.stanzaId;
    if (id) return String(id);
  }
  return null;
}

function extractMessage(msg: any): {
  message_type: string;
  content: string | null;
  media_mime_type: string | null;
  file_name: string | null;
  caption: string | null;
  remote_url: string | null;
  inline_b64: string | null;
} {
  const m = msg?.message ?? {};
  if (m.conversation) {
    return { message_type: "text", content: m.conversation, media_mime_type: null, file_name: null, caption: null, remote_url: null, inline_b64: null };
  }
  if (m.extendedTextMessage?.text) {
    return { message_type: "text", content: m.extendedTextMessage.text, media_mime_type: null, file_name: null, caption: null, remote_url: null, inline_b64: null };
  }
  // Evolution v2 with webhookBase64=true may attach base64 either at message root
  // or inside the specific media node. Capture both.
  const rootB64: string | null = m.base64 ?? msg.base64 ?? null;
  if (m.imageMessage) {
    return { message_type: "image", content: null, media_mime_type: m.imageMessage.mimetype ?? "image/jpeg", file_name: null, caption: m.imageMessage.caption ?? null, remote_url: m.imageMessage.url ?? null, inline_b64: m.imageMessage.base64 ?? rootB64 };
  }
  if (m.videoMessage) {
    return { message_type: "video", content: null, media_mime_type: m.videoMessage.mimetype ?? "video/mp4", file_name: null, caption: m.videoMessage.caption ?? null, remote_url: m.videoMessage.url ?? null, inline_b64: m.videoMessage.base64 ?? rootB64 };
  }
  if (m.audioMessage) {
    return { message_type: "audio", content: null, media_mime_type: m.audioMessage.mimetype ?? "audio/ogg", file_name: null, caption: null, remote_url: m.audioMessage.url ?? null, inline_b64: m.audioMessage.base64 ?? rootB64 };
  }
  if (m.documentMessage) {
    return { message_type: "document", content: null, media_mime_type: m.documentMessage.mimetype ?? null, file_name: m.documentMessage.fileName ?? null, caption: m.documentMessage.caption ?? null, remote_url: m.documentMessage.url ?? null, inline_b64: m.documentMessage.base64 ?? rootB64 };
  }
  if (m.stickerMessage) {
    return { message_type: "sticker", content: null, media_mime_type: m.stickerMessage.mimetype ?? "image/webp", file_name: null, caption: null, remote_url: m.stickerMessage.url ?? null, inline_b64: m.stickerMessage.base64 ?? rootB64 };
  }
  if (m.locationMessage) {
    const lm = m.locationMessage;
    return { message_type: "location", content: `${lm.degreesLatitude},${lm.degreesLongitude}`, media_mime_type: null, file_name: null, caption: lm.name ?? null, remote_url: null, inline_b64: null };
  }
  return { message_type: "unknown", content: JSON.stringify(m).slice(0, 1000), media_mime_type: null, file_name: null, caption: null, remote_url: null, inline_b64: null };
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
    .select(INSTANCE_COLUMNS)
    .eq("instance_name", instanceName)
    .maybeSingle();
  return data;
}

async function fetchBase64FromEvolution(instance: any, msg: any): Promise<string | null> {
  try {
    const global = await getGlobalEvolution();
    const url = instance.evolution_url ?? global?.url;
    const apikey = instance.evolution_apikey ?? global?.apikey;
    if (!url || !apikey) return null;
    const res = await fetch(
      `${String(url).replace(/\/$/, "")}/chat/getBase64FromMediaMessage/${encodeURIComponent(instance.instance_name)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey },
        body: JSON.stringify({ message: { key: msg.key }, convertToMp4: false }),
      },
    );
    if (!res.ok) {
      console.warn("getBase64FromMediaMessage HTTP", res.status, await res.text());
      return null;
    }
    const body: any = await res.json().catch(() => null);
    return body?.base64 ?? body?.media ?? body?.data ?? null;
  } catch (e) {
    console.warn("fetchBase64FromEvolution failed:", e);
    return null;
  }
}

async function fetchGroupSubject(instance: any, groupJid: string): Promise<string | null> {
  try {
    const global = await getGlobalEvolution();
    const url = instance.evolution_url ?? global?.url;
    const apikey = instance.evolution_apikey ?? global?.apikey;
    if (!url || !apikey) return null;
    const res = await fetch(
      `${String(url).replace(/\/$/, "")}/group/findGroupInfos/${encodeURIComponent(instance.instance_name)}?groupJid=${encodeURIComponent(groupJid)}`,
      { headers: { apikey } },
    );
    if (!res.ok) return null;
    const body: any = await res.json().catch(() => null);
    const subject = body?.subject ?? body?.data?.subject ?? null;
    return subject ? String(subject) : null;
  } catch (_e) {
    return null;
  }
}

async function handleMessagesUpsert(instance: any, data: any) {
  const items: any[] = Array.isArray(data?.messages) ? data.messages : [data];
  for (const msg of items) {
    if (!msg?.key) continue;
    const rawFromMe = msg.key.fromMe;
    const fromMe: boolean = rawFromMe === true || String(rawFromMe).toLowerCase() === "true";
    const remoteJid: string = msg.key.remoteJid ?? "";
    if (remoteJid === "status@broadcast") continue;
    const isGroup = remoteJid.endsWith("@g.us");

    // For groups, use the group JID as the phone-key so ensureContact is stable
    // (digitsOnly on a group JID would collapse timestamps and lose uniqueness).
    const phone = isGroup ? remoteJid : phoneFromJid(remoteJid);
    if (!phone) continue;
    const pushName: string | null = msg.pushName ?? null;
    // The real group subject only ever comes from groupMetadata.subject.
    // msg.pushName in group messages is the PARTICIPANT's name, never the group name,
    // so we must not use it as a fallback for the contact/conversation title.
    let groupName: string | null = (msg?.groupMetadata?.subject ?? data?.groupMetadata?.subject ?? null) as string | null;
    if (isGroup && !groupName) {
      // Ask Evolution for the real group subject instead of falling back to a participant name.
      groupName = await fetchGroupSubject(instance, remoteJid);
    }
    const groupFallback = isGroup ? `Grupo ${remoteJid.split("@")[0].slice(-6)}` : null;

    const ext = extractMessage(msg);
    const tsSec: number | undefined = msg.messageTimestamp;
    const ts = tsSec ? new Date(Number(tsSec) * 1000).toISOString() : new Date().toISOString();

    await storeInbound(
      instance,
      {
        remoteId: msg.key.id ?? null,
        fromMe,
        phone,
        remoteJid,
        isGroup,
        contactName: isGroup ? (groupName ?? groupFallback) : (fromMe ? null : pushName),
        forceUpdateName: isGroup && !!groupName,
        message_type: ext.message_type,
        content: ext.content,
        caption: ext.caption,
        media_mime_type: ext.media_mime_type,
        file_name: ext.file_name,
        timestamp: ts,
        participantJid: isGroup ? (msg.key.participant ?? null) : null,
        participantName: isGroup ? (pushName ?? null) : null,
        quotedRemoteId: quotedIdOf(msg),
      },
      {
        fallbackMediaUrl: ext.remote_url,
        resolveMedia: async () => {
          const b64 = ext.inline_b64 ?? (await fetchBase64FromEvolution(instance, msg));
          if (!b64) return null;
          return { bytes: b64ToBytes(b64), mime: ext.media_mime_type ?? "application/octet-stream" };
        },
      },
    );
  }
}

async function handleMessagesUpdate(instance: { id: string; company_id: string }, data: any) {
  const items: any[] = Array.isArray(data) ? data : Array.isArray(data?.messages) ? data.messages : [data];
  for (const upd of items) {
    const id: string | undefined = upd?.key?.id ?? upd?.keyId ?? upd?.messageId;
    if (!id) continue;
    const status = mapStatus(upd.status ?? upd.update?.status);
    if (!status) continue;
    await updateMessageStatus(instance.company_id, id, status);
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