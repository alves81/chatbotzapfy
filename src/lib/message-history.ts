/** Quantas mensagens a conversa traz ao abrir e a cada "carregar anteriores". */
export const MESSAGE_PAGE = 50;
/** Teto da releitura da conversa já aberta (da mais antiga na tela até agora). */
export const REFRESH_CAP = 1000;

export type HistoryState = "more" | "done" | "loading";

const TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ][\d:.]+(Z|[+-][\d:]+)?$/;

/** Aceita só datas no formato do banco; elas entram num filtro do PostgREST. */
export function isMessageTimestamp(v: string): boolean {
  return TIMESTAMP.test(v);
}

/** Junta uma página de mensagens mais antigas no começo da conversa, sem repetir nenhuma. */
export function prependOlder<T extends { id: string }>(list: T[] | undefined, older: T[]): T[] {
  const cur = list ?? [];
  const ids = new Set(cur.map((m) => m.id));
  const add = older.filter((m) => !ids.has(m.id));
  return add.length ? [...add, ...cur] : cur;
}

/** Página cheia indica que pode haver mais mensagens antes dela. */
export function historyAfter(count: number, page = MESSAGE_PAGE): HistoryState {
  return count >= page ? "more" : "done";
}
