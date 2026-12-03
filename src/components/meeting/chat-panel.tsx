import { MessageSquare, Send, X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";

export function ChatPanel({ id, open, onClose, preview = true }: {
  id: string; open: boolean; onClose: () => void; preview?: boolean;
}) {
  return (
    <aside id={id} hidden={!open} aria-labelledby={`${id}-title`} className="room-chat min-w-0 rounded-2xl border border-room-line bg-room-panel">
      <div className="flex h-full min-h-64 flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-room-line px-4 py-3">
          <h2 id={`${id}-title`} className="text-base font-semibold">Chat da reunião</h2>
          <IconButton
            label="Fechar chat"
            variant="secondary"
            icon={<X aria-hidden="true" className="size-5" />}
            onClick={onClose}
          />
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-5 py-6 text-center text-sm text-room-muted">
          <MessageSquare aria-hidden="true" className="size-6" />
          <p>{preview ? "Nenhuma mensagem nesta prévia." : "O envio de mensagens está em desenvolvimento."}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-room-line p-4">
          <input
            aria-label="Mensagem"
            disabled
            placeholder="Envio indisponível"
            className="min-h-11 w-full min-w-0 flex-1 basis-32 rounded-xl border border-room-line bg-ink px-3 text-sm placeholder:text-room-muted"
          />
          <IconButton
            label="Enviar mensagem"
            variant="secondary"
            disabled
            icon={<Send aria-hidden="true" className="size-4" />}
          />
        </div>
      </div>
    </aside>
  );
}
