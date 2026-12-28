import { describe, expect, it, vi } from "vitest";
import { readInstanceQr } from "./instance-qr";

const states = (...s: string[]) => vi.fn(async () => (s.length > 1 ? s.shift()! : s[0]));
const wait = async () => {};

describe("readInstanceQr", () => {
  it("não chama connect se já está conectada", async () => {
    const connect = vi.fn(async () => "qr");
    expect(await readInstanceQr({ getState: states("open"), connect, wait })).toEqual({ qrcode: null, state: "open" });
    expect(connect).not.toHaveBeenCalled();
  });
  it("caída que volta sozinha: espera e não abre outra conexão", async () => {
    const connect = vi.fn(async () => "qr");
    expect((await readInstanceQr({ getState: states("close", "close", "open"), connect, wait })).state).toBe("open");
    expect(connect).not.toHaveBeenCalled();
  });
  it("caída de verdade: abre uma conexão e traz o código", async () => {
    const connect = vi.fn(async () => "qr");
    const r = await readInstanceQr({ getState: states("close", "close", "close", "close", "close", "connecting"), connect, wait });
    expect(r).toEqual({ qrcode: "qr", state: "connecting" });
    expect(connect).toHaveBeenCalledTimes(1);
  });
  it("releitura automática só lê o código; nunca inicia conexão", async () => {
    const connect = vi.fn(async () => "qr2");
    expect((await readInstanceQr({ getState: states("connecting"), connect, renew: true, wait })).qrcode).toBe("qr2");
    connect.mockClear();
    expect(await readInstanceQr({ getState: states("close"), connect, renew: true, wait })).toEqual({ qrcode: null, state: "close" });
    expect(connect).not.toHaveBeenCalled();
  });
  it("sem conseguir ler o estado, falha em vez de conectar às cegas", async () => {
    const connect = vi.fn(async () => "qr");
    await expect(readInstanceQr({ getState: async () => { throw new Error("fora"); }, connect, wait })).rejects.toThrow("fora");
    expect(connect).not.toHaveBeenCalled();
  });
});
