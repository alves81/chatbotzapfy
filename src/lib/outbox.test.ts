import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PendingSend } from "./pending-send";

const store = new Map<string, string>();
vi.stubGlobal("sessionStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});
const p = (tempId: string, extra: Partial<PendingSend> = {}): PendingSend => ({
  tempId, conversationId: "c", text: tempId, replyToId: null, at: "2026-12-30T12:00:00.000Z", state: "sending", ...extra,
});
/** Módulo novo = página recarregada; o sessionStorage continua. */
const open = async () => {
  vi.resetModules();
  return import("./outbox");
};
beforeEach(() => store.clear());

describe("outbox", () => {
  it("ao recarregar, volta só o texto que falhou", async () => {
    const a = await open();
    a.outboxOf("ana");
    a.outbox.add(p("saindo"));
    a.outbox.add(p("falhou", { state: "failed" }));
    a.outbox.add(p("audio", { state: "failed", audio: { file: {} as File, url: "blob:x" } }));
    const b = await open();
    expect(b.outboxOf("ana").map((x) => x.tempId)).toEqual(["falhou"]);
  });

  it("outro usuário na mesma aba não vê as do anterior", async () => {
    const a = await open();
    a.outboxOf("ana");
    a.outbox.add(p("1", { state: "failed" }));
    expect(a.outboxOf("bia")).toEqual([]);
  });

  it("descartar ou sair apaga do navegador e libera o áudio", async () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const a = await open();
    a.outboxOf("ana");
    a.outbox.add(p("1", { state: "failed" }));
    a.outbox.add(p("2", { state: "failed", audio: { file: {} as File, url: "blob:2" } }));
    a.outbox.remove("1");
    expect(store.size).toBe(0);
    a.outbox.clear();
    expect(a.outboxOf("ana")).toEqual([]);
    expect(revoke).toHaveBeenCalledWith("blob:2");
  });

  it("envia um por vez, na ordem, e segue depois de uma falha", async () => {
    const { outbox } = await open();
    const log: string[] = [];
    void outbox.enqueue(async () => {
      await new Promise((r) => setTimeout(r, 5));
      log.push("1");
      throw new Error("x");
    }).catch(() => {});
    await outbox.enqueue(async () => void log.push("2"));
    expect(log).toEqual(["1", "2"]);
  });
});
