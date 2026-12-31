import { describe, expect, it } from "vitest";
import { describeWhen, isPastWhen, scheduleLabel, spInputValue } from "./schedule-when";

const now = new Date("2026-12-31T17:30:40Z"); // 14:30:40 em São Paulo

describe("agendamento no horário de São Paulo", () => {
  it("preenche o campo com a hora de São Paulo, também na virada do dia", () => {
    expect(spInputValue(now)).toBe("2026-12-31T14:30");
    expect(spInputValue(new Date("2027-01-01T01:00:00Z"))).toBe("2026-12-31T22:00");
  });
  it("recusa o que já passou e aceita o minuto atual", () => {
    expect(isPastWhen("2026-12-31T14:29", now)).toBe(true);
    expect(isPastWhen("2026-12-30T23:00", now)).toBe(true);
    expect(isPastWhen("2026-12-31T14:30", now)).toBe(false);
    expect(isPastWhen("2026-12-31T14:31", now)).toBe(false);
  });
  it("a folga do servidor cobre a demora do envio", () => {
    expect(isPastWhen("2026-12-31T14:29", now, 60_000)).toBe(false);
    expect(isPastWhen("2026-12-31T14:28", now, 60_000)).toBe(true);
  });
  it("não acusa campo vazio como passado", () => {
    expect(isPastWhen("", now)).toBe(false);
  });
  it("descreve os que se repetem", () => {
    const base = { scheduled_time: "09:00:00" };
    expect(scheduleLabel({ ...base, schedule_type: "once", scheduled_date: "2026-12-31" }, now)).toBe("quinta-feira, 31/12, às 09:00");
    expect(scheduleLabel({ ...base, schedule_type: "daily" })).toBe("todo dia, às 09:00");
    expect(scheduleLabel({ ...base, schedule_type: "weekly", weekly_days: [1, 3] })).toBe("toda semana (seg, qua), às 09:00");
    expect(scheduleLabel({ ...base, schedule_type: "monthly", monthly_day: 5 })).toBe("todo dia 5 do mês, às 09:00");
  });
  it("descreve o dia, com o ano só quando muda", () => {
    expect(describeWhen("2026-12-31T15:00", now)).toBe("quinta-feira, 31/12, às 15:00");
    expect(describeWhen("2027-01-02T09:05", now)).toBe("sábado, 02/01/2027, às 09:05");
  });
});
