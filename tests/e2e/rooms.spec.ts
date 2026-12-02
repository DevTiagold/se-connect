import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";

const roomId = "e".repeat(32);
const proof = () => randomBytes(32).toString("hex");

test("informa a transição na criação e na abertura de um convite", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Seu nome" }).fill("Pessoa de teste");
  await page.getByRole("button", { name: "Criar reunião" }).click();
  await expect(page.getByRole("status")).toContainText("temporariamente indisponíveis");
  await expect(page).toHaveURL("/");

  await page.goto("/sala/" + roomId);
  await expect(page.getByRole("status")).toContainText("temporariamente indisponíveis");
  await page.goto("/sala/ABC-123");
  await expect(page.getByRole("status")).toContainText("convite da reunião é inválido");
});

test("preserva validações e falha sem criar salas ou cookies", async ({ request, baseURL }) => {
  const creation = { name: "Pessoa de teste", proof: proof() };
  const headers = { Origin: baseURL! };
  const denied = await request.post("/api/rooms", { headers: { Origin: "https://example.org" }, data: creation });
  expect(denied.status()).toBe(403);
  const invalid = await request.post("/api/rooms", { headers, data: { ...creation, name: "  " } });
  expect(invalid.status()).toBe(400);
  expect(await invalid.json()).toMatchObject({ error: "invalid_name" });

  const create = await request.post("/api/rooms", { headers, data: creation });
  const path = "/sala/" + roomId + "/api";
  const join = await request.post(path, { headers, data: { ...creation, action: "join" } });
  for (const response of [create, join, await request.get(path)]) {
    expect(response.status()).toBe(503);
    expect(await response.json()).toMatchObject({ error: "meeting_unavailable" });
    expect(response.headers()["set-cookie"]).toBeUndefined();
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
});
