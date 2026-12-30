import { useEffect, useSyncExternalStore } from "react";
import { useUpdateGuard } from "@/lib/auto-update";
import type { PendingSend } from "@/lib/pending-send";

/**
 * Mensagens saindo ou que não saíram. Ficam fora da tela de Atendimento para o envio continuar,
 * e a falha não se perder, quando o atendente vai para outra tela.
 * Texto que falhou também sobrevive ao recarregar a página (até fechar a aba do navegador).
 */
const KEY = "inbox:nao-enviadas";
const NONE: PendingSend[] = [];
let owner: string | null = null;
let items: PendingSend[] = NONE;
let queue: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

function readFailed(userId: string): PendingSend[] {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    return saved?.user === userId && Array.isArray(saved.items) ? saved.items : NONE;
  } catch {
    return NONE;
  }
}

function change(next: PendingSend[]) {
  for (const p of items) if (p.audio && !next.some((n) => n.tempId === p.tempId)) URL.revokeObjectURL(p.audio.url);
  items = next;
  try {
    const failed = items.filter((p) => p.state === "failed" && !p.audio);
    if (failed.length) sessionStorage.setItem(KEY, JSON.stringify({ user: owner, items: failed }));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Sem espaço no navegador: continua valendo na memória.
  }
  listeners.forEach((l) => l());
}

/** As mensagens deste usuário. Outro usuário na mesma aba nunca vê as do anterior. */
export function outboxOf(userId: string): PendingSend[] {
  if (owner !== userId) {
    owner = userId;
    items = readFailed(userId);
  }
  return items;
}

export const outbox = {
  add: (p: PendingSend) => change([...items, p]),
  patch: (tempId: string, patch: Partial<PendingSend>) =>
    change(items.map((p) => (p.tempId === tempId ? { ...p, ...patch } : p))),
  remove: (tempId: string) => change(items.filter((p) => p.tempId !== tempId)),
  clear: () => change(NONE),
  /** Um envio por vez, na ordem em que foram pedidos. */
  enqueue: (job: () => Promise<void>) => {
    queue = queue.then(job, job);
    return queue;
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function useOutbox(userId: string): PendingSend[] {
  return useSyncExternalStore(subscribe, () => outboxOf(userId), () => NONE);
}

/** Em qualquer tela: não recarrega sozinho, e avisa ao fechar, enquanto houver o que se perderia. */
export function useOutboxGuard(userId: string) {
  const atRisk = useOutbox(userId).some((p) => p.state === "sending" || !!p.audio);
  useUpdateGuard(atRisk);
  useEffect(() => {
    if (!atRisk) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [atRisk]);
}
