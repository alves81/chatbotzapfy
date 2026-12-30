import { describe, expect, it } from "vitest";
import { resumeConversation } from "./inbox-resume";

describe("resumeConversation", () => {
  const r = { id: "a", filter: "open" as const };
  it("link vence; no computador volta para a conversa; no celular, para a lista", () => {
    expect(resumeConversation(r, "b", false)).toBe("b");
    expect(resumeConversation(r, undefined, false)).toBe("a");
    expect(resumeConversation(r, undefined, true)).toBeNull();
    expect(resumeConversation(null, undefined, false)).toBeNull();
  });
  it("atualização sozinha volta para a conversa também no celular", () => {
    expect(resumeConversation({ ...r, reloading: true }, undefined, true)).toBe("a");
  });
});
