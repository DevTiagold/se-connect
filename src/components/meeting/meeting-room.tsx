"use client";

import { Link2, MessageSquare, Mic, MicOff, MonitorUp, PhoneOff, Settings, Square, X } from "lucide-react";
import { ConnectionQuality, ConnectionState } from "livekit-client";
import { useEffect, useId, useRef, useState } from "react";
import { Header } from "@/components/brand/header";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import type { RoomView } from "@/lib/room-contract";
import type { AudioState } from "@/lib/meeting-audio";
import type { ChatState } from "@/lib/meeting-chat";
import { screenProfiles, type ScreenProfile, type ScreenState } from "@/lib/meeting-screen";
import { AudioSettings } from "./audio-settings";
import { ChatPanel } from "./chat-panel";
import { PresentationStage } from "./presentation-stage";

const futureControls = [
  { label: "Ativar ou desativar microfone", caption: "Mic", icon: MicOff },
  { label: "Compartilhar tela", caption: "Tela", icon: MonitorUp },
  { label: "Copiar convite", caption: "Convite", icon: Link2 },
  { label: "Configurações", caption: "Ajustes", icon: Settings },
  { label: "Sair da reunião", caption: "Sair", icon: PhoneOff, variant: "danger" },
] as const;

type LiveControls = {
  room: RoomView;
  feedback: string;
  warning: string;
  connectionStatus: ConnectionState;
  connectionQuality: ConnectionQuality;
  invite: string;
  busy: boolean;
  onCopy: () => void;
  onLeave: () => void;
  onClose: () => void;
  chat?: ChatState;
  onChatOpen: (open: boolean) => void;
  onSendChat: (text: string) => Promise<string | undefined>;
  audio?: AudioState;
  onToggleMicrophone: () => void;
  onInput: (id: string) => void;
  onOutput: (id?: string) => void;
  onPlayback: () => void;
  onRefreshDevices: () => void;
  screen?: ScreenState;
  onToggleScreen: () => void;
  onCancelScreen: () => void;
  onScreenProfile: (profile: ScreenProfile) => void;
};

export function MeetingRoom({ demoParticipants = [], live }: {
  demoParticipants?: readonly { id: string; name: string }[];
  live?: LiveControls;
}) {
  const [previewChatOpen, setPreviewChatOpen] = useState(true);
  const [participantsOpen, setParticipantsOpen] = useState(true);
  const [audioSettingsOpen, setAudioSettingsOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [presentationMode, setPresentationMode] = useState<"native" | "expanded">();
  const chatId = useId();
  const controlsNoteId = useId();
  const audioSettingsId = useId();
  const inviteId = useId();
  const microphoneStatusId = useId();
  const screenStatusId = useId();
  const participantsId = useId();
  const chatToggle = useRef<HTMLButtonElement>(null);
  const inviteToggle = useRef<HTMLButtonElement>(null);
  const settingsToggle = useRef<HTMLButtonElement>(null);
  const roomWindow = useRef<HTMLDivElement>(null);
  const controlsSurface = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const focusComposer = useRef(false);
  const [microphone, sharing, invite, settings, leave] = futureControls;
  const participants = live?.room.participants ?? demoParticipants.map((p) => ({
    ...p, isCreator: false, microphone: false, speaking: false,
  }));
  const audio = live?.audio;
  const screen = live?.screen;
  const chat = live?.chat;
  const chatOpen = chat?.open ?? previewChatOpen;
  const unread = chat?.unread ?? 0;
  const unreadLabel = unread === 1 ? "1 mensagem não lida" : `${unread} mensagens não lidas`;
  const screenPhase = screen?.status.phase;
  const presenter = screen && "presenter" in screen.status ? screen.status.presenter : undefined;
  const otherPresenter = presenter && presenter.identity !== live?.room.selfId ? presenter.name : undefined;
  const screenLabel = screen?.sharing ? "Parar compartilhamento" : screen?.ready ? "Selecionar tela" : "Compartilhar tela";
  const screenStatus = !screen?.available ? "A captura de tela está indisponível neste navegador ou endereço."
    : screen.operation === "requesting" ? "Solicitando apresentação…"
      : screen.operation === "starting" ? "Iniciando apresentação…"
        : screen.operation === "ending" || screenPhase === "ending" ? "Encerrando apresentação…"
          : otherPresenter ? (screenPhase === "active" ? `${otherPresenter} está compartilhando a tela.`
            : `${otherPresenter} está preparando a apresentação.`) + " Aguarde o encerramento da apresentação atual."
            : screen.sharing ? "Sua tela está sendo compartilhada."
              : screen.ready ? "Apresentação reservada. Use Selecionar tela para abrir o seletor do navegador."
                : screenPhase === "available" ? "Compartilhamento disponível."
                  : "Compartilhamento indisponível no momento.";
  const connected = live?.connectionStatus === ConnectionState.Connected;
  const canSend = connected && live?.connectionQuality !== ConnectionQuality.Lost;
  const quality = live?.connectionQuality;
  const connectionNotice = quality === ConnectionQuality.Poor ? "Qualidade da conexão reduzida."
    : quality === ConnectionQuality.Lost ? "Conexão instável. Aguarde a recuperação."
      : quality === ConnectionQuality.Good || quality === ConnectionQuality.Excellent ? "Qualidade da conexão boa." : "";
  const audioDisabled = live?.busy || !!audio?.pending || !canSend;
  const microphoneStatus = audio?.pending === "enable" ? "Solicitando acesso ao microfone…"
    : audio?.pending === "disable" ? "Desativando microfone…"
    : audio?.pending === "device" ? "Trocando dispositivo de áudio…"
    : audio?.active ? "Microfone ativado" : "Microfone desativado";

  function renderControl(control: (typeof futureControls)[number], action?: () => void) {
    return (
      <div key={control.label} className="room-control">
        <IconButton
          ref={control === invite ? inviteToggle : undefined}
          label={control.label}
          icon={<control.icon aria-hidden="true" className="size-5" />}
          variant={"variant" in control ? control.variant : "secondary"}
          disabled={!action || live?.busy}
          onClick={action}
          aria-expanded={control === invite && action ? inviteOpen : undefined}
          aria-controls={control === invite && inviteOpen ? inviteId : undefined}
          aria-describedby={!action ? controlsNoteId : undefined}
        />
        <span aria-hidden="true">{control.caption}</span>
      </div>
    );
  }

  useEffect(() => {
    const room = roomWindow.current;
    const controls = controlsSurface.current;
    if (!room || !controls) return;
    const viewport = window.visualViewport;
    const measureControls = () => {
      room.style.setProperty("--room-controls-height", `${controls.offsetHeight}px`);
    };
    const positionControls = () => {
      if (!viewport) return;
      const inset = viewport.scale === 1 ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
      room.style.setProperty("--room-keyboard-inset", `${inset}px`);
    };
    measureControls();
    positionControls();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measureControls) : undefined;
    observer?.observe(controls);
    viewport?.addEventListener("resize", positionControls);
    viewport?.addEventListener("scroll", positionControls);
    return () => {
      observer?.disconnect();
      viewport?.removeEventListener("resize", positionControls);
      viewport?.removeEventListener("scroll", positionControls);
    };
  }, []);

  useEffect(() => {
    if (chatOpen && focusComposer.current) {
      focusComposer.current = false;
      composer.current?.focus();
    }
  }, [chatOpen]);

  function setChatOpen(open: boolean) {
    if (live) {
      if (open) {
        setInviteOpen(false);
        setAudioSettingsOpen(false);
      }
      focusComposer.current = open;
      live.onChatOpen(open);
    } else {
      setPreviewChatOpen(open);
    }
  }

  function closeChat() {
    setChatOpen(false);
    chatToggle.current?.focus();
  }

  function closeInvite() {
    setInviteOpen(false);
    inviteToggle.current?.focus();
  }

  return (
    <div ref={roomWindow} data-presentation-mode={presentationMode}
      role={presentationMode === "expanded" ? "dialog" : undefined} aria-modal={presentationMode === "expanded" || undefined}
      aria-labelledby={presentationMode === "expanded" ? "meeting-title" : undefined}
      className="room-window room-theme flex min-h-svh flex-col bg-ink text-surface">
      <div hidden={!!presentationMode}>
        <Header dark><Badge dark>{live ? "Sala " + live.room.roomId.slice(0, 8) : "Prévia de desenvolvimento"}</Badge></Header>
      </div>
      <main className={`room-main mx-auto flex w-full flex-1 flex-col ${presentationMode ? "" : "max-w-[100rem] px-5 py-6 sm:px-8 sm:py-8"}`}>
        <div className={`flex flex-wrap items-center justify-between gap-3 ${presentationMode ? "" : "mb-4"}`}>
          <h1 id="meeting-title" className={presentationMode ? "sr-only" : "text-2xl font-semibold tracking-tight sm:text-3xl"}>Sala de reunião</h1>
          {live?.room.isCreator && <Button variant="danger" disabled={live.busy} onClick={live.onClose}>Encerrar reunião</Button>}
        </div>
        {live && (
          <div className={`flex flex-wrap items-baseline gap-x-3 gap-y-1 text-room-muted ${presentationMode ? "mb-1 text-xs" : "mb-4 text-sm"}`}>
            <p role="status" aria-atomic="true" aria-label="Estado da conexão">
              {connected ? "Conectado" : "Reconectando…"}
            </p>
            <p role="status" aria-atomic="true" className="break-words">{connected && connectionNotice}</p>
            {!connected && <p className="break-words">{live.connectionStatus === ConnectionState.SignalReconnecting
              ? "Restabelecendo a sinalização da reunião." : "Restabelecendo a conexão de mídia da reunião."}</p>}
          </div>
        )}
        <div className="room-grid grid flex-1 gap-4" data-chat-open={chatOpen}>
          <PresentationStage presentation={screen?.presentation} fullscreenRoot={roomWindow} onModeChange={setPresentationMode} />

          <section hidden={!!presentationMode} aria-labelledby="participants-title" className="min-w-0 rounded-2xl border border-room-line bg-room-panel p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="participants-title" className="font-semibold">Participantes</h2>
              {live
                ? <Badge dark>{participants.length === 1 ? "1 participante ativo" : participants.length + " participantes ativos"}</Badge>
                : demoParticipants.length > 0 && <Badge dark>Dados fictícios</Badge>}
              {live && <Button variant="secondary" aria-controls={participantsId} aria-expanded={participantsOpen}
                onClick={() => setParticipantsOpen(!participantsOpen)}>
                {participantsOpen ? "Ocultar participantes" : "Mostrar participantes"}
              </Button>}
            </div>
            <div id={participantsId} hidden={!participantsOpen}>
              {participants.length > 0 ? (
                <ul aria-label="Participantes conectados" className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {participants.map(({ id, name, isCreator, microphone: micOn, speaking }) => (
                    <li key={id} className={`flex min-w-0 items-center gap-2.5 rounded-xl border bg-ink/60 p-2.5 ${speaking ? "border-success" : "border-room-line"}`}>
                      <Avatar name={name} />
                      <div className="min-w-0">
                        <p className="[overflow-wrap:anywhere] text-sm font-medium">{name}</p>
                        {live && (id === live.room.selfId || isCreator) && (
                          <p className="text-sm text-room-muted">
                            {[id === live.room.selfId && "Você", isCreator && "Criador"].filter(Boolean).join(" · ")}
                          </p>
                        )}
                        {live && (
                          <p className="flex items-center gap-1.5 text-sm text-room-muted">
                            {micOn ? <Mic aria-hidden="true" className="size-4 shrink-0" /> : <MicOff aria-hidden="true" className="size-4 shrink-0" />}
                            {speaking ? "Falando" : micOn ? "Microfone ligado" : "Microfone desligado"}
                          </p>
                        )}
                        {screen?.presentation?.identity === id && <p className="text-sm text-room-muted">Apresentando</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-room-muted">{live ? "Nenhum participante ativo." : "Nenhum participante nesta prévia."}</p>
              )}
            </div>
          </section>
          <ChatPanel id={chatId} open={chatOpen} onClose={closeChat} preview={!live} compact={!!presentationMode}
            messages={chat?.messages} composer={composer} onSend={live?.onSendChat}
            connected={!!chat && canSend && !live?.busy} />
        </div>
        <div className="room-media-status mx-auto grid w-full max-w-2xl shrink-0 gap-1 break-words text-center text-sm text-room-muted">
          {live?.warning && <p role="status">{live.warning}</p>}
          {live && audio && <p id={microphoneStatusId} role="status" aria-label="Estado do microfone">
            {microphoneStatus}{audio.message && ` · ${audio.message}`}
          </p>}
          {live && screen && <p id={screenStatusId} role="status" aria-label="Estado do compartilhamento">
            {[screenStatus, !otherPresenter && !screen.operation && screenPhase !== "ending" && screen.message]
              .filter(Boolean).join(" ")}
          </p>}
          {(!live || !screen) && <p id={controlsNoteId}>
            {live ? "O compartilhamento de tela está disponível no ambiente local de desenvolvimento."
              : "Áudio, compartilhamento, convites, configurações e saída indisponíveis nesta prévia."}
          </p>}
        </div>
      </main>
      <footer className="room-dock" onKeyDown={(event) => {
        if (event.key !== "Escape" || !(event.target instanceof HTMLElement)) return;
        const section = event.target.closest("section");
        if (section?.id === inviteId) {
          event.preventDefault();
          closeInvite();
        } else if (section?.id === audioSettingsId) {
          event.preventDefault();
          setAudioSettingsOpen(false);
          settingsToggle.current?.focus();
        }
      }}>
        <div ref={controlsSurface} className="room-dock-surface">
          <div role="group" aria-label="Controles da reunião" className="room-dock-actions">
            {live && audio ? (
              <div className="room-control">
                <IconButton label="Microfone" variant={audio.active ? "primary" : "secondary"} aria-pressed={audio.active}
                  aria-describedby={microphoneStatusId}
                  disabled={live.busy || !!audio.pending || (!audio.active && audioDisabled)} onClick={live.onToggleMicrophone}
                  icon={audio.active ? <Mic aria-hidden="true" className="size-5" /> : <MicOff aria-hidden="true" className="size-5" />} />
                <span aria-hidden="true">Mic</span>
              </div>
            ) : renderControl(microphone)}
            {screen ? (
              <div className="room-control">
                <IconButton label={screenLabel}
                  variant={screen.sharing ? "primary" : "secondary"} aria-describedby={screenStatusId}
                  data-active={screen.sharing || screen.ready || undefined}
                  disabled={live?.busy || screen.pending || (!screen.sharing && (!screen.available ||
                    !canSend || (!screen.ready && screenPhase !== "available")))}
                  onClick={live?.onToggleScreen}
                  icon={screen.sharing ? <Square aria-hidden="true" className="size-5" /> : <MonitorUp aria-hidden="true" className="size-5" />} />
                <span aria-hidden="true">{screen.sharing ? "Parar" : screen.ready ? "Selecionar" : "Tela"}</span>
              </div>
            ) : renderControl(sharing)}
            <div className="room-control">
              <IconButton
                ref={chatToggle}
                label={chatOpen ? "Ocultar painel de chat" : `Abrir painel de chat${unread ? `, ${unreadLabel}` : ""}`}
                className="relative"
                icon={<><MessageSquare aria-hidden="true" className="size-5" />{unread > 0 &&
                  <span aria-hidden="true" className="absolute -end-1 -top-1 min-w-5 rounded-full bg-brand px-1 text-xs leading-5 text-surface">
                    {unread > 99 ? "99+" : unread}
                  </span>}</>}
                variant={chatOpen ? "primary" : "secondary"}
                aria-expanded={chatOpen}
                aria-controls={chatId}
                onClick={() => setChatOpen(!chatOpen)}
              />
              {live && <span className="sr-only" aria-live="polite">{unread > 0 ? unreadLabel : ""}</span>}
              <span aria-hidden="true">Chat</span>
            </div>
            {renderControl(invite, live && (() => {
              setInviteOpen(true);
              live.onCopy();
            }))}
            {live && audio ? (
              <div className="room-control">
                <IconButton ref={settingsToggle} label="Configurações de áudio" aria-expanded={audioSettingsOpen}
                  aria-controls={audioSettingsOpen ? audioSettingsId : undefined}
                  variant={audioSettingsOpen ? "primary" : "secondary"}
                  icon={<Settings aria-hidden="true" className="size-5" />}
                  onClick={() => {
                    if (!audioSettingsOpen) live.onRefreshDevices();
                    setAudioSettingsOpen(!audioSettingsOpen);
                  }} />
                <span aria-hidden="true">Ajustes</span>
              </div>
            ) : renderControl(settings)}
            {renderControl(leave, live?.onLeave)}
          </div>
          {live && screen?.available && <div className="room-dock-quality">
            <label className="flex min-w-0 flex-1 items-center gap-2 text-xs text-room-muted">
              <span className="sr-only sm:not-sr-only">Qualidade da tela</span>
              <select value={screen.profile} disabled={screen.pending || screen.sharing || live.busy || !canSend}
                onChange={(event) => live.onScreenProfile(event.target.value as ScreenProfile)}
                className="focus-ring min-h-11 w-full min-w-0 rounded-lg border border-room-line bg-ink px-2 text-sm text-surface">
                {Object.entries(screenProfiles).map(([id, profile]) =>
                  <option key={id} value={id}>{profile.label} · até {profile.width} × {profile.height} · {profile.fps} FPS</option>)}
              </select>
            </label>
            {screen.ready && <Button variant="secondary" aria-label="Cancelar solicitação" onClick={live.onCancelScreen}>Cancelar</Button>}
          </div>}
        </div>
        {live && (audio?.playbackBlocked || (audio && audioSettingsOpen) || inviteOpen) && (
          <div className="room-dock-popup">
            {audio?.playbackBlocked && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-room-line bg-room-panel p-3">
                <p role="status" className="text-sm text-room-muted">O navegador bloqueou a reprodução automática.</p>
                <Button onClick={live.onPlayback}>Habilitar áudio da reunião</Button>
              </div>
            )}
            {inviteOpen && <section id={inviteId} aria-label="Convite da reunião"
              className="grid gap-2 rounded-xl border border-room-line bg-room-panel p-3">
              <div className="flex items-center justify-between gap-2">
                <p role="status" aria-atomic="true" className="min-w-0 break-words text-sm text-room-muted">{live.feedback}</p>
                <IconButton label="Fechar convite" variant="secondary" icon={<X aria-hidden="true" className="size-4" />}
                  onClick={closeInvite} />
              </div>
              {live.invite && <label className="grid min-w-0 gap-1 text-sm text-room-muted">
                Link de convite
                <input readOnly value={live.invite} onFocus={(event) => event.currentTarget.select()}
                  className="focus-ring min-h-11 min-w-0 rounded-lg border border-room-line bg-ink px-3 py-2 text-surface" />
              </label>}
            </section>}
            {audio && audioSettingsOpen && <AudioSettings id={audioSettingsId} audio={audio} disabled={audioDisabled}
              onInput={live.onInput} onOutput={live.onOutput} />}
          </div>
        )}
      </footer>
    </div>
  );
}
