import type { NextRequest } from "next/server";
import { z } from "zod";
import { readLiveKitConfig } from "@/server/livekit/config";
import { probeSessionCookie } from "@/server/livekit/session";
import { issueProbeToken } from "@/server/livekit/tokens";
import { RoomError } from "@/server/rooms/errors";
import { errorResponse, json, readJson, roomIdOrThrow } from "@/server/rooms/http";

const requestSchema = z.strictObject({ roomId: z.string() });

export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV !== "development") return new Response(null, { status: 404 });
  try {
    const body = requestSchema.safeParse(await readJson(request));
    if (!body.success) throw new RoomError("invalid_request");
    return json(await issueProbeToken(
      readLiveKitConfig(),
      roomIdOrThrow(body.data.roomId),
      request.cookies.get(probeSessionCookie)?.value,
    ));
  } catch (error) {
    return errorResponse(error);
  }
}
