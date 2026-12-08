"use client";

import { ConnectionState, DisconnectReason, Room, RoomEvent } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import { MeetingAudio, voicePublishDefaults, type AudioState } from "@/lib/meeting-audio";
import { MeetingChat, type ChatState } from "@/lib/meeting-chat";
import { MeetingScreen, type ScreenState } from "@/lib/meeting-screen";
import { roomPath } from "@/lib/meeting-entry";
import { roomApi, roomRequest, RoomRequestError } from "@/lib/room-client";
import { isRoomEnded, roomErrors, type RoomConnection, type RoomView } from "@/lib/room-contract";
import { MeetingRoom } from "./meeting-room";
import { RoomNotice } from "./room-notice";

export function LiveMeeting({ connection, onRetry, enableMicrophone = false }: {
  connection: RoomConnection;
  onRetry: () => void;
  enableMicrophone?: boolean;
}) {
  const { roomId, creatorId, url, token, screenSharing } = connection;
  const [view, setView] = useState<RoomView>();
  const [status, setStatus] = useState("Conectando…");
  const [notice, setNotice] = useState<{ message: string; retry?: boolean }>();
  const [invite, setInvite] = useState("");
  const [feedback, setFeedback] = useState("");
  const [warning, setWarning] = useState("");
  const [operation, setOperation] = useState<"leave" | "close">();
  const inFlight = useRef<"leave" | "close" | null>(null);
  const [audio, setAudio] = useState<AudioState>();
  const audioController = useRef<MeetingAudio>(null);
  const [screen, setScreen] = useState<ScreenState>();
  const screenController = useRef<MeetingScreen>(null);
  const [chat, setChat] = useState<ChatState>();
  const chatController = useRef<MeetingChat>(null);

  useEffect(() => {
    const abort = new AbortController();
    const client = new Room({
      publishDefaults: voicePublishDefaults,
      adaptiveStream: screenSharing ? { pixelDensity: "screen" } : false,
      dynacast: !!screenSharing,
    });
    const media = new MeetingAudio(client, setAudio);
    const messages = new MeetingChat(client, setChat);
    const presentation = screenSharing ? new MeetingScreen(client, setScreen,
      (action) => roomRequest(roomApi(roomId), action, AbortSignal.timeout(15_000))) : undefined;
    audioController.current = media;
    chatController.current = messages;
    screenController.current = presentation ?? null;
    let connectedOnce = false;

    function sync() {
      if (abort.signal.aborted || client.state !== ConnectionState.Connected) return;
      const selfId = client.localParticipant.identity;
      const participants = [client.localParticipant, ...client.remoteParticipants.values()].map((participant) => ({
        id: participant.identity, name: participant.name ?? "Participante", isCreator: participant.identity === creatorId,
        microphone: participant.isMicrophoneEnabled, speaking: participant.isMicrophoneEnabled && participant.isSpeaking,
      }));
      setView({ roomId, selfId, participants, isCreator: selfId === creatorId });
      setStatus("Conectado");
    }

    function connected() {
      if (abort.signal.aborted) return;
      const firstConnection = !connectedOnce;
      connectedOnce = true;
      media.connect();
      sync();
      if (firstConnection && enableMicrophone) void media.toggleMicrophone();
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

    client.on(RoomEvent.Connected, connected)
      .on(RoomEvent.Reconnected, connected)
      .on(RoomEvent.ParticipantConnected, sync)
      .on(RoomEvent.ParticipantDisconnected, sync)
      .on(RoomEvent.ParticipantNameChanged, sync)
      .on(RoomEvent.TrackPublished, sync)
      .on(RoomEvent.TrackUnpublished, sync)
      .on(RoomEvent.LocalTrackPublished, sync)
      .on(RoomEvent.LocalTrackUnpublished, sync)
      .on(RoomEvent.TrackMuted, sync)
      .on(RoomEvent.TrackUnmuted, sync)
      .on(RoomEvent.ActiveSpeakersChanged, sync)
      .on(RoomEvent.ConnectionStateChanged, (state) => {
        if (state === ConnectionState.Reconnecting || state === ConnectionState.SignalReconnecting) {
          setStatus("Reconectando…");
        }
        if (state === ConnectionState.Connected) sync();
      })
      .on(RoomEvent.Disconnected, (reason) => {
        media.dispose();
        messages.dispose();
        setChat(undefined);
        presentation?.dispose();
        if (presentation) setScreen(undefined);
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
      media.dispose();
      messages.dispose();
      presentation?.dispose();
      audioController.current = null;
      chatController.current = null;
      screenController.current = null;
      client.removeAllListeners();
      void client.disconnect().catch(() => {});
    };
  }, [roomId, creatorId, url, token, enableMicrophone, screenSharing]);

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
      audioController.current?.dispose();
      chatController.current?.dispose();
      setChat(undefined);
      screenController.current?.dispose();
      if (action === "leave") window.location.assign("/");
      else setNotice({ message: roomErrors.room_closed[1] });
    } catch (error) {
      if (error instanceof RoomRequestError && isRoomEnded(error.code)) {
        audioController.current?.dispose();
        chatController.current?.dispose();
        setChat(undefined);
        screenController.current?.dispose();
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
    audio, chat,
    onChatOpen: (open) => chatController.current?.setOpen(open),
    onSendChat: async (text) => chatController.current?.send(text) ?? "O chat está indisponível.",
    screen,
    onToggleScreen: () => void screenController.current?.toggle(),
    onCancelScreen: () => screenController.current?.cancel(),
    onScreenProfile: (profile) => screenController.current?.setProfile(profile),
    onToggleMicrophone: () => void audioController.current?.toggleMicrophone(),
    onInput: (id) => void audioController.current?.setInput(id),
    onOutput: (id) => void audioController.current?.setOutput(id),
    onPlayback: () => void audioController.current?.startPlayback(),
    onRefreshDevices: () => audioController.current?.refresh(),
    warning: operation === "leave" ? "Saindo da reunião…" : operation === "close" ? "Encerrando a reunião…" : warning,
    onCopy: () => void copyInvite(), onLeave: () => void finish("leave"), onClose: () => void finish("close"),
  }} />;
}
