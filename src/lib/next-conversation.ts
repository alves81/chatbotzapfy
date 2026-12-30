type Row = {
  id: string;
  status: string;
  unread_count: number;
  last_message_at: string | null;
  assigned_user_id: string | null;
};

/**
 * Quem atender depois de fechar `closedId`: o cliente que espera resposta há mais tempo;
 * sem ninguém esperando, a conversa logo abaixo na lista. Nunca a de outro atendente.
 */
export function nextConversation<T extends Row>(rows: T[], closedId: string, userId: string | null): T | null {
  const mine = (r: T) =>
    r.id !== closedId && r.status !== "closed" && (!r.assigned_user_id || r.assigned_user_id === userId);
  const waiting = rows.filter((r) => mine(r) && r.unread_count > 0 && r.last_message_at);
  if (waiting.length) return waiting.reduce((a, b) => (Date.parse(b.last_message_at!) < Date.parse(a.last_message_at!) ? b : a));
  const i = rows.findIndex((r) => r.id === closedId);
  return rows.slice(i + 1).find(mine) ?? rows.find(mine) ?? null;
}
