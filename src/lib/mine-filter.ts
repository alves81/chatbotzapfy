/** Filtro do PostgREST: as da pessoa e as pendentes que ainda não têm responsável. As de outro atendente ficam de fora. */
export const mineOrUnownedPending = (userId: string) =>
  `assigned_user_id.eq.${userId},and(status.eq.pending,assigned_user_id.is.null)`;
