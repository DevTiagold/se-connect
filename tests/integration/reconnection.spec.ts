import { expect } from "@playwright/test";
import { liveKitAdmin } from "../../src/server/livekit/admin";
import { readLiveKitConfig } from "../../src/server/livekit/config";
import { connected, connection, controlSignaling, create, invite, join, meetingTest as test, participants } from "./meeting-browser";

test("esgota a reconexão nativa e retorna com a mesma identidade sem afetar outra sala", async ({ meetingPages }) => {
  test.setTimeout(150_000);
  const [host, guest, independent] = await Promise.all(Array.from({ length: 3 }, () => meetingPages.newPage()));
  const signaling = await controlSignaling(guest);
  const id = await create(host, meetingPages.rooms, "Anfitrião de teste");
  await create(independent, meetingPages.rooms, "Sala independente de teste");
  await join(guest, await invite(host), "Participante de teste");
  const admin = liveKitAdmin(readLiveKitConfig());
  const identities = async () => (await admin.listParticipants(id)).map(({ identity }) => identity).sort();
  const before = await identities();
  expect(before).toHaveLength(2);
  const retry = guest.getByRole("button", { name: "Tentar novamente" });
  try {
    await signaling.interrupt("reject");
    await expect(connection(guest)).toHaveText("Reconectando…");
    await expect(retry).toBeVisible({ timeout: 110_000 });
    await expect(guest.getByText(/A conexão com a reunião foi perdida/)).toBeVisible();
    await expect(guest.getByRole("heading", { name: "Acesso à reunião" })).toBeFocused();
    await connected(independent);
    await expect(participants(independent)).toHaveCount(1);
  } finally {
    signaling.restore();
  }
  const recovery = guest.waitForResponse((response) =>
    response.request().method() === "POST" && response.request().postDataJSON()?.action === "reconnect");
  await retry.click();
  expect((await recovery).status()).toBe(200);
  await connected(guest);
  await expect.poll(identities).toEqual(before);
  await expect(participants(host)).toHaveCount(2);
  await expect(guest.getByRole("button", { name: "Microfone", exact: true })).toHaveAttribute("aria-pressed", "false");
});

test("mantém a reunião encerrada se o criador a excluir durante a interrupção de sinalização", async ({ meetingPages }) => {
  const [host, guest] = await Promise.all([meetingPages.newPage(), meetingPages.newPage()]);
  const signaling = await controlSignaling(guest);
  const id = await create(host, meetingPages.rooms, "Criador de teste");
  await join(guest, await invite(host), "Pessoa de teste");
  try {
    await signaling.interrupt();
    await expect(connection(guest)).toHaveText("Reconectando…");
    host.once("dialog", (dialog) => dialog.accept());
    await host.getByRole("button", { name: "Encerrar reunião" }).click();
    await expect(host.getByText("Esta reunião foi encerrada.")).toBeVisible();
  } finally {
    signaling.restore();
  }
  await expect(guest.getByText("Esta reunião foi encerrada.")).toBeVisible({ timeout: 60_000 });
  await expect(guest.getByRole("button", { name: "Tentar novamente" })).toHaveCount(0);
  const rooms = await liveKitAdmin(readLiveKitConfig()).listRooms([id]);
  expect(rooms).toHaveLength(0);
});
