import { describe, expect, it } from "vitest";
import { historyAfter, isMessageTimestamp, MESSAGE_PAGE, prependOlder } from "./message-history";

describe("prependOlder", () => {
  it("põe as antigas antes e não repete", () => {
    const cur = [{ id: "c" }, { id: "d" }];
    expect(prependOlder(cur, [{ id: "a" }, { id: "b" }, { id: "c" }]).map((m) => m.id)).toEqual(["a", "b", "c", "d"]);
  });
  it("devolve a mesma lista quando não há novidade", () => {
    const cur = [{ id: "a" }];
    expect(prependOlder(cur, [{ id: "a" }])).toBe(cur);
  });
  it("aceita lista vazia ou ausente", () => {
    expect(prependOlder(undefined, [{ id: "a" }])).toEqual([{ id: "a" }]);
  });
});

describe("historyAfter", () => {
  it("página cheia ainda tem mais; incompleta chegou ao início", () => {
    expect(historyAfter(MESSAGE_PAGE)).toBe("more");
    expect(historyAfter(MESSAGE_PAGE - 1)).toBe("done");
    expect(historyAfter(0)).toBe("done");
  });
});

describe("isMessageTimestamp", () => {
  it("aceita os formatos do banco e do tempo real", () => {
    expect(isMessageTimestamp("2026-12-20T15:10:33.19+00:00")).toBe(true);
    expect(isMessageTimestamp("2026-12-20 15:10:33.19+00")).toBe(true);
    expect(isMessageTimestamp("2026-12-20T15:10:33Z")).toBe(true);
  });
  it("recusa texto que poderia mexer no filtro", () => {
    expect(isMessageTimestamp('2026-12-20T15:10:33"),id.gt.0')).toBe(false);
    expect(isMessageTimestamp("ontem")).toBe(false);
  });
});
