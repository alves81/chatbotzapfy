import { isForwardableMedia } from "./media";
import { AUTOMATIC_ORIGINS } from "./waiting";

type Sent = {
  from_me: unknown;
  status?: string | null;
  origin?: string | null;
  message_type: string | null;
  content?: string | null;
  caption?: string | null;
  media_url?: string | null;
  timestamp?: string | null;
};

const isMine = (v: unknown) => v === true || v === 1 || String(v).toLowerCase() === "true";
const byPerson = (m: Sent) => isMine(m.from_me) && !AUTOMATIC_ORIGINS.includes(m.origin ?? "");

/** O WhatsApp aceitou o envio e depois avisou que não entregou. "failed" é outra coisa: nem saiu do Zapin. */
export const isRefused = (m: Sent) => isMine(m.from_me) && m.status === "error";

/**
 * Recusada que ainda dá para enviar de novo, ou `null`. Se a mesma mensagem foi enviada outra vez
 * depois, só a última oferece. `messages` vem da mais antiga para a mais nova, com as que estão saindo no fim.
 */
export function resendKind(messages: Sent[], index: number): "text" | "media" | null {
  const m = messages[index];
  if (!m || !isRefused(m) || !byPerson(m)) return null;
  const again = messages
    .slice(index + 1)
    .some(
      (x) =>
        isMine(x.from_me) &&
        x.message_type === m.message_type &&
        (x.content ?? "") === (m.content ?? "") &&
        (x.caption ?? "") === (m.caption ?? "") &&
        (x.media_url ?? "") === (m.media_url ?? ""),
    );
  if (again) return null;
  if (isForwardableMedia(m)) return "media";
  return m.message_type === "text" && m.content?.trim() ? "text" : null;
}

/** A última mensagem que uma pessoa enviou nesta conversa foi recusada. Robô e campanha não contam. */
export function lastSentRefused(messages: Sent[], closedAt: string | null, lastInboundAt: string | null): boolean {
  let last: Sent | null = null;
  for (const m of messages) {
    if (byPerson(m) && m.message_type !== "reaction" && Date.parse(m.timestamp ?? "") > (last ? Date.parse(last.timestamp!) : -Infinity)) last = m;
  }
  if (!last || !isRefused(last)) return false;
  // Reaberta por mensagem nova do cliente: o que ficou para trás já foi encerrado.
  const settled = Date.parse(closedAt ?? "") < Date.parse(lastInboundAt ?? "") && Date.parse(last.timestamp!) < Date.parse(closedAt!);
  return !settled;
}
