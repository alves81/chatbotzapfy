// Limite de texto por mensagem aceito pelo servidor (sendInboxMessage e agendamentos).
export const MESSAGE_MAX = 4000;
const WARN_FROM = 3800;

const n = (v: number) => v.toLocaleString("pt-BR");

/** Aviso do campo de digitar: nada até perto do limite; acima dele, quanto tirar. */
export function lengthNotice(text: string): { over: boolean; text: string } | null {
  const size = text.trim().length;
  if (size > MESSAGE_MAX) {
    const extra = size - MESSAGE_MAX;
    return {
      over: true,
      text: `Texto longo demais: ${n(size)} de ${n(MESSAGE_MAX)} caracteres. Tire ${n(extra)} ou divida em mais de uma mensagem.`,
    };
  }
  return size >= WARN_FROM ? { over: false, text: `${n(size)} de ${n(MESSAGE_MAX)} caracteres` } : null;
}
