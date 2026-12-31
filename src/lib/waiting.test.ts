import { describe, expect, it } from "vitest";
import { onlyWaiting, waitingFirst, waitingSince, type WaitingContext } from "./waiting";

type Msg = WaitingContext["messages"][number];
const T = (h: number) => `2026-12-30T${String(h).padStart(2, "0")}:00:00+00:00`;
const row = (over = {}) => ({
  id: "a", status: "open", is_group: false, unread_count: 0, last_message_at: T(12) as string | null, last_inbound_at: T(12) as string | null, ...over,
});
const cli = (h: number, message_type = "text"): Msg => ({ timestamp: T(h), from_me: false, origin: null, message_type });
const nos = (h: number, origin: string | null = "agent"): Msg => ({ timestamp: T(h), from_me: true, origin, message_type: "text" });
const ctx = (messages: Msg[], closedAt: string | null = null) => ({ messages, closedAt });

describe("waitingSince", () => {
  it("conta da primeira mensagem sem resposta: insistir não zera", () => {
    expect(waitingSince(row(), ctx([cli(12), cli(11), cli(10), nos(9), cli(8)]))).toBe(T(10));
  });
  it("abrir a conversa não encerra; resposta pelo Zapin ou pelo celular, sim", () => {
    expect(waitingSince(row({ unread_count: 2 }), ctx([cli(12)]))).toBe(T(12));
    expect(waitingSince(row({ last_message_at: T(13) }), ctx([nos(13), cli(12)]))).toBeNull();
    expect(waitingSince(row({ last_message_at: T(13), unread_count: 3 }), ctx([nos(13, null), cli(12)]))).toBeNull();
  });
  it("o robô não conta como resposta, nem no meio nem no fim", () => {
    expect(waitingSince(row({ last_message_at: T(13) }), ctx([nos(13, "bot"), cli(12), nos(11, "automation"), cli(10)]))).toBe(T(10));
  });
  it("resposta recusada pelo WhatsApp não encerra a espera; a reenviada, sim", () => {
    const refused = { ...nos(13), status: "error" };
    expect(waitingSince(row({ last_message_at: T(13) }), ctx([refused, cli(12), cli(11), nos(10)]))).toBe(T(11));
    expect(waitingSince(row({ last_message_at: T(14) }), ctx([{ ...nos(14), status: "sent" }, refused, cli(12)]))).toBeNull();
  });
  it("conversa reaberta não herda o que ficou sem resposta antes de fechar", () => {
    expect(waitingSince(row(), ctx([cli(12), cli(11), cli(5)], T(6)))).toBe(T(11));
    expect(waitingSince(row({ status: "closed" }), ctx([cli(12)]))).toBeNull();
  });
  it("desfazer o fechamento devolve a espera inteira", () => {
    expect(waitingSince(row(), ctx([cli(12), cli(10)], T(13)))).toBe(T(10));
  });
  it("reação antiga não puxa a espera; sozinha, vale", () => {
    expect(waitingSince(row(), ctx([cli(12), cli(9, "reaction")]))).toBe(T(12));
    expect(waitingSince(row(), ctx([cli(12, "reaction"), nos(9)]))).toBe(T(12));
  });
  it("em grupo, ou sem data do cliente, vale a não lida", () => {
    expect(waitingSince(row({ is_group: true }))).toBeNull();
    expect(waitingSince(row({ is_group: true, unread_count: 1 }))).toBe(T(12));
    expect(waitingSince(row({ last_inbound_at: null }))).toBeNull();
    expect(waitingSince(row({ last_inbound_at: null, unread_count: 1 }))).toBe(T(12));
  });
  it("sem as mensagens, usa a última do cliente", () => {
    expect(waitingSince(row())).toBe(T(12));
    expect(waitingSince(row({ last_message_at: T(13) }))).toBeNull();
  });
});

it("onlyWaiting: tira quem não espera e põe a espera mais longa primeiro", () => {
  const rows = [{ waiting_since: T(11) }, { waiting_since: null }, { waiting_since: T(9) }];
  expect(onlyWaiting(rows).map((r) => r.waiting_since)).toEqual([T(9), T(11)]);
  expect(rows[0].waiting_since).toBe(T(11));
});

it("waitingFirst: respondida antiga não passa na frente de quem espera", () => {
  const r = (id: string, waiting_since: string | null, last_message_at: string) => ({ id, waiting_since, last_message_at });
  const rows = [r("respondida", null, T(1)), r("insistiu", T(8), T(12)), r("nova", T(11), T(11)), r("respondida2", null, T(2))];
  expect(waitingFirst(rows).map((x) => x.id)).toEqual(["insistiu", "nova", "respondida", "respondida2"]);
});
