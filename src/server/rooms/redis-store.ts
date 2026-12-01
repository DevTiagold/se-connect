import { Redis } from "@upstash/redis";
import { roomLimits } from "../../lib/room-contract";
import type { RoomRecord, RoomStore } from "./store";

const createRoom = `-- se-connect:create
local prior = redis.call('GET', KEYS[1])
if prior then return 'existing:' .. prior end
if redis.call('EXISTS', KEYS[2]) == 1 then return '' end
redis.call('MSET', KEYS[2], ARGV[2], KEYS[1], ARGV[1])
redis.call('PEXPIREAT', KEYS[2], ARGV[3])
redis.call('PEXPIREAT', KEYS[1], ARGV[4])
return 'created:' .. ARGV[1]`;

const writeRoom = `-- se-connect:write
local time = redis.call('TIME')
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
if now >= tonumber(ARGV[3]) or redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'PXAT', ARGV[4])
return 1`;

const limitRequests = `-- se-connect:limit
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[2]) end
if count > tonumber(ARGV[1]) then return 0 end
return 1`;

export class RedisRoomStore implements RoomStore {
  constructor(private readonly redis: Redis, private readonly prefix = "seconnect:v1") {}

  private roomKey(id: string) {
    // Creation also writes its retry key. Both use the same Redis cluster slot.
    return this.prefix + ":{rooms}:room:" + id;
  }

  async read(id: string) {
    const version = await this.redis.get<string>(this.roomKey(id));
    return version === null ? null : { room: JSON.parse(version) as RoomRecord, version };
  }

  async create(requestHash: string, room: RoomRecord, retainUntil: number) {
    const result = await this.redis.eval<(string | number)[], string>(createRoom, [
      this.prefix + ":{rooms}:create:" + requestHash,
      this.roomKey(room.id),
    ], [room.id, JSON.stringify(room), retainUntil, room.expiresAt + roomLimits.tombstoneMs]);
    if (!result) return null;
    const [status, id] = result.split(":");
    return { id, created: status === "created" };
  }

  async write(id: string, version: string, room: RoomRecord, validBefore: number, retainUntil: number) {
    return await this.redis.eval<(string | number)[], number>(writeRoom, [this.roomKey(id)], [
      version, JSON.stringify(room), validBefore, retainUntil,
    ]) === 1;
  }

  async limit(scope: string, maximum: number, windowMs: number) {
    return await this.redis.eval<number[], number>(limitRequests, [this.prefix + ":limit:" + scope], [
      maximum, windowMs,
    ]) === 1;
  }
}
