import { describe, expect, it } from "vitest";
import { countByStatus, countNewAfter, matchesSearch } from "./conv-search";

const joao = { name: "João Conceição", phone: "+5538999990001", lastMessage: "Segue o endereço" };

describe("matchesSearch", () => {
  it("ignora acento e maiúscula", () => {
    expect(matchesSearch(joao, "joao conc")).toBe(true);
    expect(matchesSearch(joao, "ENDERECO")).toBe(true);
    expect(matchesSearch(joao, "maria")).toBe(false);
  });
  it("aceita telefone como aparece na tela", () => {
    expect(matchesSearch(joao, "(38) 99999-0001")).toBe(true);
    expect(matchesSearch(joao, "+55 38")).toBe(true);
    expect(matchesSearch(joao, "99999 0002")).toBe(false);
  });
  it("não confunde número dentro de texto com telefone", () => {
    expect(matchesSearch(joao, "rua 999")).toBe(false);
  });
  it("aceita campos vazios", () => {
    expect(matchesSearch({ name: null, phone: null }, "a")).toBe(false);
    expect(matchesSearch({ name: null }, "  ")).toBe(true);
  });
});

describe("countNewAfter", () => {
  const m = (id: string, fromMe = false) => ({ id, fromMe });
  it("conta só as do cliente depois da última vista", () => {
    expect(countNewAfter([m("1"), m("2"), m("3", true), m("4")], "2")).toBe(1);
    expect(countNewAfter([m("1"), m("2")], "2")).toBe(0);
    expect(countNewAfter([m("1")], "sumiu")).toBe(0);
    expect(countNewAfter([m("1")], null)).toBe(0);
  });
});

describe("countByStatus", () => {
  it("conta por aba e no total", () => {
    const rows = ["open", "closed", "open", "pending"].map((status) => ({ status }));
    expect(countByStatus(rows)).toEqual({ open: 2, pending: 1, closed: 1, all: 4 });
    expect(countByStatus([])).toEqual({ open: 0, pending: 0, closed: 0, all: 0 });
  });
});
