import { describe, expect, it } from "vitest";
import { ensureConversation } from "./conversation-dedupe";

/**
 * Integration-style regression suite: simulates the webhook (inbound events)
 * and manual sending (Nova conversa / encaminhar) hitting the database at the
 * same time. The fake client enforces the unique index
 * `conversations_unique_contact_instance`, so any code path that skips the
 * dedupe helper would surface here as a duplicate row.
 */
type Row = {
  id: string;
  company_id: string;
  instance_id: string;
  contact_id: string;
  created_at: string;
  status?: string;
};

function makeDb(initial: Row[] = []) {
  const rows: Row[] = [...initial];
  let seq = rows.length;
  let inserts = 0;
  const client = {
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
        limit: async () => {
          // simulate network latency so racing callers interleave
          await new Promise((r) => setTimeout(r, 1));
          return {
            data: rows
              .filter((r) => Object.entries(filters).every(([k, v]) => (r as any)[k] === v))
              .sort((a, b) => a.created_at.localeCompare(b.created_at)),
          };
        },
        insert: (values: any) => {
          const done = {
            select: () => done,
            single: async () => {
              await new Promise((r) => setTimeout(r, 1));
              inserts++;
              const clash = rows.some(
                (r) =>
                  r.company_id === values.company_id &&
                  r.instance_id === values.instance_id &&
                  r.contact_id === values.contact_id,
              );
              if (clash) {
                return {
                  data: null,
                  error: { code: "23505", message: "duplicate key value violates unique constraint \"conversations_unique_contact_instance\"" },
                };
              }
              seq++;
              const row: Row = {
                ...values,
                id: `conv-${seq}`,
                created_at: new Date(1_700_000_000_000 + seq).toISOString(),
              };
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
  return { client, rows, stats: () => ({ inserts }) };
}

const key = { company_id: "co1", instance_id: "inst1", contact_id: "ct1" };

/** What the Evolution webhook does for each inbound event. */
const webhookEvent = (client: any) =>
  ensureConversation(client, key, { status: "pending" });

/** What manual sending (Nova conversa / encaminhar) does. */
const manualSend = (client: any) => ensureConversation(client, key, { status: "open" });

describe("no duplicate conversations under concurrency", () => {
  it("20 simultaneous webhook events produce a single conversation", async () => {
    const { client, rows } = makeDb();
    const results = await Promise.all(Array.from({ length: 20 }, () => webhookEvent(client)));
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect(rows).toHaveLength(1);
  });

  it("webhook and manual send racing converge on the same row", async () => {
    const { client, rows } = makeDb();
    const results = await Promise.all([
      webhookEvent(client),
      manualSend(client),
      webhookEvent(client),
      manualSend(client),
    ]);
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect(rows).toHaveLength(1);
    expect(results.filter((r) => r.created)).toHaveLength(1);
  });

  it("bursts across multiple contacts and instances stay isolated", async () => {
    const { client, rows } = makeDb();
    const keys = [
      key,
      { ...key, instance_id: "inst2" },
      { ...key, contact_id: "ct2" },
      { company_id: "co2", instance_id: "inst1", contact_id: "ct1" },
    ];
    await Promise.all(
      keys.flatMap((k) =>
        Array.from({ length: 5 }, () => ensureConversation(client, k, { status: "pending" })),
      ),
    );
    expect(rows).toHaveLength(4);
  });

  it("later events reuse the row instead of inserting again", async () => {
    const { client, rows, stats } = makeDb();
    await webhookEvent(client);
    const before = stats().inserts;
    await Promise.all([webhookEvent(client), manualSend(client), webhookEvent(client)]);
    expect(rows).toHaveLength(1);
    expect(stats().inserts).toBe(before); // no further insert attempts
  });

  it("pre-existing duplicates always resolve to the oldest row", async () => {
    const older: Row = { id: "old", created_at: "2024-01-01T00:00:00Z", ...key };
    const newer: Row = { id: "new", created_at: "2025-01-01T00:00:00Z", ...key };
    const { client } = makeDb([newer, older]);
    const results = await Promise.all([webhookEvent(client), manualSend(client)]);
    expect(results.every((r) => r.id === "old")).toBe(true);
  });
});
