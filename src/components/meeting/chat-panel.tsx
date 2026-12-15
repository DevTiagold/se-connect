import { MessageSquare, Send, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { chatMaxLength, type ChatMessage } from "@/lib/meeting-chat";

const hourFormat = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const emptyMessages: readonly ChatMessage[] = [];

export function ChatPanel({ id, open, onClose, preview, compact = false, messages = emptyMessages, composer, onSend, connected }: {
  id: string;
  open: boolean;
  onClose: () => void;
  preview: boolean;
  compact?: boolean;
  messages?: readonly ChatMessage[];
  composer: RefObject<HTMLTextAreaElement | null>;
  connected: boolean;
  onSend?: (text: string) => Promise<string | undefined>;
}) {
  const [draft, setDraft] = useState("");
  const [feedback, setFeedback] = useState("");
  const [sending, setSending] = useState(false);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, open]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!onSend || sending || !connected || !draft.trim() || draft.length > chatMaxLength) return;
    setSending(true);
    setFeedback("");
    try {
      const failure = await onSend(draft);
      if (failure) setFeedback(failure);
      else setDraft("");
    } finally {
      setSending(false);
    }
  }

  return (
    <aside id={id} hidden={!open} aria-labelledby={`${id}-title`} className="room-chat min-w-0 rounded-2xl border border-room-line bg-room-panel">
      <div className={`flex h-full flex-col ${compact ? "min-h-0" : "min-h-64"}`}>
        <div className={`flex shrink-0 items-center justify-between gap-3 border-b border-room-line ${compact ? "px-3 py-1 sm:px-4 sm:py-3" : "px-4 py-3"}`}>
          <h2 id={`${id}-title`} className="text-base font-semibold">Chat da reunião</h2>
          <IconButton
            label="Fechar chat"
            variant="secondary"
            icon={<X aria-hidden="true" className="size-5" />}
            onClick={onClose}
          />
        </div>
        <div ref={log} role="log" aria-label="Mensagens da reunião" aria-relevant="additions"
          tabIndex={messages.length ? 0 : undefined}
          className={`focus-ring flex flex-1 flex-col overflow-y-auto overscroll-contain ${compact ? "min-h-0" : "max-h-[min(48vh,28rem)] min-h-28"}`}>
          {messages.length ? (
            <ol className="grid gap-2.5 px-3 py-3">
              {messages.map(({ key, text, senderId, senderName, receivedAt, own }) => (
                <li key={key} className={`min-w-0 max-w-[92%] rounded-xl border px-3 py-2 text-sm ${own
                  ? "justify-self-end border-brand/50 bg-brand/15" : "justify-self-start border-room-line bg-ink/60"}`}>
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 [overflow-wrap:anywhere]">
                    <span className="font-semibold">{own ? "Você" : senderName}</span>
                    <span title={senderId} className="text-xs text-room-muted">#{senderId.slice(0, 8)}</span>
                    <time dateTime={new Date(receivedAt).toISOString()} className="text-xs text-room-muted">{hourFormat.format(receivedAt)}</time>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p>
                </li>
              ))}
            </ol>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 px-5 py-6 text-center text-sm text-room-muted">
              <MessageSquare aria-hidden="true" className="size-6" />
              <p>{preview ? "Nenhuma mensagem nesta prévia." : "Nenhuma mensagem ainda."}</p>
            </div>
          )}
        </div>
        <form onSubmit={submit} className={`shrink-0 border-t border-room-line ${compact ? "p-2 sm:p-4" : "p-4"}`}>
          <div className="flex items-end gap-2">
            <textarea
              ref={composer}
              aria-label="Mensagem"
              aria-describedby={preview ? undefined : `${id}-hint`}
              rows={preview || compact ? 1 : 2}
              value={draft}
              maxLength={chatMaxLength}
              disabled={preview}
              readOnly={sending}
              placeholder={preview ? "Envio indisponível" : "Escreva uma mensagem"}
              className="focus-ring min-h-11 w-full min-w-0 flex-1 resize-none rounded-xl border border-room-line bg-ink px-3 py-2.5 text-sm placeholder:text-room-muted"
              onChange={(event) => { setDraft(event.currentTarget.value); setFeedback(""); }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }}
            />
            <IconButton
              label="Enviar mensagem"
              type="submit"
              variant="secondary"
              disabled={!connected || !draft.trim()}
              loading={sending}
              icon={<Send aria-hidden="true" className="size-4" />}
            />
          </div>
          {!preview && <p id={`${id}-hint`} className="mt-2 text-xs text-room-muted">
            {connected ? "Enter envia. Shift + Enter quebra a linha." : "Envio indisponível enquanto a conexão é restabelecida."}
          </p>}
          {feedback && <p role="alert" className="mt-2 text-sm text-amber-200">{feedback}</p>}
        </form>
      </div>
    </aside>
  );
}
