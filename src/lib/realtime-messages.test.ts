import { describe, expect, it } from "vitest";
import { applyMessageChange } from "./realtime-messages";

type M = { id: string; timestamp: string; status?: string; sender?: { name: string } | null };
const m = (id: string, s: number, extra: Partial<M> = {}): M => ({ id, timestamp: `2026-12-20T12:00:${String(s).padStart(2, "0")}Z`, ...extra });

describe("applyMessageChange", () => {
  it("acrescenta a nova no fim", () => {
    expect(applyMessageChange([m("a", 1)], m("b", 2), "INSERT")?.map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("encaixa pela hora quando chega fora de ordem", () => {
    expect(applyMessageChange([m("a", 1), m("c", 3)], m("b", 2), "INSERT")?.map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("não duplica e mantém o nome de quem enviou", () => {
    const r = applyMessageChange([m("a", 1, { status: "sent", sender: { name: "Ana" } })], m("a", 1, { status: "read" }), "UPDATE");
    expect(r).toEqual([m("a", 1, { status: "read", sender: { name: "Ana" } })]);
    expect(applyMessageChange([m("a", 1)], m("a", 1), "INSERT")).toHaveLength(1);
  });

  it("ignora atualização de mensagem que não está na tela", () => {
    const list = [m("a", 1)];
    expect(applyMessageChange(list, m("x", 2), "UPDATE")).toBe(list);
  });

  it("sem conversa carregada, não faz nada", () => {
    expect(applyMessageChange(undefined, m("a", 1), "INSERT")).toBeUndefined();
  });
});
