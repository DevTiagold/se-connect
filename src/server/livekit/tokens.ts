import "server-only";
import { AccessToken, TrackSource } from "livekit-server-sdk";
import { RoomError } from "../rooms/errors";
import type { LiveKitConfig } from "./config";
import { probePermissions } from "./permissions";
import { liveKitRooms } from "./rooms";
import { readProbeSession } from "./session";

export const liveKitTokenSeconds = 120;

export async function issueProbeToken(config: LiveKitConfig, room: string, cookie: string | undefined) {
  const session = readProbeSession(cookie, room, config.sessionSecret);
  if (!await liveKitRooms(config).find(room)) throw new RoomError("room_not_found");
  const ttl = Math.min(liveKitTokenSeconds, session.expiresAt - Math.floor(Date.now() / 1_000));
  if (ttl <= 0) throw new RoomError("unauthorized");
  const token = new AccessToken(config.key, config.secret, { identity: session.identity, name: session.name, ttl });
  token.addGrant(probePermissions(session.room));
  return { token: await token.toJwt(), url: config.browserUrl };
}

export async function issueMeetingToken(config: LiveKitConfig, session: ReturnType<typeof readProbeSession>) {
  const ttl = Math.min(liveKitTokenSeconds, session.expiresAt - Math.floor(Date.now() / 1_000));
  if (ttl <= 0) throw new RoomError("unauthorized");
  const token = new AccessToken(config.key, config.secret, { identity: session.identity, name: session.name, ttl });
  token.addGrant({
    room: session.room, roomJoin: true, canSubscribe: true, canPublish: true,
    canPublishSources: config.screenSharing ? [TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE] : [TrackSource.MICROPHONE],
    canPublishData: false, canUpdateOwnMetadata: false,
  });
  return { token: await token.toJwt(), url: config.browserUrl, screenSharing: config.screenSharing };
}
