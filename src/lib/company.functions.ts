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

const FIELD_LABELS: Record<string, string> = {
  name: "Nome",
  cnpj: "CNPJ",
  address: "Endereço",
  logo_url: "Logo",
  plan: "Plano",
};

type Change = { field: string; label: string; from: string | null; to: string | null };

function diffCompany(before: Record<string, any>, after: Record<string, any>): Change[] {
  const out: Change[] = [];
  for (const key of Object.keys(FIELD_LABELS)) {
    if (!(key in after)) continue;
    const from = before?.[key] ?? null;
    const to = after[key] ?? null;
    if ((from ?? null) !== (to ?? null)) {
      out.push({ field: key, label: FIELD_LABELS[key], from: from ?? null, to: to ?? null });
    }
  }
  return out;
}

async function logCompanyChange(opts: {
  admin: any;
  actorId: string;
  actorCompanyId: string | null;
  companyId: string;
  action: "company_created" | "company_updated";
  companyName: string;
  changes: Change[];
}) {
  await opts.admin.from("activity_logs").insert({
    company_id: opts.actorCompanyId ?? opts.companyId,
    user_id: opts.actorId,
    action: opts.action,
    entity_type: "company",
    entity_id: opts.companyId,
    details: { company_name: opts.companyName, changes: opts.changes },
  });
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

    const { data: dup } = await supabaseAdmin
      .from("companies")
      .select("id")
      .ilike("name", data.name)
      .maybeSingle();
    if (dup) throw new Error("Já existe uma empresa com esse nome");

    if (data.cnpj) {
      const { data: dupDoc } = await supabaseAdmin
        .from("companies")
        .select("id")
        .eq("cnpj", data.cnpj)
        .maybeSingle();
      if (dupDoc) throw new Error("Já existe uma empresa com esse CNPJ");
    }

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

    await logCompanyChange({
      admin: supabaseAdmin,
      actorId: me.id,
      actorCompanyId: me.company_id,
      companyId: created.id,
      action: "company_created",
      companyName: created.name,
      changes: diffCompany({}, created),
    });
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
    const { data: before } = await supabaseAdmin
      .from("companies")
      .select("id, name, cnpj, address, logo_url, plan")
      .eq("id", data.id)
      .maybeSingle();
    if (!before) throw new Error("Empresa não encontrada");

    const patch = {
      name: data.name,
      cnpj: data.cnpj || null,
      address: data.address || null,
      logo_url: data.logo_url || null,
      ...(me.role === "super_admin" && data.plan ? { plan: data.plan } : {}),
    };

    const { data: updated, error } = await supabaseAdmin
      .from("companies")
      .update(patch)
      .eq("id", data.id)
      .select("id, name, cnpj, address, logo_url, plan, created_at")
      .single();
    if (error) throw new Error(error.message);

    const changes = diffCompany(before, patch);
    if (changes.length) {
      await logCompanyChange({
        admin: supabaseAdmin,
        actorId: me.id,
        actorCompanyId: me.company_id,
        companyId: data.id,
        action: "company_updated",
        companyName: updated.name,
        changes,
      });
    }
    return { company: updated, changes };
  });

/** Histórico de criação/edição de empresas (auditoria). */
export const listCompanyAudit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const me = await loadProfile(context);
    if (!["super_admin", "admin"].includes(me.role)) throw new Error("Sem permissão");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let q = supabaseAdmin
      .from("activity_logs")
      .select("id, action, entity_id, user_id, details, created_at")
      .eq("entity_type", "company")
      .order("created_at", { ascending: false })
      .limit(50);
    if (me.role !== "super_admin") q = q.eq("entity_id", me.company_id ?? "");
    const { data, error } = await q;
    if (error) throw new Error(error.message);

    const rows = data ?? [];
    const ids = [...new Set(rows.map((r: any) => r.user_id).filter(Boolean))];
    let names: Record<string, string> = {};
    if (ids.length) {
      const { data: users } = await supabaseAdmin.from("users").select("id, name, email").in("id", ids);
      names = Object.fromEntries((users ?? []).map((u: any) => [u.id, u.name || u.email]));
    }
    return rows.map((r: any) => ({
      id: r.id,
      action: r.action,
      company_id: r.entity_id,
      company_name: r.details?.company_name ?? null,
      changes: (r.details?.changes ?? []) as Change[],
      actor: r.user_id ? names[r.user_id] ?? "—" : "—",
      created_at: r.created_at,
    }));
  });

