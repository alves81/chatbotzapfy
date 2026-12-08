import { describe, expect, it } from "vitest";
import { fillQuickReply, filterQuickReplies, quickReplyQuery } from "./quick-replies";

const list = [
  { id: "1", name: "Boas-vindas", body: "Olá {{nome}}! Como podemos ajudar?" },
  { id: "2", name: "Sem sinal", body: "Vamos verificar sua conexão." },
  { id: "3", name: "Boleto", body: "Segue a segunda via do boleto." },
];

describe("quick-replies", () => {
  it("reconhece o comando só no início e sem espaço", () => {
    expect(quickReplyQuery("/bol")).toBe("bol");
    expect(quickReplyQuery("/")).toBe("");
    expect(quickReplyQuery("/bol eto")).toBeNull();
    expect(quickReplyQuery("oi /bol")).toBeNull();
  });
  it("filtra por início do nome, depois por conteúdo, ignorando acentos", () => {
    expect(filterQuickReplies(list, "bo").map((r) => r.id)).toEqual(["1", "3"]);
    expect(filterQuickReplies(list, "conexao").map((r) => r.id)).toEqual(["2"]);
  });
  it("preenche o primeiro nome e limpa espaço sem nome", () => {
    expect(fillQuickReply(list[0].body, "Maria Silva")).toBe("Olá Maria! Como podemos ajudar?");
    expect(fillQuickReply(list[0].body, null)).toBe("Olá! Como podemos ajudar?");
  });
});
