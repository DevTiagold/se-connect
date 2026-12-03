import { createServer } from "node:net";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { RoomServiceClient, TokenVerifier } from "livekit-server-sdk";
import { liveKitAdmin } from "../../src/server/livekit/admin";
import { readLiveKitConfig } from "../../src/server/livekit/config";
import { liveKitRooms } from "../../src/server/livekit/rooms";
import { createProbeSession, probeSessionCookie } from "../../src/server/livekit/session";

const route = "/preview/livekit/api";
const status = (page: Page) => page.getByRole("status", { name: "Estado da conexão" });
const peers = (page: Page) => page.getByRole("list", { name: "Participantes remotos" }).getByRole("listitem");

async function setSession(context: BrowserContext, baseURL: string, value: string) {
  await context.addCookies([{
    name: probeSessionCookie, value, domain: new URL(baseURL).hostname, path: "/preview/livekit",
    httpOnly: true, sameSite: "Lax",
  }]);
}

async function connect(page: Page, roomId: string) {
  await page.goto("/preview/livekit");
  await page.getByLabel("Código da sala de teste").fill(roomId);
  await page.getByRole("button", { name: "Conectar", exact: true }).click();
}

test("troca dados WebRTC entre clientes reais, isola salas e bloqueia a reutilização após DeleteRoom", async ({
  browser, request, baseURL,
}) => {
  const config = readLiveKitConfig();
  const rooms = liveKitRooms(config);
  const admin = liveKitAdmin(config);
  const trackedRooms = new Set<string>();
  const contexts: BrowserContext[] = [];
  const origin = baseURL!;
  const issue = (context: BrowserContext, roomId: string) =>
    context.request.post(route, { headers: { Origin: origin }, data: { roomId } });
  async function create() {
    const created = await rooms.create();
    trackedRooms.add(created.name);
    expect(created.maxParticipants).toBe(config.capacity);
    expect((await rooms.find(created.name))?.sid).toBe(created.sid);
    return created.name;
  }
  async function participant(room: string, name: string) {
    const context = await browser.newContext();
    contexts.push(context);
    const admission = createProbeSession(room, name, config.sessionSecret);
    await setSession(context, origin, admission.cookie);
    return { context, identity: admission.session.identity, page: await context.newPage() };
  }
  async function join(client: Awaited<ReturnType<typeof participant>>, room: string) {
    await connect(client.page, room);
    await expect(status(client.page)).toHaveText("Conectado", { timeout: 20_000 });
    await expect(client.page.getByLabel("Identidade local")).toHaveText(client.identity);
  }

  try {
    expect((await request.get(config.backendUrl)).ok()).toBe(true);
    const a = await create();
    const b = await create();
    const first = await participant(a, "Pessoa de teste A");
    const second = await participant(a, "Pessoa de teste B");
    const isolated = await participant(b, "Pessoa de teste C");
    expect((await issue(first.context, b)).status()).toBe(401);
    expect((await request.post(route, { headers: { Origin: origin }, data: { roomId: a } })).status()).toBe(401);
    expect((await first.context.request.post(route, {
      headers: { Origin: origin }, data: { roomId: a, roomAdmin: true },
    })).status()).toBe(400);

    const [credentialResponse] = await Promise.all([
      first.page.waitForResponse((response) => response.url() === origin + route && response.request().method() === "POST"),
      join(first, a), join(second, a), join(isolated, b),
    ]);
    expect(credentialResponse.status()).toBe(200);
    expect(credentialResponse.headers()["cache-control"]).toContain("no-store");
    const old = await credentialResponse.json() as { token: string; url: string };
    const verification = new TokenVerifier(config.key, config.secret);
    expect((await verification.verify(old.token)).sub).toBe(first.identity);
    const unprivileged = new RoomServiceClient(config.backendUrl, undefined, undefined, { token: old.token });
    try {
      await unprivileged.listRooms([a]);
      throw new Error("O token de participante recebeu acesso administrativo");
    } catch (error) {
      expect([401, 403]).toContain((error as { status?: number }).status);
    }

    await expect(peers(first.page)).toHaveText(["Pessoa de teste B (" + second.identity + ")"]);
    await expect(peers(second.page)).toHaveText(["Pessoa de teste A (" + first.identity + ")"]);
    await expect(peers(isolated.page)).toHaveCount(0);
    expect((await admin.listParticipants(a)).map((p) => p.identity).sort()).toEqual([first.identity, second.identity].sort());
    expect((await admin.getParticipant(b, isolated.identity)).identity).toBe(isolated.identity);

    await first.page.getByRole("button", { name: "Enviar sinal de teste" }).click();
    await expect(second.page.getByLabel("Último sinal recebido")).toHaveText(first.identity);
    await second.page.getByRole("button", { name: "Enviar sinal de teste" }).click();
    await expect(first.page.getByLabel("Último sinal recebido")).toHaveText(second.identity);
    await expect(isolated.page.getByLabel("Último sinal recebido")).toBeEmpty();

    const replay = await participant(a, "Pessoa de teste D");
    const [header, payload, signature] = old.token.split(".");
    const invalidToken = [header, payload, (signature[0] === "a" ? "b" : "a") + signature.slice(1)].join(".");
    // Substitute only the application response. All signaling and WebRTC calls go to the real server.
    await replay.page.route("**" + route, (r) => r.fulfill({ json: { ...old, token: invalidToken } }), { times: 1 });
    await connect(replay.page, a);
    await expect(status(replay.page)).toHaveText("Conexão recusada (401)", { timeout: 20_000 });

    await second.page.getByRole("button", { name: "Desconectar", exact: true }).click();
    await expect(status(second.page)).toHaveText("Desconectado");
    await expect(peers(first.page)).toHaveCount(0);

    await rooms.remove(a);
    trackedRooms.delete(a);
    await expect(status(first.page)).toHaveText("Desconectado");
    expect(await rooms.find(a)).toBeNull();
    expect((await issue(first.context, a)).status()).toBe(404);
    await verification.verify(old.token);
    await replay.page.route("**" + route, (r) => r.fulfill({ json: old }), { times: 1 });
    await connect(replay.page, a);
    await expect(status(replay.page)).toHaveText("Conexão recusada (404)", { timeout: 20_000 });
    expect(await rooms.find(a)).toBeNull();
    await expect(status(isolated.page)).toHaveText("Conectado");
    expect((await rooms.find(b))?.name).toBe(b);
  } finally {
    const cleanup = await Promise.allSettled([
      ...contexts.map((context) => context.close()),
      ...Array.from(trackedRooms, (id) => rooms.remove(id)),
    ]);
    expect(cleanup.map((result) => result.status)).not.toContain("rejected");
  }
});

test("traduz indisponibilidade administrativa em uma porta de teste reservada", async () => {
  const server = createServer((connection) => connection.destroy());
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject).listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Porta de teste indisponível");
    const rooms = liveKitRooms({ ...readLiveKitConfig(), backendUrl: "http://127.0.0.1:" + address.port });
    await expect(rooms.create()).rejects.toMatchObject({ code: "storage_unavailable" });
  } finally {
    if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
