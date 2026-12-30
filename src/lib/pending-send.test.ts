import { describe, expect, it } from "vitest";
import { visiblePending, type PendingSend } from "./pending-send";

const at = "2026-12-20T12:00:00.000Z";
const p = (tempId: string, text: string, state: PendingSend["state"] = "sending"): PendingSend => ({
  tempId, conversationId: "c", text, replyToId: null, at, state,
});
const saved = (content: string, timestamp = "2026-12-20T12:00:01.000Z", from_me: unknown = true) => ({ content, timestamp, from_me });

describe("visiblePending", () => {
  it("mostra a pendente até a mensagem gravada chegar", () => {
    expect(visiblePending([], [p("1", "Bom dia")]).map((x) => x.tempId)).toEqual(["1"]);
    expect(visiblePending([saved("Bom dia")], [p("1", "Bom dia")])).toEqual([]);
  });

  it("cada mensagem gravada cobre uma pendente só", () => {
    const r = visiblePending([saved("ok")], [p("1", "ok"), p("2", "ok")]);
    expect(r.map((x) => x.tempId)).toEqual(["2"]);
  });

  it("ignora mensagem igual do cliente ou antiga", () => {
    const r = visiblePending([saved("ok", undefined, false), saved("ok", "2026-12-20T11:50:00.000Z")], [p("1", "ok")]);
    expect(r.map((x) => x.tempId)).toEqual(["1"]);
  });

  it("aceita relógio do navegador um pouco adiantado", () => {
    expect(visiblePending([saved("ok", "2026-12-20T11:59:00.000Z")], [p("1", "ok")])).toEqual([]);
  });

  it("falha sempre aparece", () => {
    expect(visiblePending([saved("ok")], [p("1", "ok", "failed")]).map((x) => x.tempId)).toEqual(["1"]);
  });

  it("áudio some só quando o mesmo arquivo aparece gravado", () => {
    const audio = (path?: string) => ({ ...p("1", ""), audio: { file: {} as File, url: "blob:x", path } });
    const row = { ...saved("", "2026-12-20T12:00:01.000Z"), content: null, media_url: "https://x/sign/media/c/inbox/audio/a.webm?token=1" };
    expect(visiblePending([row], [audio("c/inbox/audio/a.webm")])).toEqual([]);
    expect(visiblePending([row], [audio("c/inbox/audio/b.webm")])).toHaveLength(1);
    expect(visiblePending([row], [audio()])).toHaveLength(1);
  });
});
