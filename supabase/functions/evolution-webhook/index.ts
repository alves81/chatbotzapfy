// Evolution API webhook receiver.
// Events handled:
//   - MESSAGES_UPSERT      → upsert contact + conversation, download media to Storage, insert message
//   - MESSAGES_UPDATE      → update message status (sent/delivered/read)
//   - CONNECTION_UPDATE    → update instances.status / phone_number
//   - QRCODE_UPDATED       → update instances.status = 'connecting' (QR available)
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

const SIGNED_URL_TTL = 60 * 60 * 24 * 365 * 5; // 5 years

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS },
  });
}

function digitsOnly(s: unknown): string {
  return String(s ?? "").replace(/\D/g, "");
}

function phoneFromJid(jid: string | undefined | null): string {
  if (!jid) return "";
  const left = jid.split("@")[0] ?? "";
  return digitsOnly(left.split(":")[0]);
}

function extFromMime(mime: string | null | undefined, fallback = "bin"): string {
  if (!mime) return fallback;
  const m = mime.toLowerCase();
  if (m.includes("jpeg") || m.includes("jpg")) return "jpg";
  if (m.includes("png")) return "png";
  if (m.includes("webp")) return "webp";
  if (m.includes("gif")) return "gif";
  if (m.includes("mp4")) return "mp4";
  if (m.includes("3gpp")) return "3gp";
  if (m.includes("quicktime")) return "mov";
  if (m.includes("ogg")) return "ogg";
  if (m.includes("mpeg")) return "mp3";
  if (m.includes("wav")) return "wav";
  if (m.includes("aac")) return "aac";
  if (m.includes("m4a")) return "m4a";
  if (m.includes("pdf")) return "pdf";
  if (m.includes("zip")) return "zip";
  const slash = m.split("/")[1];
  return slash ? slash.replace(/[^a-z0-9]/g, "").slice(0, 5) || fallback : fallback;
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

function b64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function findInstance(instanceName: string) {
  if (!instanceName) return null;
  const { data } = await supabase
    .from("instances")
    .select("id, company_id, instance_name, evolution_url, evolution_apikey")
    .eq("instance_name", instanceName)
    .maybeSingle();
  return data;
}

async function getGlobalEvolution(): Promise<{ url: string; apikey: string } | null> {
  const { data } = await supabase
    .from("platform_settings")
    .select("evolution_url, evolution_api_key")
    .eq("id", true)
    .maybeSingle();
  if (data?.evolution_url && data?.evolution_api_key) {
    return { url: String(data.evolution_url).replace(/\/$/, ""), apikey: String(data.evolution_api_key) };
  }
  const url = Deno.env.get("EVOLUTION_API_URL");
  const apikey = Deno.env.get("EVOLUTION_API_KEY");
  if (url && apikey) return { url: url.replace(/\/$/, ""), apikey };
  return null;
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

async function uploadMedia(opts: {
  company_id: string;
  instance_id: string;
  remote_id: string;
  bytes: Uint8Array;
  mime: string;
  file_name?: string | null;
}): Promise<string | null> {
  // RLS folder convention: first segment must be company_id.
  const ext = extFromMime(opts.mime, opts.file_name?.split(".").pop() ?? "bin");
  const safeName = opts.remote_id.replace(/[^a-zA-Z0-9_-]/g, "_");
  const path = `${opts.company_id}/evolution/${opts.instance_id}/${safeName}.${ext}`;
  const { error: upErr } = await supabase.storage
    .from("media")
    .upload(path, opts.bytes, { contentType: opts.mime || "application/octet-stream", upsert: true });
  if (upErr) {
    console.error("storage upload failed:", upErr.message);
    return null;
  }
  const { data: signed, error: signErr } = await supabase.storage
    .from("media")
    .createSignedUrl(path, SIGNED_URL_TTL);
  if (signErr || !signed?.signedUrl) {
    console.error("createSignedUrl failed:", signErr?.message);
    return null;
  }
  return toPublicUrl(signed.signedUrl);
}

// No Supabase self-hosted o SUPABASE_URL da função é interno (http://api-gw:8000), inalcançável
// pelo navegador. O link salvo em messages.media_url precisa usar o endereço público.
function toPublicUrl(url: string): string {
  const internal = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
  const pub = (Deno.env.get("SUPABASE_PUBLIC_URL") ?? "").replace(/\/$/, "");
  if (!internal || !pub || internal === pub || !url.startsWith(internal + "/")) return url;
  return pub + url.slice(internal.length);
}

async function ensureContact(
  company_id: string,
  phone: string,
  name: string | null,
  opts?: { forceUpdateName?: boolean },
) {
  if (!phone) return null;
  const { data: existing } = await supabase
    .from("contacts")
    .select("id, name")
    .eq("company_id", company_id)
    .eq("phone", phone)
    .maybeSingle();
  if (existing) {
    const shouldUpdate =
      !!name &&
      (
        !existing.name ||
        existing.name === phone ||
        (opts?.forceUpdateName === true && existing.name !== name)
      );
    if (shouldUpdate) {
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

async function findConversation(company_id: string, instance_id: string, contact_id: string) {
  // NOTE: never use maybeSingle() here — if duplicates ever exist it errors out
  // and the caller would create yet another conversation.
  const { data } = await supabase
    .from("conversations")
    .select("id, is_group, remote_jid")
    .eq("company_id", company_id)
    .eq("instance_id", instance_id)
    .eq("contact_id", contact_id)
    .order("created_at", { ascending: true })
    .limit(1);
  return data?.[0] ?? null;
}

async function ensureConversation(
  company_id: string,
  instance_id: string,
  contact_id: string,
  opts?: { is_group?: boolean; remote_jid?: string | null },
) {
  const existing = await findConversation(company_id, instance_id, contact_id);
  if (existing) {
    // Backfill is_group/remote_jid if they are missing but now known.
    const patch: Record<string, unknown> = {};
    if (opts?.is_group && !existing.is_group) patch.is_group = true;
    if (opts?.remote_jid && !existing.remote_jid) patch.remote_jid = opts.remote_jid;
    if (Object.keys(patch).length) {
      await supabase.from("conversations").update(patch).eq("id", existing.id);
    }
    return existing.id as string;
  }
  // New conversations arrive as PENDING (waiting for an agent to pick up).
  // Groups keep status='open' since group handling is manual/toggle-based.
  const initialStatus = opts?.is_group ? "open" : "pending";
  // Retry with backoff on transient/concurrency failures; every attempt
  // re-selects first so the operation stays idempotent.
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, 150 * 2 ** (attempt - 1) + Math.random() * 100));
      const found = await findConversation(company_id, instance_id, contact_id);
      if (found) return found.id as string;
    }
    const id = await tryCreateConversation(company_id, instance_id, contact_id, initialStatus, opts);
    if (id) return id;
  }
  console.error("ensureConversation: gave up after retries");
  return null;
}

async function tryCreateConversation(
  company_id: string,
  instance_id: string,
  contact_id: string,
  initialStatus: string,
  opts?: { is_group?: boolean; remote_jid?: string | null },
): Promise<string | null> {
  const { data: created, error } = await supabase
    .from("conversations")
    .insert({
      company_id,
      instance_id,
      contact_id,
      status: initialStatus,
      unread_count: 0,
      is_group: !!opts?.is_group,
      remote_jid: opts?.remote_jid ?? null,
    })
    .select("id")
    .single();
  if (error) {
    // Unique index violation → a concurrent webhook created it first.
    const again = await findConversation(company_id, instance_id, contact_id);
    if (again) return again.id as string;
    console.error("ensureConversation insert failed:", error.message);
    return null;
  }
  return created.id as string;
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

    const contactId = await ensureContact(
      instance.company_id,
      phone,
      isGroup ? (groupName ?? groupFallback) : (fromMe ? null : pushName),
      { forceUpdateName: isGroup && !!groupName },
    );
    if (!contactId) continue;
    const convId = await ensureConversation(instance.company_id, instance.id, contactId, {
      is_group: isGroup,
      remote_jid: remoteJid,
    });
    if (!convId) continue;


    const ext = extractMessage(msg);
    const tsSec: number | undefined = msg.messageTimestamp;
    const ts = tsSec ? new Date(Number(tsSec) * 1000).toISOString() : new Date().toISOString();

    if (msg.key.id) {
      const { data: dup } = await supabase
        .from("messages")
        .select("id")
        .eq("conversation_id", convId)
        .eq("remote_message_id", msg.key.id)
        .maybeSingle();
      if (dup) continue;
    }

    // Resolve media → public-ish URL (signed) hosted on our Storage bucket.
    let media_url: string | null = null;
    const isMedia = ["image", "video", "audio", "document", "sticker"].includes(ext.message_type);
    if (isMedia) {
      let b64 = ext.inline_b64;
      if (!b64) b64 = await fetchBase64FromEvolution(instance, msg);
      if (b64) {
        try {
          const bytes = b64ToBytes(b64);
          media_url = await uploadMedia({
            company_id: instance.company_id,
            instance_id: instance.id,
            remote_id: msg.key.id ?? `${Date.now()}`,
            bytes,
            mime: ext.media_mime_type ?? "application/octet-stream",
            file_name: ext.file_name,
          });
        } catch (e) {
          console.error("media upload pipeline failed:", e);
        }
      }
      // Fallback: if upload failed, keep remote_url so the message at least has a hint.
      if (!media_url && ext.remote_url) media_url = ext.remote_url;
    }

    const participantJid: string | null = isGroup ? (msg.key.participant ?? null) : null;
    const participantName: string | null = isGroup ? (pushName ?? null) : null;

    const { error: msgErr } = await supabase.from("messages").insert({
      company_id: instance.company_id,
      conversation_id: convId,
      from_me: fromMe,
      message_type: ext.message_type,
      content: ext.content,
      media_url,
      media_mime_type: ext.media_mime_type,
      file_name: ext.file_name,
      caption: ext.caption,
      status: fromMe ? "sent" : "received",
      remote_message_id: msg.key.id ?? null,
      timestamp: ts,
      participant_jid: participantJid,
      participant_name: participantName,
    });
    if (msgErr) {
      console.error("insert message failed:", msgErr.message);
      continue;
    }

    const preview = (ext.content ?? ext.caption ?? `[${ext.message_type}]`).slice(0, 200);
    const convPatch: any = { last_message: preview, last_message_at: ts };
    if (!fromMe) {
      const { data: cur } = await supabase
        .from("conversations")
        .select("unread_count, status, assigned_user_id")
        .eq("id", convId)
        .maybeSingle();
      convPatch.unread_count = (cur?.unread_count ?? 0) + 1;
      // Reopen closed conversations as pending on new inbound (skip groups).
      if (!isGroup && cur?.status === "closed") {
        convPatch.status = "pending";
        convPatch.assigned_user_id = null;
      }
    }
    await supabase.from("conversations").update(convPatch).eq("id", convId);


    // Chatbot runner: only for inbound text-like content, and never for groups.
    if (!fromMe && !isGroup) {

      const userText = (ext.content ?? ext.caption ?? "").trim();
      try {
        await runChatbot({
          instance,
          contact_id: contactId,
          conversation_id: convId,
          phone,
          user_text: userText,
          remote_jid: remoteJid,
        });
      } catch (e) {
        console.error("chatbot runner error:", e);
      }
    }
  }
}

// ==================== CHATBOT RUNTIME ====================
async function evoSendText(instance: any, conversation_id: string, remoteJid: string, text: string) {
  const global = await getGlobalEvolution();
  const url = instance.evolution_url ?? global?.url;
  const apikey = instance.evolution_apikey ?? global?.apikey;
  if (!url || !apikey) {
    console.warn("evoSendText: evolution not configured");
    return;
  }
  const number = remoteJid.split("@")[0];
  try {
    const res = await fetch(
      `${String(url).replace(/\/$/, "")}/message/sendText/${encodeURIComponent(instance.instance_name)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey },
        body: JSON.stringify({ number, text }),
      },
    );
    if (!res.ok) console.warn("sendText failed:", res.status, await res.text().catch(() => ""));
  } catch (e) {
    console.error("sendText error:", e);
  }
  // Mirror the outgoing message into our DB so it appears in the inbox
  const ts = new Date().toISOString();
  await supabase.from("messages").insert({
    company_id: instance.company_id,
    conversation_id,
    from_me: true,
    message_type: "text",
    content: text,
    status: "sent",
    timestamp: ts,
  });
  await supabase.from("conversations").update({ last_message: text.slice(0, 200), last_message_at: ts }).eq("id", conversation_id);
}

function renderText(t: string, vars: Record<string, any>, contactName: string | null) {
  return String(t ?? "")
    .replaceAll("{{nome}}", vars.nome ?? contactName ?? "")
    .replaceAll("{{name}}", vars.name ?? contactName ?? "")
    .replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k] ?? ""));
}

async function runChatbot(ctx: {
  instance: any;
  contact_id: string;
  conversation_id: string;
  phone: string;
  user_text: string;
  remote_jid: string;
}) {
  const { instance, contact_id, conversation_id, user_text, remote_jid } = ctx;

  // Load contact for name
  const { data: contact } = await supabase.from("contacts").select("name").eq("id", contact_id).maybeSingle();
  const contactName = contact?.name ?? null;

  // Try to resume active session
  const { data: activeSession } = await supabase
    .from("chatbot_sessions")
    .select("*")
    .eq("contact_id", contact_id)
    .eq("company_id", instance.company_id)
    .eq("status", "active")
    .maybeSingle();

  let flowId: string | null = null;
  let currentBlockId: string | null = null;
  let vars: Record<string, any> = {};
  let sessionId: string | null = null;

  if (activeSession) {
    flowId = activeSession.flow_id;
    currentBlockId = activeSession.current_block_id;
    vars = (activeSession.variables as any) ?? {};
    sessionId = activeSession.id;

    // Process user reply against current (waiting) block
    if (currentBlockId) {
      const { data: curBlock } = await supabase
        .from("chatbot_blocks")
        .select("*")
        .eq("id", currentBlockId)
        .maybeSingle();
      if (curBlock) {
        if (curBlock.type === "question") {
          const saveVar = (curBlock.config as any)?.save_var;
          if (saveVar) vars[saveVar] = user_text;
        }
        // Move to next block
        const nextId = await pickNextBlock(curBlock, user_text);
        currentBlockId = nextId;
      }
    }
  } else {
    // Try to start a flow by trigger
    const { data: flows } = await supabase
      .from("chatbot_flows")
      .select("*")
      .eq("company_id", instance.company_id)
      .eq("status", "active");
    if (!flows?.length) return;

    let matched: any = null;
    for (const f of flows) {
      if (f.instance_id && f.instance_id !== instance.id) continue;
      if (f.trigger_type === "any_message") {
        matched = f;
        break;
      }
      if (f.trigger_type === "keyword") {
        const keys = String(f.trigger_value ?? "")
          .split(",")
          .map((k) => k.trim().toLowerCase())
          .filter(Boolean);
        if (keys.some((k) => user_text.toLowerCase().includes(k))) {
          matched = f;
          break;
        }
      }
      if (f.trigger_type === "first_message") {
        const { count } = await supabase
          .from("messages")
          .select("id", { count: "exact", head: true })
          .eq("conversation_id", conversation_id)
          .eq("from_me", false);
        if ((count ?? 0) <= 1) {
          matched = f;
          break;
        }
      }
    }
    if (!matched) {
      // 1) Keyword-based automations
      const handled = await runKeywordResponses({
        instance,
        conversation_id,
        remote_jid,
        contact_id,
        user_text,
      });
      if (handled) return;
      // 2) AI fallback
      await runAIFallback({
        instance,
        conversation_id,
        remote_jid,
        contact_name: contactName,
        user_text,
      });
      return;
    }

    flowId = matched.id;
    // Find start block
    const { data: startBlock } = await supabase
      .from("chatbot_blocks")
      .select("id")
      .eq("flow_id", flowId)
      .eq("type", "start")
      .maybeSingle();
    if (!startBlock) return;
    // Move to first block after start
    currentBlockId = await pickNextBlock({ id: startBlock.id, flow_id: flowId, type: "start" } as any, user_text);

    // Create session
    const { data: created } = await supabase
      .from("chatbot_sessions")
      .insert({
        company_id: instance.company_id,
        contact_id,
        flow_id: flowId,
        current_block_id: currentBlockId,
        variables: vars,
        status: "active",
      })
      .select("id")
      .single();
    sessionId = created?.id ?? null;
  }

  // Execute blocks until waiting or terminal
  let safety = 0;
  while (currentBlockId && safety++ < 50) {
    const { data: block } = await supabase
      .from("chatbot_blocks")
      .select("*")
      .eq("id", currentBlockId)
      .maybeSingle();
    if (!block) break;

    if (block.type === "send_text") {
      const text = renderText((block.config as any)?.text ?? "", vars, contactName);
      if (text) await evoSendText(instance, conversation_id, remote_jid, text);
      currentBlockId = await pickNextBlock(block, "");
      continue;
    }
    if (block.type === "question") {
      const text = renderText((block.config as any)?.text ?? "", vars, contactName);
      if (text) await evoSendText(instance, conversation_id, remote_jid, text);
      // wait for reply
      break;
    }
    if (block.type === "delay") {
      const s = Math.min(30, Number((block.config as any)?.seconds ?? 2));
      await new Promise((r) => setTimeout(r, s * 1000));
      currentBlockId = await pickNextBlock(block, "");
      continue;
    }
    if (block.type === "condition") {
      // Route depends on user_text — pick matching outgoing edge
      currentBlockId = await pickNextBlock(block, user_text);
      continue;
    }
    if (block.type === "transfer") {
      const queueId = (block.config as any)?.queue_id ?? null;
      await supabase.from("conversations").update({ queue_id: queueId, status: "open" }).eq("id", conversation_id);
      currentBlockId = null;
      if (sessionId) await supabase.from("chatbot_sessions").update({ status: "transferred" }).eq("id", sessionId);
      break;
    }
    if (block.type === "end") {
      currentBlockId = null;
      if (sessionId) await supabase.from("chatbot_sessions").update({ status: "completed" }).eq("id", sessionId);
      break;
    }
    // unknown → stop
    break;
  }

  if (sessionId) {
    await supabase
      .from("chatbot_sessions")
      .update({ current_block_id: currentBlockId, variables: vars, updated_at: new Date().toISOString() })
      .eq("id", sessionId);
    if (!currentBlockId) {
      // No more blocks — mark done
      await supabase.from("chatbot_sessions").update({ status: "completed" }).eq("id", sessionId);
    }
}
}

// ==================== KEYWORD RESPONSES (Automações) ====================
function matchKeyword(keyword: string, matchType: string, text: string): boolean {
  const t = String(text ?? "");
  const k = String(keyword ?? "");
  if (!k) return false;
  switch (matchType) {
    case "exact":
      return t.trim().toLowerCase() === k.trim().toLowerCase();
    case "starts_with":
      return t.toLowerCase().trimStart().startsWith(k.toLowerCase());
    case "regex":
      try {
        return new RegExp(k, "i").test(t);
      } catch {
        return false;
      }
    case "contains":
    default:
      return t.toLowerCase().includes(k.toLowerCase());
  }
}

async function runKeywordResponses(ctx: {
  instance: any;
  conversation_id: string;
  remote_jid: string;
  contact_id: string;
  user_text: string;
}): Promise<boolean> {
  const { instance, conversation_id, remote_jid, contact_id, user_text } = ctx;
  if (!user_text) return false;
  const { data: rows } = await supabase
    .from("keyword_responses")
    .select("*")
    .eq("company_id", instance.company_id)
    .eq("is_active", true);
  if (!rows?.length) return false;

  for (const r of rows) {
    if (r.instance_id && r.instance_id !== instance.id) continue;
    if (!matchKeyword(r.keyword, r.match_type, user_text)) continue;

    if (r.response_text) {
      await evoSendText(instance, conversation_id, remote_jid, String(r.response_text));
    }
    if (r.response_media_url) {
      await evoSendText(instance, conversation_id, remote_jid, String(r.response_media_url));
    }
    const { error: logErr } = await supabase.from("automation_logs").insert({
      company_id: instance.company_id,
      keyword_response_id: r.id,
      contact_id,
      result: "success",
      details: `matched keyword "${r.keyword}" (${r.match_type})`,
    });
    if (logErr) console.error("automation_logs insert failed:", logErr.message);
    return true;
  }
  return false;
}



// ==================== AI FALLBACK ====================
async function runAIFallback(ctx: {
  instance: any;
  conversation_id: string;
  remote_jid: string;
  contact_name: string | null;
  user_text: string;
}) {
  const { instance, conversation_id, remote_jid, contact_name, user_text } = ctx;
  if (!user_text) return;

  const { data: cfg } = await supabase
    .from("ai_config")
    .select("*")
    .eq("company_id", instance.company_id)
    .maybeSingle();
  if (!cfg || !cfg.enabled) return;

  const apiKey = Deno.env.get("LOVABLE_API_KEY");
  if (!apiKey) {
    console.warn("runAIFallback: LOVABLE_API_KEY missing");
    return;
  }

  const historyLimit = Math.max(0, Math.min(50, Number(cfg.history_limit ?? 10)));
  const { data: recent } = await supabase
    .from("messages")
    .select("from_me, content, message_type, timestamp")
    .eq("conversation_id", conversation_id)
    .in("message_type", ["text"])
    .order("timestamp", { ascending: false })
    .limit(historyLimit + 1);

  const history = (recent ?? [])
    .slice()
    .reverse()
    .filter((m: any) => (m.content ?? "").trim().length > 0)
    .map((m: any) => ({
      role: m.from_me ? "assistant" : "user",
      content: String(m.content),
    }));

  const systemBase = cfg.system_prompt ??
    "Você é um assistente de atendimento cordial e objetivo.";
  const systemPrompt =
    `${systemBase}\n\nSeu nome é ${cfg.agent_name ?? "Assistente"}.` +
    (contact_name ? ` Você está conversando com ${contact_name}.` : "");

  const messages = [
    { role: "system", content: systemPrompt },
    ...history,
  ];
  // Ensure the last user message is present
  if (!history.length || history[history.length - 1].role !== "user") {
    messages.push({ role: "user", content: user_text });
  }

  try {
    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.default_model || "google/gemini-2.5-flash",
        messages,
        temperature: Number(cfg.temperature ?? 0.7),
        max_tokens: Number(cfg.max_tokens ?? 512),
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.warn("AI fallback failed:", res.status, body);
      return;
    }
    const json = await res.json();
    const reply = String(json?.choices?.[0]?.message?.content ?? "").trim();
    if (!reply) return;
    await evoSendText(instance, conversation_id, remote_jid, reply);
  } catch (e) {
    console.error("AI fallback error:", e);
  }
}



async function pickNextBlock(block: { id: string; flow_id: string; type: string }, userText: string): Promise<string | null> {
  const { data: conns } = await supabase
    .from("chatbot_connections")
    .select("to_block_id, condition_value")
    .eq("from_block_id", block.id);
  if (!conns?.length) return null;
  if (block.type === "condition") {
    const t = userText.toLowerCase();
    const match = conns.find((c: any) => c.condition_value && t.includes(String(c.condition_value).toLowerCase()));
    if (match) return match.to_block_id;
    const fallback = conns.find((c: any) => !c.condition_value);
    return (fallback ?? conns[0]).to_block_id;
  }
  // Non-conditional: take first (prefer one without label)
  const plain = conns.find((c: any) => !c.condition_value);
  return (plain ?? conns[0]).to_block_id;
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
