"use client";

import { ConnectionQuality, ConnectionState, DisconnectReason, Room, RoomEvent, type Participant } from "livekit-client";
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
  const [status, setStatus] = useState(ConnectionState.Connecting);
  const [quality, setQuality] = useState(ConnectionQuality.Unknown);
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
  const shutdown = useRef<() => Promise<void>>(null);
  const checkDisconnect = useRef<() => void>(null);
  const previousShutdown = useRef<Promise<void>>(Promise.resolve());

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
    let failed = false;
    let lastView: RoomView | undefined;
    let qualityTimer: ReturnType<typeof setTimeout> | undefined;
    let disconnecting: Promise<void> | undefined;

    function release() {
      clearTimeout(qualityTimer);
      media.dispose();
      messages.dispose();
      presentation?.dispose();
      client.removeAllListeners();
      return disconnecting ??= client.disconnect().catch(() => {});
    }
    shutdown.current = release;

    function sync() {
      if (abort.signal.aborted || client.state !== ConnectionState.Connected) return;
      const selfId = client.localParticipant.identity;
      const participants = [client.localParticipant, ...client.remoteParticipants.values()].map((participant) => ({
        id: participant.identity, name: participant.name ?? "Participante", isCreator: participant.identity === creatorId,
        microphone: participant.isMicrophoneEnabled, speaking: participant.isMicrophoneEnabled && participant.isSpeaking,
      }));
      if (lastView?.selfId === selfId && lastView.participants.length === participants.length &&
        lastView.participants.every((previous, index) => {
          const current = participants[index];
          return current.id === previous.id && current.name === previous.name &&
            current.microphone === previous.microphone && current.speaking === previous.speaking;
        })) return;
      lastView = { roomId, selfId, participants, isCreator: selfId === creatorId };
      setView(lastView);
    }

    function connected() {
      if (abort.signal.aborted) return;
      const firstConnection = !connectedOnce;
      connectedOnce = true;
      setStatus(ConnectionState.Connected);
      qualityChanged(client.localParticipant.connectionQuality, client.localParticipant);
      media.connect();
      sync();
      if (firstConnection && enableMicrophone) void media.toggleMicrophone();
    }

    function qualityChanged(value: ConnectionQuality, participant: Participant) {
      if (participant !== client.localParticipant || client.state !== ConnectionState.Connected) return;
      clearTimeout(qualityTimer);
      qualityTimer = setTimeout(() => {
        if (!abort.signal.aborted && client.state === ConnectionState.Connected) setQuality(value);
      }, 1_500);
    }

    async function checkAfterDisconnect(reason?: DisconnectReason) {
      if (abort.signal.aborted || failed || (inFlight.current && reason !== DisconnectReason.ROOM_DELETED)) return;
      failed = true;
      setStatus(ConnectionState.Disconnected);
      setAudio(undefined);
      setScreen(undefined);
      setChat(undefined);
      await release();
      if (abort.signal.aborted) return;
      if (reason === DisconnectReason.ROOM_DELETED) {
        setNotice({ message: roomErrors.room_closed[1] });
        return;
      }
      const message = reason === DisconnectReason.DUPLICATE_IDENTITY
        ? "Esta sessão foi aberta em outra aba. Você pode voltar a usar a reunião nesta aba."
        : connectedOnce ? "A conexão com a reunião foi perdida. Tente retornar usando sua sessão."
          : "Não foi possível conectar ao serviço de comunicação. Tente novamente.";
      try {
        await roomRequest(roomApi(roomId), undefined, AbortSignal.any([abort.signal, AbortSignal.timeout(8_000)]));
        if (!abort.signal.aborted) setNotice({ message, retry: true });
      } catch (error) {
        if (abort.signal.aborted) return;
        const terminal = error instanceof RoomRequestError && isRoomEnded(error.code);
        setNotice({ message: error instanceof RoomRequestError ? error.message : message, retry: !terminal });
      }
    }
    checkDisconnect.current = () => {
      if (client.state === ConnectionState.Disconnected) void checkAfterDisconnect();
    };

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
      .on(RoomEvent.ConnectionQualityChanged, qualityChanged)
      .on(RoomEvent.ConnectionStateChanged, (state) => {
        if (state === ConnectionState.Disconnected) return;
        setStatus(state);
        if (state !== ConnectionState.Connected) {
          clearTimeout(qualityTimer);
          setQuality(ConnectionQuality.Unknown);
        }
        if (state === ConnectionState.Connected) sync();
      })
      .on(RoomEvent.Disconnected, (reason) => {
        void checkAfterDisconnect(reason);
      });

    const start = previousShutdown.current.then(async () => {
      if (abort.signal.aborted) return;
      setStatus(ConnectionState.Connecting);
      setView(undefined);
      setQuality(ConnectionQuality.Unknown);
      try {
        await client.connect(url, token, { autoSubscribe: false, maxRetries: 0, peerConnectionTimeout: 10_000 });
        sync();
      } catch {
        await checkAfterDisconnect();
      }
    });

    return () => {
      abort.abort();
      previousShutdown.current = Promise.all([release(), start]).then(() => {});
      audioController.current = null;
      chatController.current = null;
      screenController.current = null;
      shutdown.current = null;
      checkDisconnect.current = null;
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
      await roomRequest(roomApi(roomId), { action }, AbortSignal.timeout(15_000));
      await shutdown.current?.();
      if (action === "leave") window.location.assign("/");
      else setNotice({ message: roomErrors.room_closed[1] });
    } catch (error) {
      if (error instanceof RoomRequestError && isRoomEnded(error.code)) {
        await shutdown.current?.();
        setNotice({ message: error.message });
      } else {
        inFlight.current = null;
        checkDisconnect.current?.();
        setWarning(error instanceof RoomRequestError ? error.message : roomErrors.meeting_unavailable[1]);
      }
    } finally {
      inFlight.current = null;
      setOperation(undefined);
    }
  }

  if (notice) return <RoomNotice message={notice.message} focus onRetry={notice.retry ? onRetry : undefined} />;
  if (!view || status === ConnectionState.Disconnected) return <RoomNotice
    message={status === ConnectionState.Disconnected ? "Desconectado. Verificando a reunião…" : "Conectando…"} />;
  return <MeetingRoom live={{
    room: view, connectionStatus: status, connectionQuality: quality, invite, feedback, busy: !!operation,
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
