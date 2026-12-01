"use client";

import { useEffect, useState } from "react";
import { roomLimits, type RoomView } from "@/lib/room-contract";
import { roomApi, RoomRequestError, roomRequest } from "@/lib/room-client";

const terminalErrors = new Set(["room_closed", "room_expired", "room_not_found", "unauthorized"]);

export function useRoomPresence(initialRoom: RoomView, enabled: boolean) {
  const [room, setRoom] = useState(initialRoom);
  const [warning, setWarning] = useState("");
  const [ended, setEnded] = useState("");
  const id = initialRoom.roomId;

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let heartbeatAt = Date.now();
    let timer: ReturnType<typeof setTimeout>;

    async function refresh() {
      const isHeartbeat = Date.now() >= heartbeatAt;
      try {
        const current = await roomRequest<RoomView>(
          roomApi(id), isHeartbeat ? { action: "heartbeat" } : undefined, controller.signal,
        );
        if (controller.signal.aborted) return;
        setRoom(current);
        if (current.participants.some((participant) => participant.id === current.selfId)) setWarning("");
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof RoomRequestError && terminalErrors.has(error.code)) {
          setEnded(error.message);
          return;
        }
        setWarning(error instanceof Error ? error.message : "Não foi possível atualizar a presença.");
      }
      const now = Date.now();
      if (isHeartbeat) heartbeatAt = now + roomLimits.heartbeatMs;
      timer = setTimeout(refresh, Math.max(0, Math.min(roomLimits.pollMs, heartbeatAt - now)));
    }

    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [id, enabled]);

  return { room, warning, ended };
}
