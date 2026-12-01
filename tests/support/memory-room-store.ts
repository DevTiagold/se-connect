import { roomLimits } from "../../src/lib/room-contract";
import type { RoomRecord, RoomStore } from "../../src/server/rooms/store";

type Entry = { data: string; expires: number };

export class MemoryRoomStore implements RoomStore {
  private readonly entries = new Map<string, Entry>();
  fail = false;

  constructor(private readonly clock: () => number) {}

  private current(key: string) {
    if (this.fail) throw new Error("Storage failure");
    const entry = this.entries.get(key);
    if (entry && this.clock() < entry.expires) return entry.data;
    this.entries.delete(key);
    return null;
  }

  async read(id: string) {
    const version = this.current(id);
    return version ? { version, room: JSON.parse(version) as RoomRecord } : null;
  }

  async create(requestHash: string, room: RoomRecord, retainUntil: number) {
    const key = "create:" + requestHash;
    const previous = this.current(key);
    if (previous) return { id: previous, created: false };
    if (this.current(room.id)) return null;
    this.entries.set(room.id, { data: JSON.stringify(room), expires: retainUntil });
    this.entries.set(key, { data: room.id, expires: room.expiresAt + roomLimits.tombstoneMs });
    return { id: room.id, created: true };
  }

  async write(id: string, version: string, room: RoomRecord, validBefore: number, retainUntil: number) {
    if (this.current(id) !== version || this.clock() >= validBefore) return false;
    this.entries.set(id, { data: JSON.stringify(room), expires: retainUntil });
    return true;
  }

  async limit(scope: string, maximum: number, windowMs: number) {
    const key = "limit:" + scope;
    const previous = this.current(key);
    const count = Number(previous ?? 0) + 1;
    this.entries.set(key, {
      data: String(count), expires: previous ? this.entries.get(key)!.expires : this.clock() + windowMs,
    });
    return count <= maximum;
  }
}
