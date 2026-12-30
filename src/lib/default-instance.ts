/**
 * Número que já vem escolhido na nova conversa: o último usado, o da conversa aberta ou o único que existe.
 * Com mais de um conectado e nenhuma pista, null: a pessoa escolhe.
 */
export function defaultInstance(connectedIds: string[], lastUsed: string | null, current: string | null): string | null {
  for (const id of [lastUsed, current]) if (id && connectedIds.includes(id)) return id;
  return connectedIds.length === 1 ? connectedIds[0] : null;
}
