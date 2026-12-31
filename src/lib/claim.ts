type Conv = { status?: string | null; assigned_user_id?: string | null; is_group?: boolean | null } | null | undefined;

/** Conversa sem dono que alguém pode pegar. Grupo não tem dono por padrão: só quando está pendente. */
export const canClaim = (c: Conv) =>
  !!c && !c.assigned_user_id && (c.status === "pending" || (c.status === "open" && !c.is_group));

/** Pendente que transferiram para a pessoa: já é dela, falta começar. */
export const canStart = (c: Conv, me: string | null | undefined) => !!c && !!me && c.assigned_user_id === me && c.status === "pending";

/** Responder a uma pendente sem dono já é pegar o atendimento. */
export const claimsOnReply = (c: Conv) => !!c && !c.assigned_user_id && !c.is_group && c.status === "pending";

/** Responder a uma fechada reabre. O responsável continua; sem responsável, fica com quem respondeu (menos em grupo). */
export const reopensOnReply = (c: Conv) => c?.status === "closed";
export const claimsOnReopen = (c: Conv) => reopensOnReply(c) && !c?.assigned_user_id && !c?.is_group;

/** O que a faixa da conversa fechada promete, igual ao que o envio faz. */
export function reopenHint(c: Conv, me: string | null | undefined, ownerName: string | undefined): string {
  if (claimsOnReopen(c)) return "Enviar uma mensagem reabre e deixa você como responsável.";
  if (c?.assigned_user_id && c.assigned_user_id !== me)
    return `Enviar uma mensagem reabre, e ela continua com ${ownerName ?? "outro atendente"}.`;
  return "Enviar uma mensagem reabre a conversa.";
}
