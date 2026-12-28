import { describe, expect, it } from "vitest";
import { isOutdatedConnectionEvent } from "../../supabase/functions/_shared/connection-order";

describe("isOutdatedConnectionEvent", () => {
  it("ignora o 'connecting' reenviado depois do 'open' (caso real de 28/12)", () => {
    expect(isOutdatedConnectionEvent("2026-12-28T10:06:46.728Z", "2026-12-28T10:08:30.782Z")).toBe(true);
  });
  it("aplica o aviso novo e o que tem a mesma hora", () => {
    expect(isOutdatedConnectionEvent("2026-12-28T10:08:30.782Z", "2026-12-28T10:08:27.228Z")).toBe(false);
    expect(isOutdatedConnectionEvent("2026-12-28T10:08:30.782Z", "2026-12-28T10:08:30.782Z")).toBe(false);
  });
  it("sem hora para comparar, aplica como antes", () => {
    expect(isOutdatedConnectionEvent(undefined, "2026-12-28T10:08:30.782Z")).toBe(false);
    expect(isOutdatedConnectionEvent("2026-12-28T10:08:30.782Z", null)).toBe(false);
  });
});
