/**
 * Grava uma mensagem enviada pelo Zapin. O webhook pode ter gravado a mesma mensagem antes, sem saber quem enviou:
 * nesse caso o índice único recusa a segunda, e aqui só completamos a que já existe.
 * Não lança erro: a mensagem já saiu, e falhar aqui levaria o atendente a enviar de novo.
 */
export type SentMessage = {
  conversation_id: string;
  remote_message_id: string | null;
  origin: string;
  sent_by_user_id?: string | null;
  reply_to_message_id?: string | null;
  [column: string]: unknown;
};

type DbError = { code?: string; message?: string };

export const isDuplicate = (error: unknown): boolean => (error as DbError | null)?.code === "23505";

export async function saveSentMessage(
  client: { from: (table: string) => any },
  row: SentMessage,
): Promise<{ id: string | null; duplicated: boolean; error: DbError | null }> {
  const { data, error } = await client.from("messages").insert(row).select("id").maybeSingle();
  if (!error) return { id: data?.id ?? null, duplicated: false, error: null };
  if (!isDuplicate(error) || !row.remote_message_id) {
    console.error("mensagem enviada, mas não gravada:", error.message);
    return { id: null, duplicated: false, error };
  }

  const patch: Record<string, unknown> = { origin: row.origin };
  if (row.sent_by_user_id) patch.sent_by_user_id = row.sent_by_user_id;
  if (row.reply_to_message_id) patch.reply_to_message_id = row.reply_to_message_id;
  const { data: existing, error: upErr } = await client
    .from("messages")
    .update(patch)
    .eq("conversation_id", row.conversation_id)
    .eq("remote_message_id", row.remote_message_id)
    .select("id")
    .maybeSingle();
  if (upErr) console.error("mensagem já gravada, mas sem a origem:", upErr.message);
  return { id: existing?.id ?? null, duplicated: true, error: upErr ?? null };
}
