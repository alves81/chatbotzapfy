import { describe, expect, it } from "vitest";
import { canReload, IDLE_MS, isNewVersion } from "./auto-update";

describe("isNewVersion", () => {
  it("só acusa versão diferente e ainda não tentada", () => {
    expect(isNewVersion("b", "a", null)).toBe(true);
    expect(isNewVersion("a", "a", null)).toBe(false);
    expect(isNewVersion("b", "a", "b")).toBe(false);
    expect(isNewVersion("c", "a", "b")).toBe(true);
    expect(isNewVersion(undefined, "a", null)).toBe(false);
    expect(isNewVersion("b", "dev", null)).toBe(false);
  });
});

describe("canReload", () => {
  const free = { idleMs: IDLE_MS, busy: false, typed: false, dialog: false, playing: false };
  it("recarrega só com a tela parada e livre", () => {
    expect(canReload(free)).toBe(true);
    expect(canReload({ ...free, idleMs: IDLE_MS - 1 })).toBe(false);
    for (const k of ["busy", "typed", "dialog", "playing"] as const) expect(canReload({ ...free, [k]: true })).toBe(false);
  });
});
