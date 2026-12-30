/** Conversas sem fila entram na barra e no filtro com este identificador. */
export const NO_QUEUE = "none";

export type QueueSegment = { id: string; name: string; color: string | null; count: number };
type Row = { queue_id: string | null; queues?: { name: string; color?: string | null } | null };

const queueKey = (c: Row) => c.queue_id ?? NO_QUEUE;

export function filterByQueue<T extends Row>(rows: T[], queueId: string | null): T[] {
  return queueId ? rows.filter((c) => queueKey(c) === queueId) : rows;
}

/**
 * Quantas conversas há em cada fila, da maior para a menor e "Sem fila" por último. A fila
 * escolhida aparece mesmo com zero, para o filtro nunca ficar ativo sem estar à vista.
 */
export function queueSegments(rows: Row[], selected: { id: string; name: string; color: string | null } | null): QueueSegment[] {
  const by = new Map<string, QueueSegment>();
  if (selected) by.set(selected.id, { ...selected, count: 0 });
  for (const c of rows) {
    const id = queueKey(c);
    const seg = by.get(id) ?? { id, name: c.queues?.name ?? "Sem fila", color: c.queues?.color ?? null, count: 0 };
    seg.count++;
    by.set(id, seg);
  }
  return [...by.values()].sort((a, b) => Number(a.id === NO_QUEUE) - Number(b.id === NO_QUEUE) || b.count - a.count || a.name.localeCompare(b.name, "pt-BR"));
}
