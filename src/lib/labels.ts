// Rótulos em pt-BR para valores guardados no banco (status, gatilhos, categorias).
// Valor desconhecido volta como veio, para nunca esconder informação.

const CONVERSATION_STATUS: Record<string, string> = {
  pending: "Pendente",
  open: "Em atendimento",
  closed: "Fechada",
};

const MESSAGE_STATUS: Record<string, string> = {
  pending: "Enviando",
  sent: "Enviada",
  delivered: "Entregue",
  read: "Lida",
  played: "Ouvida",
  failed: "Falhou",
  error: "Falhou",
};

const RECIPIENT_STATUS: Record<string, string> = {
  pending: "Na fila",
  sending: "Enviando",
  sent: "Enviada",
  delivered: "Entregue",
  read: "Lida",
  failed: "Falhou",
  error: "Falhou",
  skipped: "Ignorado",
  cancelled: "Cancelado",
};

const FLOW_STATUS: Record<string, string> = {
  active: "Ativo",
  paused: "Pausado",
  draft: "Rascunho",
};

const TRIGGER_TYPE: Record<string, string> = {
  keyword: "Palavra-chave",
  first_message: "Primeira mensagem do contato",
  any_message: "Qualquer mensagem",
  out_of_hours: "Fora do horário",
};

const TEMPLATE_CATEGORY: Record<string, string> = {
  marketing: "Marketing",
  utility: "Utilidade",
  authentication: "Autenticação",
};

const pick = (map: Record<string, string>) => (value: string | null | undefined): string =>
  value ? (map[value] ?? map[value.toLowerCase()] ?? value) : "";

export const conversationStatusLabel = pick(CONVERSATION_STATUS);
export const messageStatusLabel = pick(MESSAGE_STATUS);
export const recipientStatusLabel = pick(RECIPIENT_STATUS);
export const flowStatusLabel = pick(FLOW_STATUS);
export const triggerTypeLabel = pick(TRIGGER_TYPE);
export const templateCategoryLabel = pick(TEMPLATE_CATEGORY);

const ORIGIN: Record<string, string> = {
  bot: "Bot",
  automation: "Resposta automática",
  ai: "IA",
  campaign: "Campanha ou agendamento",
  phone: "Celular",
};

/** Quem enviou uma mensagem nossa. Vazio para mensagens antigas, sem origem registrada. */
export function messageOriginLabel(origin: string | null | undefined, senderName?: string | null): string {
  if (!origin) return "";
  if (origin === "agent") return senderName?.trim() || "Atendente";
  return ORIGIN[origin] ?? "";
}

/** Envio automático (sem pessoa digitando): bot, resposta automática, IA ou campanha. */
export function isAutomatedOrigin(origin: string | null | undefined): boolean {
  return origin === "bot" || origin === "automation" || origin === "ai" || origin === "campaign";
}

/** Conversa esperando atendimento, em qualquer tela. Fixo nos dois temas: o `warning` do tema claro não dá contraste com texto dentro. */
export const PENDING_COLOR = "bg-[#f59e0b] text-[#111827]";
