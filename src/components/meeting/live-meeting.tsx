"use client";

import { ConnectionState, DisconnectReason, Room, RoomEvent } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import { roomPath } from "@/lib/meeting-entry";
import { roomApi, roomRequest, RoomRequestError } from "@/lib/room-client";
import { isRoomEnded, roomErrors, type RoomConnection, type RoomView } from "@/lib/room-contract";
import { MeetingRoom } from "./meeting-room";
import { RoomNotice } from "./room-notice";

export function LiveMeeting({ connection, onRetry }: { connection: RoomConnection; onRetry: () => void }) {
  const { roomId, creatorId, url, token } = connection;
  const [view, setView] = useState<RoomView>();
  const [status, setStatus] = useState("Conectando…");
  const [notice, setNotice] = useState<{ message: string; retry?: boolean }>();
  const [invite, setInvite] = useState("");
  const [feedback, setFeedback] = useState("");
  const [warning, setWarning] = useState("");
  const [operation, setOperation] = useState<"leave" | "close">();
  const inFlight = useRef<"leave" | "close" | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    const client = new Room();
    let connectedOnce = false;

    function sync() {
      if (abort.signal.aborted || client.state !== ConnectionState.Connected) return;
      connectedOnce = true;
      const selfId = client.localParticipant.identity;
      const participants = [client.localParticipant, ...client.remoteParticipants.values()].map(({ identity, name }) => ({
        id: identity, name: name ?? "Participante", isCreator: identity === creatorId,
      }));
      setView({ roomId, selfId, participants, isCreator: selfId === creatorId });
      setStatus("Conectado");
    }

    async function checkAfterDisconnect(message: string) {
      try {
        await roomRequest(roomApi(roomId), undefined, abort.signal);
        if (!abort.signal.aborted) setNotice({ message, retry: true });
      } catch (error) {
        if (abort.signal.aborted) return;
        const terminal = error instanceof RoomRequestError && isRoomEnded(error.code);
        setNotice({ message: error instanceof RoomRequestError ? error.message : message, retry: !terminal });
      }
    }

    client.on(RoomEvent.Connected, sync)
      .on(RoomEvent.Reconnected, sync)
      .on(RoomEvent.ParticipantConnected, sync)
      .on(RoomEvent.ParticipantDisconnected, sync)
      .on(RoomEvent.ParticipantNameChanged, sync)
      .on(RoomEvent.ConnectionStateChanged, (state) => {
        if (state === ConnectionState.Reconnecting || state === ConnectionState.SignalReconnecting) {
          setStatus("Reconectando…");
        }
        if (state === ConnectionState.Connected) sync();
      })
      .on(RoomEvent.Disconnected, (reason) => {
        if (reason === DisconnectReason.ROOM_DELETED) {
          setNotice({ message: roomErrors.room_closed[1] });
        } else if (connectedOnce && !inFlight.current) {
          setStatus("Desconectado");
          void checkAfterDisconnect("Você foi desconectado da reunião.");
        }
      });

    void Promise.resolve().then(async () => {
      if (abort.signal.aborted) return;
      try {
        await client.connect(url, token, { autoSubscribe: false, maxRetries: 0, peerConnectionTimeout: 10_000 });
        sync();
      } catch {
        if (!abort.signal.aborted) await checkAfterDisconnect("Falha de conexão com a reunião. Tente novamente.");
      }
    });

    return () => {
      abort.abort();
      client.removeAllListeners();
      void client.disconnect().catch(() => {});
    };
  }, [roomId, creatorId, url, token]);

  async function copyInvite() {
    const link = new URL(roomPath(roomId), window.location.origin).href;
    setInvite(link);
    try {
      await navigator.clipboard.writeText(link);
      setFeedback("Convite copiado.");
    } catch {
      setFeedback("Selecione e copie manualmente o link de convite.");
    }
  }

  async function finish(action: "leave" | "close") {
    if (inFlight.current || (action === "close" && !window.confirm("Encerrar a reunião para todos?"))) return;
    inFlight.current = action;
    setOperation(action);
    setWarning("");
    setFeedback("");
    try {
      await roomRequest(roomApi(roomId), { action });
      if (action === "leave") window.location.assign("/");
      else setNotice({ message: roomErrors.room_closed[1] });
    } catch (error) {
      if (error instanceof RoomRequestError && isRoomEnded(error.code)) {
        setNotice({ message: error.message });
      } else {
        setWarning(error instanceof RoomRequestError ? error.message : roomErrors.meeting_unavailable[1]);
      }
    } finally {
      inFlight.current = null;
      setOperation(undefined);
    }
  }

  if (notice) return <RoomNotice message={notice.message} onRetry={notice.retry ? onRetry : undefined} />;
  if (!view) return <RoomNotice message={status} />;
  return <MeetingRoom live={{
    room: view, connectionStatus: status, invite, feedback, busy: !!operation,
    warning: operation === "leave" ? "Saindo da reunião…" : operation === "close" ? "Encerrando a reunião…" : warning,
    onCopy: () => void copyInvite(), onLeave: () => void finish("leave"), onClose: () => void finish("close"),
  }} />;
}
