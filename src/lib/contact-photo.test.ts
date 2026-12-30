import { describe, expect, it } from "vitest";
import { bestPhoto, isWhatsAppPhoto, photoExpiry, photoJids } from "./contact-photo";

const link = (sec: number) => `https://pps.whatsapp.net/v/a.jpg?ccb=11-4&oe=${sec.toString(16).toUpperCase()}&x=1`;

describe("photoJids", () => {
  it("usa o endereço da conversa e as duas formas do celular", () => {
    expect(photoJids("5533998424285@s.whatsapp.net", "+5533998424285").sort()).toEqual([
      "553398424285@s.whatsapp.net",
      "5533998424285@s.whatsapp.net",
    ]);
  });
  it("completa telefone antigo sem o 55", () => {
    expect(photoJids(null, "33998424285")).toContain("553398424285@s.whatsapp.net");
    expect(photoJids(null, "33998424285")).not.toContain("33998424285@s.whatsapp.net");
  });
  it("mantém grupo e lid", () => {
    expect(photoJids("5511-15@g.us", "5511-15@g.us")).toEqual(["5511-15@g.us"]);
    expect(photoJids("123456789012345@lid", null)).toEqual(["123456789012345@lid"]);
  });
  it("sem dados, não procura", () => expect(photoJids(null, null)).toEqual([]));
});

describe("links de foto", () => {
  it("lê o vencimento", () => {
    expect(photoExpiry(link(1000))).toBe(1_000_000);
    expect(photoExpiry("https://pps.whatsapp.net/a.jpg")).toBe(0);
  });
  it("aceita só o WhatsApp por https", () => {
    expect(isWhatsAppPhoto(link(1))).toBe(true);
    expect(isWhatsAppPhoto("http://pps.whatsapp.net/a")).toBe(false);
    expect(isWhatsAppPhoto("https://pps.whatsapp.net.exemplo.com/a")).toBe(false);
    expect(isWhatsAppPhoto(null)).toBe(false);
  });
  it("escolhe o link que vence por último e ignora vencidos", () => {
    expect(bestPhoto([link(1000), null, link(3000), link(2000)], 1_500_000)).toBe(link(3000));
    expect(bestPhoto([link(1000)], 1_500_000)).toBeNull();
  });
});
