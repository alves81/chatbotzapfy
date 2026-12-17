type InboundMessage = { id: string; conversation_id?: string };

/**
 * Avisa cada mensagem recebida uma única vez (ela chega pelo Realtime e pela consulta periódica)
 * e silencia grupos enquanto "Mostrar grupos" está desmarcado.
 */
export function createInboundNotifier<T extends InboundMessage>(deps: {
  showGroups: () => boolean;
  isGroup: (conversationId: string) => Promise<boolean>;
  notify: (message: T) => void;
}) {
  const seen = new Set<string>();
  const groups = new Map<string, boolean>();

  return async (message: T) => {
    if (seen.has(message.id)) return;
    seen.add(message.id);

    const conversationId = message.conversation_id;
    if (!deps.showGroups() && conversationId) {
      let group = groups.get(conversationId);
      if (group === undefined) {
        try {
          group = await deps.isGroup(conversationId);
          groups.set(conversationId, group);
        } catch {
          group = false; // na dúvida, avisa: perder mensagem de cliente é pior
        }
      }
      if (group) return;
    }
    deps.notify(message);
  };
}
