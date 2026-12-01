type AccessSessionRecord = {
  requestHash: string;
  sessionSalt: string;
  sessionHash: string;
};

export type ParticipantRecord = AccessSessionRecord & {
  id: string;
  roomId: string;
  name: string;
  joinedAt: number;
  lastActivityAt: number;
  leftAt?: number;
};

export type RoomRecord = {
  id: string;
  creatorId: string;
  state: "open" | "closed";
  createdAt: number;
  expiresAt: number;
  occupiedUntil: number;
  participants: ParticipantRecord[];
};

export interface RoomStore {
  read(id: string): Promise<{ room: RoomRecord; version: string } | null>;
  // Repetitions return the original ID. null denotes an ID collision.
  create(requestHash: string, room: RoomRecord, retainUntil: number): Promise<{ id: string; created: boolean } | null>;
  write(
    id: string, version: string, room: RoomRecord, validBefore: number, retainUntil: number,
  ): Promise<boolean>;
  limit(scope: string, maximum: number, windowMs: number): Promise<boolean>;
}
