import { describe, expect, it } from "vitest";
import { formatListTime, formatWait, waitTone } from "./conversation-time";

const now = new Date(2026, 11, 8, 15, 0);

describe("conversation-time", () => {
  it("mostra hora hoje, 'ontem' e data nos outros dias", () => {
    expect(formatListTime(new Date(2026, 11, 8, 9, 5).toISOString(), now)).toBe("09:05");
    expect(formatListTime(new Date(2026, 11, 7, 23, 0).toISOString(), now)).toBe("ontem");
    expect(formatListTime(new Date(2026, 11, 5, 10, 0).toISOString(), now)).toBe("05/12");
    expect(formatListTime(new Date(2025, 0, 2, 10, 0).toISOString(), now)).toBe("02/01/25");
    expect(formatListTime(null, now)).toBe("");
  });
  it("formata a espera e classifica pelo prazo", () => {
    expect(formatWait(30_000)).toBe("agora");
    expect(formatWait(14 * 60000)).toBe("há 14 min");
    expect(formatWait(125 * 60000)).toBe("há 2 h");
    expect(formatWait(50 * 3600000)).toBe("há 2 d");
    expect(waitTone(4 * 60000)).toBe("ok");
    expect(waitTone(10 * 60000)).toBe("warn");
    expect(waitTone(40 * 60000)).toBe("late");
  });
});
