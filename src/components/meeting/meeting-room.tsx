"use client";

import { Link2, MessageSquare, MicOff, Monitor, MonitorUp, PhoneOff, Settings } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Header } from "@/components/brand/header";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { IconButton } from "@/components/ui/icon-button";
import { ChatPanel } from "./chat-panel";

const futureControls = [
  { label: "Ativar ou desativar microfone", caption: "Microfone", icon: MicOff },
  { label: "Compartilhar tela", caption: "Compartilhar tela", icon: MonitorUp },
  { label: "Copiar convite", caption: "Copiar convite", icon: Link2 },
  { label: "Configurações", caption: "Configurações", icon: Settings },
  { label: "Sair da reunião", caption: "Sair", icon: PhoneOff, variant: "danger" },
] as const;

export function MeetingRoom({ demoParticipants = [] }: {
  demoParticipants?: readonly { id: string; name: string }[];
}) {
  const [chatOpen, setChatOpen] = useState(true);
  const chatId = useId();
  const controlsNoteId = useId();
  const chatToggle = useRef<HTMLButtonElement>(null);
  const [microphone, sharing, invite, settings, leave] = futureControls;

  function renderDisabledControl(control: (typeof futureControls)[number]) {
    return (
      <div key={control.label} className="flex min-w-0 flex-col items-center gap-1.5">
        <IconButton
          label={control.label}
          icon={<control.icon aria-hidden="true" className="size-5" />}
          variant={"variant" in control ? control.variant : "secondary"}
          disabled
          aria-describedby={controlsNoteId}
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
      <Header dark><Badge dark>Prévia de desenvolvimento</Badge></Header>
      <main className="mx-auto flex w-full max-w-[100rem] flex-1 flex-col px-5 py-6 sm:px-8 sm:py-8">
        <h1 className="mb-4 text-2xl font-semibold tracking-tight sm:text-3xl">Sala de reunião</h1>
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
              {demoParticipants.length > 0 && <Badge dark>Dados fictícios</Badge>}
            </div>
            {demoParticipants.length > 0 ? (
              <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {demoParticipants.map(({ id, name }) => (
                  <li key={id} className="flex min-w-0 items-center gap-2.5 rounded-xl border border-room-line bg-ink/60 p-2.5">
                    <Avatar name={name} />
                    <span className="min-w-0 [overflow-wrap:anywhere] text-sm font-medium">{name}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-room-muted">Nenhum participante nesta prévia.</p>
            )}
          </section>
          <ChatPanel id={chatId} open={chatOpen} onClose={closeChat} />
        </div>
      </main>
      <footer className="border-t border-room-line bg-room-panel/50 px-5 py-4">
        <div role="group" aria-label="Controles da reunião" className="mx-auto grid max-w-2xl grid-cols-3 gap-4 sm:grid-cols-6">
          {renderDisabledControl(microphone)}
          {renderDisabledControl(sharing)}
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
          {[invite, settings, leave].map(renderDisabledControl)}
        </div>
        <p id={controlsNoteId} className="mt-3 text-center text-sm text-room-muted">
          Áudio, compartilhamento, convites, configurações e saída indisponíveis nesta prévia.
        </p>
      </footer>
    </div>
  );
}
