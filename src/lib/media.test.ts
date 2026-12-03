import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { MEDIA_SIGNED_URL_TTL_SECONDS, planForward } from "./media";

const FIVE_YEARS = 60 * 60 * 24 * 365 * 5;
const base = { content: null, caption: null, media_mime_type: null, file_name: null };

describe("prazo das mídias enviadas", () => {
  it("links de mídia enviada valem 5 anos", () => {
    expect(MEDIA_SIGNED_URL_TTL_SECONDS).toBe(FIVE_YEARS);
  });
  it("envio usa o mesmo prazo, nunca o antigo de 7 dias", () => {
    const src = readFileSync("src/lib/inbox.functions.ts", "utf8");
    expect(src).toContain("createSignedUrl(storage_path, MEDIA_SIGNED_URL_TTL_SECONDS)");
    expect(src).not.toMatch(/createSignedUrl\([^)]*60 \* 60 \* 24 \* 7\)/);
  });
  it("prazo igual ao das mídias recebidas pelo webhook", () => {
    const src = readFileSync("supabase/functions/evolution-webhook/index.ts", "utf8");
    expect(src).toMatch(/SIGNED_URL_TTL = 60 \* 60 \* 24 \* 365 \* 5/);
  });
});

describe("encaminhamento de mídia após o envio", () => {
  it("áudio encaminha o link salvo", () => {
    expect(planForward({ ...base, message_type: "audio", media_url: "https://x/a.ogg" }))
      .toEqual({ kind: "audio", url: "https://x/a.ogg" });
  });
  it("imagem mantém link, legenda, nome e tipo", () => {
    expect(planForward({ ...base, message_type: "image", media_url: "https://x/i.jpg", caption: "oi", file_name: "i.jpg", media_mime_type: "image/jpeg" }))
      .toEqual({ kind: "media", mediatype: "image", media: "https://x/i.jpg", caption: "oi", fileName: "i.jpg", mimetype: "image/jpeg" });
  });
  it("documento sem link vira texto da legenda", () => {
    expect(planForward({ ...base, message_type: "document", media_url: null, caption: "contrato" }))
      .toEqual({ kind: "text", text: "contrato" });
  });
  it("mensagem vazia não é encaminhada", () => {
    expect(planForward({ ...base, message_type: "text", media_url: null })).toBeNull();
  });
});
