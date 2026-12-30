import { describe, expect, it } from "vitest";
import { shortNames } from "./owner-name";

const nomes = (...n: (string | null)[]) => [...shortNames(n.map((name, i) => ({ id: String(i), name }))).values()];

describe("shortNames", () => {
  it("usa o primeiro nome quando ele é único", () => {
    expect(nomes("Ana Souza", "Pedro Lima")).toEqual(["Ana", "Pedro"]);
  });
  it("usa o último quando o primeiro se repete", () => {
    expect(nomes("Superi Ana", "Superi Pedro", "Carla")).toEqual(["Ana", "Pedro", "Carla"]);
    expect(nomes("ana Souza", "Ana Lima")).toEqual(["Souza", "Lima"]);
  });
  it("usa o nome inteiro quando os dois se repetem", () => {
    expect(nomes("Ana Lima", "Ana Souza", "Pedro Lima")).toEqual(["Ana Lima", "Souza", "Pedro"]);
    expect(nomes("Ana", "Ana")).toEqual(["Ana", "Ana"]);
    expect(nomes(null)).toEqual(["Sem nome"]);
  });
});
