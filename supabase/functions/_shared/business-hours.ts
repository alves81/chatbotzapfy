/**
 * Horário de atendimento do gatilho "Fora do horário" do chatbot.
 * Formato guardado em chatbot_flows.trigger_value: "HH:MM-HH:MM|d,d,d" (dias 0=domingo … 6=sábado).
 * Ex.: "08:00-18:00|1,2,3,4,5". Sem dias = todos os dias. Fuso de Brasília (UTC-3).
 */
export type BusinessHours = { start: number; end: number; days: number[] };

export const DEFAULT_BUSINESS_HOURS = "08:00-18:00|1,2,3,4,5";

function toMin(v: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  return h <= 23 && mi <= 59 ? h * 60 + mi : null;
}

export function parseBusinessHours(spec: string | null | undefined): BusinessHours | null {
  if (!spec) return null;
  const [range, daysPart] = spec.split("|");
  const [a, b] = (range ?? "").split("-");
  const start = toMin(a ?? "");
  const end = toMin(b ?? "");
  if (start == null || end == null || end <= start) return null;
  const days = (daysPart ?? "")
    .split(",")
    .filter((d) => d.trim() !== "")
    .map((d) => Number(d.trim()))
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  return { start, end, days: days.length ? [...new Set(days)].sort() : [0, 1, 2, 3, 4, 5, 6] };
}

export function formatBusinessHours(h: BusinessHours): string {
  const f = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  return `${f(h.start)}-${f(h.end)}|${h.days.join(",")}`;
}

/** true quando `now` está fora do horário de atendimento. Especificação inválida = nunca dispara. */
export function isOutOfHours(now: Date, spec: string | null | undefined, tzOffsetMinutes = -180): boolean {
  const h = parseBusinessHours(spec);
  if (!h) return false;
  const local = new Date(now.getTime() + tzOffsetMinutes * 60_000);
  const day = local.getUTCDay();
  const minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  if (!h.days.includes(day)) return true;
  return minute < h.start || minute >= h.end;
}
