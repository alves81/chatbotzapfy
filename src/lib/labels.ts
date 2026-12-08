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
