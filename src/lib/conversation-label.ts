type LabelInput = {
  name: string;
  isNew?: boolean;
  /** Só quando a tela também mostra a situação. */
  status?: string | null;
  /** Há mensagem nossa que não saiu. */
  failed?: boolean;
  /** Saiu do Zapin, mas o WhatsApp não entregou. */
  refused?: boolean;
  unread?: number;
  /** "há 40 min": quanto o cliente espera por resposta. */
  waiting?: string | null;
  /** Hora ou dia da última mensagem, usado quando ninguém espera. */
  lastAt?: string | null;
  lastMessage?: string | null;
  owner?: string | null;
  /** Aberta e sem responsável. */
  unowned?: boolean;
  queue?: string | null;
};

const MAX_MESSAGE = 120;

/** Frase que o leitor de tela fala em cada linha da lista: nome primeiro, depois o que pede ação. */
export function conversationLabel(c: LabelInput): string {
  const text = (c.lastMessage ?? "").replace(/\s+/g, " ").trim();
  const message = text.length > MAX_MESSAGE ? `${text.slice(0, MAX_MESSAGE)}…` : text;
  return [
    c.name,
    c.isNew && "contato novo",
    c.status?.toLowerCase(),
    c.failed && "mensagem não enviada",
    c.refused && !c.failed && "mensagem não entregue",
    c.unread ? (c.unread === 1 ? "1 mensagem não lida" : `${c.unread} mensagens não lidas`) : null,
    c.waiting && (c.waiting === "agora" ? "esperando resposta desde agora" : `esperando resposta ${c.waiting}`),
    message && `última mensagem: ${message}`,
    !c.waiting && c.lastAt,
    c.owner && `responsável: ${c.owner}`,
    c.unowned && "sem responsável",
    c.queue && `fila ${c.queue}`,
  ]
    .filter(Boolean)
    .join(", ");
}

/** Para onde as setas levam na lista. `null` quando a tecla não anda na lista. */
export function listMove(key: string, index: number, total: number): number | null {
  if (!total) return null;
  if (key === "ArrowDown") return Math.min(index + 1, total - 1);
  if (key === "ArrowUp") return Math.max(index - 1, 0);
  if (key === "Home") return 0;
  if (key === "End") return total - 1;
  return null;
}
