// Lógica de entrada neutra (independe do provedor), compartilhada por evolution-webhook e meta-webhook.
// Movida do evolution-webhook sem alterar as regras: contato, conversa, dedupe, mídia, chatbot,
// respostas automáticas e IA.
import { supabase } from "./db.ts";
import { phoneVariants, pickByPhone } from "./phone-match.ts";
import { sendMediaUrl, sendText } from "./send.ts";
import { isDuplicate } from "./save-sent.ts";
import { isOutOfHours } from "./business-hours.ts";

export { supabase };

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-hub-signature-256",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const SIGNED_URL_TTL = 60 * 60 * 24 * 365 * 5; // 5 years

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS },
  });
}

export function digitsOnly(s: unknown): string {
  return String(s ?? "").replace(/\D/g, "");
}

/** Colunas da instância que os webhooks e o envio precisam. */
export const INSTANCE_COLUMNS =
  "id, company_id, instance_name, evolution_url, evolution_apikey, provider, meta_phone_number_id, meta_access_token";

export function extFromMime(mime: string | null | undefined, fallback = "bin"): string {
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

export function b64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function uploadMedia(opts: {
  folder?: string;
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
  const path = `${opts.company_id}/${opts.folder ?? "evolution"}/${opts.instance_id}/${safeName}.${ext}`;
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
export function toPublicUrl(url: string): string {
  const internal = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
  const pub = (Deno.env.get("SUPABASE_PUBLIC_URL") ?? "").replace(/\/$/, "");
  if (!internal || !pub || internal === pub || !url.startsWith(internal + "/")) return url;
  return pub + url.slice(internal.length);
}

export async function ensureContact(
  company_id: string,
  phone: string,
  name: string | null,
  opts?: { forceUpdateName?: boolean },
) {
  if (!phone) return null;
  // O número pode ter sido cadastrado em outro formato (com +, sem 55, com o nono dígito).
  const { data: matches } = await supabase
    .from("contacts")
    .select("id, name, phone")
    .eq("company_id", company_id)
    .in("phone", phoneVariants(phone))
    .order("created_at", { ascending: true });
  const existing = pickByPhone<{ id: string; name: string | null; phone: string | null }>(matches, phone);
  if (existing) {
    const shouldUpdate =
      !!name &&
      (
        !existing.name ||
        existing.name === phone ||
        existing.name === existing.phone ||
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

export async function ensureConversation(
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

// ==================== CHATBOT RUNTIME ====================

function renderText(t: string, vars: Record<string, any>, contactName: string | null) {
  return String(t ?? "")
    .replaceAll("{{nome}}", vars.nome ?? contactName ?? "")
    .replaceAll("{{name}}", vars.name ?? contactName ?? "")
    .replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k] ?? ""));
}

export async function runChatbot(ctx: {
  instance: any;
  contact_id: string;
  conversation_id: string;
  phone: string;
  user_text: string;
  remote_jid: string;
  message_id?: string | null;
}) {
  const { instance, contact_id, conversation_id, user_text, remote_jid } = ctx;
  let choiceSaved = false;

  // Load contact for name
  const { data: contact } = await supabase.from("contacts").select("name").eq("id", contact_id).maybeSingle();
  const contactName = contact?.name ?? null;

  // Try to resume active session. Pode haver mais de uma (corrida entre webhooks):
  // usa a mais recente e encerra as outras, em vez de maybeSingle() que daria erro e pararia o bot.
  const { data: activeRows } = await supabase
    .from("chatbot_sessions")
    .select("*")
    .eq("contact_id", contact_id)
    .eq("company_id", instance.company_id)
    .eq("status", "active")
    .order("updated_at", { ascending: false })
    .limit(5);
  const activeSession = activeRows?.[0] ?? null;
  const staleIds = (activeRows ?? []).slice(1).map((r: any) => r.id);
  if (staleIds.length) {
    await supabase.from("chatbot_sessions").update({ status: "completed" }).in("id", staleIds);
  }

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

    // Prioridade: fora do horário > palavra-chave > contato novo > primeira mensagem > qualquer mensagem.
    const PRIORITY: Record<string, number> = { out_of_hours: 0, keyword: 1, new_contact: 2, first_message: 3, any_message: 4 };
    const ordered = [...flows].sort((a: any, b: any) => (PRIORITY[a.trigger_type] ?? 9) - (PRIORITY[b.trigger_type] ?? 9));

    let matched: any = null;
    for (const f of ordered) {
      if (f.instance_id && f.instance_id !== instance.id) continue;
      if (f.trigger_type === "out_of_hours") {
        if (!isOutOfHours(new Date(), f.trigger_value)) continue;
        // Não repete o aviso a cada mensagem: só se este fluxo não rodou para o contato nas últimas 6 h.
        const since = new Date(Date.now() - 6 * 3600_000).toISOString();
        const { count } = await supabase
          .from("chatbot_sessions")
          .select("id", { count: "exact", head: true })
          .eq("flow_id", f.id)
          .eq("contact_id", contact_id)
          .gte("updated_at", since);
        if ((count ?? 0) === 0) {
          matched = f;
          break;
        }
        continue;
      }
      if (f.trigger_type === "new_contact") {
        // Contato que nunca tinha escrito para a empresa (em nenhuma conversa/número).
        const { data: convs } = await supabase.from("conversations").select("id").eq("contact_id", contact_id);
        const ids = (convs ?? []).map((c: any) => c.id);
        const { count } = ids.length
          ? await supabase
              .from("messages")
              .select("id", { count: "exact", head: true })
              .in("conversation_id", ids)
              .eq("from_me", false)
          : { count: 0 };
        if ((count ?? 0) <= 1) {
          matched = f;
          break;
        }
        continue;
      }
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
      if (text) await sendText(instance, conversation_id, remote_jid, text);
      currentBlockId = await pickNextBlock(block, "");
      continue;
    }
    if (block.type === "question") {
      const text = renderText((block.config as any)?.text ?? "", vars, contactName);
      if (text) await sendText(instance, conversation_id, remote_jid, text);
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
      currentBlockId = await pickNextBlock(block, user_text, async (label) => {
        if (choiceSaved || !ctx.message_id) return;
        choiceSaved = true;
        const { error } = await supabase.from("messages").update({ bot_choice: label }).eq("id", ctx.message_id);
        if (error) console.error("bot_choice update failed:", error.message);
      });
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
      await sendText(instance, conversation_id, remote_jid, String(r.response_text), "automation");
    }
    if (r.response_media_url) {
      await sendMediaUrl(instance, conversation_id, remote_jid, String(r.response_media_url), "automation");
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
        // Nome sem "provedor/" (ex.: gpt-4o-mini, default antigo) não existe no gateway.
        model: String(cfg.default_model ?? "").includes("/") ? cfg.default_model : "google/gemini-2.5-flash",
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
    await sendText(instance, conversation_id, remote_jid, reply, "ai");
  } catch (e) {
    console.error("AI fallback error:", e);
  }
}



async function pickNextBlock(
  block: { id: string; flow_id: string; type: string },
  userText: string,
  /** Chamado quando a resposta casou com uma opção que tem nome ("Escolheu: …" no Atendimento). */
  onChoice?: (label: string) => Promise<void>,
): Promise<string | null> {
  const { data: conns } = await supabase
    .from("chatbot_connections")
    .select("to_block_id, condition_value, option_label")
    .eq("from_block_id", block.id);
  if (!conns?.length) return null;
  if (block.type === "condition") {
    const t = userText.toLowerCase();
    const match = conns.find((c: any) => c.condition_value && t.includes(String(c.condition_value).toLowerCase()));
    if (match) {
      if (match.option_label) await onChoice?.(match.option_label);
      return match.to_block_id;
    }
    const fallback = conns.find((c: any) => !c.condition_value);
    return (fallback ?? conns[0]).to_block_id;
  }
  // Non-conditional: take first (prefer one without label)
  const plain = conns.find((c: any) => !c.condition_value);
  return (plain ?? conns[0]).to_block_id;
}
// ==================== ENTRADA NEUTRA ====================
export type NeutralInbound = {
  remoteId: string | null;
  fromMe: boolean;
  /** Chave do contato: telefone (dígitos) ou JID do grupo. */
  phone: string;
  /** Destino para respostas automáticas (JID da Evolution ou wa_id da Meta). */
  remoteJid: string;
  isGroup: boolean;
  /** Nome a gravar no contato (null = não mexe). */
  contactName: string | null;
  forceUpdateName?: boolean;
  message_type: string;
  content: string | null;
  caption: string | null;
  media_mime_type: string | null;
  file_name: string | null;
  timestamp: string;
  participantJid?: string | null;
  participantName?: string | null;
  /** Id no WhatsApp da mensagem que esta cita (resposta citada), se houver. */
  quotedRemoteId?: string | null;
};

export type MediaResolver = () => Promise<{ bytes: Uint8Array; mime: string } | null>;

const MEDIA_TYPES = ["image", "video", "audio", "document", "sticker"];

/** Grava contato, conversa e mensagem; dispara chatbot/respostas automáticas/IA. */
export async function storeInbound(
  instance: any,
  m: NeutralInbound,
  opts: { resolveMedia?: MediaResolver; mediaFolder?: string; fallbackMediaUrl?: string | null } = {},
) {
  const contactId = await ensureContact(instance.company_id, m.phone, m.contactName, { forceUpdateName: m.forceUpdateName });
  if (!contactId) return;
  const convId = await ensureConversation(instance.company_id, instance.id, contactId, {
    is_group: m.isGroup,
    remote_jid: m.remoteJid,
  });
  if (!convId) return;

  if (m.remoteId) {
    const { data: dup } = await supabase
      .from("messages")
      .select("id")
      .eq("conversation_id", convId)
      .eq("remote_message_id", m.remoteId)
      .maybeSingle();
    if (dup) return;
  }

  // Resolve media → public-ish URL (signed) hosted on our Storage bucket.
  let media_url: string | null = null;
  let mime = m.media_mime_type;
  if (MEDIA_TYPES.includes(m.message_type)) {
    try {
      const got = opts.resolveMedia ? await opts.resolveMedia() : null;
      if (got) {
        mime = got.mime || mime;
        media_url = await uploadMedia({
          folder: opts.mediaFolder,
          company_id: instance.company_id,
          instance_id: instance.id,
          remote_id: m.remoteId ?? `${Date.now()}`,
          bytes: got.bytes,
          mime: mime ?? "application/octet-stream",
          file_name: m.file_name,
        });
      }
    } catch (e) {
      console.error("media upload pipeline failed:", e);
    }
    // Fallback: if upload failed, keep remote_url so the message at least has a hint.
    if (!media_url && opts.fallbackMediaUrl) media_url = opts.fallbackMediaUrl;
  }

  // Mensagem nossa que chegou pelo webhook (não foi gravada pelo Zapin): campanha ou celular.
  let origin: string | null = null;
  if (m.fromMe) {
    origin = "phone";
    if (m.remoteId) {
      const { data: rec } = await supabase
        .from("campaign_recipients")
        .select("id")
        .eq("remote_message_id", m.remoteId)
        .limit(1)
        .maybeSingle();
      if (rec) origin = "campaign";
    }
  }

  let reply_to_message_id: string | null = null;
  if (m.quotedRemoteId) {
    const { data: q } = await supabase
      .from("messages")
      .select("id")
      .eq("conversation_id", convId)
      .eq("remote_message_id", m.quotedRemoteId)
      .limit(1)
      .maybeSingle();
    reply_to_message_id = q?.id ?? null;
  }

  const { data: inserted, error: msgErr } = await supabase.from("messages").insert({
    company_id: instance.company_id,
    conversation_id: convId,
    from_me: m.fromMe,
    origin,
    reply_to_message_id,
    message_type: m.message_type,
    content: m.content,
    media_url,
    media_mime_type: mime,
    file_name: m.file_name,
    caption: m.caption,
    status: m.fromMe ? "sent" : "received",
    remote_message_id: m.remoteId,
    timestamp: m.timestamp,
    participant_jid: m.participantJid ?? null,
    participant_name: m.participantName ?? null,
  }).select("id").maybeSingle();
  if (isDuplicate(msgErr)) return; // O mesmo aviso chegou duas vezes ao mesmo tempo: o outro já cuidou dela.
  if (msgErr) {
    console.error("insert message failed:", msgErr.message);
    return;
  }

  const preview = (
    m.message_type === "reaction" ? `Reagiu com ${m.content}` : (m.content ?? m.caption ?? `[${m.message_type}]`)
  ).slice(0, 200);
  const convPatch: any = { last_message: preview, last_message_at: m.timestamp };
  if (!m.fromMe) {
    const { data: cur } = await supabase
      .from("conversations")
      .select("unread_count, status, assigned_user_id")
      .eq("id", convId)
      .maybeSingle();
    convPatch.unread_count = (cur?.unread_count ?? 0) + 1;
    convPatch.last_inbound_at = m.timestamp;
    // Reopen closed conversations as pending on new inbound (skip groups).
    if (!m.isGroup && cur?.status === "closed") {
      convPatch.status = "pending";
      convPatch.assigned_user_id = null;
    }
  }
  await supabase.from("conversations").update(convPatch).eq("id", convId);

  // Chatbot runner: only for inbound text-like content, and never for groups.
  // Roda em segundo plano (EdgeRuntime.waitUntil) para o webhook responder logo, mesmo com bloco "Aguardar".
  if (!m.fromMe && !m.isGroup && m.message_type !== "reaction") {
    const userText = (m.content ?? m.caption ?? "").trim();
    const job = runChatbot({
      instance,
      contact_id: contactId,
      conversation_id: convId,
      phone: m.phone,
      user_text: userText,
      remote_jid: m.remoteJid,
      message_id: inserted?.id ?? null,
    }).catch((e) => console.error("chatbot runner error:", e));
    runInBackground(job);
  }
}

/** Mantém a tarefa viva depois da resposta HTTP; sem EdgeRuntime (testes/local), apenas aguarda. */
function runInBackground(job: Promise<unknown>): void {
  const rt = (globalThis as any).EdgeRuntime;
  if (rt && typeof rt.waitUntil === "function") rt.waitUntil(job);
  else void job;
}

/** Troca o texto de uma mensagem editada no WhatsApp. `readText` só roda se a mensagem existir; null = não deu para ler. */
export async function storeEdit(
  instance: { id: string; company_id: string },
  remoteId: string,
  at: string,
  readText: (originalCreatedAt: string) => Promise<string | null>,
) {
  const { data: msg } = await supabase
    .from("messages")
    .select("id, message_type, content, caption, original_text, edited_at, created_at, conversation_id, conversations!inner(instance_id, last_message)")
    .eq("company_id", instance.company_id)
    .eq("remote_message_id", remoteId)
    .eq("conversations.instance_id", instance.id)
    .limit(1)
    .maybeSingle();
  if (!msg) return;
  if (msg.edited_at && new Date(msg.edited_at) > new Date(at)) return; // Chegou fora de ordem.

  const text = await readText(msg.created_at);
  const field = MEDIA_TYPES.includes(msg.message_type) ? "caption" : "content";
  const before: string = msg[field] ?? "";
  if (text === null) console.warn("mensagem editada, mas o texto novo não pôde ser lido:", remoteId);
  const patch = text === null ? { edited_at: at } : { edited_at: at, [field]: text, original_text: msg.original_text ?? before };
  const { error } = await supabase.from("messages").update(patch).eq("id", msg.id);
  if (error) throw new Error(error.message);

  const last = (msg.conversations as any)?.last_message;
  if (text && before && last === before.slice(0, 200)) {
    await supabase.from("conversations").update({ last_message: text.slice(0, 200) }).eq("id", msg.conversation_id);
  }
}

const STATUS_RANK: Record<string, number> = { pending: 0, received: 0, sent: 1, delivered: 2, read: 3 };

/** Atualiza status da mensagem e do destinatário de campanha (sem regredir: lido não volta a entregue). */
export async function updateMessageStatus(company_id: string, remoteId: string, status: string, errorMessage?: string | null) {
  const lower = Object.entries(STATUS_RANK).filter(([, r]) => r < (STATUS_RANK[status] ?? 99)).map(([k]) => k);
  const msgQ = supabase.from("messages").update({ status }).eq("company_id", company_id).eq("remote_message_id", remoteId);
  await (status === "error" ? msgQ : msgQ.in("status", [...lower, "error"]));

  const recStatus = status === "error" ? "error" : status;
  const recQ = supabase
    .from("campaign_recipients")
    .update({ status: recStatus, ...(status === "error" ? { error_message: errorMessage ?? "Falha na entrega" } : {}) })
    .eq("remote_message_id", remoteId);
  await (status === "error" ? recQ.in("status", ["sent", "pending"]) : recQ.in("status", lower));
}
