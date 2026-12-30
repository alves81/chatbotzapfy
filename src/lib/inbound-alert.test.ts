import { describe, expect, it, vi } from "vitest";
import { createInboundNotifier, inboundAlertText } from "./inbound-alert";

function setup(showGroups: boolean, isGroup = async (id: string) => id === "grupo") {
  const notify = vi.fn();
  const lookup = vi.fn(isGroup);
  return { notify, lookup, send: createInboundNotifier({ showGroups: () => showGroups, isGroup: lookup, notify }) };
}

describe("inboundAlertText", () => {
  it("mostra contato, fila e quem falou no grupo", () => {
    expect(inboundAlertText({ name: "Maria", text: "oi", count: 1 })).toEqual({ title: "Maria", description: "oi" });
    expect(inboundAlertText({ name: "Maria", text: "caiu", count: 3, queue: "Suporte" })).toEqual({ title: "Maria · 3 mensagens", description: "Suporte · caiu" });
    expect(inboundAlertText({ name: "Obras", text: "cheguei", count: 1, author: "João" }).description).toBe("João: cheguei");
  });
  it("corta texto longo", () => {
    expect(inboundAlertText({ name: "M", text: "a".repeat(100), count: 1 }).description).toBe(`${"a".repeat(80)}…`);
  });
});

describe("createInboundNotifier", () => {
  it("silencia grupo quando 'Mostrar grupos' está desmarcado e consulta a conversa uma vez só", async () => {
    const t = setup(false);
    await t.send({ id: "1", conversation_id: "grupo" });
    await t.send({ id: "2", conversation_id: "grupo" });
    await t.send({ id: "3", conversation_id: "cliente" });
    expect(t.notify.mock.calls.map(([m]) => m.id)).toEqual(["3"]);
    expect(t.lookup).toHaveBeenCalledTimes(2);
  });

  it("avisa grupo quando a opção está marcada", async () => {
    const t = setup(true);
    await t.send({ id: "1", conversation_id: "grupo" });
    expect(t.notify).toHaveBeenCalledOnce();
  });

  it("não repete o aviso da mesma mensagem", async () => {
    const t = setup(false);
    await Promise.all([t.send({ id: "1", conversation_id: "cliente" }), t.send({ id: "1", conversation_id: "cliente" })]);
    expect(t.notify).toHaveBeenCalledOnce();
  });

  it("avisa se não der para saber se é grupo", async () => {
    const t = setup(false, async () => { throw new Error("sem rede"); });
    await t.send({ id: "1", conversation_id: "x" });
    expect(t.notify).toHaveBeenCalledOnce();
  });
});
