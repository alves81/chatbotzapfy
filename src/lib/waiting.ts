type Row = {
  id: string;
  status: string;
  is_group?: boolean | null;
  unread_count: number;
  last_message_at: string | null;
  last_inbound_at: string | null;
};

type Message = { timestamp: string | null; from_me: boolean; origin: string | null; message_type: string; status?: string | null };

/** O que o servidor lê para saber a espera: as últimas mensagens e quando a conversa foi fechada pela última vez. */
export type WaitingContext = { messages: Message[]; closedAt: string | null };

/** Origens que não contam como resposta de uma pessoa. */
export const AUTOMATIC_ORIGINS = ["bot", "automation", "ai", "campaign"];

const at = (v: string | null | undefined) => (v ? Date.parse(v) : NaN);

/** Conversas em que é preciso olhar as mensagens: para a espera e para saber se a última nossa foi recusada. */
export const needsWaitingContext = (c: Row) => c.status !== "closed";

/**
 * Desde quando o cliente espera: a primeira mensagem dele que ninguém respondeu. Insistir não zera a espera.
 * Abrir a conversa também não: só a resposta de uma pessoa (Zapin ou celular) ou o fechamento. O robô não conta,
 * nem a resposta que o WhatsApp recusou (`error`), porque o cliente não a recebeu.
 * Reação só conta se não houver outra mensagem. Sem `ctx` (a consulta falhou), usa a última do cliente.
 */
export function waitingSince(c: Row, ctx?: WaitingContext): string | null {
  if (c.status === "closed") return null;
  if (c.is_group || !c.last_inbound_at) return c.unread_count > 0 ? c.last_message_at : null;
  if (!ctx) return at(c.last_message_at) > at(c.last_inbound_at) ? null : c.last_inbound_at;

  let from = -Infinity;
  for (const m of ctx.messages) {
    if (m.from_me && m.status !== "error" && !AUTOMATIC_ORIGINS.includes(m.origin ?? "")) from = Math.max(from, at(m.timestamp) || -Infinity);
  }
  if (from >= at(c.last_inbound_at)) return null;
  // Reaberta por mensagem nova: o que ficou para trás já foi encerrado. Fechamento desfeito não muda a espera.
  if (at(ctx.closedAt) < at(c.last_inbound_at)) from = Math.max(from, at(ctx.closedAt));
  let first = c.last_inbound_at;
  for (const m of ctx.messages) {
    if (!m.from_me && m.message_type !== "reaction" && at(m.timestamp) > from && at(m.timestamp) < at(first)) first = m.timestamp!;
  }
  return first;
}

/** Só quem espera resposta, da espera mais longa para a mais curta. */
export function onlyWaiting<T extends { waiting_since: string | null }>(rows: T[]): T[] {
  return rows.filter((c) => c.waiting_since).sort((a, b) => at(a.waiting_since) - at(b.waiting_since));
}

/** Quem espera há mais tempo primeiro; depois, as já respondidas, da mais antiga para a mais nova. */
export function waitingFirst<T extends { waiting_since: string | null; last_message_at: string | null }>(rows: T[]): T[] {
  const rest = rows.filter((c) => !c.waiting_since).sort((a, b) => (at(a.last_message_at) || 0) - (at(b.last_message_at) || 0));
  return [...onlyWaiting(rows), ...rest];
}
