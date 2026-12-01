import "server-only";
import { Redis } from "@upstash/redis";
import { RedisRoomStore } from "./redis-store";
import { RoomError, RoomService } from "./service";

let service: RoomService | undefined;

export function roomService(): RoomService {
  if (service) return service;
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  const endpoint = url ? URL.parse(url) : null;
  // Loopback permits the isolated HTTP fixture used by the browser tests.
  const loopback = endpoint?.protocol === "http:" && endpoint.hostname === "127.0.0.1";
  if (!url || !token || !endpoint || endpoint.username || endpoint.password ||
      (endpoint.protocol !== "https:" && !loopback)) throw new RoomError("not_configured");

  service = new RoomService(new RedisRoomStore(new Redis({
    url, token, automaticDeserialization: false, enableAutoPipelining: false, responseEncoding: false,
    signal: () => AbortSignal.timeout(5_000),
  })));
  return service;
}
