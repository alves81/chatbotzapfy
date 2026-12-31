import { describe, expect, it } from "vitest";
import { isRefused, lastSentRefused, resendKind } from "./refused";

const T = (h: number) => `2026-12-30T${String(h).padStart(2, "0")}:00:00+00:00`;
const nos = (h: number, status: string, over = {}) => ({
  from_me: true, status, origin: "agent" as string | null, message_type: "text", content: "oi", caption: null, media_url: null as string | null, timestamp: T(h), ...over,
});
const cli = (h: number) => nos(h, "received", { from_me: false, origin: null });

describe("isRefused", () => {
  it("só a nossa que o WhatsApp devolveu; a que nem saiu é outro caso", () => {
    expect(isRefused(nos(1, "error"))).toBe(true);
    expect(isRefused(nos(1, "failed"))).toBe(false);
    expect(isRefused(nos(1, "error", { from_me: false }))).toBe(false);
  });
});

describe("resendKind", () => {
  it("texto e arquivo podem ser enviados de novo", () => {
    expect(resendKind([nos(1, "error")], 0)).toBe("text");
    expect(resendKind([nos(1, "error", { message_type: "image", content: null, media_url: "u" })], 0)).toBe("media");
    expect(resendKind([nos(1, "error", { message_type: "audio", content: null })], 0)).toBeNull();
    expect(resendKind([nos(1, "error", { message_type: "template" })], 0)).toBeNull();
  });
  it("some depois de reenviada, inclusive enquanto está saindo, e volta se for recusada outra vez", () => {
    expect(resendKind([nos(1, "error"), nos(2, "sending")], 0)).toBeNull();
    expect(resendKind([nos(1, "error"), nos(2, "sent", { content: "outra" })], 0)).toBe("text");
    const twice = [nos(1, "error"), nos(2, "error")];
    expect(twice.map((_, i) => resendKind(twice, i))).toEqual([null, "text"]);
  });
  it("não oferece para o que o robô enviou nem para o que foi entregue", () => {
    expect(resendKind([nos(1, "error", { origin: "bot" })], 0)).toBeNull();
    expect(resendKind([nos(1, "delivered")], 0)).toBeNull();
  });
});

describe("lastSentRefused", () => {
  it("marca se a última enviada por uma pessoa foi recusada, em qualquer ordem", () => {
    expect(lastSentRefused([nos(3, "error"), nos(1, "read")], null, null)).toBe(true);
    expect(lastSentRefused([nos(1, "error"), nos(3, "sent")], null, null)).toBe(false);
    expect(lastSentRefused([], null, null)).toBe(false);
  });
  it("cliente e robô falando depois não apagam a marca", () => {
    expect(lastSentRefused([cli(5), nos(4, "sent", { origin: "bot" }), nos(3, "error")], null, T(5))).toBe(true);
    expect(lastSentRefused([nos(3, "error", { origin: "campaign" })], null, null)).toBe(false);
  });
  it("conversa fechada e reaberta pelo cliente começa limpa; fechamento desfeito mantém", () => {
    expect(lastSentRefused([cli(6), nos(3, "error")], T(4), T(6))).toBe(false);
    expect(lastSentRefused([nos(3, "error"), cli(2)], T(4), T(2))).toBe(true);
    expect(lastSentRefused([nos(5, "error")], T(4), T(6))).toBe(true);
  });
});
