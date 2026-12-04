// Checagem de papel no servidor. O menu esconde telas, mas só isto (e a RLS) protege as server functions.
export type AppRole = "super_admin" | "admin" | "supervisor" | "operator";

export const MANAGER_ROLES: AppRole[] = ["super_admin", "admin", "supervisor"];
export const ADMIN_ROLES: AppRole[] = ["super_admin", "admin"];

export async function requireRole(
  supabase: any,
  userId: string,
  roles: readonly AppRole[],
): Promise<{ company_id: string; role: AppRole }> {
  const { data } = await supabase.from("users").select("company_id, role").eq("id", userId).maybeSingle();
  if (!data?.company_id) throw new Error("Perfil não encontrado");
  if (!roles.includes(data.role)) throw new Error("Sem permissão");
  return data as { company_id: string; role: AppRole };
}
