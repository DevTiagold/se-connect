import { expect, it } from "vitest";
import { normalizeName, parseInvite, validateName } from "../../src/lib/meeting-entry";

it("normaliza nomes sem eliminar acentos e rejeita controles", () => {
  expect(normalizeName("  Tiago   São  ")).toBe("Tiago São");
  expect(validateName("Tiago São")).toBeUndefined();
  expect(validateName("")).toBeTruthy();
  expect(validateName("a".repeat(61))).toBeTruthy();
  expect(validateName("Tiago\u202e")).toBeTruthy();
});

it("aceita somente a rota e a origem do Se Connect ou o identificador", () => {
  const id = "a".repeat(32);
  const origin = "https://example.com";
  expect(parseInvite(id, origin)).toBe(id);
  expect(parseInvite(origin + "/sala/" + id, origin)).toBe(id);
  expect(parseInvite("https://sub.example.com/sala/" + id, origin)).toBeUndefined();
  expect(parseInvite(origin + "/sala/" + id + "?next=https://example.net", origin)).toBeUndefined();
  expect(parseInvite("https://example.com@invalid.example/sala/" + id, origin)).toBeUndefined();
  expect(parseInvite(origin + "/preview/" + id, origin)).toBeUndefined();
  expect(parseInvite("ABC-123", origin)).toBeUndefined();
});
