import type { NextRequest } from "next/server";
import { roomService } from "@/server/rooms/backend";
import { errorResponse, json, readCreation, setRoomCookie } from "@/server/rooms/http";

export async function POST(request: NextRequest) {
  try {
    const { name, proof } = await readCreation(request);
    const result = await roomService().create(name, proof);
    const response = json({ roomId: result.roomId }, 201);
    setRoomCookie(response, result.roomId, result.token, result.expiresAt);
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
