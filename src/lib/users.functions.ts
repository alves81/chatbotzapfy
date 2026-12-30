import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { banDuration } from "@/lib/access";

const roleSchema = z.enum(["super_admin", "admin", "supervisor", "operator"]);
const SUB_ROLES = ["operator", "supervisor"] as const;

type Ctx = { supabase: any; userId: string };
type Me = { id: string; role: string; company_id: string | null };

async function loadMe(ctx: Ctx): Promise<Me> {
  const { data, error } = await ctx.supabase
    .from("users")
    .select("id, role, company_id")
    .eq("id", String(ctx.userId))
    .maybeSingle();
  if (error || !data) throw new Error("Perfil não encontrado");
  return data as Me;
}

function canManage(me: Me) {
  return me.role === "super_admin" || me.role === "admin";
}

/**
 * Server-side authorization gate. An admin may only touch users that:
 *  - belong to the same company,
 *  - were created by himself (created_by = admin id),
 *  - have role operator/supervisor.
 * Super admin may touch anyone.
 */
async function assertCanManageTarget(me: Me, targetId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: target } = await supabaseAdmin
    .from("users")
    .select("id, role, company_id, created_by")
    .eq("id", targetId)
    .maybeSingle();
  if (!target) throw new Error("Usuário não encontrado");
  if (me.role === "super_admin") return target;
  if (me.role !== "admin") throw new Error("Sem permissão");
  if (target.company_id !== me.company_id) throw new Error("Sem permissão");
  if ((target as any).created_by !== me.id) throw new Error("Sem permissão: usuário não é seu subordinado");
  if (!SUB_ROLES.includes(target.role as any)) throw new Error("Sem permissão");
  return target;
}

export const listUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const me = await loadMe(context as any);
    if (!canManage(me)) throw new Error("Sem permissão");
    let q = context.supabase
      .from("users")
      .select(
        "id, name, email, role, is_active, avatar_url, company_id, created_by, created_at, companies(name)"
      )
      .order("created_at", { ascending: false });
    if (me.role !== "super_admin") {
      q = q
        .eq("company_id", me.company_id ?? "")
        .eq("created_by", me.id)
        .in("role", SUB_ROLES as unknown as string[]);
    }
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: withMfa, error: mfaError } = await supabaseAdmin.rpc("users_with_mfa");
    if (mfaError) throw new Error(mfaError.message);
    const mfa = new Set(withMfa ?? []);
    return { users: (data ?? []).map((u) => ({ ...u, mfa: mfa.has(u.id) })), me };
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

    if (me.role === "admin" && !SUB_ROLES.includes(data.role as any))
      throw new Error("Admin só pode criar usuários Atendente ou Supervisor");

    if (me.role === "admin" && data.company_id && data.company_id !== me.company_id)
      throw new Error("Sem permissão: você só pode vincular usuários à sua própria empresa");

    const company_id = me.role === "super_admin" ? data.company_id || me.company_id : me.company_id;
    if (!company_id) throw new Error("Empresa inválida");

    if (me.role === "super_admin") {
      const { supabaseAdmin: adminCheck } = await import("@/integrations/supabase/client.server");
      const { data: comp } = await adminCheck
        .from("companies")
        .select("id")
        .eq("id", company_id)
        .maybeSingle();
      if (!comp) throw new Error("Empresa não encontrada");
    }


    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { name: data.name },
    });
    if (error) throw new Error(error.message);
    if (!created.user) throw new Error("Falha ao criar usuário");

    await supabaseAdmin
      .from("users")
      .update({
        name: data.name,
        role: data.role,
        company_id,
        is_active: true,
        created_by: me.id,
      })
      .eq("id", created.user.id);

    return { id: created.user.id };
  });

const updateSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(120).optional(),
  role: roleSchema.optional(),
  is_active: z.boolean().optional(),
  company_id: z.string().uuid().optional(),
});

export const updateUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => updateSchema.parse(input))
  .handler(async ({ data, context }) => {
    const me = await loadMe(context as any);
    if (!canManage(me)) throw new Error("Sem permissão");
    if (data.id === me.id && data.is_active === false)
      throw new Error("Não é possível desativar a si mesmo");
    if (data.id === me.id && data.role && data.role !== me.role)
      throw new Error("Não é possível alterar o próprio papel");

    const target = await assertCanManageTarget(me, data.id);

    if (me.role === "admin") {
      if (data.role !== undefined && !SUB_ROLES.includes(data.role as any))
        throw new Error("Admin só pode definir papéis Atendente ou Supervisor");
      if (data.company_id !== undefined && data.company_id !== me.company_id)
        throw new Error("Sem permissão: você só pode vincular usuários à sua própria empresa");
    }

    const patch: { name?: string; role?: string; is_active?: boolean; company_id?: string } = {};
    if (data.name !== undefined) patch.name = data.name;
    if (data.role !== undefined) patch.role = data.role;
    if (data.is_active !== undefined) patch.is_active = data.is_active;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (data.company_id !== undefined && data.company_id !== (target as any).company_id) {
      if (me.role !== "super_admin")
        throw new Error("Apenas o super administrador pode mover usuários entre empresas");
      const { data: comp } = await supabaseAdmin
        .from("companies")
        .select("id")
        .eq("id", data.company_id)
        .maybeSingle();
      if (!comp) throw new Error("Empresa não encontrada");
      patch.company_id = data.company_id;
    }

    if (data.is_active !== undefined) {
      const { error: banError } = await supabaseAdmin.auth.admin.updateUserById(data.id, {
        ban_duration: banDuration(data.is_active),
      });
      if (banError) throw new Error(banError.message);
    }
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
    await assertCanManageTarget(me, data.id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.id, {
      password: data.password,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Para quem perdeu o celular: volta a entrar só com a senha e pode ativar de novo. */
export const disableUserMfa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const me = await loadMe(context as any);
    if (!canManage(me)) throw new Error("Sem permissão");
    if (data.id === me.id) throw new Error("Para a sua conta, use a opção no seu nome, no menu lateral.");
    await assertCanManageTarget(me, data.id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: list, error } = await supabaseAdmin.auth.admin.mfa.listFactors({ userId: data.id });
    if (error) throw new Error(error.message);
    for (const f of list.factors) {
      const { error: delError } = await supabaseAdmin.auth.admin.mfa.deleteFactor({ userId: data.id, id: f.id });
      if (delError) throw new Error(delError.message);
    }
    return { ok: true };
  });

export const deleteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const me = await loadMe(context as any);
    if (!canManage(me)) throw new Error("Sem permissão");
    if (data.id === me.id) throw new Error("Não é possível remover a si mesmo");
    await assertCanManageTarget(me, data.id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listCompaniesForSelect = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const me = await loadMe(context as any);
    if (!canManage(me)) return [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let q = supabaseAdmin.from("companies").select("id, name").order("name");
    if (me.role !== "super_admin") q = q.eq("id", me.company_id ?? "");
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return data ?? [];
  });


/* -------------------------------------------------------------------------- */
/*  Vínculo de instâncias por usuário                                         */
/* -------------------------------------------------------------------------- */

/**
 * Instâncias que o gestor logado pode oferecer a um subordinado.
 * Super admin: todas. Admin: as da sua empresa que estão livres, são dele
 * ou já estão com algum subordinado seu.
 */
async function loadManageableInstances(me: Me) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let q = supabaseAdmin
    .from("instances")
    .select("id, name, status, phone_number, company_id, assigned_user_id")
    .order("name");
  if (me.role !== "super_admin") q = q.eq("company_id", me.company_id ?? "");
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  if (me.role === "super_admin") return rows;

  const { data: subs } = await supabaseAdmin
    .from("users")
    .select("id")
    .eq("created_by", me.id)
    .eq("company_id", me.company_id ?? "");
  const allowed = new Set<string>([me.id, ...(subs ?? []).map((s: any) => s.id)]);
  return rows.filter((i: any) => !i.assigned_user_id || allowed.has(i.assigned_user_id));
}

export const listUserInstances = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const me = await loadMe(context as any);
    if (!canManage(me)) throw new Error("Sem permissão");
    await assertCanManageTarget(me, data.id);
    const instances = await loadManageableInstances(me);
    return {
      instances: instances.map((i: any) => ({
        id: i.id,
        name: i.name,
        status: i.status,
        phone_number: i.phone_number,
        linked: i.assigned_user_id === data.id,
      })),
    };
  });

export const setUserInstances = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), instanceIds: z.array(z.string().uuid()).max(200) }).parse(input)
  )
  .handler(async ({ data, context }) => {
    const me = await loadMe(context as any);
    if (!canManage(me)) throw new Error("Sem permissão");
    const target = await assertCanManageTarget(me, data.id);

    const manageable = await loadManageableInstances(me);
    const manageableIds = new Set(manageable.map((i: any) => i.id));
    for (const id of data.instanceIds) {
      if (!manageableIds.has(id)) throw new Error("Instância fora do seu alcance");
    }
    // instância precisa ser da mesma empresa do usuário alvo
    for (const inst of manageable as any[]) {
      if (data.instanceIds.includes(inst.id) && inst.company_id !== target.company_id)
        throw new Error("Instância de outra empresa");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const toUnlink = (manageable as any[])
      .filter((i) => i.assigned_user_id === data.id && !data.instanceIds.includes(i.id))
      .map((i) => i.id);

    if (toUnlink.length) {
      const { error } = await supabaseAdmin
        .from("instances")
        .update({ assigned_user_id: null })
        .in("id", toUnlink);
      if (error) throw new Error(error.message);
    }
    if (data.instanceIds.length) {
      const { error } = await supabaseAdmin
        .from("instances")
        .update({ assigned_user_id: data.id })
        .in("id", data.instanceIds);
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });
