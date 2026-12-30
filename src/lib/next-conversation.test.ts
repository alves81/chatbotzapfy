import { describe, expect, it } from "vitest";
import { nextConversation } from "./next-conversation";

const row = (id: string, over = {}) => ({
  id, status: "open", unread_count: 0, last_message_at: "2026-12-30T10:00:00Z", assigned_user_id: null as string | null, ...over,
});

describe("nextConversation", () => {
  it("prefere quem espera há mais tempo", () => {
    const rows = [
      row("a"),
      row("b", { unread_count: 1, last_message_at: "2026-12-30T09:00:00Z" }),
      row("c", { unread_count: 2, last_message_at: "2026-12-30T08:00:00Z" }),
    ];
    expect(nextConversation(rows, "a", "eu")?.id).toBe("c");
  });
  it("sem ninguém esperando, segue a lista e volta ao começo", () => {
    const rows = [row("a"), row("b"), row("c")];
    expect(nextConversation(rows, "b", "eu")?.id).toBe("c");
    expect(nextConversation(rows, "c", "eu")?.id).toBe("a");
  });
  it("pula fechadas e as de outro atendente", () => {
    const rows = [
      row("a"),
      row("b", { assigned_user_id: "outro", unread_count: 5 }),
      row("c", { status: "closed" }),
      row("d", { assigned_user_id: "eu" }),
    ];
    expect(nextConversation(rows, "a", "eu")?.id).toBe("d");
    expect(nextConversation(rows.slice(0, 3), "a", "eu")).toBeNull();
  });
});
