import { roomPath } from "./meeting-entry";
import { roomErrors, type RoomErrorCode } from "./room-contract";

export class RoomRequestError extends Error {
  constructor(readonly code: RoomErrorCode | "connection") {
    super(code === "connection" ? "Falha de conexão. Confira sua conexão e tente novamente." : roomErrors[code][1]);
  }
}

export function requestProof() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function roomRequest<T>(
  path: string, body?: object, signal?: AbortSignal,
): Promise<T> {
  let response: Response;
  let data: unknown;
  try {
    response = await fetch(path, {
      cache: "no-store", signal,
      ...(body && {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    });
    data = await response.json();
  } catch {
    throw new RoomRequestError("connection");
  }
  if (!response.ok) {
    const code = (data as { error?: string } | null)?.error;
    throw new RoomRequestError(code && Object.hasOwn(roomErrors, code)
      ? code as RoomErrorCode : "storage_unavailable");
  }
  return data as T;
}

export function roomApi(id: string) {
  return roomPath(id) + "/api";
}
