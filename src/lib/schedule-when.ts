// Data e hora de agendamento, sempre no horário de São Paulo (UTC-3), qualquer que seja o fuso do computador.
const SP_OFFSET_MS = -180 * 60_000;
const MINUTE = 60_000;

/** Valor para o campo datetime-local: "AAAA-MM-DDTHH:MM" em São Paulo. */
export const spInputValue = (at: Date) => new Date(at.getTime() + SP_OFFSET_MS).toISOString().slice(0, 16);

const toInstant = (when: string) =>
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(when) ? new Date(`${when.slice(0, 16)}:00Z`).getTime() - SP_OFFSET_MS : NaN;

/** O minuto atual ainda vale; `slack` cobre o tempo entre o clique e o servidor. */
export function isPastWhen(when: string, now = new Date(), slack = 0): boolean {
  const at = toInstant(when);
  return Number.isFinite(at) && at <= now.getTime() - MINUTE - slack;
}

/** "quinta-feira, 31/12, às 14:30" (com o ano, quando não é o atual). */
export function describeWhen(when: string, now = new Date()): string {
  const d = new Date(`${when.slice(0, 16)}:00Z`);
  const sameYear = when.slice(0, 4) === spInputValue(now).slice(0, 4);
  const day = d.toLocaleDateString("pt-BR", {
    timeZone: "UTC", weekday: "long", day: "2-digit", month: "2-digit", ...(sameYear ? {} : { year: "numeric" }),
  });
  return `${day}, às ${when.slice(11, 16)}`;
}

export const PAST_WHEN_MSG = "Essa data e hora já passaram. Escolha um horário futuro.";
