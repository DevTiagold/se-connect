import type { VideoGrant } from "livekit-server-sdk";

// The isolated test uses a WebRTC data probe. Media and administration stay disabled.
export function probePermissions(room: string): VideoGrant {
  return { room, roomJoin: true, canSubscribe: true, canPublish: false, canPublishData: true };
}
