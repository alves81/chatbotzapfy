import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startLoopWatchdog, type LoopWatchdog } from "./loop-watchdog.server";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Simula código síncrono que trava o event loop.
function travaDeProposito(ms: number) {
  const fim = Date.now() + ms;
  let x = 0;
  while (Date.now() < fim) x += Math.sqrt(x + 1);
  return x;
}

describe("loop-watchdog", () => {
  let dir = "";
  let dog: LoopWatchdog | undefined;

  afterEach(async () => {
    await dog?.stop();
    dog = undefined;
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("grava a pilha quando o event loop trava e avisa quando volta", async () => {
    dir = mkdtempSync(join(tmpdir(), "watchdog-"));
    const logFile = join(dir, "log.txt");
    dog = await startLoopWatchdog({ thresholdMs: 800, intervalMs: 100, logFile });
    await sleep(300);

    travaDeProposito(2500);
    await sleep(600);

    const log = readFileSync(logFile, "utf8");
    expect(log).toMatch(/ERROR event loop parado há \d+ s/);
    expect(log).toContain("travaDeProposito");
    expect(log).toContain("loop-watchdog.test.ts");
    expect(log).toContain("WARN event loop voltou a responder");
  }, 15000);

  it("não registra nada com o event loop saudável", async () => {
    dir = mkdtempSync(join(tmpdir(), "watchdog-"));
    const logFile = join(dir, "log.txt");
    dog = await startLoopWatchdog({ thresholdMs: 800, intervalMs: 100, logFile });
    await sleep(1500);
    expect(readFileSync(logFile, "utf8")).toBe("");
  }, 15000);
});
