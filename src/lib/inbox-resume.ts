import type { Quote } from "@/components/quote-preview";

export type InboxFilter = "open" | "pending" | "closed" | "all";
export type ReplyTarget = Quote & { id: string };

/** O que o atendente deixou no Atendimento: aba, conversa, textos, notas e citações. Vale até fechar a aba do navegador. */
export type InboxResume = {
  user?: string;
  id: string | null;
  filter: InboxFilter;
  drafts?: Record<string, string>;
  notes?: Record<string, string>;
  replies?: Record<string, ReplyTarget>;
  /** A tela se atualizou sozinha: volta para a conversa também no celular. */
  reloading?: boolean;
};

const KEY = "inbox:resume";

export function readResume(userId: string): InboxResume | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as InboxResume | null;
    return saved && (!saved.user || saved.user === userId) ? saved : null;
  } catch {
    return null;
  }
}

export function saveResume(userId: string, r: InboxResume) {
  if (!userId) return;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...r, user: userId }));
  } catch {
    // Sem espaço no navegador: o rascunho continua valendo enquanto a tela estiver aberta.
  }
}

/** Conversa a abrir. No celular, voltar ao Atendimento mostra a lista, não a última conversa. */
export function resumeConversation(r: InboxResume | null, linked: string | undefined, narrow: boolean): string | null {
  return linked ?? (r && (!narrow || r.reloading) ? r.id : null);
}

export const clearResume = () => sessionStorage.removeItem(KEY);
