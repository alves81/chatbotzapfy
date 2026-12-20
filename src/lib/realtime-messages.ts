type Row = { id: string; timestamp?: string | null };

/**
 * Aplica na conversa aberta uma mudança vinda do tempo real, sem esperar nova consulta.
 * INSERT acrescenta na posição certa pela hora (ou completa a mensagem se já existir);
 * UPDATE (status, edição) só altera a que já está na tela, mantendo campos que o evento
 * não traz, como o nome de quem enviou.
 */
export function applyMessageChange<T extends Row>(list: T[] | undefined, row: T, type: "INSERT" | "UPDATE"): T[] | undefined {
  if (!list || !row?.id) return list;
  const i = list.findIndex((m) => m.id === row.id);
  if (i !== -1) {
    const next = list.slice();
    next[i] = { ...list[i], ...row };
    return next;
  }
  if (type !== "INSERT") return list;
  const at = Date.parse(row.timestamp ?? "");
  let pos = list.length;
  while (pos > 0 && Date.parse(list[pos - 1].timestamp ?? "") > at) pos--;
  return [...list.slice(0, pos), row, ...list.slice(pos)];
}
