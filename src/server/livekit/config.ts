import "server-only";
import { RoomError } from "../rooms/errors";

function endpoint(raw: string | undefined, protocols: readonly string[]) {
  const url = raw ? URL.parse(raw) : null;
  if (!url || !protocols.includes(url.protocol) || url.username || url.password ||
    url.pathname !== "/" || url.search || url.hash) throw new RoomError("not_configured");
  return url;
}

export function readLiveKitConfig(env: Readonly<Record<string, string | undefined>> = process.env) {
  const { LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret, SE_CONNECT_SESSION_SECRET: sessionSecret } = env;
  const backend = endpoint(env.LIVEKIT_URL, ["http:", "https:"]);
  const browser = endpoint(env.NEXT_PUBLIC_LIVEKIT_URL, ["ws:", "wss:"]);
  const capacity = Number(env.SE_CONNECT_ROOM_CAPACITY ?? "10");
  const isLoopback = (url: URL) => ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((backend.protocol === "http:" && !isLoopback(backend)) ||
    (browser.protocol === "ws:" && (env.NODE_ENV === "production" || !isLoopback(browser))) ||
    !key || !/^[\w-]{3,128}$/.test(key) ||
    !secret || !/^[\w-]{32,256}$/.test(secret) ||
    !sessionSecret || !/^[\w-]{32,256}$/.test(sessionSecret) ||
    secret === sessionSecret || !Number.isInteger(capacity) || capacity < 1 || capacity > 100) {
    throw new RoomError("not_configured");
  }
  const localProduction = env.NODE_ENV === "production" && env.SE_CONNECT_LOCAL_SCREEN_SHARING === "1" &&
    env.WEB_BIND_IP === "127.0.0.1" && browser.protocol === "wss:" &&
    (isLoopback(browser) || browser.hostname.endsWith(".localhost"));
  const screenSharing = isLoopback(backend) &&
    ((env.NODE_ENV === "development" && isLoopback(browser)) || localProduction);
  return { backendUrl: backend.origin, browserUrl: browser.origin, key, secret, sessionSecret, capacity, screenSharing };
}

export type LiveKitConfig = ReturnType<typeof readLiveKitConfig>;
