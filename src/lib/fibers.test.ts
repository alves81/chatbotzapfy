import { describe, expect, it } from "vitest";
import { FIBER_COLORS, fiberColor, readableOn } from "./fibers";

describe("fibers", () => {
  it("segue a ordem do código de 12 cores e repete depois da 12ª", () => {
    expect(FIBER_COLORS).toHaveLength(12);
    expect(fiberColor(0)).toBe("#1e5bb8");
    expect(fiberColor(12)).toBe("#1e5bb8");
    expect(fiberColor(1)).toBe("#f07d1a");
  });
  it("escolhe texto legível sobre a cor", () => {
    expect(readableOn("#1e5bb8")).toBe("#ffffff");
    expect(readableOn("#e9c21b")).toBe("#1c1f22");
    expect(readableOn("#e8eae6")).toBe("#1c1f22");
    expect(readableOn("inválido")).toBe("#ffffff");
  });
});
