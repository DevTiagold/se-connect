import { EventEmitter } from "node:events";
import { ConnectionState, RoomEvent, type Room } from "livekit-client";
import { afterEach, expect, it, vi } from "vitest";
import { chatMaxLength, chatTopic, MeetingChat, type ChatState } from "@/lib/meeting-chat";

const encoder = new TextEncoder();
const id = (number: number) => `11111111-1111-4111-8111-${String(number).padStart(12, "0")}`;
const author = { identity: "autor-de-teste", name: "Autora de teste" };
const other = { identity: "outra-pessoa" };

function setup() {
  const publishData = vi.fn().mockResolvedValue(undefined);
  const localParticipant = { identity: "local", name: "Pessoa local de teste", publishData, permissions: { canPublishData: true } };
  const room = Object.assign(new EventEmitter(), {
    state: ConnectionState.Connected,
    localParticipant,
    remoteParticipants: new Map([[author.identity, author], [other.identity, other]]),
  });
  let state!: ChatState;
  const notify = vi.fn((updated: ChatState) => { state = updated; });
  const chat = new MeetingChat(room as unknown as Room, notify);
  function packet(data: Uint8Array, sender: object | null = author, topic = chatTopic) {
    room.emit(RoomEvent.DataReceived, data, sender, 0, topic);
  }
  function receive(number: number, text: string, sender = author) {
    packet(encoder.encode(JSON.stringify({ id: id(number), text })), sender);
  }
  return { chat, room, localParticipant, publishData, packet, receive, notify, state: () => state };
}

afterEach(() => vi.restoreAllMocks());

it("publica texto e identificador no canal confiável e registra a própria mensagem após o envio", async () => {
  const { chat, publishData, state } = setup();
  chat.setOpen(false);
  expect(await chat.send("  Primeira linha\nSegunda linha  ")).toBeUndefined();
  const [bytes, options] = publishData.mock.calls[0];
  expect(options).toEqual({ reliable: true, topic: chatTopic });
  expect(JSON.parse(new TextDecoder().decode(bytes))).toEqual({ id: expect.any(String), text: "Primeira linha\nSegunda linha" });
  expect(state()).toMatchObject({
    unread: 0, messages: [{ text: "Primeira linha\nSegunda linha", senderId: "local", senderName: "Pessoa local de teste", own: true }],
  });
});

it("preserva chegada e remetente do LiveKit, distingue IDs de autores e soma só novas mensagens não lidas", () => {
  const { chat, packet, receive, state } = setup();
  vi.spyOn(Date, "now").mockReturnValue(1234);
  chat.setOpen(false);
  packet(encoder.encode(JSON.stringify({ id: id(2), text: "<b>texto</b>", senderId: "local", senderName: "Impostor", receivedAt: 9999 })));
  receive(2, "Duplicada");
  receive(1, "Segunda mensagem recebida");
  packet(encoder.encode(JSON.stringify({ id: id(2), text: "Outro autor" })), other);
  expect(state().messages).toMatchObject([
    { text: "<b>texto</b>", senderId: author.identity, senderName: author.name, receivedAt: 1234, own: false },
    { text: "Segunda mensagem recebida", senderId: author.identity },
    { text: "Outro autor", senderId: other.identity, senderName: "Participante" },
  ]);
  expect(state().unread).toBe(3);
  chat.setOpen(false);
  expect(state().unread).toBe(3);
  chat.setOpen(true);
  receive(3, "Lida");
  expect(state().unread).toBe(0);
});

it("descarta remetentes desconhecidos, outros tópicos e formatos inválidos antes de atualizar o histórico", () => {
  const { packet, state } = setup();
  const valid = encoder.encode(JSON.stringify({ id: id(1), text: "Mensagem de teste" }));
  packet(valid, null);
  packet(valid, { ...author });
  packet(valid, author, "outro-topico");
  packet(new Uint8Array(6_501));
  packet(new Uint8Array([255]));
  for (const payload of [null, "texto", {}, { id: id(1) }, { id: 1, text: "Texto" }, { id: "inválido", text: "Texto" },
    { id: id(1), text: 1 }, { id: id(1), text: " \n " }, { id: id(1), text: "x".repeat(chatMaxLength + 1) }]) {
    packet(encoder.encode(JSON.stringify(payload)));
  }
  expect(state().messages).toEqual([]);
  packet(valid);
  expect(state().messages).toHaveLength(1);
});

it("limita o envio e a recepção por participante na janela móvel", async () => {
  const { chat, publishData, receive, room, state } = setup();
  const clock = vi.spyOn(performance, "now").mockReturnValue(0);
  for (let index = 0; index < 5; index++) {
    expect(await chat.send(`Mensagem ${index}`)).toBeUndefined();
    receive(index, `Resposta ${index}`);
  }
  expect(await chat.send("Excesso de frequência")).toContain("Aguarde");
  receive(5, "Excesso de frequência");
  expect(publishData).toHaveBeenCalledTimes(5);
  expect(state().messages).toHaveLength(10);
  clock.mockReturnValue(10_000);
  expect(await chat.send("Permitida após a janela")).toBeUndefined();
  receive(5, "Permitida após a janela");
  expect(state().messages).toHaveLength(12);
  room.emit(RoomEvent.ParticipantDisconnected, author);
  receive(6, "Depois do retorno");
  expect(state().messages).toHaveLength(13);
});

it("rejeita entrada inválida, conexão indisponível, concorrência e falha de transporte", async () => {
  const { chat, localParticipant, publishData, room, state } = setup();
  expect(await chat.send("  \n  ")).toContain("Digite");
  expect(await chat.send("x".repeat(chatMaxLength + 1))).toContain("Digite");
  room.state = ConnectionState.SignalReconnecting;
  expect(await chat.send("Durante a reconexão")).toContain("reconexão");
  room.state = ConnectionState.Connected;
  localParticipant.permissions.canPublishData = false;
  expect(await chat.send("Sem permissão")).toContain("indisponível");
  localParticipant.permissions.canPublishData = true;

  let fail!: (reason: Error) => void;
  publishData.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
  const pending = chat.send("Envio de teste");
  expect(await chat.send("Envio concorrente")).toContain("Aguarde");
  fail(new Error("Falha de teste"));
  expect(await pending).toContain("Não foi possível enviar");
  expect(state().messages).toHaveLength(0);
  expect(await chat.send("Retentativa")).toBeUndefined();
  expect(state().messages).toHaveLength(1);
});

it("limita histórico e deduplicação em memória", () => {
  const { receive, state } = setup();
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now += 10_000);
  for (let number = 0; number <= 1_000; number++) receive(number, String(number));
  expect(state().messages).toHaveLength(200);
  expect(state().messages[0].text).toBe("801");
  receive(800, "Duplicada fora do histórico");
  expect(state().messages.at(-1)?.text).toBe("1000");
});

it("descarta o envio pendente e os ouvintes ao encerrar a sessão", async () => {
  const { chat, notify, publishData, room, receive } = setup();
  let done!: () => void;
  publishData.mockImplementationOnce(() => new Promise<void>((resolve) => { done = resolve; }));
  const pending = chat.send("Envio pendente");
  chat.dispose();
  chat.dispose();
  chat.setOpen(false);
  receive(1, "Após encerramento");
  done();
  await pending;
  expect(await chat.send("Sessão já encerrada")).toContain("reconexão");
  expect(notify).toHaveBeenCalledOnce();
  expect(room.listenerCount(RoomEvent.DataReceived)).toBe(0);
  expect(room.listenerCount(RoomEvent.ParticipantDisconnected)).toBe(0);
});
