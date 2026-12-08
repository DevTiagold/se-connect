import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { expect, type Page, type WebSocketRoute } from "@playwright/test";
import type { Room } from "livekit-client";
import { chatMaxLength, chatTopic } from "../../src/lib/meeting-chat";
import type { RoomConnection } from "../../src/lib/room-contract";
import { connected, connection, create, invite, join, meetingTest as test, participants } from "./meeting-browser";

const log = (page: Page) => page.getByRole("log", { name: "Mensagens da reunião" });
const editor = (page: Page) => page.getByRole("textbox", { name: "Mensagem", exact: true });
const sendButton = (page: Page) => page.getByRole("button", { name: "Enviar mensagem" });

async function send(page: Page, text: string) {
  await editor(page).fill(text);
  await editor(page).press("Enter");
  await expect(editor(page)).toHaveValue("");
}

test("envia e recebe pelo painel, contabiliza não lidas e descarta histórico ao atualizar, entrar ou encerrar", async ({ meetingPages }) => {
  const [host, guest, newcomer] = await Promise.all([meetingPages.newPage(), meetingPages.newPage(), meetingPages.newPage()]);
  await create(host, meetingPages.rooms, "Anfitriã de teste");
  const link = await invite(host);
  await join(guest, link, "Convidado de teste");
  await expect(participants(host)).toHaveCount(2);
  await guest.getByRole("button", { name: "Fechar chat" }).click();
  await expect(log(guest)).toBeHidden();
  await expect(guest.getByRole("button", { name: "Abrir painel de chat", exact: true })).toBeFocused();

  await editor(host).fill("   ");
  await expect(sendButton(host)).toBeDisabled();
  await editor(host).press("Enter");
  await expect(log(host).getByRole("listitem")).toHaveCount(0);
  await send(host, "Primeira mensagem de teste");
  await send(host, "Segunda mensagem de teste");
  const unread = guest.getByRole("button", { name: "Abrir painel de chat, 2 mensagens não lidas", exact: true });
  await expect(unread).toBeVisible();
  await unread.click();
  await expect(editor(guest)).toBeFocused();
  await expect(guest.getByRole("button", { name: "Ocultar painel de chat" })).toHaveAttribute("aria-expanded", "true");
  const received = log(guest).getByRole("listitem");
  await expect(received).toHaveText([/Anfitriã de teste.*Primeira mensagem de teste/, /Anfitriã de teste.*Segunda mensagem de teste/]);
  await expect(received.first().locator("time")).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}T/);
  await expect(log(host).getByText("Você", { exact: true })).toHaveCount(2);

  await editor(guest).fill("Linha um");
  await editor(guest).press("End");
  await editor(guest).press("Shift+Enter");
  await editor(guest).pressSequentially("Linha dois");
  await expect(editor(guest)).toHaveValue("Linha um\nLinha dois");
  await expect(received).toHaveCount(2);
  await editor(guest).press("Enter");
  await expect(log(host).getByText("Linha um Linha dois")).toBeVisible();
  await expect(log(guest).getByText("Você", { exact: true })).toHaveCount(1);
  await guest.setViewportSize({ width: 320, height: 812 });
  await send(host, Array.from({ length: 26 }, (_, n) => `Linha longa de teste ${n + 1}`).join("\n"));
  await expect(received).toHaveCount(4);
  await expect.poll(() => log(guest).evaluate((element) =>
    element.scrollHeight > element.clientHeight && element.scrollHeight - element.clientHeight - element.scrollTop < 2,
  )).toBe(true);
  expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await join(newcomer, link, "Pessoa recém-chegada de teste");
  await expect(log(newcomer).getByRole("listitem")).toHaveCount(0);
  await guest.reload();
  await connected(guest);
  await expect(log(guest).getByRole("listitem")).toHaveCount(0);
  await expect(log(host).getByRole("listitem")).toHaveCount(4);
  await expect(participants(host)).toHaveCount(3);
  await send(host, "Mensagem após atualizar");
  await expect(log(newcomer).getByText("Mensagem após atualizar")).toBeVisible();
  await expect(log(guest).getByText("Mensagem após atualizar")).toBeVisible();

  host.once("dialog", (dialog) => dialog.accept());
  await host.getByRole("button", { name: "Encerrar reunião" }).click();
  for (const page of [host, guest, newcomer]) {
    await expect(page.getByText("Esta reunião foi encerrada.", { exact: true })).toBeVisible();
    await expect(log(page)).toHaveCount(0);
  }
});

test("isolamento por sala, ordenação, validação e autoria com pacotes do SDK real", async ({ meetingPages }) => {
  const [host, publisher, otherRoom] = await Promise.all([meetingPages.newPage(), meetingPages.newPage(), meetingPages.newPage()]);
  await create(host, meetingPages.rooms, "Criador de teste");
  const link = await invite(host);
  await create(otherRoom, meetingPages.rooms, "Outra sala de teste");
  await publisher.goto(link);
  const admission = await publisher.request.post(link + "/api", {
    headers: { Origin: new URL(link).origin },
    data: { action: "join", name: "Emissora autenticada de teste", proof: randomBytes(32).toString("hex") },
  });
  expect(admission.status()).toBe(200);
  // An independent browser client uses the installed LiveKit SDK and the public admission endpoint.
  await publisher.addScriptTag({ path: createRequire(import.meta.url).resolve("livekit-client") });
  const client = await publisher.evaluateHandle(async ({ url, token }: RoomConnection) => {
    const { Room } = (window as unknown as { LivekitClient: typeof import("livekit-client") }).LivekitClient;
    const room = new Room();
    await room.connect(url, token, { autoSubscribe: false });
    await room.localParticipant.waitUntilActive();
    return room;
  }, await admission.json());
  await expect(participants(host).getByText("Emissora autenticada de teste")).toBeVisible();
  const first = randomUUID();
  const payloads = [
    { id: randomUUID(), text: " \n " },
    { id: randomUUID(), text: "x".repeat(chatMaxLength + 1) },
    { id: "identificador inválido", text: "Descartar esta mensagem" },
    { id: first, text: "<em>Teste de autoria</em>", senderId: "criador", senderName: "Nome alegado", receivedAt: 1 },
    { id: first, text: "Descartar duplicata de teste" },
    { id: randomUUID(), text: "Segunda mensagem válida" },
  ];
  await client.evaluate(async (room: Room, { payloads, topic }) => {
    for (const payload of payloads) {
      await room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(payload)), { topic, reliable: true });
    }
  }, { payloads, topic: chatTopic });

  const received = log(host).getByRole("listitem");
  await expect(received).toHaveText([
    /Emissora autenticada de teste.*<em>Teste de autoria<\/em>/, /Emissora autenticada de teste.*Segunda mensagem válida/,
  ]);
  await expect(log(host).locator("em")).toHaveCount(0);
  await expect(log(otherRoom).getByRole("listitem")).toHaveCount(0);
  await client.evaluate((room: Room) => room.disconnect());
});

test("desabilita o envio durante a reconexão de sinalização e conserva rascunho e histórico", async ({ meetingPages }) => {
  const [host, guest] = await Promise.all([meetingPages.newPage(), meetingPages.newPage()]);
  let signal: WebSocketRoute | undefined;
  const reconnect = Promise.withResolvers<void>();
  await guest.routeWebSocket((url) => url.port === "7880" && /\/rtc(?:\/|$)/.test(url.pathname), async (socket) => {
    if (signal) await reconnect.promise;
    socket.connectToServer();
    signal = socket;
  });
  await create(host, meetingPages.rooms, "Anfitriã de reconexão");
  await join(guest, await invite(host), "Convidado de reconexão");
  await send(host, "Mensagem antes da interrupção");
  await expect(log(guest).getByText("Mensagem antes da interrupção")).toBeVisible();
  await editor(guest).fill("Rascunho durante a reconexão");
  expect(signal).toBeDefined();
  try {
    await signal!.close({ code: 1011, reason: "Interrupção de teste" });
    await expect(connection(guest)).toHaveText("Reconectando…");
    await expect(sendButton(guest)).toBeDisabled();
    await expect(editor(guest)).toHaveValue("Rascunho durante a reconexão");
  } finally {
    reconnect.resolve();
  }
  await connected(guest);
  await expect(log(guest).getByText("Mensagem antes da interrupção")).toBeVisible();
  await editor(guest).press("Enter");
  await expect(log(host).getByText("Rascunho durante a reconexão")).toBeVisible();
});
