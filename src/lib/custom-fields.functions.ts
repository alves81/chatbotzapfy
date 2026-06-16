import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const fieldTypes = ["text", "number", "date", "select"] as const;

export const listCustomFields = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("custom_fields")
      .select("id, name, field_key, field_type, options")
      .order("name");
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const createCustomField = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { name: string; field_type: string; options?: string[] }) =>
    z
      .object({
        name: z.string().trim().min(1).max(60),
        field_type: z.enum(fieldTypes),
        options: z.array(z.string().min(1).max(60)).max(50).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: profile } = await context.supabase
      .from("users")
      .select("company_id, role")
      .eq("id", String(context.userId))
      .maybeSingle();
    if (!profile?.company_id) throw new Error("Perfil não encontrado");
    if (!["super_admin", "admin", "supervisor"].includes(profile.role))
      throw new Error("Sem permissão");

    const field_key = data.name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40);

    const { data: created, error } = await context.supabase
      .from("custom_fields")
      .insert({
        company_id: profile.company_id,
        name: data.name,
        field_key,
        field_type: data.field_type,
        options: data.field_type === "select" ? data.options ?? [] : null,
      })
      .select("id, name, field_key, field_type, options")
      .single();
    if (error) throw new Error(error.message);
    return created;
  });

export const deleteCustomField = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    const { data: profile } = await context.supabase
      .from("users")
      .select("company_id, role")
      .eq("id", String(context.userId))
      .maybeSingle();
    if (!profile?.company_id) throw new Error("Perfil não encontrado");
    if (!["super_admin", "admin"].includes(profile.role)) throw new Error("Sem permissão");
    await context.supabase.from("contact_custom_values").delete().eq("custom_field_id", data.id);
    const { error } = await context.supabase
      .from("custom_fields")
      .delete()
      .eq("id", data.id)
      .eq("company_id", profile.company_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
