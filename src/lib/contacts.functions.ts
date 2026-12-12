import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MANAGER_ROLES, requireRole } from "@/lib/authz";
import { phoneKey, phoneVariants, pickByPhone } from "./phone";

export function normalizePhone(input: string): string {
  const s = String(input || "").trim();
  const hasPlus = s.startsWith("+");
  const digits = s.replace(/\D+/g, "");
  return hasPlus ? `+${digits}` : digits;
}

const phoneSchema = z
  .string()
  .trim()
  .transform(normalizePhone)
  .refine((v) => {
    const d = v.replace(/\D/g, "");
    return d.length >= 8 && d.length <= 20;
  }, "Telefone inválido");

const contactBase = {
  name: z.string().trim().min(1, "Nome obrigatório").max(120),
  phone: phoneSchema,
  email: z.string().trim().email("E-mail inválido").max(160).optional().or(z.literal("")),
  cpf_cnpj: z.string().trim().max(20).optional().or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().max(40).optional().or(z.literal("")),
  company_name: z.string().trim().max(160).optional().or(z.literal("")),
  birth_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida").optional().or(z.literal("")),
  notes: z.string().trim().max(2000).optional().or(z.literal("")),
  username: z.string().trim().max(120).optional().or(z.literal("")),
  bsuid: z.string().trim().max(120).optional().or(z.literal("")),
};

const createSchema = z.object({
  ...contactBase,
  tag_ids: z.array(z.string().uuid()).max(50).optional(),
  custom_values: z.record(z.string().uuid(), z.string().max(2000)).optional(),
});

const updateSchema = createSchema.extend({ id: z.string().uuid() });

const listSchema = z.object({
  search: z.string().trim().max(120).optional(),
  tag_id: z.string().uuid().optional(),
  page: z.number().int().min(1).max(10000).default(1),
  page_size: z.number().int().min(1).max(100).default(25),
});

async function getProfile(supabase: any, userId: string) {
  const { data, error } = await supabase
    .from("users")
    .select("company_id, role")
    .eq("id", userId)
    .maybeSingle();
  if (error || !data?.company_id) throw new Error("Perfil não encontrado");
  return data as { company_id: string; role: string };
}

function emptyToNull<T extends Record<string, any>>(obj: T): T {
  const out: any = { ...obj };
  for (const k of Object.keys(out)) if (out[k] === "") out[k] = null;
  return out;
}

export const listContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => listSchema.parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    const from = (data.page - 1) * data.page_size;
    const to = from + data.page_size - 1;

    let q = context.supabase
      .from("contacts")
      .select("id, name, phone, email, city, state, company_name, created_at", { count: "exact" })
      .eq("company_id", profile.company_id)
      .order("created_at", { ascending: false })
      .range(from, to);

    if (data.search) {
      const s = data.search.replace(/[%_]/g, "");
      q = q.or(`name.ilike.%${s}%,phone.ilike.%${s}%,email.ilike.%${s}%`);
    }

    let contactIdsByTag: string[] | null = null;
    if (data.tag_id) {
      const { data: ct, error: ctErr } = await context.supabase
        .from("contact_tags")
        .select("contact_id")
        .eq("company_id", profile.company_id)
        .eq("tag_id", data.tag_id);
      if (ctErr) throw new Error(ctErr.message);
      contactIdsByTag = (ct ?? []).map((r: any) => r.contact_id);
      if (contactIdsByTag.length === 0) return { rows: [], total: 0 };
      q = q.in("id", contactIdsByTag);
    }

    const { data: rows, error, count } = await q;
    if (error) throw new Error(error.message);

    // load tags per contact
    const ids = (rows ?? []).map((r: any) => r.id);
    let tagsByContact: Record<string, { id: string; name: string; color: string }[]> = {};
    if (ids.length) {
      const { data: links } = await context.supabase
        .from("contact_tags")
        .select("contact_id, tag:tags(id, name, color)")
        .in("contact_id", ids);
      for (const l of links ?? []) {
        const arr = tagsByContact[(l as any).contact_id] ?? [];
        if ((l as any).tag) arr.push((l as any).tag);
        tagsByContact[(l as any).contact_id] = arr;
      }
    }

    return {
      rows: (rows ?? []).map((r: any) => ({ ...r, tags: tagsByContact[r.id] ?? [] })),
      total: count ?? 0,
    };
  });

export const getContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    const { data: c, error } = await context.supabase
      .from("contacts")
      .select("*")
      .eq("company_id", profile.company_id)
      .eq("id", data.id)
      .maybeSingle();
    if (error || !c) throw new Error("Contato não encontrado");
    const { data: tagLinks } = await context.supabase
      .from("contact_tags")
      .select("tag_id")
      .eq("contact_id", data.id);
    const { data: values } = await context.supabase
      .from("contact_custom_values")
      .select("custom_field_id, value")
      .eq("contact_id", data.id);
    return {
      contact: c,
      tag_ids: (tagLinks ?? []).map((t: any) => t.tag_id),
      custom_values: Object.fromEntries((values ?? []).map((v: any) => [v.custom_field_id, v.value])),
    };
  });

async function syncTags(supabase: any, companyId: string, contactId: string, tagIds: string[] | undefined) {
  if (!tagIds) return;
  await supabase.from("contact_tags").delete().eq("contact_id", contactId);
  if (tagIds.length) {
    await supabase
      .from("contact_tags")
      .insert(tagIds.map((tag_id) => ({ company_id: companyId, contact_id: contactId, tag_id })));
  }
}

async function syncCustomValues(
  supabase: any,
  companyId: string,
  contactId: string,
  values: Record<string, string> | undefined,
) {
  if (!values) return;
  await supabase.from("contact_custom_values").delete().eq("contact_id", contactId);
  const rows = Object.entries(values)
    .filter(([, v]) => v && v.length > 0)
    .map(([custom_field_id, value]) => ({
      company_id: companyId,
      contact_id: contactId,
      custom_field_id,
      value,
    }));
  if (rows.length) await supabase.from("contact_custom_values").insert(rows);
}

export const createContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => createSchema.parse(input))
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    const { tag_ids, custom_values, ...rest } = data;
    const payload = emptyToNull({ ...rest, company_id: profile.company_id });
    const { data: same } = await context.supabase
      .from("contacts")
      .select("name")
      .eq("company_id", profile.company_id)
      .in("phone", phoneVariants(rest.phone))
      .limit(1);
    if (same?.length) throw new Error(`Já existe um contato com este telefone: ${same[0].name}`);
    const { data: inserted, error } = await context.supabase
      .from("contacts")
      .insert(payload)
      .select("id")
      .single();
    if (error) {
      if ((error as any).code === "23505") throw new Error("Já existe um contato com este telefone");
      throw new Error(error.message);
    }
    await syncTags(context.supabase, profile.company_id, inserted.id, tag_ids);
    await syncCustomValues(context.supabase, profile.company_id, inserted.id, custom_values);
    return { id: inserted.id };
  });

export const updateContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => updateSchema.parse(input))
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    const { id, tag_ids, custom_values, ...rest } = data;
    const payload = emptyToNull(rest);
    const { error } = await context.supabase
      .from("contacts")
      .update(payload)
      .eq("id", id)
      .eq("company_id", profile.company_id);
    if (error) {
      if ((error as any).code === "23505") throw new Error("Já existe um contato com este telefone");
      throw new Error(error.message);
    }
    await syncTags(context.supabase, profile.company_id, id, tag_ids);
    await syncCustomValues(context.supabase, profile.company_id, id, custom_values);
    return { id };
  });

export const deleteContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => ({ id: z.string().uuid().parse(input.id) }))
  .handler(async ({ data, context }) => {
    const profile = await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { error } = await context.supabase
      .from("contacts")
      .delete()
      .eq("id", data.id)
      .eq("company_id", profile.company_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const bulkIdsSchema = z.array(z.string().uuid()).min(1).max(500);

/** Aplica ou retira uma tag de vários contatos da empresa de uma vez. */
export const bulkTagContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ ids: bulkIdsSchema, tag_id: z.string().uuid(), mode: z.enum(["add", "remove"]) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));
    const { data: owned, error: ownErr } = await context.supabase
      .from("contacts")
      .select("id")
      .eq("company_id", profile.company_id)
      .in("id", data.ids);
    if (ownErr) throw new Error(ownErr.message);
    const ids = (owned ?? []).map((r: any) => r.id as string);
    if (!ids.length) return { count: 0 };
    if (data.mode === "add") {
      const { error } = await context.supabase.from("contact_tags").upsert(
        ids.map((contact_id) => ({ company_id: profile.company_id, contact_id, tag_id: data.tag_id })),
        { onConflict: "contact_id,tag_id", ignoreDuplicates: true },
      );
      if (error) throw new Error(error.message);
    } else {
      const { error } = await context.supabase
        .from("contact_tags")
        .delete()
        .eq("tag_id", data.tag_id)
        .in("contact_id", ids);
      if (error) throw new Error(error.message);
    }
    return { count: ids.length };
  });

/** Exclui vários contatos da empresa (mesmas regras de deleteContact). */
export const bulkDeleteContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ ids: bulkIdsSchema }).parse(input))
  .handler(async ({ data, context }) => {
    const profile = await requireRole(context.supabase, String(context.userId), MANAGER_ROLES);
    const { data: removed, error } = await context.supabase
      .from("contacts")
      .delete()
      .eq("company_id", profile.company_id)
      .in("id", data.ids)
      .select("id");
    if (error) throw new Error(error.message);
    return { count: (removed ?? []).length };
  });

const importRowSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(1),
  email: z.string().trim().max(160).optional().or(z.literal("")),
  cpf_cnpj: z.string().trim().max(20).optional().or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().max(40).optional().or(z.literal("")),
  company_name: z.string().trim().max(160).optional().or(z.literal("")),
  birth_date: z.string().trim().optional().or(z.literal("")),
  notes: z.string().trim().max(2000).optional().or(z.literal("")),
});

const importSchema = z.object({
  rows: z.array(importRowSchema).min(1).max(5000),
  tag_ids: z.array(z.string().uuid()).max(20).optional(),
  update_existing: z.boolean().default(true),
});

export const bulkImportContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => importSchema.parse(input))
  .handler(async ({ data, context }) => {
    const profile = await getProfile(context.supabase, String(context.userId));

    // Normalize, validate phone, dedupe within payload
    const seen = new Set<string>();
    const cleaned: any[] = [];
    let invalid = 0;
    let duplicatedInFile = 0;
    for (const r of data.rows) {
      const phone = normalizePhone(r.phone);
      if (phone.length < 8 || phone.length > 20) {
        invalid++;
        continue;
      }
      const key = phoneKey(phone);
      if (seen.has(key)) {
        duplicatedInFile++;
        continue;
      }
      seen.add(key);
      const birth =
        r.birth_date && /^\d{4}-\d{2}-\d{2}$/.test(r.birth_date) ? r.birth_date : null;
      cleaned.push(
        emptyToNull({
          company_id: profile.company_id,
          name: r.name,
          phone,
          email: r.email || "",
          cpf_cnpj: r.cpf_cnpj || "",
          city: r.city || "",
          state: r.state || "",
          company_name: r.company_name || "",
          birth_date: birth,
          notes: r.notes || "",
        }),
      );
    }

    if (cleaned.length === 0)
      return { created: 0, updated: 0, skipped: invalid + duplicatedInFile, invalid, duplicatedInFile };

    // Check existing, em qualquer formato do mesmo número. Em lotes: a lista vai na URL da consulta.
    const existingMap = new Map<string, string>();
    for (let i = 0; i < cleaned.length; i += 60) {
      const batch = cleaned.slice(i, i + 60);
      const { data: found, error } = await context.supabase
        .from("contacts")
        .select("id, phone")
        .eq("company_id", profile.company_id)
        .in("phone", batch.flatMap((c) => phoneVariants(c.phone)))
        .order("created_at", { ascending: true });
      if (error) throw new Error(error.message);
      for (const c of batch) {
        const match = pickByPhone((found ?? []).filter((f) => phoneKey(f.phone) === phoneKey(c.phone)), c.phone);
        if (match) existingMap.set(c.phone, match.id);
      }
    }

    const toInsert = cleaned.filter((c) => !existingMap.has(c.phone));
    const toUpdate = data.update_existing ? cleaned.filter((c) => existingMap.has(c.phone)) : [];

    let created = 0;
    let updated = 0;
    const insertedIds: string[] = [];

    // Insert in chunks
    const chunk = 500;
    for (let i = 0; i < toInsert.length; i += chunk) {
      const slice = toInsert.slice(i, i + chunk);
      const { data: ins, error } = await context.supabase
        .from("contacts")
        .insert(slice)
        .select("id, phone");
      if (error) throw new Error(error.message);
      created += ins?.length ?? 0;
      for (const row of ins ?? []) insertedIds.push((row as any).id);
    }

    for (const c of toUpdate) {
      const id = existingMap.get(c.phone)!;
      const { company_id, phone, ...rest } = c;
      const { error } = await context.supabase
        .from("contacts")
        .update(rest)
        .eq("id", id)
        .eq("company_id", profile.company_id);
      if (!error) updated++;
    }

    // Attach tags to all affected
    if (data.tag_ids && data.tag_ids.length) {
      const allIds = [...insertedIds, ...toUpdate.map((c) => existingMap.get(c.phone)!)];
      const links: any[] = [];
      for (const cid of allIds)
        for (const tag_id of data.tag_ids)
          links.push({ company_id: profile.company_id, contact_id: cid, tag_id });
      // ignore duplicate violations by inserting in chunks and catching
      for (let i = 0; i < links.length; i += 500) {
        const slice = links.slice(i, i + 500);
        await context.supabase.from("contact_tags").upsert(slice, {
          onConflict: "contact_id,tag_id",
          ignoreDuplicates: true,
        });
      }
    }

    return {
      created,
      updated,
      skipped: invalid + duplicatedInFile + (data.update_existing ? 0 : cleaned.length - toInsert.length),
      invalid,
      duplicatedInFile,
    };
  });
