import type { NextRequest } from "next/server";
import { roomService } from "@/server/rooms/backend";
import { cookieName, errorResponse, json, readAction, roomIdOrThrow, setRoomCookie } from "@/server/rooms/http";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ roomId: string }> };

export async function GET(request: NextRequest, context: Context) {
  try {
    const id = roomIdOrThrow((await context.params).roomId);
    return json(await roomService().presence(id, request.cookies.get(cookieName(id))?.value));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const id = roomIdOrThrow((await context.params).roomId);
    const action = await readAction(request);
    const session = request.cookies.get(cookieName(id))?.value;
    const service = roomService();
    switch (action.action) {
      case "join": {
        const result = await service.join(id, action.name, action.proof, session);
        const response = json({ roomId: id }, "token" in result ? 201 : 200);
        if ("token" in result) setRoomCookie(response, id, result.token, result.expiresAt);
        return response;
      }
      case "heartbeat":
        return json(await service.heartbeat(id, session));
      case "leave": {
        await service.leave(id, session);
        const response = json({ ok: true });
        setRoomCookie(response, id, "", 0);
        return response;
      }
      case "close": {
        await service.close(id, session);
        const response = json({ ok: true });
        setRoomCookie(response, id, "", 0);
        return response;
      }
    }
  } catch (error) {
    return errorResponse(error);
  }
}
