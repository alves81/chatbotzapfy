import { describe, expect, it } from "vitest";
import { formatDayLabel, formatListTime, formatWait, groupByDay, isSameDay, waitTone } from "./conversation-time";

const now = new Date(2026, 11, 8, 15, 0);

describe("conversation-time", () => {
  it("mostra hora hoje, 'ontem' e data nos outros dias", () => {
    expect(formatListTime(new Date(2026, 11, 8, 9, 5).toISOString(), now)).toBe("09:05");
    expect(formatListTime(new Date(2026, 11, 7, 23, 0).toISOString(), now)).toBe("ontem");
    expect(formatListTime(new Date(2026, 11, 5, 10, 0).toISOString(), now)).toBe("05/12");
    expect(formatListTime(new Date(2025, 0, 2, 10, 0).toISOString(), now)).toBe("02/01/25");
    expect(formatListTime(null, now)).toBe("");
  });
  it("dá nome ao dia da conversa", () => {
    expect(formatDayLabel(new Date(2026, 11, 8, 0, 1).toISOString(), now)).toBe("Hoje");
    expect(formatDayLabel(new Date(2026, 11, 7, 23, 59).toISOString(), now)).toBe("Ontem");
    expect(formatDayLabel(new Date(2026, 10, 30, 10, 0).toISOString(), now)).toBe("segunda-feira, 30 de novembro");
    expect(formatDayLabel(new Date(2025, 0, 2, 10, 0).toISOString(), now)).toBe("2 de janeiro de 2025");
    expect(formatDayLabel(null, now)).toBe("");
  });
  it("separa os dias no horário local", () => {
    expect(isSameDay(new Date(2026, 11, 7, 23, 59).toISOString(), new Date(2026, 11, 8, 0, 1).toISOString())).toBe(false);
    expect(isSameDay(new Date(2026, 11, 8, 0, 1).toISOString(), new Date(2026, 11, 8, 23, 0).toISOString())).toBe(true);
    expect(isSameDay(null, now.toISOString())).toBe(true);
  });
  it("agrupa por dia, e a chave de um dia não muda quando entram mensagens antigas", () => {
    const m = (id: string, dia: number, h: number) => ({ id, timestamp: new Date(2026, 11, dia, h).toISOString() });
    const g = groupByDay([m("1", 7, 10), m("2", 7, 23), m("3", 8, 1)], now);
    expect(g.map((x) => [x.label, x.items.map((i) => i.id)])).toEqual([["Ontem", ["1", "2"]], ["Hoje", ["3"]]]);
    const mais = groupByDay([m("0", 6, 10), m("0b", 7, 9), m("1", 7, 10), m("3", 8, 1)], now);
    expect(mais.slice(1).map((x) => x.key)).toEqual(g.map((x) => x.key));
    expect(groupByDay([m("1", 8, 10), { id: "x", timestamp: null }], now)).toHaveLength(1);
  });
  it("formata a espera e classifica pelo prazo", () => {
    expect(formatWait(30_000)).toBe("agora");
    expect(formatWait(14 * 60000)).toBe("há 14 min");
    expect(formatWait(125 * 60000)).toBe("há 2 h");
    expect(formatWait(50 * 3600000)).toBe("há 2 d");
    expect(waitTone(4 * 60000)).toBe("ok");
    expect(waitTone(10 * 60000)).toBe("warn");
    expect(waitTone(40 * 60000)).toBe("late");
    expect(waitTone(60 * 60000)).toBe("late");
    expect(waitTone(61 * 60000)).toBe("overdue");
    expect(waitTone(50 * 3600000)).toBe("overdue");
  });
});
