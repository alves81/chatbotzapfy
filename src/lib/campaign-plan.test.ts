import { describe, expect, it } from "vitest";
import { planCampaignSchedule } from "./campaign-plan";

// 10/12/2026 09:00 em Brasília = 12:00 UTC
const start = new Date("2026-12-10T12:00:00Z");
const fixed = () => 0.5;
const local = (d: Date) => new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 16);

describe("planCampaignSchedule", () => {
  it("espaça pelo intervalo", () => {
    const r = planCampaignSchedule(start, 3, { delayMin: 10, delayMax: 30, dailyLimit: 500, random: fixed });
    expect(r.map(local)).toEqual(["2026-12-10T09:00", "2026-12-10T09:20", "2026-12-10T09:40"]);
  });

  it("respeita o limite diário e continua no dia seguinte às 08:00", () => {
    const r = planCampaignSchedule(start, 3, { delayMin: 1, delayMax: 1, dailyLimit: 2, random: fixed });
    expect(r.map(local)).toEqual(["2026-12-10T09:00", "2026-12-10T09:01", "2026-12-11T08:00"]);
  });

  it("respeita a janela de horário", () => {
    const late = new Date("2026-12-10T22:30:00Z"); // 19:30 local
    const r = planCampaignSchedule(late, 3, {
      delayMin: 20, delayMax: 20, dailyLimit: 500, windowStart: "09:00", windowEnd: "20:00", random: fixed,
    });
    expect(r.map(local)).toEqual(["2026-12-10T19:30", "2026-12-10T19:50", "2026-12-11T09:00"]);
  });

  it("começa no início da janela se o horário for antes dela", () => {
    const early = new Date("2026-12-10T09:00:00Z"); // 06:00 local
    const r = planCampaignSchedule(early, 1, { delayMin: 5, delayMax: 5, dailyLimit: 10, windowStart: "08:30", windowEnd: "18:00" });
    expect(r.map(local)).toEqual(["2026-12-10T08:30"]);
  });

  it("faz pausa a cada N envios", () => {
    const r = planCampaignSchedule(start, 4, { delayMin: 1, delayMax: 1, dailyLimit: 500, pauseEvery: 2, pauseDuration: 30, random: fixed });
    expect(r.map(local)).toEqual(["2026-12-10T09:00", "2026-12-10T09:01", "2026-12-10T09:32", "2026-12-10T09:33"]);
  });
});
