"use client";

import { Link2, MessageSquare, MicOff, Monitor, MonitorUp, PhoneOff, Settings } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Header } from "@/components/brand/header";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import type { RoomView } from "@/lib/room-contract";
import { ChatPanel } from "./chat-panel";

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
  connectionStatus: string;
  invite: string;
  busy: boolean;
  onCopy: () => void;
  onLeave: () => void;
  onClose: () => void;
};

export function MeetingRoom({ demoParticipants = [], live }: {
  demoParticipants?: readonly { id: string; name: string }[];
  live?: LiveControls;
}) {
  const [chatOpen, setChatOpen] = useState(true);
  const chatId = useId();
  const controlsNoteId = useId();
  const chatToggle = useRef<HTMLButtonElement>(null);
  const [microphone, sharing, invite, settings, leave] = futureControls;
  const participants = live?.room.participants ?? demoParticipants.map((p) => ({ ...p, isCreator: false }));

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
        {live && <p role="status" aria-label="Estado da conexão" className="mb-4 text-sm text-room-muted">{live.connectionStatus}</p>}
        <div className="room-grid grid flex-1 gap-4" data-chat-open={chatOpen}>
          <section aria-label="Tela compartilhada" className="grid min-h-60 min-w-0 place-content-center justify-items-center gap-4 rounded-2xl border border-room-line bg-room-panel/40 p-5 text-center md:min-h-96">
            <span className="grid size-16 place-items-center rounded-2xl border border-room-line bg-room-panel text-room-muted">
              <Monitor aria-hidden="true" className="size-8" />
            </span>
            <h2 className="text-lg font-semibold sm:text-xl">Nenhuma tela compartilhada.</h2>
          </section>

          <section aria-labelledby="participants-title" className="min-w-0 rounded-2xl border border-room-line bg-room-panel p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="participants-title" className="font-semibold">Participantes</h2>
              {live
                ? <Badge dark>{participants.length === 1 ? "1 participante ativo" : participants.length + " participantes ativos"}</Badge>
                : demoParticipants.length > 0 && <Badge dark>Dados fictícios</Badge>}
            </div>
            {participants.length > 0 ? (
              <ul aria-label="Participantes conectados" className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {participants.map(({ id, name, isCreator }) => (
                  <li key={id} className="flex min-w-0 items-center gap-2.5 rounded-xl border border-room-line bg-ink/60 p-2.5">
                    <Avatar name={name} />
                    <div className="min-w-0">
                      <p className="[overflow-wrap:anywhere] text-sm font-medium">{name}</p>
                      {live && (id === live.room.selfId || isCreator) && (
                        <p className="text-sm text-room-muted">
                          {[id === live.room.selfId && "Você", isCreator && "Criador"].filter(Boolean).join(" · ")}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-room-muted">{live ? "Nenhum participante ativo." : "Nenhum participante nesta prévia."}</p>
            )}
          </section>
          <ChatPanel id={chatId} open={chatOpen} onClose={closeChat} preview={!live} />
        </div>
      </main>
      <footer className="border-t border-room-line bg-room-panel/50 px-5 py-4">
        {live && (
          <div className="mx-auto mb-3 grid max-w-2xl gap-2 text-center">
            <p role="status" className="text-sm text-room-muted">{live.feedback || live.warning}</p>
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
          {renderControl(microphone)}
          {renderControl(sharing)}
          <div className="flex min-w-0 flex-col items-center gap-1.5">
            <IconButton
              ref={chatToggle}
              label={chatOpen ? "Ocultar painel de chat" : "Abrir painel de chat"}
              icon={<MessageSquare aria-hidden="true" className="size-5" />}
              variant={chatOpen ? "primary" : "secondary"}
              aria-expanded={chatOpen}
              aria-controls={chatId}
              onClick={() => setChatOpen(!chatOpen)}
            />
            <span aria-hidden="true" className="text-sm leading-tight text-room-muted">Chat</span>
          </div>
          {renderControl(invite, live?.onCopy)}
          {renderControl(settings)}
          {renderControl(leave, live?.onLeave)}
        </div>
        <p id={controlsNoteId} className="mt-3 text-center text-sm text-room-muted">
          {live
            ? "Áudio, compartilhamento, configurações e envio de mensagens estão em desenvolvimento."
            : "Áudio, compartilhamento, convites, configurações e saída indisponíveis nesta prévia."}
        </p>
      </footer>
    </div>
  );
}
