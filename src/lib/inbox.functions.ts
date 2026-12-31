import { NO_QUEUE } from "@/lib/queue-filter";
import { mineOrUnownedPending } from "@/lib/mine-filter";
import { needsWaitingContext, waitingSince, type WaitingContext } from "@/lib/waiting";
import { lastSentRefused } from "@/lib/refused";
import { canClaim, canStart, claimsOnReopen, claimsOnReply, reopensOnReply } from "@/lib/claim";
import { byOrigin, transferNote, type Moved } from "@/lib/bulk-assign";
import { chunk, inChunks } from "@/lib/in-chunks";
import { matchesSearch } from "@/lib/conv-search";
import { searchExcerpt } from "@/lib/highlight";
import { createServerFn } from "@tanstack/react-start";
import { isMessageTimestamp, MESSAGE_PAGE, REFRESH_CAP } from "@/lib/message-history";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MANAGER_ROLES, requireRole } from "@/lib/authz";
import { phoneVariants, pickByPhone, toWaNumber } from "@/lib/phone";
import { computeUndoTarget } from "@/lib/conversation-rename";
import { withRetry } from "@/lib/retry";
import { moveConversationMessages } from "@/lib/conversation-dedupe";
import { saveSentMessage } from "../../supabase/functions/_shared/save-sent";
import { isForwardableMedia, MEDIA_SIGNED_URL_TTL_SECONDS, planForward } from "@/lib/media";
import { quotedContent } from "@/lib/whatsapp/quoted";
import { canSendFreeform, WINDOW_CLOSED_MSG } from "@/lib/whatsapp/window";



async function getProfile(supabase: any, userId: string) {
  const { data } = await supabase
    .from("users")
    .select("company_id, role")
    .eq("id", userId)
    .maybeSingle();
  if (!data?.company_id) throw new Error("Perfil não encontrado");
  return data as { company_id: string; role: string };
}

async function logConvEvent(supabase: any, companyId: string, userId: string, action: string, entityId: string | null, details: Record<string, unknown> = {}) {
  // Metrics read these rows; never let a logging failure break the user action.
  try {
    await supabase.from("activity_logs").insert({
      company_id: companyId, user_id: userId, action, entity_type: "conversation", entity_id: entityId, details,
    });
  } catch {}
}

export const listConversations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: { status?: string; q?: string; mine?: boolean; with_unowned?: boolean; show_groups?: boolean } | undefined) =>
      z
        .object({
          status: z.enum(["open", "pending", "closed", "all"]).optional(),
          q: z.string().optional(),
          mine: z.boolean().optional(),
          /** Aba Pendentes: com "mine", traz também as pendentes sem responsável. */
          with_unowned: z.boolean().optional(),
          show_groups: z.boolean().optional(),
        })
        .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    let q = context.supabase
      .from("conversations")
      .select(
        "id, status, unread_count, last_message, last_message_at, last_inbound_at, assigned_user_id, queue_id, contact_id, instance_id, is_group, remote_jid, contacts(name, phone), instances(name), queues(name, color)"
      )
      .order("last_message_at", { ascending: false, nullsFirst: false })
      // A busca filtra aqui no servidor, então pode olhar mais conversas sem pesar na tela.
      .limit(data.q?.trim() ? 1000 : 300);
    if (data.status && data.status !== "all") q = q.eq("status", data.status);
    if (data.mine) q = data.with_unowned ? q.or(mineOrUnownedPending(context.userId)) : q.eq("assigned_user_id", context.userId);
    if (!data.show_groups) q = q.eq("is_group", false);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    let list = rows ?? [];
    if (data.q?.trim()) {
      const s = data.q;
      const hits = new Map<string, { id: string; text: string }>();
      if (s.trim().length >= 3) {
        const term = `%${s.trim().replace(/[%_,()]/g, " ")}%`;
        const { data: mrows } = await context.supabase
          .from("messages")
          .select("id, conversation_id, content, transcript")
          .or(`transcript.ilike.${term},content.ilike.${term}`)
          .order("timestamp", { ascending: false, nullsFirst: false })
          .limit(500);
        // Da mais nova para a mais antiga: fica o trecho mais recente de cada conversa.
        for (const m of (mrows ?? []) as any[]) {
          if (!hits.has(m.conversation_id)) hits.set(m.conversation_id, { id: m.id, text: searchExcerpt([m.content, m.transcript], s) });
        }
      }
      list = list.filter(
        (r: any) =>
          hits.has(r.id) ||
          matchesSearch({ name: r.contacts?.name, phone: r.contacts?.phone, lastMessage: r.last_message }, s)
      ).map((r: any) => {
        // Quem busca a pessoa quer a conversa como ela está, não uma mensagem antiga que cita o nome.
        if (matchesSearch({ name: r.contacts?.name, phone: r.contacts?.phone }, s)) return r;
        const hit = hits.get(r.id);
        return { ...r, match_id: hit?.id ?? null, match_text: hit?.text ?? lastMessageExcerpt(r.last_message, s) };
      }) as typeof list;
    }
    const waiting = await waitingContexts(context.supabase, list as any[]);
    return list.map((c: any) => {
      const ctx = waiting.get(c.id);
      return {
        ...c,
        waiting_since: waitingSince(c, ctx),
        refused: !!ctx && lastSentRefused(ctx.messages, ctx.closedAt, c.last_inbound_at),
      };
    });
  });

/** Trecho da última mensagem, se a busca bateu nela. Mídia fica como "[audio]" e tem prévia própria. */
function lastMessageExcerpt(text: string | null, term: string): string | null {
  if (!text || /^\[\w+\]$/.test(text) || !matchesSearch({ lastMessage: text }, term)) return null;
  return searchExcerpt([text], term);
}

/** Quantas mensagens olhar por conversa. Quem escreveu mais que isso sem resposta espera, no mínimo, desde a mais antiga delas. */
const WAITING_MESSAGES = 30;
/** O registro de reabertura sai depois da mensagem que reabriu; a folga evita deixá-la de fora. */
const REOPEN_SLACK_MS = 10 * 60_000;

/** O que é preciso para calcular a espera. Se falhar, a lista abre com a data da última mensagem do cliente. */
async function waitingContexts(supabase: any, list: any[]): Promise<Map<string, WaitingContext>> {
  const ids = list.filter(needsWaitingContext).map((c) => c.id as string);
  const out = new Map<string, WaitingContext>();
  await Promise.all(
    chunk(ids).map(async (part) => {
      const [msgs, logs] = await Promise.all([
        supabase
          .from("conversations")
          .select("id, messages(timestamp, from_me, origin, message_type, status)")
          .in("id", part)
          .order("timestamp", { referencedTable: "messages", ascending: false })
          .limit(WAITING_MESSAGES, { referencedTable: "messages" }),
        supabase
          .from("activity_logs")
          .select("entity_id, action, created_at, details")
          .in("action", ["conversation_closed", "conversation_received"])
          .in("entity_id", part)
          .order("created_at", { ascending: false })
          .limit(1000),
      ]);
      if (msgs.error || logs.error) {
        console.warn("[espera] consulta falhou:", (msgs.error ?? logs.error).message);
        return;
      }
      const closed = new Map<string, number>();
      for (const l of logs.data as any[]) {
        // "Recebida" também é gravada quando a conversa nasce; aí não houve fechamento.
        if (l.action === "conversation_received" && !l.details?.reopened) continue;
        const t = Date.parse(l.created_at) - (l.action === "conversation_received" ? REOPEN_SLACK_MS : 0);
        closed.set(l.entity_id, Math.max(t, closed.get(l.entity_id) ?? -Infinity));
      }
      for (const c of msgs.data as any[]) {
        const t = closed.get(c.id);
        out.set(c.id, { messages: c.messages ?? [], closedAt: t === undefined ? null : new Date(t).toISOString() });
      }
    }),
  );
  return out;
}

export const conversationStatusCounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: { mine?: boolean; show_groups?: boolean; queue_id?: string } | undefined) =>
      z
        .object({
          mine: z.boolean().optional(),
          show_groups: z.boolean().optional(),
          queue_id: z.union([z.string().uuid(), z.literal(NO_QUEUE)]).optional(),
        })
        .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const base = (withUnowned = false) => {
      let q = context.supabase.from("conversations").select("id", { count: "exact", head: true });
      if (data.mine) q = withUnowned ? q.or(mineOrUnownedPending(context.userId)) : q.eq("assigned_user_id", context.userId);
      if (!data.show_groups) q = q.eq("is_group", false);
      if (data.queue_id) q = data.queue_id === NO_QUEUE ? q.is("queue_id", null) : q.eq("queue_id", data.queue_id);
      return q;
    };
    const [open, pending, closed, ownPending] = await Promise.all([
      base().eq("status", "open"),
      base(true).eq("status", "pending"),
      base().eq("status", "closed"),
      // "Todas" continua só com as da pessoa, então soma as pendentes dela, sem as sem responsável.
      data.mine ? base().eq("status", "pending") : null,
    ]);
    return {
      open: open.count ?? 0,
      pending: pending.count ?? 0,
      closed: closed.count ?? 0,
      all: (open.count ?? 0) + ((ownPending ?? pending).count ?? 0) + (closed.count ?? 0),
    };
  });

export const getConversation = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("conversations")
      .select(
        "id, status, unread_count, assigned_user_id, queue_id, contact_id, instance_id, is_group, remote_jid, last_inbound_at, contacts(id, name, phone, email, notes, city, state, company_name, cpf_cnpj, contact_tags(tags(id, name, color))), instances(id, name, instance_name, status, provider)"
      )
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Conversa não encontrada");
    return row;
  });


export const getMessages = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: { conversation_id: string; before?: { timestamp: string; id: string } | null; since?: string | null }) =>
      z
        .object({
          conversation_id: z.string().uuid(),
          before: z.object({ timestamp: z.string().refine(isMessageTimestamp), id: z.string().uuid() }).nullish(),
          since: z.string().refine(isMessageTimestamp).nullish(),
        })
        .parse(input)
  )
  .handler(async ({ data, context }) => {
    // Sem filtro: as últimas MESSAGE_PAGE. "before": a página anterior à mais antiga na tela.
    // "since": relê tudo da mais antiga na tela até agora, para a conversa já aberta.
    let q = context.supabase
      .from("messages")
      .select(
        "id, from_me, message_type, content, media_url, media_mime_type, file_name, caption, transcript, status, timestamp, created_at, participant_jid, participant_name, origin, bot_choice, edited_at, original_text, sent_by_user_id, sender:users!messages_sent_by_user_id_fkey(name), reply_to_message_id"
      )
      .eq("conversation_id", data.conversation_id);
    if (data.since) q = q.gte("timestamp", data.since);
    else if (data.before) {
      const t = data.before.timestamp;
      q = q.or(`timestamp.lt."${t}",and(timestamp.eq."${t}",id.lt.${data.before.id})`);
    }
    const { data: rows, error } = await q
      .order("timestamp", { ascending: false })
      .order("id", { ascending: false })
      .limit(data.since ? REFRESH_CAP : MESSAGE_PAGE);
    if (error) throw new Error(error.message);
    // Return chronological order (oldest → newest) for the chat view.
    return (rows ?? []).slice().reverse();
  });


export const markConversationRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await context.supabase.from("conversations").update({ unread_count: 0 }).eq("id", data.id);
    return { ok: true };
  });

export const sendInboxMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { conversation_id: string; text: string; reply_to_message_id?: string | null }) =>
    z
      .object({
        conversation_id: z.string().uuid(),
        text: z.string().min(1).max(4000),
        reply_to_message_id: z.string().uuid().optional().nullable(),
      })
      .parse(input)
  )
  .handler(async ({ data, context }) => {
    const { conv, number, sender } = await loadConvForSend(context.supabase, data.conversation_id);
    const { quoted, replyToId } = await loadQuote(context.supabase, conv, data.reply_to_message_id);
    const { remoteId } = await sender.sendText(number, data.text, quoted);

    // Insert immediately so the UI shows it; webhook dedupes by remote_message_id.
    let retries = 0;
    await withRetry(
      async () => {
        const { error: insErr } = await saveSentMessage(context.supabase, {
          company_id: (conv as any).company_id,
          conversation_id: data.conversation_id,
          from_me: true,
          origin: "agent",
          sent_by_user_id: String(context.userId),
          message_type: "text",
          content: data.text,
          status: "sent",
          remote_message_id: remoteId,
          reply_to_message_id: replyToId,
          timestamp: new Date().toISOString(),
        });
        if (insErr) throw insErr;
      },
      { onRetry: (a) => { retries = a; } },
    );
    await withRetry(async () => {
      const { error: upErr } = await context.supabase
        .from("conversations")
        .update({ last_message: data.text.slice(0, 200), last_message_at: new Date().toISOString() })
        .eq("id", data.conversation_id);
      if (upErr) throw upErr;
    });

    return { ok: true, retries, ...(await afterReply(context.supabase, conv, String(context.userId))) };
  });

export const sendInboxTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { conversation_id: string; template_id: string }) =>
    z.object({ conversation_id: z.string().uuid(), template_id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { conv, number, sender } = await loadConvForSend(context.supabase, data.conversation_id, { template: true });
    const { sendApprovedTemplate } = await import("@/lib/whatsapp/templates.server");
    const c = (conv as any).contacts ?? {};
    const { remoteId, body } = await sendApprovedTemplate(context.supabase, sender, number, data.template_id, {
      nome: c.name ?? null,
      telefone: c.phone ?? null,
    });
    const now = new Date().toISOString();
    await saveSentMessage(context.supabase, {
      company_id: (conv as any).company_id,
      conversation_id: data.conversation_id,
      from_me: true,
      origin: "agent",
      sent_by_user_id: String(context.userId),
      message_type: "template",
      content: body,
      status: "sent",
      remote_message_id: remoteId,
      timestamp: now,
    });
    await context.supabase
      .from("conversations")
      .update({ last_message: body.slice(0, 200), last_message_at: now })
      .eq("id", data.conversation_id);
    return { ok: true, ...(await afterReply(context.supabase, conv, String(context.userId))) };
  });

/** Carrega a conversa (RLS), o remetente do provedor e aplica a janela de 24h da Meta. */
async function loadConvForSend(supabase: any, conversation_id: string, opts: { template?: boolean } = {}) {
  const { data: conv, error } = await supabase
    .from("conversations")
    .select(
      "id, company_id, contact_id, instance_id, last_inbound_at, remote_jid, status, assigned_user_id, is_group, contacts(phone, name), instances(id, provider)"
    )
    .eq("id", conversation_id)
    .maybeSingle();
  if (error || !conv) throw new Error("Conversa não encontrada");
  const phone = (conv as any).contacts?.phone;
  if (!phone) throw new Error("Contato sem telefone");
  if (!(conv as any).instances?.id) throw new Error("O número de WhatsApp desta conversa não está mais disponível.");
  if (!opts.template && !canSendFreeform((conv as any).instances?.provider, (conv as any).last_inbound_at)) {
    throw new Error(WINDOW_CLOSED_MSG);
  }
  const { getSender } = await import("@/lib/whatsapp/sender.server");
  const sender = await getSender(String((conv as any).instance_id));
  const number = toWaNumber(String(phone));
  return { conv, number, sender };
}

/**
 * Depois de enviar: a fechada reabre, e a sem dono passa a ser de quem respondeu. Nunca toma a conversa que
 * alguém pegou nesse meio tempo, e uma falha aqui não invalida a mensagem, que já saiu.
 */
type ReplyEffect = { claimed: boolean; reopened: boolean; started?: boolean };
async function afterReply(supabase: any, conv: any, userId: string): Promise<ReplyEffect> {
  if (reopensOnReply(conv)) return reopenOnReply(supabase, conv, userId);
  if (canStart(conv, userId)) return { claimed: false, reopened: false, started: await startOwn(supabase, conv.id, conv.company_id, userId).catch(() => false) };
  return { claimed: await claimOnReply(supabase, conv, userId), reopened: false };
}

/** Pendente que já é da pessoa vai para Abertas, se ninguém a transferiu nesse meio tempo. */
async function startOwn(supabase: any, id: string, companyId: string, userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("conversations")
    .update({ status: "open" })
    .eq("id", id)
    .eq("status", "pending")
    .eq("assigned_user_id", userId)
    .select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) return false;
  await logConvEvent(supabase, companyId, userId, "conversation_opened", id);
  return true;
}

async function reopenOnReply(supabase: any, conv: any, userId: string) {
  const { data, error } = await supabase
    .from("conversations")
    .update({ status: "open" })
    .eq("id", conv.id)
    .eq("status", "closed")
    .select("id");
  if (error || !data?.length) return { claimed: false, reopened: false };
  await logConvEvent(supabase, conv.company_id, userId, "conversation_opened", conv.id);
  if (!claimsOnReopen(conv)) return { claimed: false, reopened: true };
  const { data: mine } = await supabase
    .from("conversations")
    .update({ assigned_user_id: userId })
    .eq("id", conv.id)
    .is("assigned_user_id", null)
    .select("id");
  return { claimed: !!mine?.length, reopened: true };
}

async function claimOnReply(supabase: any, conv: any, userId: string): Promise<boolean> {
  if (!claimsOnReply(conv)) return false;
  const { data, error } = await supabase
    .from("conversations")
    .update({ assigned_user_id: userId, status: "open" })
    .eq("id", conv.id)
    .eq("status", "pending")
    .is("assigned_user_id", null)
    .select("id");
  if (error || !data?.length) return false;
  await logConvEvent(supabase, conv.company_id, userId, "conversation_opened", conv.id);
  return true;
}

/** Resposta citada: só cita se a mensagem é desta conversa e tem id no WhatsApp. */
async function loadQuote(supabase: any, conv: any, messageId: string | null | undefined) {
  let quoted: import("@/lib/whatsapp/sender.server").QuotedRef | undefined;
  if (!messageId) return { quoted, replyToId: null };
  const { data: q } = await supabase
    .from("messages")
    .select("id, remote_message_id, from_me, content, caption, message_type, file_name, media_mime_type")
    .eq("id", messageId)
    .eq("conversation_id", conv.id)
    .maybeSingle();
  if (q?.remote_message_id) {
    quoted = {
      remoteId: q.remote_message_id,
      fromMe: !!q.from_me,
      remoteJid: conv.remote_jid ?? null,
      message: quotedContent(q),
    };
  }
  return { quoted, replyToId: (q?.id ?? null) as string | null };
}

async function signMediaUrl(storage_path: string, company_id: string) {
  if (!storage_path.startsWith(`${company_id}/`)) {
    throw new Error("Caminho de arquivo inválido");
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.storage
    .from("media")
    .createSignedUrl(storage_path, MEDIA_SIGNED_URL_TTL_SECONDS);
  if (error || !data?.signedUrl) throw new Error("Falha ao gerar URL do arquivo");
  return data.signedUrl;
}

export const sendInboxMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: {
      conversation_id: string;
      storage_path: string;
      mediatype: "image" | "video" | "document";
      caption?: string;
      file_name?: string;
      mime_type?: string;
      reply_to_message_id?: string | null;
    }) =>
      z
        .object({
          conversation_id: z.string().uuid(),
          reply_to_message_id: z.string().uuid().optional().nullable(),
          storage_path: z.string().min(1).max(1000),
          mediatype: z.enum(["image", "video", "document"]),
          caption: z.string().max(2000).optional(),
          file_name: z.string().max(300).optional(),
          mime_type: z.string().max(200).optional(),
        })
        .parse(input)
  )
  .handler(async ({ data, context }) => {
    const { conv, number, sender } = await loadConvForSend(context.supabase, data.conversation_id);
    const signedUrl = await signMediaUrl(data.storage_path, (conv as any).company_id);
    const { quoted, replyToId } = await loadQuote(context.supabase, conv, data.reply_to_message_id);
    const { remoteId } = await sender.sendMedia(
      number,
      {
        mediatype: data.mediatype,
        url: signedUrl,
        caption: data.caption,
        fileName: data.file_name,
        mimeType: data.mime_type,
      },
      quoted,
    );
    await saveSentMessage(context.supabase, {
      company_id: (conv as any).company_id,
      conversation_id: data.conversation_id,
      from_me: true,
      origin: "agent",
      sent_by_user_id: String(context.userId),
      message_type: data.mediatype,
      content: null,
      caption: data.caption ?? null,
      reply_to_message_id: replyToId,
      media_url: signedUrl,
      file_name: data.file_name ?? null,
      media_mime_type: data.mime_type ?? null,
      status: "sent",
      remote_message_id: remoteId,
      timestamp: new Date().toISOString(),
    });
    const preview = data.caption?.slice(0, 200) ?? `[${data.mediatype}]`;
    await context.supabase
      .from("conversations")
      .update({ last_message: preview, last_message_at: new Date().toISOString() })
      .eq("id", data.conversation_id);
    return { ok: true, ...(await afterReply(context.supabase, conv, String(context.userId))) };
  });

export const sendInboxAudio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { conversation_id: string; storage_path: string; mime_type?: string; reply_to_message_id?: string | null }) =>
    z
      .object({
        conversation_id: z.string().uuid(),
        reply_to_message_id: z.string().uuid().optional().nullable(),
        storage_path: z.string().min(1).max(1000),
        mime_type: z.string().max(200).optional(),
      })
      .parse(input)
  )
  .handler(async ({ data, context }) => {
    const { conv, number, sender } = await loadConvForSend(context.supabase, data.conversation_id);
    const signedUrl = await signMediaUrl(data.storage_path, (conv as any).company_id);
    const { quoted, replyToId } = await loadQuote(context.supabase, conv, data.reply_to_message_id);
    const { remoteId } = await sender.sendAudio(number, signedUrl, quoted);
    const { id: messageId } = await saveSentMessage(context.supabase, {
      reply_to_message_id: replyToId,
      company_id: (conv as any).company_id,
      conversation_id: data.conversation_id,
      from_me: true,
      origin: "agent",
      sent_by_user_id: String(context.userId),
      message_type: "audio",
      content: null,
      media_url: signedUrl,
      media_mime_type: data.mime_type ?? null,
      status: "sent",
      remote_message_id: remoteId,
      timestamp: new Date().toISOString(),
    });
    await context.supabase
      .from("conversations")
      .update({ last_message: "[audio]", last_message_at: new Date().toISOString() })
      .eq("id", data.conversation_id);
    return { ok: true, message_id: messageId, ...(await afterReply(context.supabase, conv, String(context.userId))) };
  });

export const assignConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string; user_id?: string | null; queue_id?: string | null }) =>
    z
      .object({
        id: z.string().uuid(),
        user_id: z.string().uuid().nullable().optional(),
        queue_id: z.string().uuid().nullable().optional(),
      })
      .parse(input)
  )
  .handler(async ({ data, context }) => {
    const patch: any = {};
    if (data.user_id !== undefined) patch.assigned_user_id = data.user_id;
    if (data.queue_id !== undefined) patch.queue_id = data.queue_id;
    const { error } = await context.supabase.from("conversations").update(patch).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const setConversationStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string; status: "open" | "pending" | "closed" }) =>
    z
      .object({ id: z.string().uuid(), status: z.enum(["open", "pending", "closed"]) })
      .parse(input)
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    const { error } = await context.supabase
      .from("conversations")
      .update({ status: data.status })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    if (data.status !== "pending")
      await logConvEvent(context.supabase, profile.company_id, String(context.userId), data.status === "closed" ? "conversation_closed" : "conversation_opened", data.id);
    return { ok: true };
  });

export const listNotes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { conversation_id: string }) =>
    z.object({ conversation_id: z.string().uuid() }).parse(input)
  )
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("internal_notes")
      .select("id, content, user_id, created_at")
      .eq("conversation_id", data.conversation_id)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    const userIds = Array.from(new Set((rows ?? []).map((r) => r.user_id).filter((id): id is string => !!id)));
    let names: Record<string, string> = {};
    if (userIds.length > 0) {
      const { data: us } = await context.supabase
        .from("users")
        .select("id, name")
        .in("id", userIds);
      names = Object.fromEntries((us ?? []).map((u) => [u.id, u.name]));
    }
    return (rows ?? []).map((r) => ({ ...r, users: { name: r.user_id ? names[r.user_id] ?? "" : "" } }));
  });

export const addNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { conversation_id: string; content: string }) =>
    z
      .object({ conversation_id: z.string().uuid(), content: z.string().min(1).max(2000) })
      .parse(input)
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    const { error } = await context.supabase.from("internal_notes").insert({
      company_id: profile.company_id,
      conversation_id: data.conversation_id,
      user_id: context.userId,
      content: data.content,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listTeamUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("users")
      .select("id, name, role")
      .eq("is_active", true)
      .order("name");
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const listQueuesForSelect = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("queues")
      .select("id, name, color")
      .order("name");
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const listInstancesForInbox = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("instances")
      .select("id, name, instance_name, status, provider")
      .order("name");
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const searchContactsInbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { q: string }) =>
    z.object({ q: z.string().trim().max(120) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    const s = data.q.replace(/[%_]/g, "");
    let query = context.supabase
      .from("contacts")
      .select("id, name, phone, email")
      .eq("company_id", profile.company_id)
      .order("name")
      .limit(20);
    if (s) query = query.or(`name.ilike.%${s}%,phone.ilike.%${s}%,email.ilike.%${s}%`);
    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const transferConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: {
      id: string;
      target_user_id?: string | null;
      target_queue_id?: string | null;
      comment?: string;
    }) =>
      z
        .object({
          id: z.string().uuid(),
          target_user_id: z.string().uuid().nullable().optional(),
          target_queue_id: z.string().uuid().nullable().optional(),
          comment: z.string().max(1000).optional(),
        })
        .refine(
          (v) => v.target_user_id !== undefined || v.target_queue_id !== undefined,
          "Informe o atendente ou a fila",
        )
        .parse(input),
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    const { data: conv, error: cErr } = await context.supabase
      .from("conversations")
      .select("id, assigned_user_id, queue_id")
      .eq("id", data.id)
      .maybeSingle();
    if (cErr || !conv) throw new Error("Conversa não encontrada");

    const patch: any = {};
    if (data.target_user_id !== undefined) patch.assigned_user_id = data.target_user_id;
    if (data.target_queue_id !== undefined) patch.queue_id = data.target_queue_id;

    const collectIds = [
      (conv as any).assigned_user_id,
      data.target_user_id ?? null,
    ].filter((v): v is string => !!v);
    const collectQueueIds = [
      (conv as any).queue_id,
      data.target_queue_id ?? null,
    ].filter((v): v is string => !!v);

    const [uRes, qRes, meRes] = await Promise.all([
      collectIds.length
        ? context.supabase.from("users").select("id, name").in("id", collectIds)
        : Promise.resolve({ data: [] as any[] }),
      collectQueueIds.length
        ? context.supabase.from("queues").select("id, name").in("id", collectQueueIds)
        : Promise.resolve({ data: [] as any[] }),
      context.supabase.from("users").select("name").eq("id", String(context.userId)).maybeSingle(),
    ]);
    const us = (uRes as any).data ?? [];
    const qs = (qRes as any).data ?? [];
    const me = (meRes as any).data;
    const userName = (id?: string | null) =>
      id ? us.find((u: any) => u.id === id)?.name ?? "atendente" : "ninguém";
    const queueName = (id?: string | null) =>
      id ? qs.find((q: any) => q.id === id)?.name ?? "fila" : "sem fila";

    const parts: string[] = [];
    if (data.target_user_id !== undefined) {
      parts.push(
        `Responsável: ${userName((conv as any).assigned_user_id)} → ${userName(data.target_user_id)}`,
      );
    }
    if (data.target_queue_id !== undefined) {
      parts.push(
        `Fila: ${queueName((conv as any).queue_id)} → ${queueName(data.target_queue_id)}`,
      );
    }
    let noteText = `Conversa transferida por ${me?.name ?? "sistema"}. ${parts.join(" · ")}`;
    if (data.comment && data.comment.trim()) noteText += `\nMotivo: ${data.comment.trim()}`;

    const { error: uErr } = await context.supabase
      .from("conversations")
      .update(patch)
      .eq("id", data.id);
    if (uErr) throw new Error(uErr.message);

await logConvEvent(context.supabase, profile.company_id, String(context.userId), "conversation_transferred", data.id, { to_user: data.target_user_id ?? null, to_queue: data.target_queue_id ?? null });
        await context.supabase.from("internal_notes").insert({
      company_id: profile.company_id,
      conversation_id: data.id,
      user_id: context.userId,
      content: noteText,
    });

    return { ok: true, previous: { user_id: conv.assigned_user_id, queue_id: conv.queue_id } };
  });

/** Devolve a conversa a quem estava, só se ninguém mexeu nela depois da transferência. */
export const undoTransfer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string; kind: "user" | "queue"; from: string | null; to: string }) =>
    z
      .object({
        id: z.string().uuid(),
        kind: z.enum(["user", "queue"]),
        from: z.string().uuid().nullable(),
        to: z.string().uuid(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    const base = context.supabase.from("conversations");
    const { data: rows, error } = await (data.kind === "user"
      ? base.update({ assigned_user_id: data.from }).eq("id", data.id).eq("assigned_user_id", data.to)
      : base.update({ queue_id: data.from }).eq("id", data.id).eq("queue_id", data.to)
    ).select("id");
    if (error) throw new Error(error.message);
    if (!rows?.length) throw new Error("A conversa já mudou depois da transferência. Confira o responsável e a fila.");
    // A nota da transferência continua no histórico; esta explica que ela não valeu.
    await context.supabase.from("internal_notes").insert({
      company_id: profile.company_id,
      conversation_id: data.id,
      user_id: context.userId,
      content: "Transferência desfeita.",
    });
    return { ok: true };
  });

export const startNewConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: {
      instance_id: string;
      contact_id?: string | null;
      phone?: string | null;
      name?: string | null;
      text?: string;
      template_id?: string | null;
    }) =>
      z
        .object({
          instance_id: z.string().uuid(),
          contact_id: z.string().uuid().nullable().optional(),
          phone: z.string().max(30).nullable().optional(),
          name: z.string().max(120).nullable().optional(),
          text: z.string().trim().max(4000).optional().default(""),
          template_id: z.string().uuid().nullable().optional(),
        })
        .refine(
          (v) => !!v.contact_id || !!(v.phone && v.phone.trim()),
          "Informe contato ou telefone",
        )
        .refine((v) => !!v.text || !!v.template_id, "Escreva a mensagem ou escolha um template")
        .parse(input),
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));

    const { data: instance, error: iErr } = await context.supabase
      .from("instances")
      .select("id, provider, status")
      .eq("id", data.instance_id)
      .maybeSingle();
    if (iErr || !instance) throw new Error("Número de WhatsApp não encontrado");
    const provider = (instance as any).provider as string;
    const { getSender } = await import("@/lib/whatsapp/sender.server");
    const sender = await getSender(data.instance_id);

    let contactId: string;
    let storedPhone: string; // as saved on the contact (may start with +)
    if (data.contact_id) {
      const { data: c, error } = await context.supabase
        .from("contacts")
        .select("id, phone")
        .eq("id", data.contact_id)
        .eq("company_id", profile.company_id)
        .maybeSingle();
      if (error || !c) throw new Error("Contato não encontrado");
      contactId = (c as any).id;
      storedPhone = String((c as any).phone ?? "");
    } else {
      const raw = String(data.phone ?? "").trim();
      const hasPlus = raw.startsWith("+");
      const digits = raw.replace(/\D/g, "");
      if (digits.length < 10 || digits.length > 15) throw new Error("Número inválido");
      storedPhone = hasPlus ? `+${digits}` : digits;

      // Validate the number exists on WhatsApp BEFORE creating any DB rows.
      const waNumber = toWaNumber(storedPhone);
      if ((await sender.checkNumber(waNumber)) === false) {
        throw new Error("Este número não possui WhatsApp. Verifique o número e o código do país.");
      }

      const { data: matches } = await context.supabase
        .from("contacts")
        .select("id, phone")
        .eq("company_id", profile.company_id)
        .in("phone", phoneVariants(storedPhone))
        .order("created_at", { ascending: true });
      const existing = pickByPhone(matches, storedPhone);
      if (existing) {
        contactId = (existing as any).id;
      } else {
        const { data: inserted, error: insErr } = await context.supabase
          .from("contacts")
          .insert({
            company_id: profile.company_id,
            name: (data.name && data.name.trim()) || storedPhone,
            phone: storedPhone,
          })
          .select("id")
          .single();
        if (insErr) throw new Error(insErr.message);
        contactId = inserted.id;
      }
    }

    // Meta: texto livre só dentro da janela de 24h; fora dela, só template aprovado.
    if (!data.template_id && provider === "meta") {
      const { data: prev } = await context.supabase
        .from("conversations")
        .select("last_inbound_at")
        .eq("company_id", profile.company_id)
        .eq("contact_id", contactId)
        .eq("instance_id", data.instance_id)
        .order("last_inbound_at", { ascending: false, nullsFirst: false })
        .limit(1);
      if (!canSendFreeform(provider, (prev ?? [])[0]?.last_inbound_at)) throw new Error(WINDOW_CLOSED_MSG);
    }

    const { ensureConversation } = await import("@/lib/conversation-dedupe");
    const { id: conversationId } = await ensureConversation(
      context.supabase,
      {
        company_id: profile.company_id,
        contact_id: contactId,
        instance_id: data.instance_id,
      },
      { status: "open", assigned_user_id: String(context.userId) },
    );
    await context.supabase
      .from("conversations")
      .update({ status: "open", assigned_user_id: String(context.userId) })
      .eq("id", conversationId);



    const number = toWaNumber(storedPhone);

    let remoteId: string | null;
    let content = data.text;
    if (data.template_id) {
      const { sendApprovedTemplate } = await import("@/lib/whatsapp/templates.server");
      const { data: ct } = await context.supabase.from("contacts").select("name, phone").eq("id", contactId).maybeSingle();
      const r = await sendApprovedTemplate(context.supabase, sender, number, data.template_id, {
        nome: (ct as any)?.name ?? null,
        telefone: (ct as any)?.phone ?? storedPhone,
      });
      remoteId = r.remoteId;
      content = r.body;
    } else {
      ({ remoteId } = await sender.sendText(number, data.text));
    }

    await saveSentMessage(context.supabase, {
      company_id: profile.company_id,
      conversation_id: conversationId,
      from_me: true,
      origin: "agent",
      sent_by_user_id: String(context.userId),
      message_type: data.template_id ? "template" : "text",
      content,
      status: "sent",
      remote_message_id: remoteId,
      timestamp: new Date().toISOString(),
    });
    await context.supabase
      .from("conversations")
      .update({
        last_message: content.slice(0, 200),
        last_message_at: new Date().toISOString(),
      })
      .eq("id", conversationId);

    return { conversation_id: conversationId };
  });

export const claimConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const me = String(context.userId);
    // Só pega se ninguém pegou: de dois cliques ao mesmo tempo, o banco deixa passar um.
    const { data: rows, error } = await context.supabase
      .from("conversations")
      .update({ assigned_user_id: me, status: "open" })
      .eq("id", data.id)
      .is("assigned_user_id", null)
      .select("id");
    if (error) throw new Error(error.message);
    if (!rows?.length) {
      const { data: conv } = await context.supabase.from("conversations").select("assigned_user_id").eq("id", data.id).maybeSingle();
      if (!conv) throw new Error("Conversa não encontrada");
      if (conv.assigned_user_id === me) return { ok: true as const, takenBy: null };
      const { data: owner } = conv.assigned_user_id
        ? await context.supabase.from("users").select("name").eq("id", conv.assigned_user_id).maybeSingle()
        : { data: null };
      return { ok: false as const, takenBy: owner?.name ?? "Outro atendente" };
    }
    const profile = await getProfile(context.supabase, me);
    await logConvEvent(context.supabase, profile.company_id, me, "conversation_opened", data.id);
    return { ok: true as const, takenBy: null };
  });

/** Começa a pendente que transferiram para a pessoa. Se já mudou de responsável, não mexe. */
export const startConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const me = String(context.userId);
    const profile = await getProfile(context.supabase, me);
    return { ok: await startOwn(context.supabase, data.id, profile.company_id, me) };
  });

/** Desfaz o "Pegar": a conversa volta a ficar sem dono, se ainda for de quem pegou. */
export const releaseConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string; status: "open" | "pending" }) =>
    z.object({ id: z.string().uuid(), status: z.enum(["open", "pending"]) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("conversations")
      .update({ assigned_user_id: null, status: data.status })
      .eq("id", data.id)
      .eq("assigned_user_id", String(context.userId))
      .eq("status", "open")
      .select("id");
    if (error) throw new Error(error.message);
    if (!rows?.length) throw new Error("A conversa já mudou depois disso. Confira o responsável.");
    return { ok: true };
  });

const BULK_MAX = 1000;
const bulkIds = z.array(z.string().uuid()).min(1).max(BULK_MAX, "Selecione até 1000 conversas por vez");

/** Pega várias de uma vez: só as que ninguém pegou. As de colegas e as fechadas ficam como estão. */
export const claimConversations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { ids: string[] }) => z.object({ ids: bulkIds }).parse(input))
  .handler(async ({ data, context }) => {
    const me = String(context.userId);
    const profile = await getProfile(context.supabase, me);
    const rows = await inChunks<any>(data.ids, (part) =>
      context.supabase.from("conversations").select("id, status, is_group, assigned_user_id").in("id", part),
    );
    const free = rows.filter(canClaim);
    const taken = await inChunks<any>(free.map((r) => r.id), (part) =>
      context.supabase
        .from("conversations")
        .update({ assigned_user_id: me, status: "open" })
        .in("id", part)
        .is("assigned_user_id", null)
        .in("status", ["open", "pending"])
        .select("id"),
    );
    const mine = new Set(taken.map((r) => r.id));
    const previous = free.filter((r) => mine.has(r.id)).map((r) => ({ id: r.id as string, status: r.status as "open" | "pending" }));
    if (previous.length)
      await context.supabase.from("activity_logs").insert(
        previous.map((p) => ({ company_id: profile.company_id, user_id: me, action: "conversation_opened", entity_type: "conversation", entity_id: p.id, details: {} })),
      );
    return { previous };
  });

/** Desfaz o "Pegar" em massa, só nas que continuam abertas com quem pegou. */
export const releaseConversations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { previous: { id: string; status: "open" | "pending" }[] }) =>
    z.object({ previous: z.array(z.object({ id: z.string().uuid(), status: z.enum(["open", "pending"]) })).min(1).max(BULK_MAX) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    let released = 0;
    for (const status of ["open", "pending"] as const) {
      const rows = await inChunks<any>(data.previous.filter((p) => p.status === status).map((p) => p.id), (part) =>
        context.supabase
          .from("conversations")
          .update({ assigned_user_id: null, status })
          .in("id", part)
          .eq("assigned_user_id", String(context.userId))
          .eq("status", "open")
          .select("id"),
      );
      released += rows.length;
    }
    return { released };
  });

/** Transfere várias para um atendente ou uma fila. As que já estavam lá não mudam nem ganham nota. */
export const transferConversations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { ids: string[]; kind: "user" | "queue"; to: string; comment?: string }) =>
    z.object({ ids: bulkIds, kind: z.enum(["user", "queue"]), to: z.string().uuid(), comment: z.string().max(1000).optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const me = String(context.userId);
    const profile = await getProfile(context.supabase, me);
    const isUser = data.kind === "user";
    const rows = await inChunks<any>(data.ids, (part) =>
      context.supabase.from("conversations").select("id, assigned_user_id, queue_id").in("id", part),
    );
    const moving: Moved[] = rows
      .map((r) => ({ id: r.id, from: (isUser ? r.assigned_user_id : r.queue_id) ?? null }))
      .filter((m) => m.from !== data.to);
    const origins = moving.flatMap((m) => m.from ?? []);
    const [people, queues] = await Promise.all([
      inChunks<any>([me, ...(isUser ? [data.to, ...origins] : [])], (part) => context.supabase.from("users").select("id, name").in("id", part)),
      isUser ? [] : inChunks<any>([data.to, ...origins], (part) => context.supabase.from("queues").select("id, name").in("id", part)),
    ]);
    const names = new Map<string, string>([...people, ...queues].map((x) => [x.id, x.name]));
    const to = names.get(data.to);
    if (!to) throw new Error(isUser ? "Atendente não encontrado" : "Fila não encontrada");

    const done = await inChunks<any>(moving.map((m) => m.id), (part) =>
      context.supabase
        .from("conversations")
        .update(isUser ? { assigned_user_id: data.to } : { queue_id: data.to })
        .in("id", part)
        .select("id"),
    );
    const doneIds = new Set(done.map((r) => r.id));
    const moved = moving.filter((m) => doneIds.has(m.id));
    if (moved.length) {
      await context.supabase.from("activity_logs").insert(
        moved.map((m) => ({
          company_id: profile.company_id,
          user_id: me,
          action: "conversation_transferred",
          entity_type: "conversation",
          entity_id: m.id,
          details: { to_user: isUser ? data.to : null, to_queue: isUser ? null : data.to },
        })),
      );
      await context.supabase.from("internal_notes").insert(
        moved.map((m) => ({
          company_id: profile.company_id,
          conversation_id: m.id,
          user_id: me,
          content: transferNote({
            by: names.get(me) ?? "sistema",
            kind: data.kind,
            from: m.from && (names.get(m.from) ?? (isUser ? "atendente" : "fila")),
            to,
            comment: data.comment,
          }),
        })),
      );
    }
    return { moved };
  });

/** Devolve cada conversa para onde estava, só se ninguém mexeu nela depois da transferência. */
export const undoTransfers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { kind: "user" | "queue"; to: string; moved: Moved[] }) =>
    z
      .object({
        kind: z.enum(["user", "queue"]),
        to: z.string().uuid(),
        moved: z.array(z.object({ id: z.string().uuid(), from: z.string().uuid().nullable() })).min(1).max(BULK_MAX),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    const back: string[] = [];
    for (const [from, ids] of byOrigin(data.moved)) {
      const rows = await inChunks<any>(ids, (part) => {
        const base = context.supabase.from("conversations");
        return (
          data.kind === "user"
            ? base.update({ assigned_user_id: from }).in("id", part).eq("assigned_user_id", data.to)
            : base.update({ queue_id: from }).in("id", part).eq("queue_id", data.to)
        ).select("id");
      });
      back.push(...rows.map((r) => r.id));
    }
    if (back.length)
      await context.supabase.from("internal_notes").insert(
        back.map((id) => ({ company_id: profile.company_id, conversation_id: id, user_id: context.userId, content: "Transferência desfeita." })),
      );
    return { undone: back.length };
  });

export const deleteMessages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { conversation_id: string; message_ids: string[] }) =>
    z
      .object({
        conversation_id: z.string().uuid(),
        message_ids: z.array(z.string().uuid()).min(1).max(200),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    if (profile.role !== "super_admin") throw new Error("Sem permissão");

    const found = await inChunks<any>(data.message_ids, (part) =>
      context.supabase
        .from("messages")
        .select("id, content, caption, message_type, from_me, timestamp")
        .eq("conversation_id", data.conversation_id)
        .eq("company_id", profile.company_id)
        .in("id", part),
    );
    if (found.length === 0) return { deleted: 0 };

    const ids = found.map((r) => r.id as string);
    await inChunks(ids, (part) =>
      context.supabase.from("messages").delete().eq("company_id", profile.company_id).in("id", part),
    );

    await context.supabase.from("activity_logs").insert({
      company_id: profile.company_id,
      user_id: String(context.userId),
      action: "delete_messages",
      entity_type: "message",
      entity_id: data.conversation_id,
      details: {
        conversation_id: data.conversation_id,
        count: ids.length,
        message_ids: ids,
        deleted_at: new Date().toISOString(),
        preview: found.map((r) => ({
          id: r.id,
          from_me: r.from_me,
          type: r.message_type,
          snippet: String(r.content ?? r.caption ?? `[${r.message_type}]`).slice(0, 80),
        })),
      },
    });

    return { deleted: ids.length };
  });

export const forwardMessages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: { message_ids: string[]; contact_ids: string[]; instance_id: string }) =>
      z
        .object({
          message_ids: z.array(z.string().uuid()).min(1).max(30),
          contact_ids: z.array(z.string().uuid()).min(1).max(20),
          instance_id: z.string().uuid(),
        })
        .parse(input),
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));

    const { data: instance } = await context.supabase
      .from("instances")
      .select("id, provider")
      .eq("id", data.instance_id)
      .maybeSingle();
    if (!instance) throw new Error("O número de WhatsApp desta conversa não está mais disponível.");
    const provider = (instance as any).provider as string;

    const { data: msgRows, error: mErr } = await context.supabase
      .from("messages")
      .select("id, message_type, content, caption, media_url, media_mime_type, file_name, transcript, timestamp")
      .eq("company_id", profile.company_id)
      .in("id", data.message_ids)
      .order("timestamp", { ascending: true });
    if (mErr) throw new Error(mErr.message);
    const msgs = (msgRows ?? []) as any[];
    if (msgs.length === 0) throw new Error("Nenhuma mensagem encontrada para encaminhar");

    const { getSender } = await import("@/lib/whatsapp/sender.server");
    const sender = await getSender(data.instance_id);

    let sent = 0;
    let blocked = 0;
    for (const contactId of data.contact_ids) {
      const { data: contact } = await context.supabase
        .from("contacts")
        .select("id, name, phone")
        .eq("id", contactId)
        .eq("company_id", profile.company_id)
        .maybeSingle();
      const phone = (contact as any)?.phone;
      if (!phone) continue;
      const number = toWaNumber(String(phone));

      // Reuse (or create) the conversation for this contact + instance.
      const { data: existingConv } = await context.supabase
        .from("conversations")
        .select("id, last_inbound_at")
        .eq("company_id", profile.company_id)
        .eq("contact_id", contactId)
        .eq("instance_id", data.instance_id)
        .maybeSingle();
      if (!canSendFreeform(provider, (existingConv as any)?.last_inbound_at)) {
        blocked++;
        continue;
      }
      let conversationId: string;
      if (existingConv) {
        conversationId = (existingConv as any).id;
      } else {
        const { data: convIns, error: cErr } = await context.supabase
          .from("conversations")
          .insert({
            company_id: profile.company_id,
            contact_id: contactId,
            instance_id: data.instance_id,
            status: "open",
            assigned_user_id: String(context.userId),
          })
          .select("id")
          .single();
        if (cErr) throw new Error(cErr.message);
        conversationId = convIns.id;
      }

      let lastPreview = "";
      for (const m of msgs) {
        const type = String(m.message_type ?? "text");
        const plan = planForward(m);
        if (!plan) continue;
        const { remoteId } =
          plan.kind === "audio"
            ? await sender.sendAudio(number, plan.url)
            : plan.kind === "media"
              ? await sender.sendMedia(number, {
                  mediatype: plan.mediatype,
                  url: plan.media,
                  caption: plan.caption,
                  fileName: plan.fileName,
                  mimeType: plan.mimetype,
                })
              : await sender.sendText(number, plan.text);
        const isMedia = isForwardableMedia(m);
        lastPreview = isMedia
          ? (m.caption ? String(m.caption).slice(0, 200) : `[${type}]`)
          : String(m.content ?? m.caption ?? "").slice(0, 200);
        await saveSentMessage(context.supabase, {
          company_id: profile.company_id,
          conversation_id: conversationId,
          from_me: true,
          origin: "agent",
          sent_by_user_id: String(context.userId),
          message_type: isMedia ? type : "text",
          content: isMedia ? null : String(m.content ?? m.caption ?? ""),
          caption: isMedia ? m.caption ?? null : null,
          media_url: isMedia ? m.media_url : null,
          media_mime_type: isMedia ? m.media_mime_type ?? null : null,
          file_name: isMedia ? m.file_name ?? null : null,
          transcript: isMedia && type === "audio" ? m.transcript ?? null : null,
          status: "sent",
          remote_message_id: remoteId,
          timestamp: new Date().toISOString(),
        });
        sent++;
      }

      await context.supabase
        .from("conversations")
        .update({ last_message: lastPreview, last_message_at: new Date().toISOString() })
        .eq("id", conversationId);
    }

    if (sent === 0) {
      throw new Error(blocked ? WINDOW_CLOSED_MSG : "Nada foi encaminhado. Verifique os contatos selecionados.");
    }
    await logConvEvent(context.supabase, profile.company_id, String(context.userId), "messages_forwarded", null, { messages: sent, recipients: data.contact_ids.length });
    return { forwarded: sent, recipients: data.contact_ids.length, blocked };
  });

export const closeConversations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { conversation_ids: string[] }) =>
    z
      .object({ conversation_ids: z.array(z.string().uuid()).min(1).max(200) })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    // Situação de cada uma antes de fechar, para o "Desfazer".
    const previous = await inChunks<any>(data.conversation_ids, (part) =>
      context.supabase
        .from("conversations")
        .select("id, status")
        .eq("company_id", profile.company_id)
        .in("id", part)
        .in("status", ["open", "pending"]),
    );
    const rows = await inChunks<any>(data.conversation_ids, (part) =>
      context.supabase
        .from("conversations")
        .update({ status: "closed" })
        .eq("company_id", profile.company_id)
        .in("id", part)
        .select("id"),
    );
    for (const r of rows) await logConvEvent(context.supabase, profile.company_id, String(context.userId), "conversation_closed", r.id);
    return { closed: rows.length, previous: previous as { id: string; status: "open" | "pending" }[] };
  });

/** Desfaz o fechamento em massa. Só mexe nas que continuam fechadas: se o cliente já escreveu, vale a situação nova. */
export const undoCloseConversations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { previous: { id: string; status: "open" | "pending" }[] }) =>
    z
      .object({ previous: z.array(z.object({ id: z.string().uuid(), status: z.enum(["open", "pending"]) })).min(1).max(200) })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    let reopened = 0;
    for (const status of ["open", "pending"] as const) {
      const ids = data.previous.filter((p) => p.status === status).map((p) => p.id);
      if (!ids.length) continue;
      const rows = await inChunks<any>(ids, (part) =>
        context.supabase
          .from("conversations")
          .update({ status })
          .eq("company_id", profile.company_id)
          .eq("status", "closed")
          .in("id", part)
          .select("id"),
      );
      reopened += rows.length;
      if (status === "open")
        for (const r of rows) await logConvEvent(context.supabase, profile.company_id, String(context.userId), "conversation_opened", r.id);
    }
    return { reopened };
  });

export const deleteConversations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { conversation_ids: string[] }) =>
    z
      .object({ conversation_ids: z.array(z.string().uuid()).min(1).max(100) })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const profile = await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);

    const found = await inChunks<any>(data.conversation_ids, (part) =>
      context.supabase
        .from("conversations")
        .select("id, contact_id, remote_jid, is_group, contacts(name, phone)")
        .eq("company_id", profile.company_id)
        .in("id", part),
    );
    if (found.length === 0) return { deleted: 0 };
    const ids = found.map((c) => c.id as string);

    // Count messages per conversation before deleting
    const msgs = await inChunks<any>(ids, (part) =>
      context.supabase.from("messages").select("id, conversation_id").eq("company_id", profile.company_id).in("conversation_id", part),
    );
    const perConv: Record<string, number> = {};
    for (const m of msgs) perConv[m.conversation_id] = (perConv[m.conversation_id] ?? 0) + 1;

    await inChunks(ids, (part) =>
      context.supabase.from("messages").delete().eq("company_id", profile.company_id).in("conversation_id", part),
    );

    // Remove dependent rows that would block conversation deletion
    await inChunks(ids, (part) => context.supabase.from("internal_notes").delete().in("conversation_id", part));
    await inChunks(ids, (part) => context.supabase.from("deals").update({ conversation_id: null }).in("conversation_id", part));

    await inChunks(ids, (part) =>
      context.supabase.from("conversations").delete().eq("company_id", profile.company_id).in("id", part),
    );

    await context.supabase.from("activity_logs").insert({
      company_id: profile.company_id,
      user_id: String(context.userId),
      action: "delete_conversations",
      entity_type: "conversation",
      entity_id: ids[0],
      details: {
        deleted_at: new Date().toISOString(),
        count: ids.length,
        conversation_ids: ids,
        total_messages_deleted: Object.values(perConv).reduce((a, b) => a + b, 0),
        conversations: found.map((c) => ({
          id: c.id,
          contact_id: c.contact_id,
          contact_name: c.contacts?.name ?? null,
          phone: c.contacts?.phone ?? null,
          remote_jid: c.remote_jid ?? null,
          is_group: !!c.is_group,
          messages_deleted: perConv[c.id] ?? 0,
        })),
      },
    });

    return { deleted: ids.length };
  });

/** Renomeia o contato/grupo de uma conversa (usado na lista de conversas). */
export const renameConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { conversation_id: string; name: string }) =>
    z
      .object({
        conversation_id: z.string().uuid(),
        name: z.string().trim().min(1, "Informe um nome").max(120),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    const { data: conv, error } = await context.supabase
      .from("conversations")
      .select("id, contact_id, company_id, contacts(name)")
      .eq("id", data.conversation_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!conv?.contact_id) throw new Error("Conversa não encontrada");

    const previous = (conv as any).contacts?.name ?? null;
    const { error: upErr } = await context.supabase
      .from("contacts")
      .update({ name: data.name })
      .eq("id", (conv as any).contact_id)
      .eq("company_id", profile.company_id);
    if (upErr) throw new Error(upErr.message);

    await context.supabase.from("activity_logs").insert({
      company_id: profile.company_id,
      user_id: String(context.userId),
      action: "rename_conversation",
      entity_type: "conversation",
      entity_id: data.conversation_id,
      details: { from: previous, to: data.name },
    });

    return { ok: true, name: data.name };
  });

/* ------------------------------------------------------------------ */
/* Duplicatas: varredura e mesclagem sob demanda                       */
/* ------------------------------------------------------------------ */

type DupConv = { id: string; status: string | null; created_at: string; last_message_at: string | null; messages: number };
type DupGroup = {
  key: string;
  instance_name: string | null;
  phone: string | null;
  conversations: DupConv[];
  contact_id: string;
  instance_id: string | null;
  name: string | null;
  keep_id: string;
  duplicate_ids: string[];
};

export const scanDuplicateConversations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    if (!["admin", "super_admin"].includes(profile.role)) throw new Error("Sem permissão");

    const { data, error } = await context.supabase
      .from("conversations")
      .select("id, contact_id, instance_id, status, created_at, last_message_at, contacts(name, phone), instances(instance_name)")
      .eq("company_id", profile.company_id)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);

    const byKey = new Map<string, any[]>();
    for (const row of (data ?? []) as any[]) {
      const key = `${row.contact_id}|${row.instance_id ?? "null"}`;
      const arr = byKey.get(key) ?? [];
      arr.push(row);
      byKey.set(key, arr);
    }

    const groups: DupGroup[] = [];
    for (const [key, rows] of byKey) {
      if (rows.length < 2) continue;
      const [keep, ...rest] = rows;
      groups.push({
        key,
        instance_name: keep.instances?.instance_name ?? null,
        phone: keep.contacts?.phone ?? null,
        conversations: rows.map((r: any) => ({
          id: r.id as string,
          status: r.status ?? null,
          created_at: r.created_at as string,
          last_message_at: r.last_message_at ?? null,
          messages: 0,
        })),
        contact_id: keep.contact_id,
        instance_id: keep.instance_id ?? null,
        name: keep.contacts?.name ?? keep.contacts?.phone ?? null,
        keep_id: keep.id,
        duplicate_ids: rest.map((r: any) => r.id as string),
      });
    }
    // Dry-run detail: message counts per conversation (head counts, bounded).
    const allIds = groups.flatMap((g) => g.conversations.map((c) => c.id)).slice(0, 300);
    await Promise.all(
      allIds.map(async (id) => {
        const { count } = await context.supabase
          .from("messages")
          .select("id", { count: "exact", head: true })
          .eq("conversation_id", id);
        for (const g of groups) {
          const c = g.conversations.find((x) => x.id === id);
          if (c) c.messages = count ?? 0;
        }
      }),
    );
    return { groups, total_duplicates: groups.reduce((a, g) => a + g.duplicate_ids.length, 0) };
  });

export const mergeDuplicateGroup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { keep_id: string; duplicate_ids: string[] }) =>
    z
      .object({
        keep_id: z.string().uuid(),
        duplicate_ids: z.array(z.string().uuid()).min(1).max(100),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    if (!["admin", "super_admin"].includes(profile.role)) throw new Error("Sem permissão");

    const ids = data.duplicate_ids.filter((id) => id !== data.keep_id);
    if (ids.length === 0) return { merged: 0, messages_moved: 0 };

    const owned = await inChunks<any>([data.keep_id, ...ids], (part) =>
      context.supabase.from("conversations").select("id").eq("company_id", profile.company_id).in("id", part),
    );
    const ownedIds = new Set(owned.map((r) => r.id as string));
    if (!ownedIds.has(data.keep_id)) throw new Error("Conversa principal não encontrada");
    const targets = ids.filter((id) => ownedIds.has(id));
    if (targets.length === 0) return { merged: 0, messages_moved: 0 };

    let messagesMoved = 0;
    for (const from of targets) messagesMoved += await moveConversationMessages(context.supabase, data.keep_id, from);

    await inChunks(targets, (part) =>
      context.supabase.from("internal_notes").update({ conversation_id: data.keep_id }).in("conversation_id", part),
    );
    await inChunks(targets, (part) =>
      context.supabase.from("deals").update({ conversation_id: data.keep_id }).in("conversation_id", part),
    );
    await inChunks(targets, (part) =>
      context.supabase.from("conversations").delete().eq("company_id", profile.company_id).in("id", part),
    );

    // Recalcula a última mensagem da conversa mantida
    const { data: last } = await context.supabase
      .from("messages")
      .select("content, caption, message_type, timestamp, created_at")
      .eq("conversation_id", data.keep_id)
      .order("created_at", { ascending: false })
      .limit(1);
    const lastRow = (last ?? [])[0] as any;
    if (lastRow) {
      await context.supabase
        .from("conversations")
        .update({
          last_message: lastRow.content ?? lastRow.caption ?? `[${lastRow.message_type}]`,
          last_message_at: lastRow.timestamp ?? lastRow.created_at,
        })
        .eq("id", data.keep_id);
    }

    await context.supabase.from("activity_logs").insert({
      company_id: profile.company_id,
      user_id: String(context.userId),
      action: "merge_conversations",
      entity_type: "conversation",
      entity_id: data.keep_id,
      details: { keep_id: data.keep_id, merged_ids: targets, messages_moved: messagesMoved },
    });

    return { merged: targets.length, messages_moved: messagesMoved };
  });

/* ------------------------------------------------------------------ */
/* Histórico de renomeios + desfazer                                   */
/* ------------------------------------------------------------------ */

export const listRenameHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { conversation_id?: string } | undefined) =>
    z.object({ conversation_id: z.string().uuid().optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    let query = context.supabase
      .from("activity_logs")
      .select("id, user_id, action, entity_id, details, created_at, users(name)")
      .eq("company_id", profile.company_id)
      .in("action", ["rename_conversation", "undo_rename_conversation"])
      .order("created_at", { ascending: false })
      .limit(50);
    if (data.conversation_id) query = query.eq("entity_id", data.conversation_id);
    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    return ((rows ?? []) as any[]).map((r) => ({
      id: r.id as string,
      conversation_id: (r.entity_id ?? null) as string | null,
      user_id: (r.user_id ?? null) as string | null,
      user_name: r.users?.name ?? null,
      action: r.action as string,
      from: (r.details?.from ?? null) as string | null,
      to: (r.details?.to ?? null) as string | null,
      created_at: r.created_at as string,
    }));
  });

export const undoLastRename = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { conversation_id: string }) =>
    z.object({ conversation_id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));

    const { data: rows, error } = await context.supabase
      .from("activity_logs")
      .select("id, action, details, created_at")
      .eq("company_id", profile.company_id)
      .eq("entity_id", data.conversation_id)
      .in("action", ["rename_conversation", "undo_rename_conversation"])
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) throw new Error(error.message);

    const entries = ((rows ?? []) as any[]).map((r) => ({
      id: r.id as string,
      conversation_id: data.conversation_id,
      user_id: null,
      action: r.action as string,
      from: (r.details?.from ?? null) as string | null,
      to: (r.details?.to ?? null) as string | null,
      created_at: r.created_at as string,
    }));
    const target = computeUndoTarget(entries);
    if (!target) throw new Error("Não há renomeio recente para desfazer.");

    const { data: conv } = await context.supabase
      .from("conversations")
      .select("contact_id")
      .eq("id", data.conversation_id)
      .eq("company_id", profile.company_id)
      .maybeSingle();
    if (!(conv as any)?.contact_id) throw new Error("Conversa não encontrada");

    const { error: upErr } = await context.supabase
      .from("contacts")
      .update({ name: target.from as string })
      .eq("id", (conv as any).contact_id)
      .eq("company_id", profile.company_id);
    if (upErr) throw new Error(upErr.message);

    await context.supabase.from("activity_logs").insert({
      company_id: profile.company_id,
      user_id: String(context.userId),
      action: "undo_rename_conversation",
      entity_type: "conversation",
      entity_id: data.conversation_id,
      details: { from: target.to, to: target.from, undone_log_id: target.id },
    });

    return { ok: true, name: target.from as string };
  });

/* ------------------------------------------------------------------ */
/* Auditoria de renomeios e mesclagens                                 */
/* ------------------------------------------------------------------ */

const AUDIT_ACTIONS = ["rename_conversation", "undo_rename_conversation", "merge_conversations"];

export const listConversationAudit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: {
    company_id?: string | null;
    instance_id?: string | null;
    conversation_id?: string | null;
    action?: string | null;
  }) =>
    z
      .object({
        company_id: z.string().uuid().nullish(),
        instance_id: z.string().uuid().nullish(),
        conversation_id: z.string().uuid().nullish(),
        action: z.enum(["rename_conversation", "undo_rename_conversation", "merge_conversations"]).nullish(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    if (!["admin", "super_admin"].includes(profile.role)) throw new Error("Sem permissão");
    const companyId =
      profile.role === "super_admin" ? data.company_id ?? null : profile.company_id;

    const logs = (entityIds?: string[]) => {
      let q = context.supabase
        .from("activity_logs")
        .select("id, company_id, user_id, action, entity_id, details, created_at, users(name, email), companies(name)")
        .in("action", data.action ? [data.action] : AUDIT_ACTIONS)
        .order("created_at", { ascending: false })
        .limit(300);
      if (companyId) q = q.eq("company_id", companyId);
      if (data.conversation_id) q = q.eq("entity_id", data.conversation_id);
      return entityIds ? q.in("entity_id", entityIds) : q;
    };
    let list: any[];
    if (data.instance_id) {
      let cq = context.supabase.from("conversations").select("id").eq("instance_id", data.instance_id).limit(1000);
      if (companyId) cq = cq.eq("company_id", companyId);
      const { data: convs, error } = await cq;
      if (error) throw new Error(error.message);
      const found = await inChunks<any>((convs ?? []).map((c: any) => c.id as string), logs);
      list = found.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 300);
    } else {
      const { data: rows, error } = await logs();
      if (error) throw new Error(error.message);
      list = rows ?? [];
    }

    const convs = await inChunks<any>(list.map((r) => r.entity_id).filter(Boolean), (ids) =>
      context.supabase.from("conversations").select("id, contacts(name, phone), instances(instance_name)").in("id", ids),
    );
    const convMap = new Map<string, { name: string | null; instance: string | null }>(
      convs.map((c) => [c.id, { name: c.contacts?.name ?? c.contacts?.phone ?? null, instance: c.instances?.instance_name ?? null }]),
    );
    return list.map((r) => ({
      id: r.id as string,
      company_name: (r.companies?.name ?? null) as string | null,
      user_name: (r.users?.name ?? r.users?.email ?? null) as string | null,
      action: r.action as string,
      conversation_id: (r.entity_id ?? null) as string | null,
      conversation_name: convMap.get(r.entity_id)?.name ?? null,
      instance_name: convMap.get(r.entity_id)?.instance ?? null,
      details: (r.details ?? {}) as Record<string, any>,
      created_at: r.created_at as string,
    }));
  });

/* ------------------------------------------------------------------ */
/* Transcrição de áudio (AI Gateway)                                   */
/* ------------------------------------------------------------------ */

export const transcribeMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { message_id: string }) =>
    z.object({ message_id: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    // RLS-scoped read guarantees the caller can see this message.
    const { data: msg, error } = await context.supabase
      .from("messages")
      .select("id, company_id, message_type, media_url, media_mime_type, transcript")
      .eq("id", data.message_id)
      .maybeSingle();
    if (error || !msg) throw new Error("Mensagem não encontrada");
    const m = msg as any;
    if (m.message_type !== "audio" || !m.media_url) throw new Error("Esta mensagem não é um áudio");
    if (m.transcript) return { transcript: m.transcript as string };
    const { transcribeStoredAudio, storagePathFromSignedUrl } = await import("@/lib/transcribe.server");
    const path = storagePathFromSignedUrl(String(m.media_url));
    if (!path || !path.startsWith(`${m.company_id}/`)) throw new Error("Arquivo de áudio indisponível");
    const transcript = await transcribeStoredAudio(path, m.media_mime_type ?? null);
    const finalText = transcript || "(sem fala detectada)";
    await context.supabase.from("messages").update({ transcript: finalText }).eq("id", m.id);
    return { transcript: finalText };
  });

/* ------------------------------------------------------------------ */
/* Histórico de mensagens / transcrições (sem abrir o chat)            */
/* ------------------------------------------------------------------ */

export const searchMessageHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { q?: string; conversation_id?: string | null; only_audio?: boolean }) =>
    z
      .object({
        q: z.string().max(200).optional(),
        conversation_id: z.string().uuid().nullish(),
        only_audio: z.boolean().optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    let q = context.supabase
      .from("messages")
      .select(
        "id, conversation_id, from_me, message_type, content, caption, transcript, media_url, timestamp, participant_name, conversations(contacts(name, phone), instances(name))",
      )
      .order("timestamp", { ascending: false })
      .limit(200);
    if (data.conversation_id) q = q.eq("conversation_id", data.conversation_id);
    if (data.only_audio) q = q.eq("message_type", "audio");
    const term = (data.q ?? "").trim().replace(/[%_,()]/g, " ");
    if (term) q = q.or(`content.ilike.%${term}%,caption.ilike.%${term}%,transcript.ilike.%${term}%`);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return ((rows ?? []) as any[]).map((r) => ({
      id: r.id as string,
      conversation_id: r.conversation_id as string,
      conversation_name: (r.conversations?.contacts?.name ?? r.conversations?.contacts?.phone ?? null) as string | null,
      instance_name: (r.conversations?.instances?.name ?? null) as string | null,
      from_me: !!r.from_me,
      message_type: String(r.message_type ?? "text"),
      text: (r.content ?? r.caption ?? null) as string | null,
      transcript: (r.transcript ?? null) as string | null,
      media_url: (r.media_url ?? null) as string | null,
      author: (r.participant_name ?? null) as string | null,
      timestamp: r.timestamp as string,
    }));
  });
