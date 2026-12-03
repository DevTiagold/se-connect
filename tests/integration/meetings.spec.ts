import { expect, test as base, type Page } from "@playwright/test";
import { liveKitAdmin } from "../../src/server/livekit/admin";
import { readLiveKitConfig } from "../../src/server/livekit/config";
import { liveKitRooms } from "../../src/server/livekit/rooms";

const test = base.extend<{ meetingPages: { newPage: () => Promise<Page>; rooms: Set<string> } }>({
  meetingPages: async ({ browser, baseURL }, provide) => {
    const rooms = new Set<string>();
    const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
    try {
      await provide({
        rooms,
        async newPage() {
          const context = await browser.newContext({ baseURL });
          contexts.push(context);
          return context.newPage();
        },
      });
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
      if (rooms.size) {
        const admin = liveKitRooms(readLiveKitConfig());
        for (const room of rooms) if (await admin.find(room)) await admin.remove(room);
      }
    }
  },
});

const connection = (page: Page) => page.getByRole("status", { name: "Estado da conexão" });
const participants = (page: Page) => page.getByRole("list", { name: "Participantes conectados" }).getByRole("listitem");

async function connected(page: Page) {
  await expect(connection(page)).toHaveText("Conectado", { timeout: 20_000 });
}

async function create(page: Page, rooms: Set<string>, name: string) {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Seu nome" }).fill(name);
  const response = page.waitForResponse((entry) => new URL(entry.url()).pathname === "/api/rooms");
  await page.getByRole("button", { name: "Criar reunião" }).click();
  expect((await response).status()).toBe(201);
  await expect(page).toHaveURL(/\/sala\/[a-f0-9]{32}$/);
  const roomId = new URL(page.url()).pathname.split("/").at(-1)!;
  rooms.add(roomId);
  await connected(page);
  return roomId;
}

async function invite(page: Page) {
  await page.getByRole("button", { name: "Copiar convite" }).click();
  const link = await page.getByRole("textbox", { name: "Link de convite" }).inputValue();
  expect(link).toBe(page.url());
  return link;
}

async function join(page: Page, link: string, name: string) {
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Você foi convidado!" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Microfone" })).toBeDisabled();
  await page.getByRole("textbox", { name: "Seu nome" }).fill(name);
  await page.getByRole("button", { name: "Participar agora" }).click();
  await connected(page);
}

test("A — cria uma reunião real com o nome e avatar do criador", async ({ meetingPages }) => {
  const host = await meetingPages.newPage();
  const roomId = await create(host, meetingPages.rooms, "Criador de teste");
  await expect(participants(host)).toHaveCount(1);
  await expect(participants(host).first()).toContainText("Você · Criador");
  await expect(participants(host).first()).toContainText("CT");
  const config = readLiveKitConfig();
  const room = await liveKitRooms(config).find(roomId);
  expect(room?.maxParticipants).toBe(config.capacity);
  expect((await liveKitAdmin(config).listParticipants(roomId)).map(({ name }) => name)).toEqual(["Criador de teste"]);
});

test("B e D — entra pelo convite, preserva identidades com nomes iguais e recupera a sessão", async ({ meetingPages }) => {
  const host = await meetingPages.newPage();
  const guest = await meetingPages.newPage();
  const id = await create(host, meetingPages.rooms, "Pessoa de teste");
  await join(guest, await invite(host), "Pessoa de teste");
  await expect(participants(host)).toHaveCount(2);
  await expect(participants(guest)).toHaveCount(2);
  await expect(guest.getByRole("button", { name: "Encerrar reunião" })).toHaveCount(0);
  const admin = liveKitAdmin(readLiveKitConfig());
  const identities = async () => (await admin.listParticipants(id)).map(({ identity }) => identity).sort();
  const before = await identities();
  expect(new Set(before).size).toBe(2);
  await guest.reload();
  await connected(guest);
  await expect(participants(host)).toHaveCount(2);
  await expect(participants(guest)).toHaveCount(2);
  await expect(participants(guest).filter({ hasText: "Você" })).toHaveCount(1);
  await expect(participants(guest).filter({ hasText: "Criador" })).toHaveCount(1);
  expect(await identities()).toEqual(before);
});

test("C — isola salas e admite um convidado por código na página inicial", async ({ meetingPages }) => {
  const first = await meetingPages.newPage();
  const second = await meetingPages.newPage();
  const firstGuest = await meetingPages.newPage();
  const secondGuest = await meetingPages.newPage();
  const a = await create(first, meetingPages.rooms, "Criador Alfa");
  const b = await create(second, meetingPages.rooms, "Criador Beta");
  expect(a).not.toBe(b);
  await join(firstGuest, await invite(first), "Convidado Alfa");
  await secondGuest.goto(new URL("/", second.url()).href);
  await secondGuest.getByRole("textbox", { name: "Seu nome" }).fill("Convidado Beta");
  await secondGuest.getByRole("textbox", { name: "Link ou código de reunião" }).fill(b);
  await secondGuest.getByRole("button", { name: "Participar de uma reunião" }).click();
  await connected(secondGuest);
  for (const page of [first, firstGuest]) {
    await expect(participants(page)).toHaveCount(2);
    await expect(participants(page).filter({ hasText: "Alfa" })).toHaveCount(2);
  }
  for (const page of [second, secondGuest]) {
    await expect(participants(page)).toHaveCount(2);
    await expect(participants(page).filter({ hasText: "Beta" })).toHaveCount(2);
  }
});

test("E — a saída individual atualiza a presença e mantém a sala aberta", async ({ meetingPages }) => {
  const host = await meetingPages.newPage();
  const guest = await meetingPages.newPage();
  await create(host, meetingPages.rooms, "Criador de teste");
  await join(guest, await invite(host), "Convidado de teste");
  await expect(participants(host)).toHaveCount(2);
  await guest.getByRole("button", { name: "Sair da reunião" }).click();
  await expect(guest).toHaveURL((url) => url.pathname === "/");
  await connected(host);
  await expect(participants(host)).toHaveCount(1);
});

test("F — confirma o encerramento e desconecta todos pelo LiveKit", async ({ meetingPages }) => {
  const host = await meetingPages.newPage();
  const guest = await meetingPages.newPage();
  const id = await create(host, meetingPages.rooms, "Criador de teste");
  const link = await invite(host);
  await join(guest, link, "Convidado de teste");
  host.once("dialog", (dialog) => dialog.dismiss());
  await host.getByRole("button", { name: "Encerrar reunião" }).click();
  await connected(host);
  host.once("dialog", (dialog) => dialog.accept());
  await host.getByRole("button", { name: "Encerrar reunião" }).click();
  for (const page of [host, guest]) {
    await expect(page.getByText("Esta reunião foi encerrada.", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Voltar à página inicial" })).toBeVisible();
  }
  await expect.poll(() => liveKitRooms(readLiveKitConfig()).find(id)).toBeNull();
  await guest.goto(link);
  await expect(guest.getByRole("status")).toHaveText("Esta reunião foi encerrada.");
});
