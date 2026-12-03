import { describe, it, expect } from "vitest";
import { withRetry, isConcurrencyError } from "./retry";

const noSleep = async () => {};

describe("withRetry", () => {
  it("retries a unique-violation and then succeeds", async () => {
    let calls = 0;
    const res = await withRetry(async () => {
      calls++;
      if (calls < 3) throw { code: "23505", message: "duplicate key" };
      return "ok";
    }, { sleep: noSleep });
    expect(res).toBe("ok");
    expect(calls).toBe(3);
  });

  it("does not retry non-concurrency errors", async () => {
    let calls = 0;
    await expect(
      withRetry(async () => { calls++; throw new Error("Sem permissão"); }, { sleep: noSleep }),
    ).rejects.toThrow("Sem permissão");
    expect(calls).toBe(1);
  });

  it("gives up after the configured retries", async () => {
    let calls = 0;
    await expect(
      withRetry(async () => { calls++; throw { code: "40P01" }; }, { retries: 2, sleep: noSleep }),
    ).rejects.toEqual({ code: "40P01" });
    expect(calls).toBe(3);
  });

  it("reports each retry attempt", async () => {
    const seen: number[] = [];
    let calls = 0;
    await withRetry(async () => { if (++calls < 3) throw { code: "40001" }; return 1; },
      { sleep: noSleep, onRetry: (a) => seen.push(a) });
    expect(seen).toEqual([1, 2]);
  });

  it("classifies errors", () => {
    expect(isConcurrencyError({ code: "23505" })).toBe(true);
    expect(isConcurrencyError(new Error("Conversa não encontrada"))).toBe(false);
  });
});
