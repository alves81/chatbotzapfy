type Conv = { status?: string | null; assigned_user_id?: string | null; is_group?: boolean | null } | null | undefined;

/** Conversa sem dono que alguém pode pegar. Grupo não tem dono por padrão: só quando está pendente. */
export const canClaim = (c: Conv) =>
  !!c && !c.assigned_user_id && (c.status === "pending" || (c.status === "open" && !c.is_group));

/** Responder a uma pendente sem dono já é pegar o atendimento. */
export const claimsOnReply = (c: Conv) => !!c && !c.assigned_user_id && !c.is_group && c.status === "pending";
