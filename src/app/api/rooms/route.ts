import type { NextRequest } from "next/server";
import { RoomError } from "@/server/rooms/errors";
import { errorResponse, readCreation } from "@/server/rooms/http";

export async function POST(request: NextRequest) {
  try {
    await readCreation(request);
    return errorResponse(new RoomError("meeting_unavailable"));
  } catch (error) {
    return errorResponse(error);
  }
}
