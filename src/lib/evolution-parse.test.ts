import { describe, expect, it } from "vitest";
import { downloadRef, extractMessage, quotedIdOf } from "../../supabase/functions/_shared/evolution-parse";

const ctx = { messageContextInfo: { threadId: [] } };
const skdm = { senderKeyDistributionMessage: { groupId: "1@g.us" } };

describe("extractMessage", () => {
  it("mantém texto e mídia, mesmo com avisos técnicos junto", () => {
    expect(extractMessage({ message: { conversation: "oi", ...ctx, ...skdm } })).toMatchObject({ message_type: "text", content: "oi" });
    expect(extractMessage({ message: { extendedTextMessage: { text: "link" } } })).toMatchObject({ message_type: "text", content: "link" });
    expect(extractMessage({ message: { imageMessage: { mimetype: "image/png", caption: "foto", url: "u" }, base64: "QQ==" } })).toMatchObject({
      message_type: "image", media_mime_type: "image/png", caption: "foto", remote_url: "u", inline_b64: "QQ==",
    });
    expect(extractMessage({ message: { documentMessage: { fileName: "a.pdf", mimetype: "application/pdf" } } })).toMatchObject({ message_type: "document", file_name: "a.pdf" });
  });

  it("abre envelopes: foto de álbum, visualização única e documento com legenda", () => {
    expect(extractMessage({ message: { ...ctx, associatedChildMessage: { message: { imageMessage: {} } }, base64: "QQ==" } })).toMatchObject({ message_type: "image", inline_b64: "QQ==" });
    expect(extractMessage({ message: { viewOnceMessageV2: { message: { videoMessage: {} } } } })?.message_type).toBe("video");
    expect(extractMessage({ message: { ephemeralMessage: { message: { conversation: "some" } } } })?.content).toBe("some");
  });

  it("ignora avisos técnicos", () => {
    for (const m of [skdm, ctx, { ...ctx, secretEncryptedMessage: {} }, { ...ctx, ...skdm, albumMessage: {} }, { protocolMessage: {} }, { ...ctx, pollUpdateMessage: {} }]) {
      expect(extractMessage({ message: m })).toBeNull();
    }
    expect(extractMessage({ messageStubType: 27 })).toBeNull();
  });

  it("lê reação e ignora a retirada dela", () => {
    const r = { message: { reactionMessage: { key: { id: "ABC" }, text: "👍" } } };
    expect(extractMessage(r)).toMatchObject({ message_type: "reaction", content: "👍" });
    expect(quotedIdOf(r)).toBe("ABC");
    expect(extractMessage({ message: { reactionMessage: { key: { id: "ABC" }, text: "" } } })).toBeNull();
  });

  it("mostra contato, modelo, botão e enquete como texto", () => {
    const vcard = "BEGIN:VCARD\nFN:Carlão\nTEL;type=CELL;waid=5533999990000:+55 33 99999-0000\nEND:VCARD";
    expect(extractMessage({ message: { contactMessage: { displayName: "Carlão", vcard } } })?.content).toBe("Contato: Carlão · +5533999990000");
    expect(extractMessage({ message: { templateMessage: { hydratedTemplate: { hydratedContentText: "Sua fatura", hydratedFooterText: "Loja" } } } })).toMatchObject({ message_type: "template", content: "Sua fatura\nLoja" });
    expect(extractMessage({ message: { listResponseMessage: { title: "Suporte" } } })).toMatchObject({ message_type: "interactive", content: "Suporte" });
    expect(extractMessage({ message: { pollCreationMessageV3: { name: "Dia?", options: [{ optionName: "Seg" }] } } })?.content).toBe("Enquete: Dia?\n- Seg");
  });

  it("nunca mostra JSON e não perde mensagem que não entende", () => {
    expect(extractMessage({ message: { ...ctx, orderMessage: { x: 1 } } })?.content).toBe("[mensagem não suportada: orderMessage]");
    expect(extractMessage({ messageStubType: 2 })?.content).toContain("veja no celular");
    expect(extractMessage({})?.message_type).toBe("unknown");
  });
});

describe("downloadRef", () => {
  it("manda só a chave, e a mensagem aberta quando vem em envelope", () => {
    const key = { id: "1" };
    expect(downloadRef({ key, message: { imageMessage: {} } })).toEqual({ key });
    expect(downloadRef({ key, message: { associatedChildMessage: { message: { imageMessage: { a: 1 } } } } })).toEqual({ key, message: { imageMessage: { a: 1 } } });
  });
});

describe("quotedIdOf", () => {
  it("acha a citação na raiz ou dentro do tipo", () => {
    expect(quotedIdOf({ contextInfo: { stanzaId: "A" }, message: {} })).toBe("A");
    expect(quotedIdOf({ message: { extendedTextMessage: { contextInfo: { stanzaId: "B" } } } })).toBe("B");
    expect(quotedIdOf({ message: { conversation: "oi" } })).toBeNull();
  });
});
