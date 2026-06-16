import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const companySchema = z.object({
  name: z.string().trim().min(2).max(120),
  cnpj: z.string().trim().max(20).optional().nullable(),
  address: z.string().trim().max(255).optional().nullable(),
  logo_url: z.string().trim().url().max(500).optional().nullable(),
});

export const getMyCompany = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: profile } = await context.supabase
      .from("users")
      .select("company_id, role")
      .eq("id", String(context.userId))
      .maybeSingle();
    if (!profile || !profile.company_id) throw new Error("Perfil não encontrado");
    const { data, error } = await context.supabase
      .from("companies")
      .select("id, name, cnpj, address, logo_url, plan, created_at")
      .eq("id", profile.company_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { company: data, role: profile.role };
  });

export const updateMyCompany = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => companySchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: profile } = await context.supabase
      .from("users")
      .select("company_id, role")
      .eq("id", String(context.userId))
      .maybeSingle();
    if (!profile || !profile.company_id) throw new Error("Perfil não encontrado");
    if (!["super_admin", "admin"].includes(profile.role))
      throw new Error("Apenas administradores podem editar a empresa");

    const { data: updated, error } = await context.supabase
      .from("companies")
      .update({
        name: data.name,
        cnpj: data.cnpj || null,
        address: data.address || null,
        logo_url: data.logo_url || null,
      })
      .eq("id", profile.company_id)
      .select("id, name, cnpj, address, logo_url, plan")
      .single();
    if (error) throw new Error(error.message);
    return updated;
  });
