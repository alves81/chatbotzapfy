/**
 * Retry helper for transient concurrency failures (unique violations,
 * serialization/deadlock errors, network blips). Callers must make the
 * retried operation idempotent (re-select before insert, dedupe keys).
 */
export type RetryOptions = {
  retries?: number; // extra attempts after the first
  baseDelayMs?: number;
  isRetryable?: (err: unknown) => boolean;
  onRetry?: (attempt: number, err: unknown) => void;
  sleep?: (ms: number) => Promise<void>;
};

const RETRYABLE_CODES = new Set(["23505", "40001", "40P01", "57014", "08006", "08001"]);

export function isConcurrencyError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code && RETRYABLE_CODES.has(e.code)) return true;
  const msg = String(e.message ?? "").toLowerCase();
  return (
    msg.includes("duplicate key") ||
    msg.includes("deadlock") ||
    msg.includes("could not serialize") ||
    msg.includes("fetch failed") ||
    msg.includes("failed to fetch") ||
    msg.includes("timeout")
  );
}

export async function withRetry<T>(fn: (attempt: number) => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const retries = opts.retries ?? 3;
  const base = opts.baseDelayMs ?? 150;
  const isRetryable = opts.isRetryable ?? isConcurrencyError;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastErr = err;
      if (attempt === retries || !isRetryable(err)) throw err;
      opts.onRetry?.(attempt + 1, err);
      await sleep(base * 2 ** attempt + Math.floor(Math.random() * base));
    }
  }
  throw lastErr;
}
