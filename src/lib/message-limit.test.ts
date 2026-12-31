import { describe, expect, it } from "vitest";
import { lengthNotice } from "./message-limit";

describe("lengthNotice", () => {
  it("só aparece perto do limite", () => {
    expect(lengthNotice("a".repeat(3799))).toBeNull();
    expect(lengthNotice("a".repeat(3800))).toEqual({ over: false, text: "3.800 de 4.000 caracteres" });
  });
  it("aceita exatamente o limite, sem contar espaços nas pontas", () => {
    expect(lengthNotice(`  ${"a".repeat(4000)}\n`)?.over).toBe(false);
  });
  it("acima do limite diz quanto tirar", () => {
    const r = lengthNotice("a".repeat(4210));
    expect(r?.over).toBe(true);
    expect(r?.text).toMatch(/4\.210 de 4\.000.*Tire 210/);
  });
});
