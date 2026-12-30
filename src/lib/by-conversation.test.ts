import { describe, expect, it } from "vitest";
import { withEntry } from "./by-conversation";

describe("withEntry", () => {
  it("guarda o texto de cada conversa separado", () => {
    const m = withEntry(withEntry({}, "a", "Seu boleto"), "b", "Oi");
    expect(m).toEqual({ a: "Seu boleto", b: "Oi" });
    expect(m["c"]).toBeUndefined();
  });
  it("vazio apaga só a conversa indicada", () => {
    expect(withEntry({ a: "x", b: "y" }, "a", "")).toEqual({ b: "y" });
    expect(withEntry<{ id: string }>({ a: { id: "1" } }, "a", null)).toEqual({});
  });
  it("não cria objeto novo quando nada muda", () => {
    const m = { a: "x" };
    expect(withEntry(m, "a", "x")).toBe(m);
    expect(withEntry(m, "b", "")).toBe(m);
  });
});
