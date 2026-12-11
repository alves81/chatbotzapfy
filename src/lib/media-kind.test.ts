import { describe, expect, it } from "vitest";
import { fileNameFromUrl, mediaKindFromUrl } from "../../supabase/functions/_shared/media-kind";

describe("mediaKindFromUrl", () => {
  it("reconhece o tipo pela extensão", () => {
    expect(mediaKindFromUrl("https://x.com/a/foto.JPG?token=1")).toBe("image");
    expect(mediaKindFromUrl("https://x.com/v.mp4")).toBe("video");
    expect(mediaKindFromUrl("https://x.com/audio.ogg")).toBe("audio");
    expect(mediaKindFromUrl("https://x.com/boleto.pdf")).toBe("document");
    expect(mediaKindFromUrl("https://x.com/sem-extensao")).toBe("document");
  });
  it("tira o nome do arquivo do link", () => {
    expect(fileNameFromUrl("https://x.com/docs/Contrato%20Fibra.pdf?x=1")).toBe("Contrato Fibra.pdf");
    expect(fileNameFromUrl("nao-e-url")).toBe("arquivo");
  });
});
