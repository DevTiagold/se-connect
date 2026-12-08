import "server-only";
import { TrackSource, type ParticipantInfo } from "livekit-server-sdk";
import { isRoomId } from "../../lib/meeting-entry";
import { RoomError } from "../rooms/errors";
import { createRoomId } from "../rooms/identity";
import { liveKitAdmin } from "./admin";
import type { LiveKitConfig } from "./config";

function validateRoomId(id: string) {
  if (!isRoomId(id)) throw new RoomError("invalid_invite");
  return id;
}

async function callLiveKit<T>(operation: () => Promise<T>) {
  try {
    return await operation();
  } catch {
    throw new RoomError("storage_unavailable");
  }
}

export function liveKitRooms(config: LiveKitConfig) {
  const admin = liveKitAdmin(config);
  return {
    create: (id = createRoomId()) => callLiveKit(() => admin.createRoom({
      name: validateRoomId(id), maxParticipants: config.capacity, emptyTimeout: 300, departureTimeout: 20,
    })),
    list: () => callLiveKit(() => admin.listRooms()),
    participants: (id: string) => callLiveKit(() => admin.listParticipants(id)),
    screenPermission(id: string, participant: ParticipantInfo, enabled: boolean) {
      const permission = participant.permission;
      if (!permission) throw new RoomError("storage_unavailable");
      return callLiveKit(() => admin.updateParticipant(id, participant.identity, {
        permission: {
          ...permission,
          canPublish: enabled || permission.canPublish,
          canPublishSources: enabled ? [TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE] : [TrackSource.MICROPHONE],
        },
      }));
    },
    async disconnect(id: string, identity: string) {
      await callLiveKit(async () => {
        try {
          await admin.removeParticipant(id, identity);
        } catch (error) {
          if ((error as { status?: number }).status !== 404) throw error;
        }
      });
    },
    async find(id: string) {
      const room = validateRoomId(id);
      const [result] = await callLiveKit(() => admin.listRooms([room]));
      return result ?? null;
    },
    remove(id: string) {
      const room = validateRoomId(id);
      return callLiveKit(() => admin.deleteRoom(room));
    },
  };
}
