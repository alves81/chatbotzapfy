import { ensureConversation, type MinimalClient } from "./conversation-dedupe";
import { phoneVariants } from "./phone";

export type ScheduledMessage = {
  company_id: string;
  instance_id: string;
  contact_id: string;
  phone: string;
  message_type: "text" | "template";
  content: string;
  remote_message_id: string | null;
};

/**
 * Grava na conversa a mensagem enviada por campanha ou agendamento, para o atendente ver o que o cliente recebeu.
 * Nunca lança erro: a mensagem já saiu, e falhar aqui não pode marcar o envio como erro.
 */
export async function recordScheduledMessage(client: MinimalClient, m: ScheduledMessage): Promise<void> {
  try {
    const conversationId = await conversationFor(client, m);
    const now = new Date().toISOString();

    if (m.remote_message_id) {
      const { data: ex } = await client
        .from("messages")
        .select("id")
        .eq("conversation_id", conversationId)
        .eq("remote_message_id", m.remote_message_id)
        .limit(1);
      if (ex?.length) {
        // O webhook chegou antes e não sabia a origem.
        await client.from("messages").update({ origin: "campaign" }).eq("id", ex[0].id);
        return;
      }
    }
    const { error } = await client.from("messages").insert({
      company_id: m.company_id,
      conversation_id: conversationId,
      from_me: true,
      origin: "campaign",
      message_type: m.message_type,
      content: m.content,
      status: "sent",
      remote_message_id: m.remote_message_id,
      timestamp: now,
    });
    if (error) throw new Error(error.message);
    await client
      .from("conversations")
      .update({ last_message: m.content.slice(0, 200), last_message_at: now })
      .eq("id", conversationId);
  } catch (e) {
    console.error("run-schedules: enviado, mas não gravado na conversa:", e instanceof Error ? e.message : e);
  }
}

/** Conversa do número nesta instância, mesmo que o contato esteja gravado em outro formato de telefone. */
async function conversationFor(client: MinimalClient, m: ScheduledMessage): Promise<string> {
  const key = { company_id: m.company_id, instance_id: m.instance_id, contact_id: m.contact_id };
  const { data: contacts } = await client
    .from("contacts")
    .select("id")
    .eq("company_id", m.company_id)
    .in("phone", phoneVariants(m.phone));
  const ids = [...new Set([m.contact_id, ...((contacts ?? []) as { id: string }[]).map((c) => c.id)])];
  const { data: convs } = await client
    .from("conversations")
    .select("id, contact_id")
    .eq("company_id", m.company_id)
    .eq("instance_id", m.instance_id)
    .in("contact_id", ids)
    .order("last_message_at", { ascending: false, nullsFirst: false });
  if (convs?.length) return convs[0].id;
  // Sem conversa: nasce fechada para não encher a fila; se o cliente responder, reabre como pendente.
  return (await ensureConversation(client, key, { status: "closed" })).id;
}
