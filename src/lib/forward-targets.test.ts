import { describe, expect, it } from "vitest";
import { contactQuery, recentTargets, searchTargets } from "./forward-targets";

const conv = (id: string, name: string, instance = "n1") => ({
  contact_id: id, instance_id: instance, contacts: { name, phone: `+55389999900${id}` },
});

describe("recentTargets", () => {
  it("mantém a ordem, sem repetir, só do número escolhido e sem o contato atual", () => {
    const convs = [conv("01", "Ana"), conv("02", "Rui", "n2"), conv("01", "Ana"), conv("03", "José"), conv("04", "Eu")];
    expect(recentTargets(convs, "n1", "04").map((t) => t.id)).toEqual(["01", "03"]);
  });
  it("ignora conversa sem telefone", () => {
    expect(recentTargets([{ contact_id: "9", instance_id: "n1", contacts: null }], "n1", null)).toEqual([]);
  });
});

describe("searchTargets", () => {
  it("põe antes quem já tem conversa e não repete", () => {
    const recent = recentTargets([conv("01", "Ana"), conv("03", "José")], "n1", null);
    const contacts = [recent[1], { id: "05", name: "Jose Lima", phone: "+5538999990005" }];
    expect(searchTargets(recent, contacts, "jose").map((t) => t.id)).toEqual(["03", "05"]);
  });
});

describe("contactQuery", () => {
  it("tira a formatação só de telefone", () => {
    expect(contactQuery("(38) 99999-0001")).toBe("38999990001");
    expect(contactQuery(" rua 100 ")).toBe("rua 100");
  });
});
