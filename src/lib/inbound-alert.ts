/** Texto do aviso de mensagem nova: o nome do contato e, em sequência, quantas já chegaram. */
export function inboundAlertText(a: { name: string; text: string; count: number; author?: string | null; queue?: string | null }) {
  const text = a.text.length > 80 ? `${a.text.slice(0, 80).trimEnd()}…` : a.text;
  return {
    title: a.count > 1 ? `${a.name} · ${a.count} mensagens` : a.name,
    description: [a.queue, a.author ? `${a.author}: ${text}` : text].filter(Boolean).join(" · "),
  };
}

type InboundMessage = { id: string; conversation_id?: string };
type AlertTarget = { is_group?: boolean | null; status?: string | null; assigned_user_id?: string | null };

/** Avisa das conversas da pessoa e das sem responsável; as de outro atendente ficam em silêncio. */
export function concernsMe(c: AlertTarget, me: string | undefined) {
  if (!me || !c.assigned_user_id || c.assigned_user_id === me) return true;
  // O cliente voltou a escrever: a mensagem é gravada antes de a conversa ir para Pendentes sem responsável.
  return c.status === "closed" && !c.is_group;
}

/**
 * Decide se uma mensagem recebida avisa, uma única vez (ela chega pelo Realtime e pela consulta periódica).
 * Ficam em silêncio a conversa que está à vista, a de outro atendente e os grupos com "Mostrar grupos" desmarcado.
 */
export function createInboundNotifier<T extends InboundMessage>(deps: {
  me: () => string | undefined;
  inView: (conversationId: string) => boolean;
  showGroups: () => boolean;
  lookup: (conversationId: string) => Promise<AlertTarget | null>;
  notify: (message: T) => void;
}) {
  const seen = new Set<string>();
  const groups = new Set<string>();

  return async (message: T) => {
    if (seen.has(message.id)) return;
    seen.add(message.id);

    const id = message.conversation_id;
    if (id) {
      if (deps.inView(id) || (groups.has(id) && !deps.showGroups())) return;
      // O responsável muda a qualquer hora: consulta a cada mensagem. Na dúvida, avisa: perder mensagem de cliente é pior.
      const conv = await deps.lookup(id).catch(() => null);
      if (conv?.is_group) groups.add(id);
      if (conv?.is_group && !deps.showGroups()) return;
      if (conv && !concernsMe(conv, deps.me())) return;
    }
    deps.notify(message);
  };
}
