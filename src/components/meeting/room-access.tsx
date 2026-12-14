"use client";

import { useEffect, useState } from "react";
import { roomApi, roomRequest, RoomRequestError } from "@/lib/room-client";
import { isRoomEnded, roomErrors, type RoomConnection, type RoomErrorCode } from "@/lib/room-contract";
import { InvitePreview } from "./invite-preview";
import { LiveMeeting } from "./live-meeting";
import { RoomNotice } from "./room-notice";

type Access =
  | { stage: "loading" }
  | { stage: "invite"; focusName?: boolean }
  | { stage: "meeting"; connection: RoomConnection; enableMicrophone?: boolean }
  | { stage: "notice"; message: string; retry?: boolean; expired?: boolean };

export function RoomAccess({ roomId }: { roomId: string }) {
  const [access, setAccess] = useState<Access>({ stage: "loading" });
  const [request, setRequest] = useState({ attempt: 0, action: "resume" as "resume" | "reconnect" });

  function retry(action: "resume" | "reconnect") {
    setAccess({ stage: "loading" });
    setRequest((current) => ({ attempt: current.attempt + 1, action }));
  }

  function ended(code: RoomErrorCode) {
    setAccess({ stage: "notice", message: roomErrors[code][1] });
  }

  useEffect(() => {
    const abort = new AbortController();
    // A deferred start skips the setup discarded by React Strict Mode.
    void Promise.resolve().then(async () => {
      if (abort.signal.aborted) return;
      try {
        const connection = await roomRequest<RoomConnection | null>(
          roomApi(roomId), { action: request.action }, AbortSignal.any([abort.signal, AbortSignal.timeout(15_000)]),
        );
        if (!abort.signal.aborted) setAccess(connection ? { stage: "meeting", connection } : { stage: "invite" });
      } catch (error) {
        if (abort.signal.aborted) return;
        const message = error instanceof RoomRequestError ? error.message : roomErrors.meeting_unavailable[1];
        const terminal = error instanceof RoomRequestError && isRoomEnded(error.code);
        const expired = error instanceof RoomRequestError && error.code === "session_expired";
        setAccess({ stage: "notice", message, expired, retry: !terminal && !expired });
      }
    });
    return () => abort.abort();
  }, [roomId, request]);

  switch (access.stage) {
    case "loading":
      return <RoomNotice message={request.action === "reconnect" ? "Verificando sua sessão…" : "Verificando a reunião…"} />;
    case "invite":
      return <InvitePreview roomId={roomId} onRoomEnded={ended} focusName={access.focusName}
        onAdmission={(connection, enableMicrophone) => setAccess({ stage: "meeting", connection, enableMicrophone })} />;
    case "meeting":
      return <LiveMeeting connection={access.connection} onRetry={() => retry("reconnect")} enableMicrophone={access.enableMicrophone} />;
    case "notice":
      return <RoomNotice message={access.message} focus
        onRetry={access.retry ? () => retry(request.action) : undefined}
        onJoin={access.expired ? () => setAccess({ stage: "invite", focusName: true }) : undefined} />;
  }
}
