import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida");

export const listTags = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("tags")
      .select("id, name, color")
      .order("name");
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const createTag = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { name: string; color: string }) =>
    z.object({ name: z.string().trim().min(1).max(40), color: colorSchema }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: profile } = await context.supabase
      .from("users")
      .select("company_id")
      .eq("id", String(context.userId))
      .maybeSingle();
    if (!profile?.company_id) throw new Error("Perfil não encontrado");
    const { data: tag, error } = await context.supabase
      .from("tags")
      .insert({ company_id: profile.company_id, name: data.name, color: data.color })
      .select("id, name, color")
      .single();
    if (error) throw new Error(error.message);
    return tag;
  });

export const deleteTag = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    const { data: profile } = await context.supabase
      .from("users")
      .select("company_id")
      .eq("id", String(context.userId))
      .maybeSingle();
    if (!profile?.company_id) throw new Error("Perfil não encontrado");
    await context.supabase.from("contact_tags").delete().eq("tag_id", data.id);
    const { error } = await context.supabase
      .from("tags")
      .delete()
      .eq("id", data.id)
      .eq("company_id", profile.company_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
