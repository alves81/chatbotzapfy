import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { mapMetaStatus, parseMetaWebhook, verifySignature } from "../../../supabase/functions/_shared/meta-parse";
import { canSendFreeform, isWithin24h } from "./window";
import { buildTemplateComponents, countBodyVariables, renderTemplateBody } from "./meta-templates";

const wrap = (value: unknown) => ({
  object: "whatsapp_business_account",
  entry: [{ id: "WABA", changes: [{ field: "messages", value }] }],
});

describe("parseMetaWebhook", () => {
  it("lê texto recebido com nome do contato", () => {
    const ev = parseMetaWebhook(
      wrap({
        metadata: { phone_number_id: "PN1" },
        contacts: [{ wa_id: "5531999990000", profile: { name: "Ana" } }],
        messages: [{ from: "5531999990000", id: "wamid.1", timestamp: "1700000000", type: "text", text: { body: "oi" } }],
      }),
    );
    expect(ev).toEqual([
      expect.objectContaining({
        kind: "message", phoneNumberId: "PN1", remoteId: "wamid.1", from: "5531999990000",
        name: "Ana", message_type: "text", content: "oi", timestamp: "2023-11-14T22:13:20.000Z",
      }),
    ]);
  });

  it("lê a mensagem citada (context.id)", () => {
    const ev = parseMetaWebhook(
      wrap({
        metadata: { phone_number_id: "PN1" },
        messages: [{ from: "55", id: "wamid.2", timestamp: "1", type: "text", text: { body: "sim" }, context: { id: "wamid.1" } }],
      }),
    );
    expect(ev[0]).toEqual(expect.objectContaining({ quotedRemoteId: "wamid.1" }));
  });

  it("lê mídia, documento, botão, interativo e tipo desconhecido", () => {
    const base = { from: "55", timestamp: "1" };
    const ev = parseMetaWebhook(
      wrap({
        metadata: { phone_number_id: "PN1" },
        messages: [
          { ...base, id: "a", type: "image", image: { id: "M1", mime_type: "image/jpeg", caption: "foto" } },
          { ...base, id: "b", type: "document", document: { id: "M2", mime_type: "application/pdf", filename: "x.pdf" } },
          { ...base, id: "c", type: "button", button: { text: "Sim", payload: "YES" } },
          { ...base, id: "d", type: "interactive", interactive: { type: "list_reply", list_reply: { id: "1", title: "Suporte" } } },
          { ...base, id: "e", type: "order" },
        ],
      }),
    ) as any[];
    expect(ev.map((e) => [e.message_type, e.mediaId, e.caption ?? e.content])).toEqual([
      ["image", "M1", "foto"],
      ["document", "M2", null],
      ["text", null, "Sim"],
      ["text", null, "Suporte"],
      ["unknown", null, "[mensagem não suportada: order]"],
    ]);
    expect(ev[1].fileName).toBe("x.pdf");
  });

  it("lê status e erros", () => {
    const ev = parseMetaWebhook(
      wrap({
        metadata: { phone_number_id: "PN1" },
        statuses: [
          { id: "w1", status: "delivered" },
          { id: "w2", status: "failed", errors: [{ code: 131047, title: "Re-engagement message" }] },
          { id: "w3", status: "deleted" },
        ],
      }),
    );
    expect(ev).toEqual([
      { kind: "status", phoneNumberId: "PN1", remoteId: "w1", status: "delivered", error: null },
      { kind: "status", phoneNumberId: "PN1", remoteId: "w2", status: "error", error: "131047 Re-engagement message" },
    ]);
  });

  it("ignora outros objetos e campos", () => {
    expect(parseMetaWebhook({ object: "page", entry: [] })).toEqual([]);
    expect(parseMetaWebhook({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "account_update", value: {} }] }] })).toEqual([]);
    expect(mapMetaStatus("READ")).toBe("read");
  });
});

describe("verifySignature", () => {
  const body = JSON.stringify({ a: 1 });
  const sig = "sha256=" + createHmac("sha256", "segredo").update(body).digest("hex");
  it("aceita assinatura correta", async () => {
    expect(await verifySignature(body, sig, "segredo")).toBe(true);
  });
  it("recusa assinatura errada, ausente ou segredo vazio", async () => {
    expect(await verifySignature(body + " ", sig, "segredo")).toBe(false);
    expect(await verifySignature(body, sig, "outro")).toBe(false);
    expect(await verifySignature(body, null, "segredo")).toBe(false);
    expect(await verifySignature(body, "sha256=zz", "segredo")).toBe(false);
    expect(await verifySignature(body, sig, "")).toBe(false);
  });
});

describe("janela de 24h", () => {
  const now = Date.parse("2026-12-04T12:00:00Z");
  it("calcula a janela", () => {
    expect(isWithin24h("2026-12-03T12:00:01Z", now)).toBe(true);
    expect(isWithin24h("2026-12-03T12:00:00Z", now)).toBe(false);
    expect(isWithin24h(null, now)).toBe(false);
  });
  it("só restringe instâncias Meta", () => {
    expect(canSendFreeform("evolution", null, now)).toBe(true);
    expect(canSendFreeform("meta", null, now)).toBe(false);
    expect(canSendFreeform("meta", "2026-12-04T10:00:00Z", now)).toBe(true);
  });
});

describe("templates da Meta", () => {
  const comps = [
    { type: "HEADER", format: "IMAGE" },
    { type: "BODY", text: "Olá {{1}}, seu número {{2}} foi cadastrado. Código {{3}}." },
  ];
  const vars = [{ source: "nome" }, { source: "telefone" }, { source: "fixo", value: "ABC" }];
  const ctx = { nome: "Ana", telefone: "+5531999990000" };

  it("conta variáveis do corpo", () => {
    expect(countBodyVariables(comps)).toBe(3);
    expect(countBodyVariables([{ type: "BODY", text: "sem variáveis" }])).toBe(0);
  });
  it("monta componentes com cabeçalho de mídia e corpo", () => {
    expect(buildTemplateComponents(comps, vars, ctx, "https://x/img.jpg")).toEqual([
      { type: "header", parameters: [{ type: "image", image: { link: "https://x/img.jpg" } }] },
      { type: "body", parameters: [{ type: "text", text: "Ana" }, { type: "text", text: "+5531999990000" }, { type: "text", text: "ABC" }] },
    ]);
  });
  it("exige mídia quando o cabeçalho pede", () => {
    expect(() => buildTemplateComponents(comps, vars, ctx, null)).toThrow(/mídia no cabeçalho/);
  });
  it("preenche vazio com '-' e renderiza o texto", () => {
    expect(renderTemplateBody(comps, [], { nome: "" })).toBe("Olá -, seu número - foi cadastrado. Código -.");
    expect(renderTemplateBody(comps, vars, ctx)).toBe("Olá Ana, seu número +5531999990000 foi cadastrado. Código ABC.");
  });
});
