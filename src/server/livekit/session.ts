import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { isRoomId, normalizeName, validateName } from "../../lib/meeting-entry";
import { RoomError } from "../rooms/errors";
import { createRoomId } from "../rooms/identity";

export const probeSessionCookie = "seconnect_livekit_probe";
const probeSessionTtl = 5 * 60;
const schema = z.strictObject({
  room: z.string().refine(isRoomId),
  identity: z.string().refine(isRoomId),
  name: z.string().refine((value) => normalizeName(value) === value && !validateName(value)),
  expiresAt: z.number().int().positive(),
});

function signature(payload: string, secret: string) {
  return createHmac("sha256", secret).update("seconnect:livekit-probe:v1:" + payload).digest();
}

export function createProbeSession(room: string, displayName: string, secret: string) {
  const session = schema.parse({
    room, name: normalizeName(displayName), identity: createRoomId(),
    expiresAt: Math.floor(Date.now() / 1_000) + probeSessionTtl,
  });
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return { session, cookie: payload + "." + signature(payload, secret).toString("hex") };
}

export function readProbeSession(cookie: string | undefined, expectedRoom: string, secret: string) {
  const match = cookie && /^([\w-]{1,1024})\.([a-f0-9]{64})$/.exec(cookie);
  if (!match || !timingSafeEqual(signature(match[1], secret), Buffer.from(match[2], "hex"))) {
    throw new RoomError("unauthorized");
  }
  const session = schema.safeParse(JSON.parse(Buffer.from(match[1], "base64url").toString("utf8")));
  if (!session.success || session.data.room !== expectedRoom ||
    session.data.expiresAt <= Math.floor(Date.now() / 1_000)) throw new RoomError("unauthorized");
  return session.data;
}
