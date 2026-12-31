import { describe, expect, it, vi } from "vitest";
import { concernsMe, createInboundNotifier, inboundAlertText } from "./inbound-alert";

const CONVS: Record<string, { is_group?: boolean; status: string; assigned_user_id: string | null }> = {
  grupo: { is_group: true, status: "open", assigned_user_id: null },
  minha: { status: "open", assigned_user_id: "eu" },
  livre: { status: "pending", assigned_user_id: null },
  pedro: { status: "open", assigned_user_id: "pedro" },
};
function setup(o: { showGroups?: boolean; open?: string; lookup?: () => Promise<null> } = {}) {
  const notify = vi.fn();
  const lookup = vi.fn(o.lookup ?? (async (id: string) => CONVS[id] ?? null));
  const send = createInboundNotifier({ me: () => "eu", inView: (id) => id === o.open, showGroups: () => !!o.showGroups, lookup, notify });
  return { notify, lookup, send, ids: () => notify.mock.calls.map(([m]) => m.id) };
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

describe("concernsMe", () => {
  it("avisa das minhas e das sem responsável, não das de outro", () => {
    expect(concernsMe(CONVS.minha, "eu")).toBe(true);
    expect(concernsMe(CONVS.livre, "eu")).toBe(true);
    expect(concernsMe(CONVS.pedro, "eu")).toBe(false);
  });
  it("avisa todos quando o cliente volta numa conversa fechada, menos em grupo", () => {
    expect(concernsMe({ status: "closed", assigned_user_id: "pedro" }, "eu")).toBe(true);
    expect(concernsMe({ status: "closed", assigned_user_id: "pedro", is_group: true }, "eu")).toBe(false);
  });
  it("avisa enquanto não se sabe quem é a pessoa", () => {
    expect(concernsMe(CONVS.pedro, undefined)).toBe(true);
  });
});

describe("createInboundNotifier", () => {
  it("avisa só das minhas e das sem responsável", async () => {
    const t = setup();
    for (const id of ["minha", "livre", "pedro"]) await t.send({ id, conversation_id: id });
    expect(t.ids()).toEqual(["minha", "livre"]);
  });

  it("não avisa a conversa que está à vista", async () => {
    const t = setup({ open: "minha" });
    await t.send({ id: "1", conversation_id: "minha" });
    await t.send({ id: "2", conversation_id: "livre" });
    expect(t.ids()).toEqual(["2"]);
  });

  it("silencia grupo quando 'Mostrar grupos' está desmarcado e consulta o grupo uma vez só", async () => {
    const t = setup();
    await t.send({ id: "1", conversation_id: "grupo" });
    await t.send({ id: "2", conversation_id: "grupo" });
    expect(t.notify).not.toHaveBeenCalled();
    expect(t.lookup).toHaveBeenCalledOnce();
  });

  it("avisa grupo quando a opção está marcada", async () => {
    const t = setup({ showGroups: true });
    await t.send({ id: "1", conversation_id: "grupo" });
    expect(t.notify).toHaveBeenCalledOnce();
  });

  it("não repete o aviso da mesma mensagem", async () => {
    const t = setup();
    await Promise.all([t.send({ id: "1", conversation_id: "minha" }), t.send({ id: "1", conversation_id: "minha" })]);
    expect(t.notify).toHaveBeenCalledOnce();
  });

  it("avisa se não der para consultar a conversa", async () => {
    const t = setup({ lookup: async () => { throw new Error("sem rede"); } });
    await t.send({ id: "1", conversation_id: "pedro" });
    expect(t.notify).toHaveBeenCalledOnce();
  });
});
