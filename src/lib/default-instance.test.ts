import { describe, expect, it } from "vitest";
import { defaultInstance } from "./default-instance";

describe("defaultInstance", () => {
  it("prefere o último usado, depois o da conversa aberta", () => {
    expect(defaultInstance(["a", "b"], "b", "a")).toBe("b");
    expect(defaultInstance(["a", "b"], null, "a")).toBe("a");
  });
  it("ignora número desconectado", () => {
    expect(defaultInstance(["a", "b"], "c", "a")).toBe("a");
    expect(defaultInstance(["a", "b"], "c", null)).toBeNull();
  });
  it("com um só número, escolhe ele; sem nenhum, nada", () => {
    expect(defaultInstance(["a"], null, null)).toBe("a");
    expect(defaultInstance([], "a", "a")).toBeNull();
  });
});
