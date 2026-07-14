// Friendly translations of Evolution API / send errors.
// The technical detail stays in server logs; the user only sees this string.

export function translateEvolutionError(raw: unknown): string {
  const msg = raw instanceof Error ? raw.message : String(raw ?? "");
  const lower = msg.toLowerCase();

  // Number does not exist on WhatsApp
  if (/"?exists"?\s*:\s*false/.test(lower) || lower.includes("number does not exist")) {
    return "Este número não possui WhatsApp. Verifique o número e o código do país.";
  }
  if (
    lower.includes("connection closed") ||
    lower.includes("not connected") ||
    lower.includes("instance is not connected") ||
    lower.includes("instance not connected") ||
    lower.includes("close") && lower.includes("connection") ||
    lower.includes("desconect")
  ) {
    return "O WhatsApp desta instância está desconectado. Reconecte em Instâncias antes de enviar.";
  }
  if (/\b401\b/.test(msg) || /\b403\b/.test(msg) || lower.includes("unauthorized") || lower.includes("forbidden")) {
    return "Falha na autenticação com o servidor de WhatsApp. Verifique as credenciais da instância.";
  }
  if (/\b429\b/.test(msg) || lower.includes("rate limit") || lower.includes("too many requests")) {
    return "Muitas mensagens enviadas em pouco tempo. Aguarde alguns minutos.";
  }
  if (
    lower.includes("timeout") ||
    lower.includes("etimedout") ||
    lower.includes("econnrefused") ||
    lower.includes("network") ||
    lower.includes("fetch failed") ||
    /\b5\d\d\b/.test(msg)
  ) {
    return "Não foi possível conectar ao servidor de WhatsApp. Tente novamente em alguns instantes.";
  }
  if (
    lower.includes("file too large") ||
    lower.includes("payload too large") ||
    lower.includes("413") ||
    lower.includes("request entity too large")
  ) {
    return "O arquivo é muito grande para o WhatsApp. Tente um arquivo menor.";
  }
  if (lower.includes("instance") && (lower.includes("not found") || lower.includes("does not exist"))) {
    return "Instância do WhatsApp não encontrada. Verifique a configuração em Instâncias.";
  }
  if (lower.includes("evolution api não configurada")) {
    return "O servidor de WhatsApp ainda não foi configurado. Contate o administrador.";
  }
  // Passthrough for our own validation strings that are already friendly
  if (
    msg &&
    !msg.startsWith("{") &&
    !msg.startsWith("[") &&
    msg.length < 200 &&
    !/HTTP\s+\d{3}/i.test(msg)
  ) {
    return msg;
  }
  return "Não foi possível enviar a mensagem. Tente novamente ou contate o suporte.";
}
