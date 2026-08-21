import { describe, expect, it } from "vitest";
import {
  applyRenameToConversations,
  applyRenameToPages,
  computeUndoTarget,
  sortRenameHistory,
  type RenameHistoryEntry,
} from "./conversation-rename";

type Conv = { id: string; contact_id: string; contacts: { name: string | null; phone: string } };

const conv = (id: string, contact_id: string, name: string): Conv => ({
  id,
  contact_id,
  contacts: { name, phone: "5511999" },
});

describe("applyRenameToConversations", () => {
  it("renames the target conversation", () => {
    const out = applyRenameToConversations([conv("c1", "ct1", "Antigo")], {
      conversation_id: "c1",
      name: "Novo",
    });
    expect(out[0]!.contacts.name).toBe("Novo");
  });

  it("renames every conversation of the same contact (other instances)", () => {
    const list = [conv("c1", "ct1", "Antigo"), conv("c2", "ct1", "Antigo"), conv("c3", "ct2", "Outro")];
    const out = applyRenameToConversations(list, { conversation_id: "c1", name: "Grupo X" });
    expect(out.map((c) => c.contacts.name)).toEqual(["Grupo X", "Grupo X", "Outro"]);
  });

  it("does not mutate the original list", () => {
    const list = [conv("c1", "ct1", "Antigo")];
    applyRenameToConversations(list, { conversation_id: "c1", name: "Novo" });
    expect(list[0]!.contacts.name).toBe("Antigo");
  });
});

describe("rename consistency across filters and pagination", () => {
  const open = [conv("c1", "ct1", "Antigo"), conv("c9", "ct9", "Outro")];
  const pending = [conv("c2", "ct1", "Antigo")];
  const page2 = [conv("c3", "ct1", "Antigo")];

  it("stays consistent when the renamed conversation is on another page", () => {
    const [p1, p2] = applyRenameToPages([open, page2], {
      conversation_id: "c1",
      name: "Equipe Vendas",
    });
    expect(p1!.map((c) => c.contacts.name)).toEqual(["Equipe Vendas", "Outro"]);
    expect(p2![0]!.contacts.name).toBe("Equipe Vendas");
  });

  it("stays consistent across filter tabs even when the target row is absent", () => {
    const [, pend] = applyRenameToPages([open, pending], {
      conversation_id: "c1",
      contact_id: "ct1",
      name: "Equipe Vendas",
    });
    expect(pend![0]!.contacts.name).toBe("Equipe Vendas");
  });

  it("is idempotent when applied repeatedly (refetch + optimistic update)", () => {
    const once = applyRenameToPages([open, pending, page2], { conversation_id: "c1", name: "X" });
    const twice = applyRenameToPages(once, { conversation_id: "c1", name: "X" });
    expect(twice).toEqual(once);
  });

  it("never touches conversations of other contacts", () => {
    const [p1] = applyRenameToPages([open], { conversation_id: "c1", name: "X" });
    expect(p1![1]!.contacts.name).toBe("Outro");
  });
});

const entry = (o: Partial<RenameHistoryEntry> & { created_at: string }): RenameHistoryEntry => ({
  id: o.id ?? o.created_at,
  conversation_id: "c1",
  user_id: "u1",
  action: o.action ?? "rename_conversation",
  from: o.from ?? null,
  to: o.to ?? null,
  created_at: o.created_at,
});

describe("rename history / undo", () => {
  it("sorts newest first", () => {
    const sorted = sortRenameHistory([
      entry({ created_at: "2026-01-01T00:00:00Z" }),
      entry({ created_at: "2026-02-01T00:00:00Z" }),
    ]);
    expect(sorted[0]!.created_at).toBe("2026-02-01T00:00:00Z");
  });

  it("targets the most recent rename", () => {
    const target = computeUndoTarget([
      entry({ created_at: "2026-01-01T00:00:00Z", from: "A", to: "B" }),
      entry({ created_at: "2026-02-01T00:00:00Z", from: "B", to: "C" }),
    ]);
    expect(target?.from).toBe("B");
  });

  it("refuses to undo twice in a row", () => {
    const target = computeUndoTarget([
      entry({ created_at: "2026-01-01T00:00:00Z", from: "A", to: "B" }),
      entry({ created_at: "2026-02-01T00:00:00Z", action: "undo_rename_conversation", from: "B", to: "A" }),
    ]);
    expect(target).toBeNull();
  });

  it("returns null when there is no previous name or no history", () => {
    expect(computeUndoTarget([])).toBeNull();
    expect(computeUndoTarget([entry({ created_at: "2026-01-01T00:00:00Z", from: null, to: "B" })])).toBeNull();
  });
});
