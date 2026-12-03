import { expect } from "@playwright/test";
import { liveKitAdmin } from "../../src/server/livekit/admin";
import { readLiveKitConfig } from "../../src/server/livekit/config";
import { liveKitRooms } from "../../src/server/livekit/rooms";
import { connected, create, invite, join, meetingTest as test, participants } from "./meeting-browser";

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
