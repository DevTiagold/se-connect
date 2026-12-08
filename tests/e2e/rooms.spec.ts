import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";

const roomId = "e".repeat(32);
const proof = () => randomBytes(32).toString("hex");

test("informa a indisponibilidade e diferencia convites inválidos de salas inexistentes", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Seu nome" }).fill("Pessoa de teste");
  await page.getByRole("button", { name: "Criar reunião" }).click();
  await expect(page.getByRole("status")).toContainText("temporariamente indisponível");
  await expect(page).toHaveURL("/");

  await page.getByRole("textbox", { name: "Link ou código de reunião" }).fill(roomId);
  await page.getByRole("button", { name: "Participar de uma reunião" }).click();
  await expect(page.getByRole("status")).toContainText("Esta sala não existe");
  await page.goto("/sala/" + roomId);
  await expect(page.getByRole("status")).toContainText("Esta sala não existe");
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
  expect(create.status()).toBe(503);
  expect(await create.json()).toMatchObject({ error: "storage_unavailable" });
  const path = "/sala/" + roomId + "/api";
  const join = await request.post(path, { headers, data: { ...creation, action: "join" } });
  const status = await request.get(path);
  for (const response of [join, status]) {
    expect(response.status()).toBe(404);
    expect(await response.json()).toMatchObject({ error: "room_not_found" });
  }
  for (const response of [create, join, status]) {
    expect(response.headers()["set-cookie"]).toBeUndefined();
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
});

test("a página pública de uma sala inexistente não expõe o chat nem a publicação", async ({ page }) => {
  await page.goto("/sala/" + roomId);
  await expect(page.getByRole("status")).toContainText("Esta sala não existe");
  await expect(page.getByRole("complementary", { name: "Chat da reunião" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Enviar mensagem" })).toHaveCount(0);
});
