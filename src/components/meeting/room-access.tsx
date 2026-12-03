"use client";

import { useEffect, useState } from "react";
import { roomApi, roomRequest, RoomRequestError } from "@/lib/room-client";
import { isRoomEnded, roomErrors, type RoomConnection, type RoomErrorCode } from "@/lib/room-contract";
import { InvitePreview } from "./invite-preview";
import { LiveMeeting } from "./live-meeting";
import { RoomNotice } from "./room-notice";

type Access =
  | { stage: "loading" }
  | { stage: "invite" }
  | { stage: "meeting"; connection: RoomConnection; enableMicrophone?: boolean }
  | { stage: "notice"; message: string; retry?: boolean };

export function RoomAccess({ roomId }: { roomId: string }) {
  const [access, setAccess] = useState<Access>({ stage: "loading" });
  const [attempt, setAttempt] = useState(0);

  function retry() {
    setAccess({ stage: "loading" });
    setAttempt((value) => value + 1);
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
        const connection = await roomRequest<RoomConnection | null>(roomApi(roomId), { action: "resume" }, abort.signal);
        if (!abort.signal.aborted) setAccess(connection ? { stage: "meeting", connection } : { stage: "invite" });
      } catch (error) {
        if (abort.signal.aborted) return;
        const message = error instanceof RoomRequestError ? error.message : roomErrors.meeting_unavailable[1];
        const terminal = error instanceof RoomRequestError && isRoomEnded(error.code);
        setAccess({ stage: "notice", message, retry: !terminal });
      }
    });
    return () => abort.abort();
  }, [roomId, attempt]);

  switch (access.stage) {
    case "loading":
      return <RoomNotice message="Verificando a reunião…" />;
    case "invite":
      return <InvitePreview roomId={roomId} onRoomEnded={ended}
        onAdmission={(connection, enableMicrophone) => setAccess({ stage: "meeting", connection, enableMicrophone })} />;
    case "meeting":
      return <LiveMeeting connection={access.connection} onRetry={retry} enableMicrophone={access.enableMicrophone} />;
    case "notice":
      return <RoomNotice message={access.message} onRetry={access.retry ? retry : undefined} />;
  }
}
