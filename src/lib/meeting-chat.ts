import { ConnectionState, RoomEvent, type RemoteParticipant, type Room } from "livekit-client";

export const chatTopic = "se-connect.chat.v1";
export const chatMaxLength = 1_000;
const maxPayloadBytes = 6_500;
const historyLimit = 200;
const deduplicationLimit = 1_000;
const rateLimit = 5;
const rateWindowMs = 10_000;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const messageId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type ChatPayload = { id: string; text: string };
type ChatAuthor = { identity: string; name?: string };

export type ChatMessage = {
  key: string;
  text: string;
  senderId: string;
  senderName: string;
  receivedAt: number;
  own: boolean;
};

export type ChatState = {
  open: boolean;
  unread: number;
  messages: readonly ChatMessage[];
};

function parseMessage(bytes: Uint8Array): ChatPayload | undefined {
  if (bytes.byteLength > maxPayloadBytes) return;
  try {
    const payload: unknown = JSON.parse(decoder.decode(bytes));
    if (typeof payload !== "object" || !payload || !("id" in payload) || !("text" in payload) ||
      typeof payload.id !== "string" || !messageId.test(payload.id) ||
      typeof payload.text !== "string" || payload.text.length > chatMaxLength || !payload.text.trim()) return;
    return { id: payload.id.toLowerCase(), text: payload.text.trim() };
  } catch {
    return;
  }
}

export class MeetingChat {
  private state: ChatState = { open: true, unread: 0, messages: [] };
  private readonly seen = new Set<string>();
  private readonly incoming = new Map<string, number[]>();
  private readonly outgoing: number[] = [];
  private disposed = false;
  private sending = false;

  constructor(private readonly room: Room, private readonly onChange: (state: ChatState) => void) {
    room.on(RoomEvent.DataReceived, this.receive).on(RoomEvent.ParticipantDisconnected, this.removeParticipant);
    this.onChange(this.state);
  }

  setOpen(open: boolean) {
    if (this.disposed || this.state.open === open) return;
    this.update({ open, unread: 0 });
  }

  async send(draft: string): Promise<string | undefined> {
    const text = draft.trim();
    if (!text || draft.length > chatMaxLength) return `Digite uma mensagem de até ${chatMaxLength} caracteres.`;
    if (this.disposed || this.room.state !== ConnectionState.Connected) return "Aguarde a reconexão para enviar a mensagem.";
    if (this.room.localParticipant.permissions?.canPublishData === false) return "O chat está indisponível nesta conexão.";
    if (this.sending || !this.takeSlot(this.outgoing)) return "Aguarde alguns segundos para enviar outra mensagem.";

    this.sending = true;
    try {
      const payload = { id: crypto.randomUUID(), text };
      await this.room.localParticipant.publishData(encoder.encode(JSON.stringify(payload)), { reliable: true, topic: chatTopic });
      if (!this.disposed) this.append(payload, this.room.localParticipant, true);
    } catch {
      return "Não foi possível enviar a mensagem. Tente novamente.";
    } finally {
      this.sending = false;
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.room.off(RoomEvent.DataReceived, this.receive).off(RoomEvent.ParticipantDisconnected, this.removeParticipant);
    this.seen.clear();
    this.incoming.clear();
    this.outgoing.length = 0;
    this.state = { open: true, unread: 0, messages: [] };
  }

  private receive = (bytes: Uint8Array, sender?: RemoteParticipant, _kind?: unknown, topic?: string) => {
    if (topic !== chatTopic || !sender || this.room.remoteParticipants.get(sender.identity) !== sender) return;
    const payload = parseMessage(bytes);
    if (!payload || this.seen.has(this.key(sender, payload))) return;
    const recent = this.incoming.get(sender.identity) ?? [];
    if (!this.takeSlot(recent)) return;
    this.incoming.set(sender.identity, recent);
    this.append(payload, sender, false);
  };

  private removeParticipant = (participant: RemoteParticipant) => {
    this.incoming.delete(participant.identity);
  };

  private takeSlot(recent: number[]) {
    const now = performance.now();
    while (recent.length && now - recent[0] >= rateWindowMs) recent.shift();
    if (recent.length >= rateLimit) return false;
    recent.push(now);
    return true;
  }

  private key(author: ChatAuthor, payload: ChatPayload) {
    return `${author.identity}:${payload.id}`;
  }

  private append(payload: ChatPayload, author: ChatAuthor, own: boolean) {
    const key = this.key(author, payload);
    if (this.seen.size >= deduplicationLimit) this.seen.delete(this.seen.values().next().value!);
    this.seen.add(key);
    const message: ChatMessage = {
      key, text: payload.text, senderId: author.identity, senderName: author.name || "Participante",
      receivedAt: Date.now(), own,
    };
    this.update({
      messages: [...this.state.messages.slice(1 - historyLimit), message],
      unread: this.state.unread + Number(!own && !this.state.open),
    });
  }

  private update(state: Partial<ChatState>) {
    this.state = { ...this.state, ...state };
    this.onChange(this.state);
  }
}
