import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { roomErrors, roomLimits, type RoomErrorCode, type RoomView } from "../../lib/room-contract";
import type { ParticipantRecord, RoomRecord, RoomStore } from "./store";

export class RoomError extends Error {
  constructor(readonly code: RoomErrorCode) {
    super(roomErrors[code][1]);
  }
}

const maxAttempts = 12;

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function createRoomId() {
  return randomBytes(16).toString("hex");
}

function sessionToken(proof: string, salt: string) {
  return createHmac("sha256", Buffer.from(proof, "hex")).update(salt).digest("hex");
}

function newParticipant(roomId: string, name: string, proof: string, now: number): ParticipantRecord {
  const sessionSalt = randomBytes(32).toString("hex");
  return {
    id: createRoomId(), roomId, name, joinedAt: now, lastActivityAt: now, sessionSalt,
    requestHash: digest(proof), sessionHash: digest(sessionToken(proof, sessionSalt)),
  };
}

const validToken = (token: string | undefined): token is string =>
  token !== undefined && /^[a-f0-9]{64}$/.test(token);

function requireToken(token: string | undefined) {
  if (!validToken(token)) throw new RoomError("unauthorized");
}

function findSession(room: RoomRecord, token: string | undefined) {
  if (!validToken(token)) return;
  const hash = Buffer.from(digest(token), "hex");
  return room.participants.find((p) =>
    p.leftAt === undefined && p.roomId === room.id &&
    timingSafeEqual(hash, Buffer.from(p.sessionHash, "hex")),
  );
}

function authorized(room: RoomRecord, token: string | undefined) {
  const participant = findSession(room, token);
  if (!participant) throw new RoomError("unauthorized");
  return participant;
}

function activeParticipants(room: RoomRecord, now: number) {
  return room.participants.filter((p) =>
    p.leftAt === undefined && p.lastActivityAt + roomLimits.presenceMs > now,
  );
}

function deadline(room: RoomRecord) {
  return Math.min(room.expiresAt, room.occupiedUntil + roomLimits.idleMs);
}

function readView(room: RoomRecord, participant: ParticipantRecord, now: number): RoomView {
  return {
    roomId: room.id,
    selfId: participant.id,
    isCreator: participant.id === room.creatorId,
    participants: activeParticipants(room, now).map(({ id, name }) => ({
      id, name, isCreator: id === room.creatorId,
    })),
  };
}

export class RoomService {
  constructor(private readonly store: RoomStore, private readonly clock = Date.now) {}

  private async load(id: string) {
    const snapshot = await this.store.read(id);
    if (!snapshot) throw new RoomError("room_not_found");
    const now = this.clock();
    if (snapshot.room.state === "closed") throw new RoomError("room_closed");
    if (now >= deadline(snapshot.room)) throw new RoomError("room_expired");
    return { ...snapshot, now };
  }

  private async update<T>(
    id: string,
    change: (room: RoomRecord, now: number) => { value: T; write: boolean },
  ): Promise<T> {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const { room, version, now } = await this.load(id);
      const validBefore = deadline(room);
      const result = change(room, now);
      if (!result.write || await this.store.write(
        id, version, room, validBefore,
        (room.state === "closed" ? now : deadline(room)) + roomLimits.tombstoneMs,
      )) return result.value;
    }
    throw new RoomError("storage_unavailable");
  }

  private async checkLimit(scope: string, maximum: number, windowMs: number) {
    if (!await this.store.limit(scope, maximum, windowMs)) throw new RoomError("rate_limited");
  }

  async create(name: string, proof: string) {
    await this.checkLimit("create", 60, 60_000);
    const requestHash = digest(proof);
    for (let attempt = 0; attempt < 4; attempt++) {
      const id = createRoomId();
      const now = this.clock();
      const creator = newParticipant(id, name, proof, now);
      const room: RoomRecord = {
        id, creatorId: creator.id, state: "open", createdAt: now,
        expiresAt: now + roomLimits.maxAgeMs, occupiedUntil: now + roomLimits.presenceMs,
        participants: [creator],
      };
      const registration = await this.store.create(requestHash, room, deadline(room) + roomLimits.tombstoneMs);
      if (!registration) continue;
      if (registration.created) return this.admission(room, creator, proof);
      const { room: previous } = await this.load(registration.id);
      const original = previous.participants.find((p) => p.id === previous.creatorId);
      if (!original || original.requestHash !== requestHash) throw new RoomError("request_conflict");
      return this.admission(previous, original, proof, name);
    }
    throw new RoomError("storage_unavailable");
  }

  private admission(room: RoomRecord, participant: ParticipantRecord, proof: string, name = participant.name) {
    if (participant.leftAt !== undefined || participant.name !== name) throw new RoomError("request_conflict");
    return {
      roomId: room.id, expiresAt: room.expiresAt,
      token: sessionToken(proof, participant.sessionSalt),
    };
  }

  async join(id: string, name: string, proof: string, token?: string) {
    await this.checkLimit("join", 180, 60_000);
    const { room } = await this.load(id);
    if (findSession(room, token)) return { roomId: id };
    const hash = digest(proof);
    if (!room.participants.some((p) => p.requestHash === hash)) {
      await this.checkLimit("join:" + id, 100, 60 * 60_000);
    }
    return this.update(id, (current, now) => {
      const previous = current.participants.find((p) => p.requestHash === hash);
      if (previous) return { value: this.admission(current, previous, proof, name), write: false };
      if (activeParticipants(current, now).length >= roomLimits.participants) {
        throw new RoomError("room_full");
      }
      const participant = newParticipant(id, name, proof, now);
      current.participants.push(participant);
      current.occupiedUntil = Math.max(current.occupiedUntil, now + roomLimits.presenceMs);
      return { value: this.admission(current, participant, proof), write: true };
    });
  }

  async access(id: string, token?: string) {
    const { room, now } = await this.load(id);
    const participant = findSession(room, token);
    if (participant) return readView(room, participant, now);
    if (activeParticipants(room, now).length >= roomLimits.participants) throw new RoomError("room_full");
    return null;
  }

  async presence(id: string, token?: string) {
    requireToken(token);
    const { room, now } = await this.load(id);
    return readView(room, authorized(room, token), now);
  }

  async heartbeat(id: string, token?: string) {
    requireToken(token);
    return this.update(id, (room, now) => {
      const participant = authorized(room, token);
      const active = activeParticipants(room, now);
      if (!active.includes(participant) && active.length >= roomLimits.participants) {
        throw new RoomError("room_full");
      }
      // A retry immediately following a successful heartbeat needs no write.
      if (now - participant.lastActivityAt < roomLimits.heartbeatMs / 2) {
        return { value: readView(room, participant, now), write: false };
      }
      participant.lastActivityAt = now;
      room.occupiedUntil = Math.max(room.occupiedUntil, now + roomLimits.presenceMs);
      return { value: readView(room, participant, now), write: true };
    });
  }

  async leave(id: string, token?: string) {
    requireToken(token);
    return this.update(id, (room, now) => {
      const participant = authorized(room, token);
      const wasActive = activeParticipants(room, now).includes(participant);
      participant.leftAt = now;
      if (wasActive) {
        room.occupiedUntil = Math.max(now, ...activeParticipants(room, now).map(
          (p) => p.lastActivityAt + roomLimits.presenceMs,
        ));
      }
      return { value: undefined, write: true };
    });
  }

  async close(id: string, token?: string) {
    requireToken(token);
    return this.update(id, (room) => {
      if (authorized(room, token).id !== room.creatorId) throw new RoomError("forbidden");
      room.state = "closed";
      room.participants = [];
      return { value: undefined, write: true };
    });
  }
}
