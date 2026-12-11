/**
 * Calcula o horário de envio de cada destinatário de uma campanha, respeitando
 * intervalo aleatório, limite diário, janela de horário e pausas a cada N envios.
 * Horários de janela e "dia" são no fuso de Brasília (UTC-3, sem horário de verão).
 */
export type CampaignPlanOptions = {
  delayMin: number; // minutos
  delayMax: number; // minutos
  dailyLimit: number;
  windowStart?: string | null; // "HH:MM" local
  windowEnd?: string | null; // "HH:MM" local
  pauseEvery?: number | null;
  pauseDuration?: number | null; // minutos
  tzOffsetMinutes?: number; // padrão -180 (Brasília)
  random?: () => number;
};

const MIN = 60_000;
const DAY_MIN = 24 * 60;
const DEFAULT_DAY_START = 8 * 60; // sem janela, o dia seguinte começa às 08:00

function hhmm(v: string | null | undefined): number | null {
  if (!v) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(v);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

export function planCampaignSchedule(start: Date, count: number, o: CampaignPlanOptions): Date[] {
  const tz = o.tzOffsetMinutes ?? -180;
  const rnd = o.random ?? Math.random;
  const lo = Math.max(0, Math.min(o.delayMin, o.delayMax));
  const hi = Math.max(lo, o.delayMax);
  const ws = hhmm(o.windowStart);
  let we = hhmm(o.windowEnd);
  if (ws != null && we != null && we <= ws) we = null; // janela inválida: ignora o fim
  const dayStart = ws ?? DEFAULT_DAY_START;
  const limit = Math.max(1, Math.floor(o.dailyLimit));

  // Tempo em minutos "locais" desde a época, para trabalhar com dia e hora de Brasília.
  let t = start.getTime() / MIN + tz;
  const dayOf = (x: number) => Math.floor(x / DAY_MIN);
  const minuteOf = (x: number) => x - dayOf(x) * DAY_MIN;
  const nextDayAt = (x: number, m: number) => (dayOf(x) + 1) * DAY_MIN + m;

  const out: Date[] = [];
  let day = Number.NaN;
  let sentToday = 0;
  for (let i = 0; i < count; i++) {
    if (i > 0) {
      t += lo + rnd() * (hi - lo);
      if (o.pauseEvery && o.pauseEvery > 0 && o.pauseDuration && i % o.pauseEvery === 0) t += o.pauseDuration;
    }
    for (let guard = 0; guard < 400; guard++) {
      const m = minuteOf(t);
      if (ws != null && m < ws) t = dayOf(t) * DAY_MIN + ws;
      else if (we != null && m > we) t = nextDayAt(t, dayStart);
      else if (dayOf(t) === day && sentToday >= limit) t = nextDayAt(t, dayStart);
      else break;
    }
    if (dayOf(t) !== day) {
      day = dayOf(t);
      sentToday = 0;
    }
    sentToday++;
    out.push(new Date(Math.round((t - tz) * MIN)));
  }
  return out;
}
