// Evolution API webhook receiver.
// Events handled:
//   - MESSAGES_UPSERT      → upsert contact + conversation, download media to Storage, insert message
//   - MESSAGES_UPDATE      → update message status (sent/delivered/read)
//   - MESSAGES_EDITED      → texto novo de mensagem editada (as criptografadas chegam no MESSAGES_UPSERT)
//   - CONNECTION_UPDATE    → update instances.status / phone_number
//   - QRCODE_UPDATED       → update instances.status = 'connecting' (QR available)
// Regras de negócio (contato, conversa, chatbot…) ficam em ../_shared/inbound.ts.
import {
  b64ToBytes,
  CORS,
  digitsOnly,
  INSTANCE_COLUMNS,
  json,
  storeEdit,
  storeInbound,
  supabase,
  updateMessageStatus,
} from "../_shared/inbound.ts";
import { getGlobalEvolution } from "../_shared/send.ts";
import { downloadRef, extractMessage, quotedIdOf } from "../_shared/evolution-parse.ts";
import { isOutdatedConnectionEvent } from "../_shared/connection-order.ts";
import { authorCandidates, decryptEdit, type EncryptedEdit, encryptedEditOf } from "../_shared/edited-message.ts";

function phoneFromJid(jid: string | undefined | null): string {
  if (!jid) return "";
  const left = jid.split("@")[0] ?? "";
  return digitsOnly(left.split(":")[0]);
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
        body: JSON.stringify({ message: downloadRef(msg), convertToMp4: false }),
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

async function handleEncryptedEdit(instance: any, msg: any, edit: EncryptedEdit, sender: string | null) {
  const sent = Number(msg.messageTimestamp) || Date.now() / 1000;
  const at = new Date(sent * 1000).toISOString();
  await storeEdit(instance, edit.targetId, at, async (originalCreatedAt) => {
    // O segredo veio no aviso da mensagem original, guardado em webhook_events na mesma hora.
    const created = new Date(originalCreatedAt).getTime();
    const { data } = await supabase
      .from("webhook_events")
      .select("secret:payload->data->message->messageContextInfo->messageSecret")
      .eq("instance_id", instance.id)
      .eq("event_type", "MESSAGES_UPSERT")
      .eq("payload->data->key->>id", edit.targetId)
      .gte("created_at", new Date(created - 5 * 60_000).toISOString())
      .lte("created_at", new Date(created + 30 * 60_000).toISOString())
      .limit(5);
    const secret = (data as any[] | null)?.find((r) => r.secret)?.secret;
    if (!secret) return null;
    return (await decryptEdit(edit, secret, authorCandidates(msg.key, sender)))?.text ?? null;
  });
}

/** Edição sem criptografia (aparelhos antigos): `data` é o protocolMessage. Também chega aqui "apagar para todos", ignorado. */
async function handleMessagesEdited(instance: any, data: any) {
  const id = data?.key?.id;
  if (!id || !data.editedMessage) return;
  const ext = extractMessage({ message: data.editedMessage });
  const ms = Number(data.timestampMs) || Date.now();
  await storeEdit(instance, String(id), new Date(ms).toISOString(), async () => (ext ? (ext.content ?? ext.caption ?? "") : null));
}

async function handleMessagesUpsert(instance: any, data: any, sender: string | null) {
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
    const edit = encryptedEditOf(msg.message);
    if (edit) {
      await handleEncryptedEdit(instance, msg, edit, sender);
      continue;
    }
    const ext = extractMessage(msg);
    if (!ext) continue;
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

/** Aviso de conexão reenviado com atraso não pode desfazer um mais novo que já foi aplicado. */
async function isLateConnectionEvent(instance: { id: string }, dateTime: unknown): Promise<boolean> {
  if (typeof dateTime !== "string" || !dateTime) return false;
  const { data } = await supabase
    .from("webhook_events")
    .select("date_time:payload->>date_time")
    .eq("instance_id", instance.id)
    .in("event_type", ["CONNECTION_UPDATE", "QRCODE_UPDATED"])
    .eq("success", true)
    .gte("created_at", new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString())
    .order("payload->>date_time", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  return isOutdatedConnectionEvent(dateTime, (data as any)?.date_time);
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
        await handleMessagesUpsert(instance as any, data, payload?.sender ?? null);
        break;
      case "MESSAGES_EDITED":
        await handleMessagesEdited(instance, data);
        break;
      case "MESSAGES_UPDATE":
        await handleMessagesUpdate(instance as any, data);
        break;
      case "CONNECTION_UPDATE":
        if (!(await isLateConnectionEvent(instance, payload?.date_time))) await handleConnectionUpdate(instance, data);
        break;
      case "QRCODE_UPDATED":
        if (!(await isLateConnectionEvent(instance, payload?.date_time))) await handleQrUpdate(instance);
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