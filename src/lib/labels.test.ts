import { describe, expect, it } from "vitest";
import { conversationStatusLabel, isAutomatedOrigin, messageOriginLabel, messageStatusLabel, templateCategoryLabel, triggerTypeLabel } from "./labels";

describe("labels", () => {
  it("traduz valores conhecidos", () => {
    expect(conversationStatusLabel("pending")).toBe("Pendente");
    expect(messageStatusLabel("read")).toBe("Lida");
    expect(triggerTypeLabel("first_message")).toBe("Primeira mensagem do contato");
    expect(templateCategoryLabel("UTILITY")).toBe("Utilidade");
  });
  it("devolve o valor original quando não conhece e vazio quando nulo", () => {
    expect(conversationStatusLabel("archived")).toBe("archived");
    expect(messageStatusLabel(null)).toBe("");
  });
  it("rotula quem enviou a mensagem", () => {
    expect(messageOriginLabel("agent", "Júlia")).toBe("Júlia");
    expect(messageOriginLabel("agent", null)).toBe("Atendente");
    expect(messageOriginLabel("bot")).toBe("Bot");
    expect(messageOriginLabel(null)).toBe("");
    expect(isAutomatedOrigin("campaign")).toBe(true);
    expect(isAutomatedOrigin("agent")).toBe(false);
  });
});
