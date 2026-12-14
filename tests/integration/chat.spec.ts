import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { expect, type Page, type WebSocketRoute } from "@playwright/test";
import type { Room } from "livekit-client";
import { AccessToken, TokenVerifier, TrackSource } from "livekit-server-sdk";
import { chatMaxLength, chatTopic } from "../../src/lib/meeting-chat";
import type { RoomConnection } from "../../src/lib/room-contract";
import { readLiveKitConfig } from "../../src/server/livekit/config";
import { liveKitAdmin } from "../../src/server/livekit/admin";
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
  // Stay outside the meeting page so RoomAccess cannot resume the publisher's session.
  await publisher.goto("/");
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
    await room.connect(url, token, { autoSubscribe: false, maxRetries: 0, peerConnectionTimeout: 10_000 });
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

test("recupera o chat ao recarregar uma sala cujo ingresso usou uma credencial anterior à concessão de dados", async ({ meetingPages }) => {
  const [host, guest] = await Promise.all([meetingPages.newPage(), meetingPages.newPage()]);
  const config = readLiveKitConfig();
  const admin = liveKitAdmin(config);
  const hostName = "Anfitriã com credencial anterior de teste";
  const resumePath = "**/sala/*/api";
  await host.route(resumePath, async (route) => {
    if (route.request().method() !== "POST" || route.request().postDataJSON()?.action !== "resume") {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    if (!response.ok()) { await route.fulfill({ response }); return; }
    const admission: RoomConnection = await response.json();
    // Replace only the initial LiveKit token with the grant issued before stage 08.
    const legacy = new AccessToken(config.key, config.secret, { identity: admission.creatorId, name: hostName, ttl: 120 });
    legacy.addGrant({
      room: admission.roomId, roomJoin: true, canSubscribe: true, canPublish: true,
      canPublishSources: [TrackSource.MICROPHONE], canPublishData: false, canUpdateOwnMetadata: false,
    });
    await route.fulfill({ response, json: { ...admission, token: await legacy.toJwt() } });
  });
  const id = await create(host, meetingPages.rooms, hostName);
  await host.unroute(resumePath);
  await join(guest, await invite(host), "Convidada de recuperação de teste");
  const hostInfo = async () => (await admin.listParticipants(id)).find(({ name }) => name === hostName);
  await expect.poll(async () => (await hostInfo())?.permission?.canPublishData).toBe(false);
  const identity = (await hostInfo())!.identity;
  await editor(host).fill("Rascunho com permissão anterior");
  await editor(host).press("Enter");
  await expect(host.getByRole("complementary", { name: "Chat da reunião" }).getByRole("alert"))
    .toHaveText("O chat está indisponível nesta conexão.");
  await expect(editor(host)).toHaveValue("Rascunho com permissão anterior");
  await expect(log(guest).getByRole("listitem")).toHaveCount(0);

  await host.reload();
  await connected(host);
  await expect.poll(async () => {
    const participant = await hostInfo();
    return { identity: participant?.identity, canPublishData: participant?.permission?.canPublishData,
      sources: participant?.permission?.canPublishSources };
  }).toEqual({ identity, canPublishData: true, sources: [TrackSource.MICROPHONE] });
  await send(host, "Mensagem com a credencial atual");
  await expect(log(guest).getByText("Mensagem com a credencial atual")).toBeVisible();
  await send(guest, "Resposta após renovar o ingresso");
  await expect(log(host).getByText("Resposta após renovar o ingresso")).toBeVisible();
});

test("desabilita o envio durante a reconexão de sinalização e conserva rascunho e histórico", async ({ meetingPages }) => {
  const [host, guest] = await Promise.all([meetingPages.newPage(), meetingPages.newPage()]);
  const config = readLiveKitConfig();
  const verifier = new TokenVerifier(config.key, config.secret);
  const admin = liveKitAdmin(config);
  let signal: WebSocketRoute | undefined;
  const accessTokens: string[] = [];
  const reconnect = Promise.withResolvers<void>();
  await guest.routeWebSocket((url) => url.origin === config.browserUrl && /\/rtc(?:\/|$)/.test(url.pathname), async (socket) => {
    if (signal) await reconnect.promise;
    const token = new URL(socket.url()).searchParams.get("access_token");
    if (token) accessTokens.push(token);
    socket.connectToServer();
    signal = socket;
  });
  const id = await create(host, meetingPages.rooms, "Anfitriã de reconexão");
  await join(guest, await invite(host), "Convidado de reconexão");
  const permissions = async () => (await admin.listParticipants(id)).map(({ permission }) => permission?.canPublishData);
  await expect.poll(permissions).toEqual([true, true]);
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
  await expect.poll(permissions).toEqual([true, true]);
  expect(accessTokens.length >= 2 && accessTokens.at(-1) !== accessTokens[0]).toBe(true);
  const renewed = await verifier.verify(accessTokens.at(-1)!);
  expect(renewed.video).toMatchObject({ room: id, canPublishData: true, canPublishSources: ["microphone"] });
  await expect(log(guest).getByText("Mensagem antes da interrupção")).toBeVisible();
  await editor(guest).press("Enter");
  await expect(log(host).getByText("Rascunho durante a reconexão")).toBeVisible();
});
