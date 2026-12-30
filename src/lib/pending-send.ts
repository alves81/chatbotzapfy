/** Mensagem do atendente mostrada na conversa antes de o WhatsApp confirmar o envio. */
export type PendingSend = {
  tempId: string;
  conversationId: string;
  /** Vazio quando é áudio. */
  text: string;
  /** Áudio gravado: fica só na memória. `path` existe depois que o arquivo subiu, para não subir de novo. */
  audio?: { file: File; url: string; path?: string };
  /** Nome do cliente, para o aviso de falha dizer de qual conversa é. */
  to?: string;
  replyToId: string | null;
  at: string;
  state: "sending" | "failed";
};

type SavedMessage = { from_me: unknown; content?: string | null; media_url?: string | null; timestamp?: string | null };

/** Folga para diferença de relógio entre o navegador e o servidor. */
const CLOCK_SLACK_MS = 2 * 60_000;

/**
 * Quais mensagens pendentes ainda devem aparecer. Uma pendente some quando a mensagem gravada
 * correspondente já está na conversa (mesmo texto ou mesmo arquivo, enviada por nós, depois do envio), para não
 * aparecer duas vezes. Cada gravada corresponde a uma pendente só: dois "ok" seguidos continuam dois.
 * As que falharam sempre aparecem.
 */
export function visiblePending(messages: SavedMessage[], pending: PendingSend[]): PendingSend[] {
  const used = new Set<number>();
  return pending.filter((p) => {
    if (p.state === "failed") return true;
    const since = Date.parse(p.at) - CLOCK_SLACK_MS;
    const match = messages.findIndex(
      (m, i) =>
        !used.has(i) &&
        isMine(m.from_me) &&
        (p.audio ? !!p.audio.path && !!m.media_url?.includes(p.audio.path) : m.content === p.text) &&
        Date.parse(m.timestamp ?? "") >= since,
    );
    if (match === -1) return true;
    used.add(match);
    return false;
  });
}

function isMine(value: unknown) {
  return value === true || value === 1 || String(value).toLowerCase() === "true";
}
