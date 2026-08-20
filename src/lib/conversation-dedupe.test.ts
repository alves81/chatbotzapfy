import { describe, expect, it } from "vitest";
import { ensureConversation, isUniqueViolation } from "./conversation-dedupe";

type Row = { id: string; company_id: string; instance_id: string; contact_id: string; created_at: string };

/** In-memory stand-in for the Supabase client with the unique index enforced. */
function makeFakeClient(rows: Row[] = []) {
  let seq = rows.length;
  const client = {
    inserts: 0,
    from(table: string) {
      if (table !== "conversations") throw new Error("unexpected table " + table);
      const filters: Record<string, string> = {};
      const builder: any = {
        select: () => builder,
        eq: (col: string, val: string) => {
          filters[col] = val;
          return builder;
        },
        order: () => builder,
        limit: async () => ({
          data: rows.filter((r) => Object.entries(filters).every(([k, v]) => (r as any)[k] === v)),
        }),
        insert: (values: any) => {
          client.inserts++;
          const clash = rows.some(
            (r) =>
              r.company_id === values.company_id &&
              r.instance_id === values.instance_id &&
              r.contact_id === values.contact_id,
          );
          const done = {
            select: () => done,
            single: async () => {
              if (clash) {
                return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
              }
              seq++;
              const row: Row = { ...values, id: `conv-${seq}`, created_at: new Date(Date.now() + seq).toISOString() };
              rows.push(row);
              return { data: { id: row.id }, error: null };
            },
          };
          return done;
        },
      };
      return builder;
    },
  };
  return { client, rows };
}

const key = { company_id: "co1", instance_id: "inst1", contact_id: "ct1" };

describe("ensureConversation", () => {
  it("creates the conversation when none exists", async () => {
    const { client, rows } = makeFakeClient();
    const res = await ensureConversation(client, key, { status: "open" });
    expect(res.created).toBe(true);
    expect(rows).toHaveLength(1);
  });

  it("reuses the existing conversation instead of creating a duplicate", async () => {
    const { client, rows } = makeFakeClient();
    const first = await ensureConversation(client, key);
    const second = await ensureConversation(client, key);
    expect(second.id).toBe(first.id);
    expect(second.created).toBe(false);
    expect(rows).toHaveLength(1);
  });

  it("converges on one row under concurrent webhook updates", async () => {
    const { client, rows } = makeFakeClient();
    const results = await Promise.all(
      Array.from({ length: 10 }, () => ensureConversation(client, key)),
    );
    const ids = new Set(results.map((r) => r.id));
    expect(ids.size).toBe(1);
    expect(rows).toHaveLength(1);
  });

  it("keeps conversations separate per instance", async () => {
    const { client, rows } = makeFakeClient();
    await ensureConversation(client, key);
    await ensureConversation(client, { ...key, instance_id: "inst2" });
    expect(rows).toHaveLength(2);
  });

  it("returns the oldest row when duplicates already exist in the database", async () => {
    const old: Row = { id: "old", created_at: "2024-01-01T00:00:00Z", ...key };
    const { client } = makeFakeClient([old]);
    const res = await ensureConversation(client, key);
    expect(res.id).toBe("old");
  });

  it("detects unique violations by code and by message", () => {
    expect(isUniqueViolation({ code: "23505" })).toBe(true);
    expect(isUniqueViolation({ message: "conversations_unique_contact_instance" })).toBe(true);
    expect(isUniqueViolation({ code: "42501" })).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
  });
});
