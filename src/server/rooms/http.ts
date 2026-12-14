import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isRoomId, normalizeName, roomPath, validateName } from "../../lib/meeting-entry";
import type { RoomConnection } from "../../lib/room-contract";
import { roomErrors } from "../../lib/room-contract";
import { RoomError } from "./errors";

const proofSchema = z.string().regex(/^[a-f0-9]{64}$/);
const credentialsSchema = z.object({ name: z.string().max(512).transform(normalizeName), proof: proofSchema });
const actionSchema = z.discriminatedUnion("action", [
  credentialsSchema.extend({ action: z.literal("join") }),
  z.object({ action: z.enum(["resume", "reconnect", "leave", "close"]) }),
  z.object({ action: z.literal("screen-status") }),
  z.object({ action: z.enum(["screen-reserve", "screen-publish", "screen-release"]), attempt: proofSchema }),
]);

export const privateHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

export function roomIdOrThrow(id: string) {
  if (!isRoomId(id)) throw new RoomError("invalid_invite");
  return id;
}

export function json(data: unknown, status?: number) {
  return NextResponse.json(data, { status, headers: privateHeaders });
}

export const meetingCookie = "seconnect_meeting";

export function writeMeetingCookie(response: NextResponse, request: NextRequest, id: string, value: string, expires: Date) {
  response.cookies.set(meetingCookie, value, {
    path: roomPath(id), httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", expires,
  });
  return response;
}

export function admissionResponse(request: NextRequest, admission: {
  connection: RoomConnection; cookie: string; expiresAt: number;
}, status = 200) {
  return writeMeetingCookie(json(admission.connection, status), request, admission.connection.roomId,
    admission.cookie, new Date(admission.expiresAt * 1_000));
}

export function errorResponse(error: unknown) {
  const code = error instanceof RoomError ? error.code : "storage_unavailable";
  const [status, message] = roomErrors[code];
  return json({ error: code, message }, status);
}

export async function readJson(request: NextRequest) {
  // Next may substitute its bind hostname in nextUrl. The HTTP host identifies
  // the public origin, while Next supplies the scheme from the deployment ingress.
  const site = request.headers.get("sec-fetch-site");
  const host = request.headers.get("host");
  if (!host || (site && site !== "same-origin")) throw new RoomError("forbidden");
  const expected = URL.parse(request.nextUrl.protocol + "//" + host)?.origin;
  if (!expected || request.headers.get("origin") !== expected) {
    throw new RoomError("forbidden");
  }
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    throw new RoomError("invalid_request");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new RoomError("invalid_request");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let content = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) {
        await reader.cancel();
        throw new RoomError("invalid_request");
      }
      content += decoder.decode(value, { stream: true });
    }
    return JSON.parse(content + decoder.decode()) as unknown;
  } catch {
    throw new RoomError("invalid_request");
  } finally {
    reader.releaseLock();
  }
}

export async function readCreation(request: NextRequest) {
  const result = credentialsSchema.safeParse(await readJson(request));
  if (!result.success) throw new RoomError(
    result.error.issues.some((issue) => issue.path[0] === "name") ? "invalid_name" : "invalid_request",
  );
  if (validateName(result.data.name)) throw new RoomError("invalid_name");
  return result.data;
}

export async function readAction(request: NextRequest) {
  const result = actionSchema.safeParse(await readJson(request));
  if (!result.success) throw new RoomError(
    result.error.issues.some((issue) => issue.path[0] === "name") ? "invalid_name" : "invalid_request",
  );
  if (result.data.action === "join" && validateName(result.data.name)) throw new RoomError("invalid_name");
  return result.data;
}
