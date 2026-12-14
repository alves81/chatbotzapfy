import { describe, expect, it, vi } from "vitest";
import { saveSentMessage } from "../../supabase/functions/_shared/save-sent";

function client(insertError: { code?: string; message: string } | null) {
  const update = vi.fn();
  const filters: Record<string, unknown> = {};
  const updated = {
    eq: (column: string, value: unknown) => ((filters[column] = value), updated),
    select: () => ({ maybeSingle: async () => ({ data: { id: "webhook" }, error: null }) }),
  };
  return {
    update,
    filters,
    from: () => ({
      insert: () => ({
        select: () => ({ maybeSingle: async () => ({ data: insertError ? null : { id: "nova" }, error: insertError }) }),
      }),
      update: (patch: unknown) => (update(patch), updated),
    }),
  };
}

const row = { conversation_id: "c1", remote_message_id: "r1", origin: "agent", sent_by_user_id: "u1", status: "sent" };

describe("saveSentMessage", () => {
  it("grava a mensagem nova", async () => {
    const c = client(null);
    expect(await saveSentMessage(c, row)).toEqual({ id: "nova", duplicated: false, error: null });
    expect(c.update).not.toHaveBeenCalled();
  });

  it("completa a que o webhook gravou antes, sem mexer no status", async () => {
    const c = client({ code: "23505", message: "duplicate key" });
    expect(await saveSentMessage(c, row)).toEqual({ id: "webhook", duplicated: true, error: null });
    expect(c.update).toHaveBeenCalledWith({ origin: "agent", sent_by_user_id: "u1" });
    expect(c.filters).toEqual({ conversation_id: "c1", remote_message_id: "r1" });
  });

  it("devolve outros erros sem lançar", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const c = client({ code: "42501", message: "negado" });
    expect((await saveSentMessage(c, row)).error?.code).toBe("42501");
    expect(c.update).not.toHaveBeenCalled();
    log.mockRestore();
  });
});
