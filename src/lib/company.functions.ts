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

/* -------------------------------------------------------------------------- */
/*  Gestão de empresas (super admin cria/edita todas; admin edita a sua)       */
/* -------------------------------------------------------------------------- */

async function loadProfile(context: any) {
  const { data } = await context.supabase
    .from("users")
    .select("id, role, company_id")
    .eq("id", String(context.userId))
    .maybeSingle();
  if (!data) throw new Error("Perfil não encontrado");
  return data as { id: string; role: string; company_id: string | null };
}

export const listCompanies = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const me = await loadProfile(context);
    if (!["super_admin", "admin"].includes(me.role)) throw new Error("Sem permissão");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let q = supabaseAdmin
      .from("companies")
      .select("id, name, cnpj, address, logo_url, plan, created_at")
      .order("name");
    if (me.role !== "super_admin") q = q.eq("id", me.company_id ?? "");
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return { companies: data ?? [], role: me.role, myCompanyId: me.company_id };
  });

export const createCompany = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    companySchema.extend({ plan: z.string().trim().max(30).optional() }).parse(input)
  )
  .handler(async ({ data, context }) => {
    const me = await loadProfile(context);
    if (me.role !== "super_admin") throw new Error("Apenas o super administrador pode criar empresas");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error } = await supabaseAdmin
      .from("companies")
      .insert({
        name: data.name,
        cnpj: data.cnpj || null,
        address: data.address || null,
        logo_url: data.logo_url || null,
        ...(data.plan ? { plan: data.plan } : {}),
      })
      .select("id, name, cnpj, address, logo_url, plan, created_at")
      .single();
    if (error) throw new Error(error.message);
    return created;
  });

export const updateCompany = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    companySchema
      .extend({ id: z.string().uuid(), plan: z.string().trim().max(30).optional() })
      .parse(input)
  )
  .handler(async ({ data, context }) => {
    const me = await loadProfile(context);
    if (!["super_admin", "admin"].includes(me.role)) throw new Error("Sem permissão");
    if (me.role === "admin" && data.id !== me.company_id)
      throw new Error("Sem permissão: você só pode editar a sua empresa");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: updated, error } = await supabaseAdmin
      .from("companies")
      .update({
        name: data.name,
        cnpj: data.cnpj || null,
        address: data.address || null,
        logo_url: data.logo_url || null,
        ...(me.role === "super_admin" && data.plan ? { plan: data.plan } : {}),
      })
      .eq("id", data.id)
      .select("id, name, cnpj, address, logo_url, plan, created_at")
      .single();
    if (error) throw new Error(error.message);
    return updated;
  });
