import type { NextRequest } from "next/server";
import { admissionResponse, errorResponse, json, meetingCookie, readAction, roomIdOrThrow, writeMeetingCookie } from "@/server/rooms/http";
import { meetings } from "@/server/rooms/meetings";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ roomId: string }> };

export async function GET(_request: NextRequest, context: Context) {
  try {
    const id = roomIdOrThrow((await context.params).roomId);
    await meetings.status(id);
    return json({ roomId: id });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const id = roomIdOrThrow((await context.params).roomId);
    const action = await readAction(request);
    const cookie = request.cookies.get(meetingCookie)?.value;
    switch (action.action) {
      case "join":
        return admissionResponse(request, await meetings.join(id, action, cookie));
      case "resume":
      case "reconnect": {
        const admission = await meetings.resume(id, cookie, action.action === "reconnect");
        return admission ? admissionResponse(request, admission) : json(null);
      }
      case "screen-status":
      case "screen-reserve":
      case "screen-publish":
      case "screen-release":
        return json(await meetings.presentation(id, action, cookie));
      case "close":
        await meetings.close(id, cookie);
        break;
      case "leave":
        await meetings.leave(id, cookie);
        break;
    }
    return writeMeetingCookie(json({ roomId: id }), request, id, "", new Date(0));
  } catch (error) {
    return errorResponse(error);
  }
}
