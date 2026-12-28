import { describe, expect, it } from "vitest";
import { quotedContent } from "./quoted";

describe("quotedContent", () => {
  it("texto continua como antes", () => {
    expect(quotedContent({ message_type: "text", content: "Olá" })).toEqual({ conversation: "Olá" });
  });
  it("mídia sem legenda vai com o tipo certo, nunca como [audio]", () => {
    expect(quotedContent({ message_type: "audio", media_mime_type: "audio/ogg" })).toEqual({ audioMessage: { mimetype: "audio/ogg", ptt: true } });
    expect(quotedContent({ message_type: "image" })).toEqual({ imageMessage: {} });
    expect(quotedContent({ message_type: "sticker" })).toEqual({ stickerMessage: {} });
  });
  it("leva a legenda e o nome do arquivo", () => {
    expect(quotedContent({ message_type: "video", caption: "Veja" })).toEqual({ videoMessage: { caption: "Veja" } });
    expect(quotedContent({ message_type: "document", file_name: "boleto.pdf" })).toEqual({ documentMessage: { fileName: "boleto.pdf", title: "boleto.pdf" } });
  });
  it("tipo desconhecido sem texto não fica vazio", () => {
    expect(quotedContent({ message_type: "unknown" })).toEqual({ conversation: "Mensagem" });
  });
});
