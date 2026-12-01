import { randomBytes } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

const proof = () => randomBytes(32).toString("hex");

async function createRoom(page: Page, name: string) {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Seu nome" }).fill(name);
  await page.getByRole("button", { name: "Criar reunião" }).click();
  await expect(page).toHaveURL(/\/sala\/[0-9a-f]{32}$/);
  await expect(page.getByRole("heading", { name: "Sala de reunião" })).toBeVisible();
  return page.url();
}

async function joinFromInvite(page: Page, invite: string, name: string) {
  await page.goto(invite);
  await expect(page.getByRole("heading", { name: "Você foi convidado!" })).toBeVisible();
  await page.getByRole("textbox", { name: "Seu nome" }).fill(name);
  await page.getByRole("button", { name: "Participar agora" }).click();
  await expect(page.getByRole("heading", { name: "Sala de reunião" })).toBeVisible();
}

function roster(page: Page) {
  return page.getByRole("region", { name: "Participantes" });
}

async function roomCookie(context: BrowserContext, url: string) {
  const cookie = (await context.cookies(url)).find((item) => item.name.startsWith("seconnect_room_"));
  if (!cookie) throw new Error("Cookie da sala ausente.");
  return cookie;
}

test("cria uma sala, mostra autoria e oferece o convite com cópia manual", async ({ page, context }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true, value: { writeText: async () => { throw new Error("Clipboard unavailable"); } },
    });
  });
  const invite = await createRoom(page, "  Tiago   Costa  ");
  await expect(roster(page)).toContainText("Tiago Costa");
  await expect(roster(page)).toContainText("Você · Criador");
  await expect(roster(page)).toContainText("1 participante ativo");
  await expect(page.getByRole("button", { name: "Ativar ou desativar microfone" })).toBeDisabled();
  await page.getByRole("button", { name: "Copiar convite" }).click();
  await expect(page.getByRole("status")).toContainText("Selecione o link para copiar");
  await expect(page.getByRole("textbox", { name: "Link de convite" })).toHaveValue(invite);
  const cookie = await roomCookie(context, invite);
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax", path: new URL(invite).pathname });
  await page.setViewportSize({ width: 320, height: 760 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const read = await context.request.get(invite + "/api");
  expect(read.headers()["cache-control"]).toContain("no-store");
  expect(await read.text()).not.toContain(cookie.value);
});

test("convida outro navegador, mantém a sessão ao recarregar e atualiza a lista após saída", async ({ page, browser, context }) => {
  const roomUrl = await createRoom(page, "Ana");
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(roomUrl).origin });
  await page.getByRole("button", { name: "Copiar convite" }).click();
  await expect(page.getByRole("status")).toContainText("Link de convite copiado.");
  const invite = await page.evaluate(() => navigator.clipboard.readText());
  expect(invite).toBe(roomUrl);
  const guestContext = await browser.newContext();
  try {
    const guest = await guestContext.newPage();
    await joinFromInvite(guest, invite, "Tiago");
    await expect(roster(guest)).toContainText("Tiago");
    await expect(roster(guest)).toContainText("Ana");
    await expect(roster(page)).toContainText("Tiago", { timeout: 10_000 });
    await expect(guest.getByRole("button", { name: "Encerrar reunião" })).toHaveCount(0);

    await guest.reload();
    await expect(roster(guest).getByText("Tiago", { exact: true })).toHaveCount(1);
    await expect(roster(guest)).toContainText("2 participantes ativos");
    await guest.getByRole("button", { name: "Sair da reunião" }).click();
    await expect(guest).toHaveURL(new URL(invite).origin + "/");
    await expect(roster(page)).not.toContainText("Tiago", { timeout: 10_000 });
    await expect(roster(page)).toContainText("Ana");
  } finally {
    await guestContext.close();
  }
});

test("isola listas e sessões e permite duas salas independentes no mesmo navegador", async ({ page, context, browser }) => {
  const roomA = await createRoom(page, "Ana");
  const secondPage = await context.newPage();
  const roomB = await createRoom(secondPage, "Beto");
  expect(roomB).not.toBe(roomA);
  const guest = await browser.newContext();
  try {
    const guestPage = await guest.newPage();
    await joinFromInvite(guestPage, roomA, "Celina");

    const inviteB = new URL(roomB);
    await guestPage.goto(inviteB.origin + "/");
    await guestPage.getByRole("textbox", { name: "Seu nome" }).fill("Davi");
    await guestPage.getByRole("textbox", { name: "Link ou código de reunião" }).fill(inviteB.pathname.split("/").pop()!);
    await guestPage.getByRole("button", { name: "Participar de uma reunião" }).click();
    await expect(guestPage).toHaveURL(roomB);
    await expect(roster(page)).toContainText("Celina", { timeout: 10_000 });
    await expect(roster(secondPage)).toContainText("Davi", { timeout: 10_000 });
    await expect(roster(page)).not.toContainText("Davi");
    await expect(roster(secondPage)).not.toContainText("Celina");
    await page.reload();
    await expect(roster(page)).toContainText("Você · Criador");

    const credentialA = await roomCookie(context, roomA);
    const nameB = (await roomCookie(context, roomB)).name;
    const unauthenticated = await browser.newContext();
    try {
      const headers = { Cookie: nameB + "=" + credentialA.value, Origin: new URL(roomB).origin };
      expect((await unauthenticated.request.get(roomB + "/api", { headers })).status()).toBe(401);
      expect((await unauthenticated.request.post(roomB + "/api", { headers, data: { action: "close" } })).status()).toBe(401);
    } finally {
      await unauthenticated.close();
    }
  } finally {
    await guest.close();
  }
});

test("exige confirmação do criador e encerra para convidados e novas entradas", async ({ page, browser, context }) => {
  const invite = await createRoom(page, "Ana");
  const guestContext = await browser.newContext();
  try {
    const guest = await guestContext.newPage();
    await joinFromInvite(guest, invite, "Tiago");
    const headers = { Origin: new URL(invite).origin };
    expect((await guestContext.request.post(invite + "/api", { headers, data: { action: "close" } })).status()).toBe(403);

    page.once("dialog", (dialog) => dialog.dismiss());
    await page.getByRole("button", { name: "Encerrar reunião" }).click();
    await expect(roster(page)).toBeVisible();

    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Encerrar reunião" }).click();
    await expect(page.getByRole("status")).toContainText("Esta reunião foi encerrada.");
    await expect(guest.getByRole("status")).toContainText("Esta reunião foi encerrada.", { timeout: 10_000 });
    const attempt = await context.request.post(invite + "/api", {
      headers, data: { action: "join", name: "Maria", proof: proof() },
    });
    expect(attempt.status()).toBe(410);
  } finally {
    await guestContext.close();
  }
});

test("mostra os erros de convite, sala inexistente e falha de armazenamento", async ({ page, request, baseURL }) => {
  await page.goto("/sala/ABC-123");
  await expect(page.getByRole("status")).toContainText("convite da reunião é inválido");
  await page.goto("/sala/" + "e".repeat(32));
  await expect(page.getByRole("status")).toContainText("Esta sala não existe.");
  await page.goto("/sala/" + "f".repeat(32));
  await expect(page.getByRole("status")).toContainText("temporariamente indisponível");

  const denied = await request.post("/api/rooms", {
    headers: { Origin: "https://example.org" }, data: { name: "Tiago", proof: proof() },
  });
  expect(denied.status()).toBe(403);
  const invalid = await request.post("/api/rooms", {
    headers: { Origin: baseURL! }, data: { name: "  ", proof: proof() },
  });
  expect(invalid.status()).toBe(400);
  await expect(invalid.json()).resolves.toMatchObject({ error: "invalid_name" });
});
