"use client";

import { Link2, MessageSquare, Mic, MicOff, MonitorUp, PhoneOff, Settings, Square } from "lucide-react";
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
  { label: "Ativar ou desativar microfone", caption: "Microfone", icon: MicOff },
  { label: "Compartilhar tela", caption: "Compartilhar tela", icon: MonitorUp },
  { label: "Copiar convite", caption: "Copiar convite", icon: Link2 },
  { label: "Configurações", caption: "Configurações", icon: Settings },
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
  const chatId = useId();
  const controlsNoteId = useId();
  const audioSettingsId = useId();
  const microphoneStatusId = useId();
  const screenStatusId = useId();
  const participantsId = useId();
  const chatToggle = useRef<HTMLButtonElement>(null);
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
      <div key={control.label} className="flex min-w-0 flex-col items-center gap-1.5">
        <IconButton
          label={control.label}
          icon={<control.icon aria-hidden="true" className="size-5" />}
          variant={"variant" in control ? control.variant : "secondary"}
          disabled={!action || live?.busy}
          onClick={action}
          aria-describedby={!action ? controlsNoteId : undefined}
        />
        <span aria-hidden="true" className="text-center text-sm leading-tight text-room-muted">{control.caption}</span>
      </div>
    );
  }

  useEffect(() => {
    if (chatOpen && focusComposer.current) {
      focusComposer.current = false;
      composer.current?.focus();
    }
  }, [chatOpen]);

  function setChatOpen(open: boolean) {
    if (live) {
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

  return (
    <div className="room-theme flex min-h-svh flex-col bg-ink text-surface">
      <Header dark><Badge dark>{live ? "Sala " + live.room.roomId.slice(0, 8) : "Prévia de desenvolvimento"}</Badge></Header>
      <main className="mx-auto flex w-full max-w-[100rem] flex-1 flex-col px-5 py-6 sm:px-8 sm:py-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Sala de reunião</h1>
          {live?.room.isCreator && <Button variant="danger" disabled={live.busy} onClick={live.onClose}>Encerrar reunião</Button>}
        </div>
        {live && (
          <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-room-muted">
            <p role="status" aria-atomic="true" aria-label="Estado da conexão">
              {connected ? "Conectado" : "Reconectando…"}
            </p>
            <p role="status" aria-atomic="true" className="break-words">{connected && connectionNotice}</p>
            {!connected && <p className="break-words">{live.connectionStatus === ConnectionState.SignalReconnecting
              ? "Restabelecendo a sinalização da reunião." : "Restabelecendo a conexão de mídia da reunião."}</p>}
          </div>
        )}
        <div className="room-grid grid flex-1 gap-4" data-chat-open={chatOpen}>
          <PresentationStage presentation={screen?.presentation} />

          <section aria-labelledby="participants-title" className="min-w-0 rounded-2xl border border-room-line bg-room-panel p-4">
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
          <ChatPanel id={chatId} open={chatOpen} onClose={closeChat} preview={!live}
            messages={chat?.messages} composer={composer} onSend={live?.onSendChat}
            connected={!!chat && canSend && !live?.busy} />
        </div>
      </main>
      <footer className="border-t border-room-line bg-room-panel/50 px-5 py-4">
        {live && audio?.playbackBlocked && (
          <div className="mx-auto mb-3 flex max-w-2xl flex-wrap items-center justify-center gap-3">
            <p role="status" className="text-sm text-room-muted">O navegador bloqueou a reprodução automática.</p>
            <Button onClick={live.onPlayback}>Habilitar áudio da reunião</Button>
          </div>
        )}
        {live && audio && audioSettingsOpen && (
          <AudioSettings id={audioSettingsId} audio={audio} disabled={audioDisabled} onInput={live.onInput} onOutput={live.onOutput} />
        )}
        {live && (
          <div className="mx-auto mb-3 grid max-w-2xl gap-2 text-center">
            <p role="status" aria-atomic="true" className="break-words text-sm text-room-muted">{live.feedback || live.warning}</p>
            {live.invite && (
              <label className="grid min-w-0 gap-1 text-sm text-room-muted">
                Link de convite
                <input readOnly value={live.invite} onFocus={(event) => event.currentTarget.select()}
                  className="focus-ring min-w-0 rounded-lg border border-room-line bg-ink px-3 py-2 text-surface" />
              </label>
            )}
          </div>
        )}
        <div role="group" aria-label="Controles da reunião" className="mx-auto grid max-w-2xl grid-cols-3 gap-4 sm:grid-cols-6">
          {live && audio ? (
            <div className="flex min-w-0 flex-col items-center gap-1.5">
              <IconButton label="Microfone" variant={audio.active ? "primary" : "secondary"} aria-pressed={audio.active}
                aria-describedby={microphoneStatusId}
                disabled={live.busy || !!audio.pending || (!audio.active && audioDisabled)} onClick={live.onToggleMicrophone}
                icon={audio.active ? <Mic aria-hidden="true" className="size-5" /> : <MicOff aria-hidden="true" className="size-5" />} />
              <span aria-hidden="true" className="text-center text-sm leading-tight text-room-muted">Microfone</span>
            </div>
          ) : renderControl(microphone)}
          {screen ? (
            <div className="flex min-w-0 flex-col items-center gap-1.5">
              <IconButton label={screenLabel}
                variant={screen.sharing ? "primary" : "secondary"} aria-describedby={screenStatusId}
                disabled={live?.busy || screen.pending || (!screen.sharing && (!screen.available ||
                  !canSend || (!screen.ready && screenPhase !== "available")))}
                onClick={live?.onToggleScreen}
                icon={screen.sharing ? <Square aria-hidden="true" className="size-5" /> : <MonitorUp aria-hidden="true" className="size-5" />} />
              <span aria-hidden="true" className="text-center text-sm leading-tight text-room-muted">{screenLabel}</span>
            </div>
          ) : renderControl(sharing)}
          <div className="flex min-w-0 flex-col items-center gap-1.5">
            <IconButton
              ref={chatToggle}
              label={chatOpen ? "Ocultar painel de chat" : `Abrir painel de chat${unread ? `, ${unreadLabel}` : ""}`}
              className="relative"
              icon={<><MessageSquare aria-hidden="true" className="size-5" />{unread > 0 &&
                <span aria-hidden="true" className="absolute -end-2 -top-2 min-w-5 rounded-full bg-brand px-1 text-xs leading-5 text-surface">
                  {unread > 99 ? "99+" : unread}
                </span>}</>}
              variant={chatOpen ? "primary" : "secondary"}
              aria-expanded={chatOpen}
              aria-controls={chatId}
              onClick={() => setChatOpen(!chatOpen)}
            />
            {live && <span className="sr-only" aria-live="polite">{unread > 0 ? unreadLabel : ""}</span>}
            <span aria-hidden="true" className="text-sm leading-tight text-room-muted">Chat</span>
          </div>
          {renderControl(invite, live?.onCopy)}
          {live && audio ? (
            <div className="flex min-w-0 flex-col items-center gap-1.5">
              <IconButton label="Configurações de áudio" aria-expanded={audioSettingsOpen}
                aria-controls={audioSettingsOpen ? audioSettingsId : undefined}
                variant={audioSettingsOpen ? "primary" : "secondary"}
                icon={<Settings aria-hidden="true" className="size-5" />}
                onClick={() => {
                  if (!audioSettingsOpen) live.onRefreshDevices();
                  setAudioSettingsOpen(!audioSettingsOpen);
                }} />
              <span aria-hidden="true" className="text-center text-sm leading-tight text-room-muted">Configurações</span>
            </div>
          ) : renderControl(settings)}
          {renderControl(leave, live?.onLeave)}
        </div>
        {live && audio && <p id={microphoneStatusId} role="status" aria-label="Estado do microfone" className="mt-3 text-center text-sm text-room-muted">
          {microphoneStatus}{audio.message && ` · ${audio.message}`}
        </p>}
        {live && screen && (
          <div className="mx-auto mt-3 grid max-w-xl justify-items-center gap-2 text-sm text-room-muted">
            {screen.available && <label className="flex flex-wrap items-center justify-center gap-2">
              Qualidade da tela
              <select value={screen.profile} disabled={screen.pending || screen.sharing || live.busy || !canSend}
                onChange={(event) => live.onScreenProfile(event.target.value as ScreenProfile)}
                className="focus-ring min-h-11 max-w-full rounded-lg border border-room-line bg-ink px-2 text-surface">
                {Object.entries(screenProfiles).map(([id, profile]) =>
                  <option key={id} value={id}>{profile.label} · até {profile.width} × {profile.height} · {profile.fps} FPS</option>)}
              </select>
            </label>}
            <p id={screenStatusId} role="status" aria-label="Estado do compartilhamento" className="text-center">
              {[screenStatus, !otherPresenter && !screen.operation && screenPhase !== "ending" && screen.message]
                .filter(Boolean).join(" ")}
            </p>
            {screen.ready && <Button variant="secondary" onClick={live.onCancelScreen}>Cancelar solicitação</Button>}
          </div>
        )}
        {(!live || !screen) && <p id={controlsNoteId} className="mt-3 text-center text-sm text-room-muted">
          {live ? "O compartilhamento de tela está disponível no ambiente local de desenvolvimento."
            : "Áudio, compartilhamento, convites, configurações e saída indisponíveis nesta prévia."}
        </p>}
      </footer>
    </div>
  );
}
