"use client";

import { useRef, useState } from "react";
import { roomPath } from "@/lib/meeting-entry";
import { roomErrors, type RoomView } from "@/lib/room-contract";
import { roomApi, roomRequest } from "@/lib/room-client";
import { MeetingRoom } from "./meeting-room";
import { RoomNotice } from "./room-notice";
import { useRoomPresence } from "./use-room-presence";

export function LiveMeeting({ initialRoom }: { initialRoom: RoomView }) {
  const [ended, setEnded] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [invite, setInvite] = useState("");
  const inFlight = useRef(false);
  const presence = useRoomPresence(initialRoom, !ended);
  const roomId = initialRoom.roomId;

  async function copyInvite() {
    const url = new URL(roomPath(roomId), window.location.origin).href;
    setInvite(url);
    try {
      await navigator.clipboard.writeText(url);
      setFeedback("Link de convite copiado.");
    } catch {
      setFeedback("Não foi possível copiar automaticamente. Selecione o link para copiar.");
    }
  }

  async function changeRoom(action: "leave" | "close") {
    if (inFlight.current) return;
    if (action === "close" && !window.confirm("Encerrar a reunião para todos os participantes?")) return;
    inFlight.current = true;
    setBusy(true);
    setFeedback("");
    try {
      await roomRequest(roomApi(roomId), { action });
      if (action === "leave") window.location.assign("/");
      else setEnded(roomErrors.room_closed[1]);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Não foi possível atualizar a reunião.");
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  if (ended || presence.ended) return <RoomNotice message={ended || presence.ended} />;
  return (
    <MeetingRoom live={{
      room: presence.room, feedback, warning: presence.warning, invite, busy,
      onCopy: copyInvite, onLeave: () => changeRoom("leave"), onClose: () => changeRoom("close"),
    }} />
  );
}
