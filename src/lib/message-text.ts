const COORDINATES = /^-?\d{1,3}(\.\d+)?,-?\d{1,3}(\.\d+)?$/;

/** Link do mapa para uma localização gravada como "lat,long"; `null` se não for coordenada. */
export function mapUrl(content: string | null | undefined): string | null {
  return content && COORDINATES.test(content) ? `https://www.google.com/maps?q=${content}` : null;
}

/**
 * Troca por português claro o que foi gravado como código: "[mensagem não suportada: x]" e o
 * JSON cru do WhatsApp, guardado inteiro (ou cortado) nas mensagens anteriores a 12/12/2026.
 */
export function friendlyText(text: string): string {
  if (text.startsWith("[mensagem não disponível")) return "Mensagem não disponível. Veja no celular.";
  if (text.startsWith("[mensagem não suportada")) return "Mensagem não suportada. Veja no celular.";
  if (!/^\{"\w+(Message|ContextInfo)":/.test(text)) return text;
  const contact = text.match(/"contactMessage":\{"displayName":"([^"]+)"/)?.[1];
  if (contact) {
    const phone = text.match(/waid=(\d+)/)?.[1];
    return `Contato: ${contact}${phone ? ` · +${phone}` : ""}`;
  }
  const reaction = text.match(/^\{"reactionMessage":.*"text":"([^"]+)"/)?.[1];
  return reaction ? `Reagiu com ${reaction}` : "Mensagem não suportada. Veja no celular.";
}
