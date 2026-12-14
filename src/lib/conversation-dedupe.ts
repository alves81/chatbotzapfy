/**
 * Single source of truth for "one conversation per (company, instance, contact)".
 *
 * The database enforces this with the unique index
 * `conversations_unique_contact_instance`. This helper makes concurrent writers
 * (webhook events arriving in parallel + manual sends) converge on the same row
 * instead of creating duplicates: select → insert → on unique violation, re-select.
 */

export type ConversationKey = {
  company_id: string;
  instance_id: string;
  contact_id: string;
};

export type MinimalClient = {
  from: (table: string) => any;
};

export const UNIQUE_VIOLATION = "23505";

export function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; message?: string };
  return (
    e.code === UNIQUE_VIOLATION ||
    /duplicate key value|conversations_unique_contact_instance/i.test(e.message ?? "")
  );
}

async function findExisting(client: MinimalClient, key: ConversationKey): Promise<string | null> {
  const { data } = await client
    .from("conversations")
    .select("id")
    .eq("company_id", key.company_id)
    .eq("contact_id", key.contact_id)
    .eq("instance_id", key.instance_id)
    .order("created_at", { ascending: true })
    .limit(1);
  const row = Array.isArray(data) ? data[0] : null;
  return row?.id ?? null;
}

/**
 * Returns the id of the single conversation for the key, creating it only when
 * it does not exist yet. Safe under concurrency.
 */
export async function ensureConversation(
  client: MinimalClient,
  key: ConversationKey,
  insertDefaults: Record<string, unknown> = {},
): Promise<{ id: string; created: boolean }> {
  const existing = await findExisting(client, key);
  if (existing) return { id: existing, created: false };

  const { data: inserted, error } = await client
    .from("conversations")
    .insert({ ...key, ...insertDefaults })
    .select("id")
    .single();

  if (!error && inserted?.id) return { id: inserted.id, created: true };

  // Lost the race (or any other insert failure): re-check before failing.
  const again = await findExisting(client, key);
  if (again) return { id: again, created: false };
  throw new Error((error as { message?: string } | null)?.message ?? "Falha ao criar conversa");
}

/** Passa as mensagens para a conversa mantida, sem repetir. Lança erro: apagar a conversa antiga sem mover perderia mensagens. */
export async function moveConversationMessages(client: { rpc: any }, keepId: string, fromId: string): Promise<number> {
  const { data, error } = await client.rpc("move_conversation_messages", { p_keep: keepId, p_from: fromId });
  if (error) throw new Error(error.message);
  return data ?? 0;
}
