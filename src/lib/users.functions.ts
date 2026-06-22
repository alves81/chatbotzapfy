import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const roleSchema = z.enum(["super_admin", "admin", "supervisor", "operator"]);

type Ctx = { supabase: any; userId: string };

async function loadMe(ctx: Ctx) {
  const { data, error } = await ctx.supabase
    .from("users")
    .select("id, role, company_id")
    .eq("id", String(ctx.userId))
    .maybeSingle();
  if (error || !data) throw new Error("Perfil não encontrado");
  return data as { id: string; role: string; company_id: string | null };
}

function canManage(me: { role: string }) {
  return me.role === "super_admin" || me.role === "admin";
}

export const listUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const me = await loadMe(context as any);
    if (!canManage(me)) throw new Error("Sem permissão");
    let q = context.supabase
      .from("users")
      .select("id, name, email, role, is_active, avatar_url, company_id, created_at, companies(name)")
      .order("created_at", { ascending: false });
    if (me.role !== "super_admin") q = q.eq("company_id", me.company_id ?? "");
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return { users: data ?? [], me };
  });

const inviteSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  role: roleSchema,
  password: z.string().min(6).max(72),
  company_id: z.string().uuid().nullable().optional(),
});

export const inviteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => inviteSchema.parse(input))
  .handler(async ({ data, context }) => {
    const me = await loadMe(context as any);
    if (!canManage(me)) throw new Error("Sem permissão");

    // Only super_admin can create super_admin or set arbitrary company
    if (data.role === "super_admin" && me.role !== "super_admin")
      throw new Error("Apenas super admin pode criar super admin");

    const company_id =
      me.role === "super_admin" && data.company_id ? data.company_id : me.company_id;
    if (!company_id) throw new Error("Empresa inválida");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Create auth user (handle_new_user trigger will insert into public.users)
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { name: data.name, role: data.role, company_id },
    });
    if (error) throw new Error(error.message);
    if (!created.user) throw new Error("Falha ao criar usuário");

    // Ensure final row reflects exactly requested role/company (trigger may differ on edge cases)
    await supabaseAdmin
      .from("users")
      .update({ name: data.name, role: data.role, company_id, is_active: true })
      .eq("id", created.user.id);

    return { id: created.user.id };
  });

const updateSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(120).optional(),
  role: roleSchema.optional(),
  is_active: z.boolean().optional(),
});

export const updateUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => updateSchema.parse(input))
  .handler(async ({ data, context }) => {
    const me = await loadMe(context as any);
    if (!canManage(me)) throw new Error("Sem permissão");
    if (data.id === me.id && data.is_active === false) throw new Error("Não é possível desativar a si mesmo");
    if (data.id === me.id && data.role && data.role !== me.role) throw new Error("Não é possível alterar o próprio papel");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: target, error: tErr } = await supabaseAdmin
      .from("users")
      .select("id, role, company_id")
      .eq("id", data.id)
      .maybeSingle();
    if (tErr || !target) throw new Error("Usuário não encontrado");

    if (me.role !== "super_admin") {
      if (target.company_id !== me.company_id) throw new Error("Sem permissão");
      if (target.role === "super_admin") throw new Error("Sem permissão");
      if (data.role === "super_admin") throw new Error("Apenas super admin pode atribuir super_admin");
    }

    const patch: { name?: string; role?: string; is_active?: boolean } = {};
    if (data.name !== undefined) patch.name = data.name;
    if (data.role !== undefined) patch.role = data.role;
    if (data.is_active !== undefined) patch.is_active = data.is_active;

    const { error } = await supabaseAdmin.from("users").update(patch).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const resetUserPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), password: z.string().min(6).max(72) }).parse(input)
  )
  .handler(async ({ data, context }) => {
    const me = await loadMe(context as any);
    if (!canManage(me)) throw new Error("Sem permissão");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: target } = await supabaseAdmin
      .from("users").select("id, role, company_id").eq("id", data.id).maybeSingle();
    if (!target) throw new Error("Usuário não encontrado");
    if (me.role !== "super_admin" && (target.company_id !== me.company_id || target.role === "super_admin"))
      throw new Error("Sem permissão");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.id, { password: data.password });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const me = await loadMe(context as any);
    if (!canManage(me)) throw new Error("Sem permissão");
    if (data.id === me.id) throw new Error("Não é possível remover a si mesmo");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: target } = await supabaseAdmin
      .from("users").select("id, role, company_id").eq("id", data.id).maybeSingle();
    if (!target) throw new Error("Usuário não encontrado");
    if (me.role !== "super_admin" && (target.company_id !== me.company_id || target.role === "super_admin"))
      throw new Error("Sem permissão");
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listCompaniesForSelect = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const me = await loadMe(context as any);
    if (me.role !== "super_admin") return [];
    const { data, error } = await context.supabase
      .from("companies").select("id, name").order("name");
    if (error) throw new Error(error.message);
    return data ?? [];
  });
