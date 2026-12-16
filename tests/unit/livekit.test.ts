// @vitest-environment node
import { TokenVerifier } from "livekit-server-sdk";
import { afterEach, expect, it, vi } from "vitest";
import { readLiveKitConfig } from "@/server/livekit/config";
import { liveKitRooms } from "@/server/livekit/rooms";
import { createProbeSession, readProbeSession } from "@/server/livekit/session";
import { issueProbeToken } from "@/server/livekit/tokens";
import { createRoomId } from "@/server/rooms/identity";

vi.mock("server-only", () => ({}));

const env = {
  LIVEKIT_URL: "http://127.0.0.1:7880",
  NEXT_PUBLIC_LIVEKIT_URL: "ws://127.0.0.1:7880",
  LIVEKIT_API_KEY: "unit-test-key",
  LIVEKIT_API_SECRET: "a".repeat(32),
  SE_CONNECT_SESSION_SECRET: "b".repeat(32),
};
const config = readLiveKitConfig(env);
const room = "c".repeat(32);
const anotherRoom = "d".repeat(32);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("separa sinalização, administração e assinatura de sessão", () => {
  expect(config).toMatchObject({ backendUrl: env.LIVEKIT_URL, browserUrl: env.NEXT_PUBLIC_LIVEKIT_URL, capacity: 10 });
  expect(readLiveKitConfig({ ...env, SE_CONNECT_ROOM_CAPACITY: "5" }).capacity).toBe(5);
  expect(readLiveKitConfig({ ...env, NODE_ENV: "production", NEXT_PUBLIC_LIVEKIT_URL: "wss://rtc.example" }).browserUrl)
    .toBe("wss://rtc.example");
});

const localProduction = {
  ...env,
  NODE_ENV: "production",
  NEXT_PUBLIC_LIVEKIT_URL: "wss://rtc.localhost:3443",
  WEB_BIND_IP: "127.0.0.1",
  SE_CONNECT_LOCAL_SCREEN_SHARING: "1",
};

it.each([
  [{}, true],
  [{ SE_CONNECT_LOCAL_SCREEN_SHARING: undefined }, false],
  [{ SE_CONNECT_LOCAL_SCREEN_SHARING: "0" }, false],
  [{ WEB_BIND_IP: "0.0.0.0" }, false],
  [{ WEB_BIND_IP: undefined }, false],
  [{ NEXT_PUBLIC_LIVEKIT_URL: "wss://rtc.example.test" }, false],
  [{ NEXT_PUBLIC_LIVEKIT_URL: "wss://rtc.localhost.example.test" }, false],
  [{ LIVEKIT_URL: "https://rtc.internal.example.test" }, false],
] as const)("exige habilitação explícita e rede local para tela em produção (caso %#)", (overrides, allowed) => {
  expect(readLiveKitConfig({ ...localProduction, ...overrides }).screenSharing).toBe(allowed);
});

it.each([
  {},
  { ...env, LIVEKIT_URL: "http://other.example" },
  { ...env, LIVEKIT_URL: "https://user:secret@rtc.example" },
  { ...env, NEXT_PUBLIC_LIVEKIT_URL: "ws://other.example" },
  { ...env, NODE_ENV: "production" },
  { ...env, LIVEKIT_API_SECRET: "short" },
  { ...env, SE_CONNECT_SESSION_SECRET: env.LIVEKIT_API_SECRET },
  { ...env, SE_CONNECT_ROOM_CAPACITY: "0" },
  { ...env, SE_CONNECT_ROOM_CAPACITY: "2.5" },
])("rejeita configuração ausente ou inválida (caso %#)", (invalidEnv) => {
  expect(() => readLiveKitConfig(invalidEnv)).toThrow(expect.objectContaining({ code: "not_configured" }));
});

it("gera identificadores de 128 bits e usa identidades distintas para nomes iguais", () => {
  const id = createRoomId();
  expect(id).toMatch(/^[a-f0-9]{32}$/);
  expect(createRoomId()).not.toBe(id);
  const first = createProbeSession(room, "Pessoa de teste", config.sessionSecret);
  const second = createProbeSession(room, "Pessoa de teste", config.sessionSecret);
  expect(first.session.identity).not.toBe(second.session.identity);
});

it("rejeita sessões alteradas, expiradas ou de outra sala", () => {
  vi.useFakeTimers();
  const { cookie, session } = createProbeSession(room, "  Pessoa   de teste ", config.sessionSecret);
  expect(readProbeSession(cookie, room, config.sessionSecret)).toEqual({ ...session, name: "Pessoa de teste" });
  const changed = (cookie[0] === "a" ? "b" : "a") + cookie.slice(1);
  for (const input of [changed, undefined]) {
    expect(() => readProbeSession(input, room, config.sessionSecret)).toThrow(expect.objectContaining({ code: "unauthorized" }));
  }
  expect(() => readProbeSession(cookie, anotherRoom, config.sessionSecret)).toThrow(expect.objectContaining({ code: "unauthorized" }));
  vi.setSystemTime(session.expiresAt * 1_000);
  expect(() => readProbeSession(cookie, room, config.sessionSecret)).toThrow(expect.objectContaining({ code: "unauthorized" }));
});

it("emite e verifica JWT curto, individual e vinculado à sala com privilégios mínimos", async () => {
  const { cookie, session } = createProbeSession(room, "Pessoa de teste", config.sessionSecret);
  const fetch = vi.fn().mockResolvedValue(Response.json({ rooms: [{ name: room }] }));
  vi.stubGlobal("fetch", fetch);
  const { token, url } = await issueProbeToken(config, room, cookie);
  expect(url).toBe(config.browserUrl);
  const verified = await new TokenVerifier(config.key, config.secret).verify(token);
  expect(verified).toMatchObject({ sub: session.identity, name: session.name, video: {
    room, roomJoin: true, canPublish: false, canSubscribe: true, canPublishData: true,
  } });
  for (const permission of ["roomAdmin", "roomCreate", "roomList", "roomRecord", "canUpdateOwnMetadata"]) {
    expect(verified.video).not.toHaveProperty(permission, true);
  }
  const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
  expect(claims.exp - claims.nbf).toBeGreaterThanOrEqual(119);
  expect(claims.exp - claims.nbf).toBeLessThanOrEqual(120);
  expect(claims.exp).toBeLessThanOrEqual(session.expiresAt);
  await expect(new TokenVerifier(config.key, "invalid".repeat(8)).verify(token)).rejects.toThrow();
});

it("recusa a emissão sem sessão válida ou sala existente", async () => {
  const { cookie } = createProbeSession(room, "Pessoa de teste", config.sessionSecret);
  const fetch = vi.fn().mockResolvedValue(Response.json({ rooms: [] }));
  vi.stubGlobal("fetch", fetch);
  await expect(issueProbeToken(config, anotherRoom, cookie)).rejects.toMatchObject({ code: "unauthorized" });
  expect(fetch).not.toHaveBeenCalled();
  await expect(issueProbeToken(config, room, cookie)).rejects.toMatchObject({ code: "room_not_found" });
});

it("traduz falhas da administração sem repassar detalhes sensíveis", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("sensitive upstream message")));
  await expect(liveKitRooms(config).find(room)).rejects.toMatchObject({ code: "storage_unavailable" });
});
