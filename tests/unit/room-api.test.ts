// @vitest-environment node
import { randomBytes } from "node:crypto";
import { AccessToken, TokenVerifier, TrackSource } from "livekit-server-sdk";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST as create } from "@/app/api/rooms/route";
import { GET, POST } from "@/app/sala/[roomId]/api/route";

vi.mock("server-only", () => ({}));

const origin = "http://localhost:3000";
const key = "unit-room-test";
const secret = "a".repeat(32);
const proof = () => randomBytes(32).toString("hex");
const credentials = () => ({ name: "Pessoa de teste", proof: proof() });
const rooms = new Map<string, { name: string; sid: string; maxParticipants: number }>();
const fetchAdmin = vi.fn();

function request(path: string, body?: object, cookie?: string) {
  return new NextRequest(origin + path, body && {
    method: "POST", headers: { origin, host: "localhost:3000", "content-type": "application/json", ...(cookie && { cookie }) },
    body: JSON.stringify(body),
  });
}

async function createRoom(body = credentials()) {
  const response = await create(request("/api/rooms", body));
  const result = await response.json();
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  return { response, result, cookie };
}

function action(id: string, body: object, cookie?: string) {
  return POST(request("/sala/" + id + "/api", body, cookie), { params: Promise.resolve({ roomId: id }) });
}

beforeEach(() => {
  rooms.clear();
  vi.stubEnv("LIVEKIT_URL", "http://127.0.0.1:7880");
  vi.stubEnv("NEXT_PUBLIC_LIVEKIT_URL", "ws://127.0.0.1:7880");
  vi.stubEnv("LIVEKIT_API_KEY", key);
  vi.stubEnv("LIVEKIT_API_SECRET", secret);
  vi.stubEnv("SE_CONNECT_SESSION_SECRET", "b".repeat(32));
  vi.stubEnv("SE_CONNECT_ROOM_CAPACITY", "2");
  fetchAdmin.mockReset().mockImplementation(async (url: URL, options: RequestInit) => {
    const { name, names, room, maxParticipants } = JSON.parse(String(options.body));
    switch (url.pathname.split("/").at(-1)) {
      case "CreateRoom": {
        const created = { name, sid: "RM_" + name, maxParticipants };
        rooms.set(name, created);
        return Response.json(created);
      }
      case "ListRooms":
        return Response.json({ rooms: [...rooms.values()].filter((entry) => !names || names.includes(entry.name)) });
      case "ListParticipants":
        return Response.json({ participants: [] });
      case "RemoveParticipant":
        return Response.json({});
      case "DeleteRoom":
        rooms.delete(room);
        return Response.json({});
      default:
        throw new Error("Unexpected LiveKit operation");
    }
  });
  vi.stubGlobal("fetch", fetchAdmin);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("cria uma sala uma única vez por solicitação e emite um JWT restrito e um cookie por sala", async () => {
  const body = credentials();
  const [first, second] = await Promise.all([createRoom(body), createRoom(body)]);
  expect(first.response.status).toBe(201);
  expect(first.result.roomId).toMatch(/^[a-f0-9]{32}$/);
  expect(second.result).toMatchObject({ roomId: first.result.roomId, creatorId: first.result.creatorId });
  expect(rooms.size).toBe(1);
  expect(fetchAdmin.mock.calls.map(([url]) => (url as URL).pathname.split("/").at(-1))).toEqual([
    "CreateRoom", "ListParticipants", "ListRooms", "ListParticipants",
  ]);
  expect(first.response.headers.get("cache-control")).toContain("no-store");
  expect(first.response.headers.get("set-cookie")).toContain("Path=/sala/" + first.result.roomId);
  expect(first.response.headers.get("set-cookie")).toContain("HttpOnly");
  const claims = await new TokenVerifier(key, secret).verify(first.result.token);
  expect(claims).toMatchObject({ sub: first.result.creatorId, name: body.name, video: {
    room: first.result.roomId, roomJoin: true, canPublish: true, canPublishData: true, canSubscribe: true,
    canUpdateOwnMetadata: false,
  } });
  expect(claims.video?.canPublishSources).toEqual(["microphone"]);
  expect(claims.video?.roomAdmin).not.toBe(true);
});

it("recusa a criação quando a administração falha e não entrega sessão", async () => {
  fetchAdmin.mockRejectedValueOnce(new Error("Erro interno de teste"));
  const result = await createRoom();
  expect(result.response.status).toBe(503);
  expect(result.result).toMatchObject({ error: "storage_unavailable" });
  expect(result.cookie).toBeUndefined();
});

it.each([
  ["development", "ws://127.0.0.1:7880", "0", true],
  ["development", "wss://rtc.example.test", "0", false],
  ["production", "wss://localhost:7880", "0", false],
  ["production", "wss://rtc.localhost:3443", "1", true],
] as const)("mantém o JWT sem permissão de tela em %s com sinalização %s e opção %s", async (env, url, option, allowed) => {
  vi.stubEnv("NODE_ENV", env);
  vi.stubEnv("NEXT_PUBLIC_LIVEKIT_URL", url);
  vi.stubEnv("SE_CONNECT_LOCAL_SCREEN_SHARING", option);
  vi.stubEnv("WEB_BIND_IP", "127.0.0.1");
  const room = await createRoom();
  expect(room.response.status).toBe(201);
  expect(room.result.screenSharing).toBe(allowed);
  const claims = await new TokenVerifier(key, secret).verify(room.result.token);
  expect(claims.video?.canPublishSources).toEqual(["microphone"]);
  expect(claims.video?.canPublishData).toBe(true);
  if (!allowed) {
    const status = await action(room.result.roomId, { action: "screen-status" }, room.cookie);
    expect(await status.json()).toEqual({ phase: "unavailable" });
  }
});

it("exige uma sessão da própria sala e uma conexão presente antes da reserva", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const host = await createRoom();
  const other = await createRoom();
  const id = host.result.roomId;
  expect((await action(id, { action: "screen-status" })).status).toBe(401);
  expect((await action(id, { action: "screen-status" }, other.cookie)).status).toBe(401);
  const status = await action(id, { action: "screen-status" }, host.cookie);
  expect(await status.json()).toEqual({ phase: "available" });
  const reservation = await action(id, { action: "screen-reserve", attempt: proof() }, host.cookie);
  expect(reservation.status).toBe(409);
  expect(await reservation.json()).toMatchObject({ error: "screen_unavailable" });
  expect((await action(id, { action: "screen-reserve", attempt: "invalid" }, host.cookie)).status).toBe(400);
});

it("serializa vagas pendentes e restaura a identidade com nomes iguais", async () => {
  const host = await createRoom();
  const id = host.result.roomId;
  const guestBody = { action: "join", ...credentials() };
  const [first, second] = await Promise.all([
    action(id, guestBody), action(id, { action: "join", ...credentials() }),
  ]);
  expect(first.status).toBe(200);
  expect(second.status).toBe(409);
  expect(await second.json()).toMatchObject({ error: "room_full" });
  const guest = await first.json();
  const cookie = first.headers.get("set-cookie")!.split(";")[0];
  const resumed = await action(id, { action: "resume" }, cookie);
  const principal = async (token: string) => (await new TokenVerifier(key, secret).verify(token)).sub;
  expect(await principal(guest.token)).not.toBe(host.result.creatorId);
  expect(await principal((await resumed.json()).token)).toBe(await principal(guest.token));
  const foreign = await createRoom();
  expect(await (await action(foreign.result.roomId, { action: "resume" }, cookie)).json()).toBeNull();
  expect(await (await action(id, { action: "resume" }, cookie + "a")).json()).toBeNull();
});

it("restringe o encerramento ao criador e invalida a sessão de quem sai", async () => {
  const host = await createRoom();
  const id = host.result.roomId;
  const joined = await action(id, { action: "join", ...credentials() });
  const guestCookie = joined.headers.get("set-cookie")!.split(";")[0];
  expect((await action(id, { action: "close" }, guestCookie)).status).toBe(403);
  const left = await action(id, { action: "leave" }, guestCookie);
  expect(left.status).toBe(200);
  expect(left.headers.get("set-cookie")).toContain("Expires=Thu, 01 Jan 1970");
  expect(await (await action(id, { action: "resume" }, guestCookie)).json()).toBeNull();
  expect((await action(id, { action: "close" }, host.cookie)).status).toBe(200);
  expect(rooms.has(id)).toBe(false);
  const ended = await GET(request("/sala/" + id + "/api"), { params: Promise.resolve({ roomId: id }) });
  expect(ended.status).toBe(410);
  expect(await ended.json()).toMatchObject({ error: "room_closed" });
});

it("impede admissão após uma falha de encerramento e permite a retentativa do criador", async () => {
  const host = await createRoom();
  const id = host.result.roomId;
  const reply = fetchAdmin.getMockImplementation()!;
  fetchAdmin.mockImplementation(async (url: URL, options: RequestInit) => {
    if (url.pathname.endsWith("/DeleteRoom")) throw new Error("Timeout de teste");
    return reply(url, options);
  });
  expect((await action(id, { action: "close" }, host.cookie)).status).toBe(503);
  expect((await action(id, { action: "join", ...credentials() })).status).toBe(503);
  fetchAdmin.mockImplementation(reply);
  expect((await action(id, { action: "close" }, host.cookie)).status).toBe(200);
  expect(rooms.has(id)).toBe(false);
});

it("detecta a expiração nativa e impede recuperar a sessão da sala removida", async () => {
  const host = await createRoom();
  const id = host.result.roomId;
  rooms.delete(id);
  const response = await action(id, { action: "resume" }, host.cookie);
  expect(response.status).toBe(410);
  expect(await response.json()).toMatchObject({ error: "room_expired" });
});

it("reconecta somente a sessão válida da mesma sala e mantém o encerramento terminal", async () => {
  const host = await createRoom();
  const other = await createRoom();
  const id = host.result.roomId;
  for (const cookie of [undefined, other.cookie]) {
    const expired = await action(id, { action: "reconnect" }, cookie);
    expect(expired.status).toBe(401);
    expect(await expired.json()).toMatchObject({ error: "session_expired" });
  }
  const resumed = await action(id, { action: "reconnect" }, host.cookie);
  expect(resumed.status).toBe(200);
  const token = await new TokenVerifier(key, secret).verify((await resumed.json()).token);
  expect(token).toMatchObject({ sub: host.result.creatorId, video: { room: id, canPublishData: true } });
  expect((await action(id, { action: "close" }, host.cookie)).status).toBe(200);
  const closed = await action(id, { action: "reconnect" }, host.cookie);
  expect(closed.status).toBe(410);
  expect(await closed.json()).toMatchObject({ error: "room_closed" });
});

it("emite a concessão atual de dados após recarregar o módulo em desenvolvimento e conserva a sala anterior", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubGlobal("seConnectMeetings", undefined);
  vi.resetModules();
  vi.doMock("@/server/livekit/tokens", async (importOriginal) => {
    const current = await importOriginal<typeof import("@/server/livekit/tokens")>();
    return {
      ...current,
      async issueMeetingToken(
        config: Parameters<typeof current.issueMeetingToken>[0],
        member: Parameters<typeof current.issueMeetingToken>[1],
      ) {
        const token = new AccessToken(config.key, config.secret, { identity: member.identity, name: member.name });
        token.addGrant({
          room: member.room, roomJoin: true, canSubscribe: true, canPublish: true,
          canPublishSources: [TrackSource.MICROPHONE], canPublishData: false, canUpdateOwnMetadata: false,
        });
        return { url: config.browserUrl, screenSharing: config.screenSharing, token: await token.toJwt() };
      },
    };
  });

  try {
    const previous = await import("@/app/api/rooms/route");
    const response = await previous.POST(request("/api/rooms", credentials()));
    expect(response.status).toBe(201);
    const host = await response.json();
    const cookie = response.headers.get("set-cookie")!.split(";")[0];
    const verifier = new TokenVerifier(key, secret);
    expect((await verifier.verify(host.token)).video?.canPublishData).toBe(false);

    vi.doUnmock("@/server/livekit/tokens");
    vi.resetModules();
    const { POST: reloaded } = await import("@/app/sala/[roomId]/api/route");
    const { POST: createReloaded } = await import("@/app/api/rooms/route");
    const roomPath = "/sala/" + host.roomId + "/api";
    const context = { params: Promise.resolve({ roomId: host.roomId }) };
    const resumed = await reloaded(request(roomPath, { action: "resume" }, cookie), context);
    const joined = await reloaded(request(roomPath, { action: "join", ...credentials() }), context);
    const fresh = await createReloaded(request("/api/rooms", credentials()));

    expect([resumed.status, joined.status, fresh.status]).toEqual([200, 200, 201]);
    const [hostGrant, guestGrant, freshGrant] = await Promise.all(
      [resumed, joined, fresh].map(async (res) => verifier.verify((await res.json()).token)),
    );
    expect(hostGrant.sub).toBe(host.creatorId);
    expect(guestGrant.sub).not.toBe(hostGrant.sub);
    for (const jwt of [hostGrant, guestGrant, freshGrant]) {
      expect(jwt.video).toMatchObject({
        canPublishData: true, canPublishSources: ["microphone"], canUpdateOwnMetadata: false,
      });
    }
    expect(hostGrant.video?.room).toBe(host.roomId);
    expect(guestGrant.video?.room).toBe(host.roomId);
  } finally {
    vi.doUnmock("@/server/livekit/tokens");
    vi.resetModules();
  }
});
