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

/** "agora", "há 14 min", "há 2 h", "há 3 d". */
export function formatWait(ms: number): string {
  const min = Math.floor(ms / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  return `há ${Math.floor(h / 24)} d`;
}

export type WaitTone = "ok" | "warn" | "late";
/** Escala do prazo de resposta: até 5 min ok, até 15 min atenção, depois atrasado. */
export function waitTone(ms: number): WaitTone {
  if (ms <= 5 * 60000) return "ok";
  if (ms <= 15 * 60000) return "warn";
  return "late";
}
