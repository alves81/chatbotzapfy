import { describe, expect, it } from "vitest";
import { loadState } from "./load-state";

describe("loadState", () => {
  it("só fica pronto depois de carregar", () => {
    expect(loadState({ hasData: false, online: true, failures: 0 })).toBe("loading");
    expect(loadState({ hasData: true, online: true, failures: 0 })).toBe("ready");
  });
  it("mantém o que já carregou mesmo sem internet ou com falha", () => {
    expect(loadState({ hasData: true, online: false, failures: 3 })).toBe("ready");
  });
  it("sem dados, separa falta de internet de falha do servidor", () => {
    expect(loadState({ hasData: false, online: false, failures: 1 })).toBe("offline");
    expect(loadState({ hasData: false, online: true, failures: 1 })).toBe("failed");
  });
});
