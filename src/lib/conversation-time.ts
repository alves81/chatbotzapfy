// Horários da lista de conversas e tempo de espera do cliente.

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** "14:05" hoje, "ontem", "05/12" no mesmo ano, "05/12/25" em outro ano. */
export function formatListTime(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  if (sameDay(d, now)) return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return "ontem";
  return d.toLocaleDateString("pt-BR", d.getFullYear() === now.getFullYear()
    ? { day: "2-digit", month: "2-digit" }
    : { day: "2-digit", month: "2-digit", year: "2-digit" });
}

/** Mesmo dia no horário de quem está vendo. Sem data conta como o dia da anterior. */
export function isSameDay(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = new Date(a ?? NaN);
  const y = new Date(b ?? NaN);
  return Number.isNaN(x.getTime()) || Number.isNaN(y.getTime()) || sameDay(x, y);
}

/** Separador de dia na conversa: "Hoje", "Ontem", "segunda-feira, 28 de dezembro", "28 de dezembro de 2025". */
export function formatDayLabel(iso: string | null | undefined, now: Date = new Date()): string {
  const d = new Date(iso ?? NaN);
  if (Number.isNaN(d.getTime())) return "";
  if (sameDay(d, now)) return "Hoje";
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return "Ontem";
  return d.toLocaleDateString("pt-BR", d.getFullYear() === now.getFullYear()
    ? { weekday: "long", day: "numeric", month: "long" }
    : { day: "numeric", month: "long", year: "numeric" });
}

/** Junta as mensagens por dia, na ordem em que vieram. A chave não muda quando entram mensagens mais antigas. */
export function groupByDay<T extends { id: string; timestamp?: string | null }>(items: T[], now: Date = new Date()) {
  const groups: { key: string; label: string; items: T[] }[] = [];
  let last: string | null | undefined;
  for (const m of items) {
    if (!groups.length || !isSameDay(last, m.timestamp)) {
      const d = new Date(m.timestamp ?? NaN);
      const key = Number.isNaN(d.getTime()) ? "sem-data" : d.toDateString();
      groups.push({ key: groups.some((g) => g.key === key) ? `${key}-${m.id}` : key, label: formatDayLabel(m.timestamp, now), items: [] });
    }
    groups[groups.length - 1].items.push(m);
    last = m.timestamp ?? last;
  }
  return groups;
}

/** "agora", "há 14 min", "há 2 h", "há 3 d". */
export function formatWait(ms: number): string {
  const min = Math.floor(ms / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  return `há ${Math.floor(h / 24)} d`;
}

export type WaitTone = "ok" | "warn" | "late" | "overdue";
/** Escala do prazo de resposta: até 5 min ok, até 15 min atenção, até 1 h atrasado, depois muito atrasado. */
export function waitTone(ms: number): WaitTone {
  if (ms <= 5 * 60000) return "ok";
  if (ms <= 15 * 60000) return "warn";
  return ms <= 60 * 60000 ? "late" : "overdue";
}
