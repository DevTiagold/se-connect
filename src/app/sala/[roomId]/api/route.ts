import type { NextRequest } from "next/server";
import { RoomError } from "@/server/rooms/errors";
import { errorResponse, readAction, roomIdOrThrow } from "@/server/rooms/http";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ roomId: string }> };

export async function GET(_request: NextRequest, context: Context) {
  try {
    roomIdOrThrow((await context.params).roomId);
    return errorResponse(new RoomError("meeting_unavailable"));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest, context: Context) {
  try {
    roomIdOrThrow((await context.params).roomId);
    await readAction(request);
    return errorResponse(new RoomError("meeting_unavailable"));
  } catch (error) {
    return errorResponse(error);
  }
}
