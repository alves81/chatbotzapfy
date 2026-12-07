// Vigia de travamento do event loop (equivalente ao watchdog.py do OLT Manager).
// O processo principal grava um "batimento" a cada intervalo numa memória compartilhada; uma
// worker thread confere esse batimento e, se ele parar por mais que o limite, pausa o processo
// principal pelo inspector por um instante, grava a pilha (arquivo:linha) e o retoma.
// Só observa: não altera requisições nem o comportamento do sistema.

export type LoopWatchdogOptions = {
  thresholdMs?: number;
  intervalMs?: number;
  /** Arquivo de log; padrão: stderr (journald). Usado pelo teste. */
  logFile?: string;
  /** Intervalo mínimo entre dois avisos do mesmo travamento. */
  repeatMs?: number;
};

export type LoopWatchdog = { stop: () => Promise<void> };

// Código da worker thread, rodado com eval para não depender de um arquivo extra no bundle.
// Escreve com fs.writeSync: o console de uma worker passa pelo processo principal, que está travado.
const WORKER_SOURCE = String.raw`
const { workerData, parentPort } = require("node:worker_threads");
const fs = require("node:fs");
const inspector = require("node:inspector");
const { beat, thresholdMs, intervalMs, logFile, repeatMs } = workerData;
const clock = new BigInt64Array(beat);
const out = logFile ? fs.openSync(logFile, "a") : 2;
const log = (level, msg) =>
  fs.writeSync(out, new Date().toISOString() + " [loop-watchdog] " + level + " " + msg + "\n");

let session = null;
function captureStack(timeoutMs) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (text) => {
      if (done) return;
      done = true;
      resolve(text);
    };
    try {
      if (!session) {
        session = new inspector.Session();
        session.connectToMainThread();
      }
      const urls = new Map();
      const onScript = ({ params }) => {
        if (params.url) urls.set(params.scriptId, params.url);
      };
      session.on("Debugger.scriptParsed", onScript);
      const onPaused = ({ params }) => {
        session.off("Debugger.scriptParsed", onScript);
        session.off("Debugger.paused", onPaused);
        const frames = params.callFrames.map((f) => {
          const name = f.functionName || "(anônima)";
          const url = f.url || urls.get(f.location.scriptId) || "script " + f.location.scriptId;
          return "    em " + name + " (" + url + ":" + (f.location.lineNumber + 1) + ":" +
            (f.location.columnNumber + 1) + ")";
        });
        session.post("Debugger.resume", () => session.post("Debugger.disable", () => {}));
        finish(frames.join("\n") || "    (pilha vazia)");
      };
      session.on("Debugger.paused", onPaused);
      session.post("Debugger.enable", () => session.post("Debugger.pause", () => {}));
      setTimeout(() => {
        session.off("Debugger.paused", onPaused);
        session.off("Debugger.scriptParsed", onScript);
        session.post("Debugger.disable", () => {});
        finish("    (sem pilha: o processo está preso em código nativo/E-S síncrona)");
      }, timeoutMs).unref();
    } catch (e) {
      finish("    (sem pilha: " + (e && e.message) + ")");
    }
  });
}

let reportedAt = 0;
let busy = false;
const timer = setInterval(async () => {
  if (busy) return;
  const stalled = Date.now() - Number(Atomics.load(clock, 0));
  if (stalled < thresholdMs) {
    if (reportedAt) log("WARN", "event loop voltou a responder");
    reportedAt = 0;
    return;
  }
  if (reportedAt && Date.now() - reportedAt < repeatMs) return;
  busy = true;
  const stack = await captureStack(Math.max(2000, intervalMs * 2));
  log("ERROR", "event loop parado há " + Math.round(stalled / 1000) + " s; pilha do processo principal:\n" + stack);
  reportedAt = Date.now();
  busy = false;
}, intervalMs);

parentPort.on("message", (m) => {
  if (m !== "stop") return;
  clearInterval(timer);
  if (session) session.disconnect();
  if (logFile) fs.closeSync(out);
  parentPort.postMessage("stopped");
});
`;

export async function startLoopWatchdog(opts: LoopWatchdogOptions = {}): Promise<LoopWatchdog> {
  const { Worker } = await import("node:worker_threads");
  const intervalMs = opts.intervalMs ?? 1000;
  const beat = new SharedArrayBuffer(8);
  const clock = new BigInt64Array(beat);
  const tick = () => Atomics.store(clock, 0, BigInt(Date.now()));
  tick();
  const heartbeat = setInterval(tick, intervalMs);
  heartbeat.unref();

  const worker = new Worker(WORKER_SOURCE, {
    eval: true,
    workerData: {
      beat,
      intervalMs,
      thresholdMs: opts.thresholdMs ?? 15000,
      logFile: opts.logFile,
      repeatMs: opts.repeatMs ?? 60000,
    },
  });
  worker.unref();

  return {
    stop: () =>
      new Promise<void>((resolve) => {
        clearInterval(heartbeat);
        worker.once("message", () => void worker.terminate().then(() => resolve()));
        worker.postMessage("stop");
      }),
  };
}

let started = false;

/** Liga o vigia uma vez por processo, só no servidor Node com LOOP_WATCHDOG=1 (definido no app.env). */
export function maybeStartLoopWatchdog(): void {
  if (started) return;
  const proc = (globalThis as { process?: NodeJS.Process }).process;
  if (proc?.release?.name !== "node" || proc.env.LOOP_WATCHDOG !== "1") return;
  started = true;
  startLoopWatchdog().catch((e) => console.error("[loop-watchdog] não iniciou:", e));
}
