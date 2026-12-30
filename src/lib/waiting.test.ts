import { describe, expect, it } from "vitest";
import { answeredOnlyByRobot, onlyWaiting, waitingSince } from "./waiting";

const none = new Set<string>();
const T = (h: number) => `2026-12-30T${String(h).padStart(2, "0")}:00:00+00:00`;
const row = (over = {}) => ({
  id: "a", status: "open", is_group: false, unread_count: 0, last_message_at: T(10) as string | null, last_inbound_at: T(10) as string | null, ...over,
});

describe("waitingSince", () => {
  it("continua esperando depois de a conversa ser aberta", () => {
    expect(waitingSince(row({ unread_count: 2 }), none)).toBe(T(10));
    expect(waitingSince(row(), none)).toBe(T(10));
  });
  it("para quando respondem, mesmo pelo celular sem abrir no Zapin, ou quando fecham", () => {
    expect(waitingSince(row({ last_message_at: T(11) }), none)).toBeNull();
    expect(waitingSince(row({ last_message_at: T(11), unread_count: 3 }), none)).toBeNull();
    expect(waitingSince(row({ status: "closed" }), none)).toBeNull();
  });
  it("resposta do robô não encerra a espera, que conta desde o cliente", () => {
    expect(waitingSince(row({ last_message_at: T(11) }), new Set(["a"]))).toBe(T(10));
  });
  it("em grupo vale a não lida", () => {
    expect(waitingSince(row({ is_group: true }), none)).toBeNull();
    expect(waitingSince(row({ is_group: true, unread_count: 1 }), none)).toBe(T(10));
  });
  it("sem data do cliente, usa a não lida", () => {
    expect(waitingSince(row({ last_inbound_at: null }), none)).toBeNull();
    expect(waitingSince(row({ last_inbound_at: null, unread_count: 1 }), none)).toBe(T(10));
  });
});

it("onlyWaiting: tira quem não espera e põe a espera mais longa primeiro", () => {
  const rows = [{ waiting_since: T(11) }, { waiting_since: null }, { waiting_since: T(9) }];
  expect(onlyWaiting(rows).map((r) => r.waiting_since)).toEqual([T(9), T(11)]);
  expect(rows[0].waiting_since).toBe(T(11));
});

describe("answeredOnlyByRobot", () => {
  const c = row({ last_message_at: T(12) });
  const m = (h: number) => ({ conversation_id: "a", timestamp: T(h) });
  it("só o robô falou depois do cliente", () => {
    expect([...answeredOnlyByRobot([c], [m(12)], [m(9)])]).toEqual(["a"]);
  });
  it("uma pessoa também respondeu", () => {
    expect(answeredOnlyByRobot([c], [m(12)], [m(11)]).size).toBe(0);
  });
  it("o robô não falou depois do cliente", () => {
    expect(answeredOnlyByRobot([c], [m(8)], []).size).toBe(0);
  });
});
