// Janela de atendimento da Meta: mensagem livre só até 24h após a última mensagem do cliente.
export const META_WINDOW_MS = 24 * 60 * 60 * 1000;

export const WINDOW_CLOSED_MSG =
  "Fora da janela de 24h da Meta: o cliente não escreve há mais de 24h. Envie um template aprovado.";

export function isWithin24h(lastInboundAt: string | Date | null | undefined, now: number = Date.now()): boolean {
  if (!lastInboundAt) return false;
  const t = new Date(lastInboundAt).getTime();
  if (Number.isNaN(t)) return false;
  return now - t < META_WINDOW_MS;
}

/** Só instâncias Meta têm janela; Evolution envia sempre. */
export function canSendFreeform(provider: string | null | undefined, lastInboundAt: string | Date | null | undefined, now?: number) {
  return provider !== "meta" || isWithin24h(lastInboundAt, now);
}
