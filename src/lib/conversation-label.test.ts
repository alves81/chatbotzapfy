import { describe, expect, it } from "vitest";
import { conversationLabel, listMove } from "./conversation-label";

describe("conversationLabel", () => {
  it("diz o nome e o que pede ação", () => {
    expect(conversationLabel({ name: "Ana", isNew: true, unread: 2, waiting: "há 40 min", lastAt: "14:35", lastMessage: "sem\n internet", owner: "Pedro", queue: "Suporte" }))
      .toBe("Ana, contato novo, 2 mensagens não lidas, esperando resposta há 40 min, última mensagem: sem internet, responsável: Pedro, fila Suporte");
  });
  it("fala a hora quando ninguém espera e usa o singular", () => {
    expect(conversationLabel({ name: "Ana", status: "Fechada", unread: 1, lastAt: "14:35", lastMessage: "ok" }))
      .toBe("Ana, fechada, 1 mensagem não lida, última mensagem: ok, 14:35");
  });
  it("corta mensagem longa e aceita só o nome", () => {
    expect(conversationLabel({ name: "Ana", lastMessage: "a".repeat(200) })).toBe(`Ana, última mensagem: ${"a".repeat(120)}…`);
    expect(conversationLabel({ name: "Ana" })).toBe("Ana");
  });
});

describe("listMove", () => {
  it("anda sem sair da lista", () => {
    expect(listMove("ArrowDown", 0, 3)).toBe(1);
    expect(listMove("ArrowDown", 2, 3)).toBe(2);
    expect(listMove("ArrowUp", 0, 3)).toBe(0);
    expect(listMove("Home", 2, 3)).toBe(0);
    expect(listMove("End", 0, 3)).toBe(2);
  });
  it("ignora outras teclas e lista vazia", () => {
    expect(listMove("a", 0, 3)).toBeNull();
    expect(listMove("ArrowDown", 0, 0)).toBeNull();
  });
});
