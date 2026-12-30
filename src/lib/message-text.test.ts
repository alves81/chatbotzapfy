import { describe, expect, it } from "vitest";
import { friendlyText, mapUrl } from "./message-text";

describe("friendlyText", () => {
  it("não mexe em texto comum", () => {
    for (const t of ["oi", "[audio]", '{"a": 1}', "[mensagem] importante"]) expect(friendlyText(t)).toBe(t);
  });
  it("traduz os avisos gravados pelo webhook", () => {
    expect(friendlyText("[mensagem não suportada: interactiveMessage]")).toBe("Mensagem não suportada. Veja no celular.");
    expect(friendlyText("[mensagem não disponível: veja no celular]")).toBe("Mensagem não disponível. Veja no celular.");
  });
  it("traduz o JSON antigo, mesmo cortado", () => {
    expect(friendlyText('{"messageContextInfo":{"threadId":[],"messageSecret":{"0":94,"5')).toBe("Mensagem não suportada. Veja no celular.");
    expect(friendlyText('{"reactionMessage":{"key":{"id":"3E"},"text":"👍🏼","x":1}}')).toBe("Reagiu com 👍🏼");
    expect(friendlyText('{"contactMessage":{"displayName":"Ana","vcard":"TEL;waid=5538999990001:+55"}}')).toBe("Contato: Ana · +5538999990001");
  });
});

describe("mapUrl", () => {
  it("só aceita coordenadas", () => {
    expect(mapUrl("-16.73,-43.86")).toBe("https://www.google.com/maps?q=-16.73,-43.86");
    expect(mapUrl("undefined,undefined")).toBeNull();
    expect(mapUrl("rua 1,20 fundos")).toBeNull();
    expect(mapUrl(null)).toBeNull();
  });
});
