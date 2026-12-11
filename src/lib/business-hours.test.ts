import { describe, expect, it } from "vitest";
import { formatBusinessHours, isOutOfHours, parseBusinessHours } from "../../supabase/functions/_shared/business-hours";

// 10/12/2026 é quinta-feira. Horários em UTC = Brasília + 3h.
const at = (iso: string) => new Date(iso);
const spec = "08:00-18:00|1,2,3,4,5";

describe("horário de atendimento", () => {
  it("lê e regrava a especificação", () => {
    expect(parseBusinessHours(spec)).toEqual({ start: 480, end: 1080, days: [1, 2, 3, 4, 5] });
    expect(formatBusinessHours(parseBusinessHours(spec)!)).toBe(spec);
    expect(parseBusinessHours("08:00-18:00")?.days).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(parseBusinessHours("18:00-08:00")).toBeNull();
    expect(parseBusinessHours("lixo")).toBeNull();
  });

  it("detecta fora do horário", () => {
    expect(isOutOfHours(at("2026-12-10T13:00:00Z"), spec)).toBe(false); // qui 10:00
    expect(isOutOfHours(at("2026-12-10T10:59:00Z"), spec)).toBe(true); // qui 07:59
    expect(isOutOfHours(at("2026-12-10T21:00:00Z"), spec)).toBe(true); // qui 18:00
    expect(isOutOfHours(at("2026-12-12T13:00:00Z"), spec)).toBe(true); // sáb 10:00
    expect(isOutOfHours(at("2026-12-11T02:00:00Z"), spec)).toBe(true); // qui 23:00
  });

  it("especificação inválida nunca dispara", () => {
    expect(isOutOfHours(new Date(), null)).toBe(false);
    expect(isOutOfHours(new Date(), "abc")).toBe(false);
  });
});
