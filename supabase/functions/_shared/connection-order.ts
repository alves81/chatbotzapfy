/**
 * A Evolution reenvia avisos que falharam (até 10 vezes), então um "connecting" antigo pode
 * chegar depois do "open" e deixar a instância marcada como desconectada. `date_time` é a hora
 * em que o aviso foi criado, sempre no mesmo formato e fuso, então dá para comparar como texto.
 */
export function isOutdatedConnectionEvent(dateTime: unknown, latestApplied: unknown): boolean {
  if (typeof dateTime !== "string" || typeof latestApplied !== "string") return false;
  return !!dateTime && dateTime < latestApplied;
}
