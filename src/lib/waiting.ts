type Row = {
  id: string;
  status: string;
  is_group?: boolean | null;
  unread_count: number;
  last_message_at: string | null;
  last_inbound_at: string | null;
};

/** Origens que não contam como resposta de uma pessoa. */
export const AUTOMATIC_ORIGINS = ["bot", "automation", "ai", "campaign"];

const at = (v: string | null) => (v ? Date.parse(v) : NaN);

/** A última mensagem é nossa. Falta saber se foi uma pessoa ou o robô. */
export const lastIsOurs = (c: Row) =>
  c.status !== "closed" && !c.is_group && !!c.last_inbound_at && at(c.last_message_at) > at(c.last_inbound_at);

/**
 * Desde quando o cliente espera resposta; null se ninguém espera.
 * Abrir a conversa não encerra a espera: só uma resposta (Zapin ou celular) ou o fechamento.
 * Em grupo, vale enquanto houver mensagem não lida.
 * `onlyRobot`: conversas em que, depois do cliente, só saíram mensagens automáticas.
 */
export function waitingSince(c: Row, onlyRobot: ReadonlySet<string>): string | null {
  if (c.status === "closed") return null;
  if (c.is_group || !c.last_inbound_at) return c.unread_count > 0 ? c.last_message_at : null;
  return !lastIsOurs(c) || onlyRobot.has(c.id) ? c.last_inbound_at : null;
}

type Sent = { conversation_id: string; timestamp: string | null };

/** Das conversas com a última mensagem nossa, as que terminaram no robô sem uma pessoa ter respondido ao cliente. */
export function answeredOnlyByRobot(rows: Row[], automatic: Sent[], human: Sent[]): Set<string> {
  const after = (sent: Sent[], c: Row) =>
    sent.some((m) => m.conversation_id === c.id && at(m.timestamp) >= at(c.last_inbound_at));
  return new Set(rows.filter((c) => lastIsOurs(c) && after(automatic, c) && !after(human, c)).map((c) => c.id));
}

/** Só quem espera resposta, da espera mais longa para a mais curta. */
export function onlyWaiting<T extends { waiting_since: string | null }>(rows: T[]): T[] {
  return rows.filter((c) => c.waiting_since).sort((a, b) => at(a.waiting_since) - at(b.waiting_since));
}
