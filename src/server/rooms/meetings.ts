import "server-only";
import type { PresentationAction, PresentationStatus } from "../../lib/room-contract";
import { readLiveKitConfig, type LiveKitConfig } from "../livekit/config";
import { liveKitRooms } from "../livekit/rooms";
import { readMeetingSession, signMeetingSession } from "../livekit/session";
import { issueMeetingToken, liveKitTokenSeconds } from "../livekit/tokens";
import { RoomError } from "./errors";
import { createRoomId } from "./identity";
import { MeetingPresentation } from "./presentation";

type Credentials = { name: string; proof: string };
type Member = ReturnType<typeof readMeetingSession> & { reservedUntil: number };
type Meeting = {
  id: string;
  sid: string;
  creatorId: string;
  members: Map<string, Member>;
  proofs: Map<string, { identity: string; until: number }>;
  closing: boolean;
  presentation: MeetingPresentation;
};

const sessionSeconds = 12 * 60 * 60;
const retrySeconds = 5 * 60;
const now = () => Math.floor(Date.now() / 1_000);

class Meetings {
  private rooms = new Map<string, Meeting>();
  private ended = new Map<string, { code: "room_closed" | "room_expired"; until: number }>();
  private creations = new Map<string, { id: string; name: string; until: number }>();
  private operations = new Map<string, Promise<unknown>>();

  constructor() {
    setInterval(() => { void this.sweep().catch(() => {}); }, 60_000).unref();
  }

  private async serialize<T>(key: string, action: () => Promise<T>) {
    const previous = this.operations.get(key) ?? Promise.resolve();
    const operation = previous.catch(() => {}).then(action);
    this.operations.set(key, operation);
    try {
      return await operation;
    } finally {
      if (this.operations.get(key) === operation) this.operations.delete(key);
    }
  }

  private retire(id: string, code: "room_closed" | "room_expired") {
    this.rooms.delete(id);
    this.ended.set(id, { code, until: now() + retrySeconds });
  }

  private async sweep() {
    const time = now();
    for (const [id, entry] of this.ended) if (entry.until <= time) this.ended.delete(id);
    for (const [proof, entry] of this.creations) {
      if (entry.until <= time && !this.operations.has(proof)) this.creations.delete(proof);
    }
    const meetings = [...this.rooms.values()].filter(({ id }) => !this.operations.has(id));
    if (!meetings.length) return;
    const active = new Set((await liveKitRooms(readLiveKitConfig()).list()).map(({ sid }) => sid));
    for (const meeting of meetings) {
      if (this.rooms.get(meeting.id) !== meeting || this.operations.has(meeting.id)) continue;
      if (!active.has(meeting.sid)) {
        this.retire(meeting.id, meeting.closing ? "room_closed" : "room_expired");
        continue;
      }
      if (meeting.closing) {
        void this.serialize(meeting.id, async () => {
          const { config } = await this.activeMeeting(meeting.id, true);
          await this.deleteRoom(meeting.id, config);
        }).catch(() => {});
      } else if (meeting.presentation.pending) {
        void this.serialize(meeting.id, async () => {
          const { config } = await this.activeMeeting(meeting.id);
          const rooms = liveKitRooms(config);
          await meeting.presentation.reconcile(rooms, await rooms.participants(meeting.id));
        }).catch(() => {});
      }
      for (const [id, member] of meeting.members) if (member.expiresAt <= time) meeting.members.delete(id);
      for (const [proof, entry] of meeting.proofs) if (entry.until <= time) meeting.proofs.delete(proof);
    }
  }

  private async activeMeeting(id: string, allowClosing = false) {
    const meeting = this.rooms.get(id);
    if (!meeting) throw new RoomError(this.ended.get(id)?.code ?? "room_not_found");
    const config = readLiveKitConfig();
    const room = await liveKitRooms(config).find(id);
    if (room?.sid !== meeting.sid) {
      const code = meeting.closing ? "room_closed" : "room_expired";
      this.retire(id, code);
      throw new RoomError(code);
    }
    if (meeting.closing && !allowClosing) throw new RoomError("meeting_unavailable");
    return { meeting, config, capacity: room.maxParticipants };
  }

  private member(meeting: Meeting, name: string): Member {
    return {
      room: meeting.id, identity: createRoomId(), name,
      expiresAt: now() + sessionSeconds, reservedUntil: 0,
    };
  }

  private authenticate(meeting: Meeting, config: LiveKitConfig, cookie?: string) {
    const session = readMeetingSession(cookie, meeting.id, config.sessionSecret);
    const member = meeting.members.get(session.identity);
    if (!member) throw new RoomError("unauthorized");
    return member;
  }

  private async admit(meeting: Meeting, config: LiveKitConfig, member: Member, capacity: number) {
    const occupied = new Set((await liveKitRooms(config).participants(meeting.id)).map(({ identity }) => identity));
    const time = now();
    for (const peer of meeting.members.values()) {
      if (peer.reservedUntil > time) occupied.add(peer.identity);
    }
    if (!occupied.has(member.identity) && occupied.size >= capacity) throw new RoomError("room_full");
    const grant = await issueMeetingToken(config, member);
    member.reservedUntil = Math.min(now() + liveKitTokenSeconds, member.expiresAt);
    meeting.members.set(member.identity, member);
    const { room, identity, name, expiresAt } = member;
    return {
      connection: { roomId: room, creatorId: meeting.creatorId, ...grant },
      cookie: signMeetingSession({ room, identity, name, expiresAt }, config.sessionSecret),
      expiresAt,
    };
  }

  async create({ name, proof }: Credentials) {
    return this.serialize(proof, async () => {
      const config = readLiveKitConfig();
      const previous = this.creations.get(proof);
      if (previous && previous.name !== name) throw new RoomError("request_conflict");
      const id = previous?.id ?? createRoomId();
      return this.serialize(id, async () => {
        if (!previous) {
          this.creations.set(proof, { id, name, until: now() + retrySeconds });
        }
        const existing = this.rooms.get(id);
        if (existing) {
          const active = await this.activeMeeting(id);
          const creator = existing.members.get(existing.creatorId);
          if (!creator) throw new RoomError("unauthorized");
          return this.admit(existing, active.config, creator, active.capacity);
        }
        const ended = this.ended.get(id);
        if (ended) throw new RoomError(ended.code);
        const room = await liveKitRooms(config).create(id);
        const meeting: Meeting = { id, sid: room.sid, creatorId: "", members: new Map(), proofs: new Map(), closing: false,
          presentation: new MeetingPresentation(id) };
        const creator = this.member(meeting, name);
        meeting.creatorId = creator.identity;
        meeting.members.set(creator.identity, creator);
        this.rooms.set(id, meeting);
        return this.admit(meeting, config, creator, room.maxParticipants);
      });
    });
  }

  async status(id: string) {
    await this.serialize(id, () => this.activeMeeting(id));
  }

  async resume(id: string, cookie?: string, requireSession = false) {
    return this.serialize(id, async () => {
      const { meeting, config, capacity } = await this.activeMeeting(id);
      if (!cookie && !requireSession) return null;
      let member;
      try {
        member = this.authenticate(meeting, config, cookie);
      } catch (error) {
        if (error instanceof RoomError && error.code === "unauthorized") {
          if (requireSession) throw new RoomError("session_expired");
          return null;
        }
        throw error;
      }
      return this.admit(meeting, config, member, capacity);
    });
  }

  async join(id: string, { name, proof }: Credentials, cookie?: string) {
    return this.serialize(id, async () => {
      const { meeting, config, capacity } = await this.activeMeeting(id);
      let member;
      if (cookie) {
        try {
          member = this.authenticate(meeting, config, cookie);
        } catch (error) {
          if (!(error instanceof RoomError) || error.code !== "unauthorized") throw error;
        }
      }
      const previous = meeting.proofs.get(proof);
      if (!member && previous && previous.until > now()) {
        member = meeting.members.get(previous.identity);
        if (member?.name !== name) throw new RoomError("request_conflict");
      }
      member ??= this.member(meeting, name);
      const result = await this.admit(meeting, config, member, capacity);
      meeting.proofs.set(proof, { identity: member.identity, until: now() + retrySeconds });
      return result;
    });
  }

  async leave(id: string, cookie?: string) {
    return this.serialize(id, async () => {
      const { meeting, config } = await this.activeMeeting(id);
      const member = this.authenticate(meeting, config, cookie);
      await liveKitRooms(config).disconnect(id, member.identity);
      meeting.presentation.endFor(member.identity);
      meeting.members.delete(member.identity);
    });
  }

  async presentation(id: string, action: PresentationAction, cookie?: string): Promise<PresentationStatus> {
    return this.serialize(id, async () => {
      const { meeting, config } = await this.activeMeeting(id);
      const member = this.authenticate(meeting, config, cookie);
      if (!config.screenSharing) return { phase: "unavailable" };
      return meeting.presentation.request(liveKitRooms(config), member, action);
    });
  }

  async close(id: string, cookie?: string) {
    return this.serialize(id, async () => {
      const { meeting, config } = await this.activeMeeting(id, true);
      const member = this.authenticate(meeting, config, cookie);
      if (member.identity !== meeting.creatorId) throw new RoomError("forbidden");
      meeting.closing = true;
      await this.deleteRoom(id, config);
    });
  }

  private async deleteRoom(id: string, config: LiveKitConfig) {
    await liveKitRooms(config).remove(id);
    this.retire(id, "room_closed");
  }
}

// Both App Router handlers share this authority in a single Node.js process.
const processState = globalThis as typeof globalThis & { seConnectMeetings?: Meetings };
export const meetings = processState.seConnectMeetings ??= new Meetings();

// Fast Refresh retains the room maps and the sweep timer, but old methods retain old imports.
if (process.env.NODE_ENV === "development" && Object.getPrototypeOf(meetings) !== Meetings.prototype) {
  Object.setPrototypeOf(meetings, Meetings.prototype);
}
