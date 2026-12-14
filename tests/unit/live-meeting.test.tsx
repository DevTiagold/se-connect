import { EventEmitter } from "node:events";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ConnectionQuality, ConnectionState, DisconnectReason, RoomEvent, Track, TrackEvent } from "livekit-client";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LiveMeeting } from "@/components/meeting/live-meeting";
import { InvitePreview } from "@/components/meeting/invite-preview";
import { RoomAccess } from "@/components/meeting/room-access";
import { chatTopic } from "@/lib/meeting-chat";

const sdk = vi.hoisted(() => ({
  connect: vi.fn(),
  disconnect: vi.fn(),
  capture: vi.fn(),
  publish: vi.fn(),
  publishData: vi.fn(),
  unpublish: vi.fn(),
  switchDevice: vi.fn(),
  play: vi.fn(),
  room: undefined as unknown as EventEmitter & {
    state: ConnectionState;
    canPlaybackAudio: boolean;
    localParticipant: object;
    remoteParticipants: Map<string, {
      identity: string; name: string; isMicrophoneEnabled?: boolean; isSpeaking?: boolean;
    }>;
  },
}));

vi.mock("livekit-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("livekit-client")>();
  return { ...actual, createLocalAudioTrack: sdk.capture, Room: class extends EventEmitter {
    state = actual.ConnectionState.Disconnected;
    localParticipant = { identity: "creator", name: "Pessoa de teste", publishTrack: sdk.publish, unpublishTrack: sdk.unpublish, publishData: sdk.publishData };
    switchActiveDevice = sdk.switchDevice;
    startAudio = sdk.play;
    canPlaybackAudio = true;
    remoteParticipants = new Map();
    constructor() {
      super();
      sdk.room = this;
    }
    async connect(...args: unknown[]) {
      await sdk.connect(...args);
      this.state = actual.ConnectionState.Connected;
      this.emit(actual.RoomEvent.Connected);
    }
    disconnect = sdk.disconnect;
  } };
});

const roomId = "a".repeat(32);
const admission = { roomId, creatorId: "creator", url: "ws://localhost:7880", token: "test-token" };
const fetchRoom = vi.fn();
const enumerate = vi.fn();

beforeEach(() => {
  sdk.connect.mockReset().mockResolvedValue(undefined);
  sdk.disconnect.mockReset().mockResolvedValue(undefined);
  sdk.capture.mockReset();
  sdk.publish.mockReset().mockResolvedValue(undefined);
  sdk.publishData.mockReset().mockResolvedValue(undefined);
  sdk.unpublish.mockReset().mockResolvedValue(undefined);
  sdk.switchDevice.mockReset().mockResolvedValue(true);
  sdk.play.mockReset().mockImplementation(async () => { sdk.room.canPlaybackAudio = true; });
  enumerate.mockReset().mockResolvedValue([]);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true, value: { getUserMedia: vi.fn(), enumerateDevices: enumerate },
  });
  fetchRoom.mockReset().mockImplementation(async () => Response.json({ roomId }));
  vi.stubGlobal("fetch", fetchRoom);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "clipboard");
  Reflect.deleteProperty(navigator, "mediaDevices");
  Reflect.deleteProperty(HTMLMediaElement.prototype, "setSinkId");
});

it("apresenta a conexão, mantém uma conexão em Strict Mode e atualiza a presença por eventos", async () => {
  const meeting = render(<StrictMode><LiveMeeting connection={admission} onRetry={vi.fn()} /></StrictMode>);
  expect(screen.getByRole("status")).toHaveTextContent("Conectando");
  const status = await screen.findByRole("status", { name: "Estado da conexão" });
  expect(status).toHaveTextContent("Conectado");
  expect(sdk.connect).toHaveBeenCalledTimes(1);
  const list = within(screen.getByRole("list", { name: "Participantes conectados" }));
  expect(list.getByText("Você · Criador")).toBeVisible();

  act(() => {
    sdk.room.remoteParticipants.set("guest", { identity: "guest", name: "Pessoa de teste" });
    sdk.room.emit(RoomEvent.ParticipantConnected);
  });
  expect(list.getAllByText("Pessoa de teste")).toHaveLength(2);
  act(() => {
    sdk.room.state = ConnectionState.Reconnecting;
    sdk.room.emit(RoomEvent.ConnectionStateChanged, sdk.room.state);
  });
  expect(status).toHaveTextContent("Reconectando");
  act(() => {
    sdk.room.remoteParticipants.delete("guest");
    sdk.room.state = ConnectionState.Connected;
    sdk.room.emit(RoomEvent.Reconnected);
  });
  expect(list.getAllByRole("listitem")).toHaveLength(1);
  expect(status).toHaveTextContent("Conectado");
  expect(fetchRoom).not.toHaveBeenCalled();
  meeting.unmount();
  expect(sdk.room.listenerCount(RoomEvent.Connected)).toBe(0);
  expect(sdk.disconnect).toHaveBeenCalled();
});

it("gera um convite só com a origem e o código, com cópia manual quando necessário", async () => {
  const writeText = vi.fn().mockRejectedValue(new Error("Clipboard unavailable in test"));
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  render(<LiveMeeting connection={admission} onRetry={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "Copiar convite" }));
  expect(await screen.findByText(/copie manualmente/)).toBeVisible();
  const expected = window.location.origin + "/sala/" + roomId;
  expect(writeText).toHaveBeenCalledWith(expected);
  expect(screen.getByRole("textbox", { name: "Link de convite" })).toHaveValue(expected);
  writeText.mockResolvedValueOnce(undefined);
  fireEvent.click(screen.getByRole("button", { name: "Copiar convite" }));
  expect(await screen.findByText("Convite copiado.")).toBeVisible();
});

it("conta mensagens com o painel fechado, restaura foco e envia texto multilinha", async () => {
  const meeting = render(<LiveMeeting connection={admission} onRetry={vi.fn()} />);
  const toggle = await screen.findByRole("button", { name: "Ocultar painel de chat" });
  fireEvent.click(screen.getByRole("button", { name: "Fechar chat" }));
  expect(toggle).toHaveFocus();
  const sender = { identity: "convidado-teste", name: "Convidado de teste" };
  const packet = new TextEncoder().encode(JSON.stringify({
    id: crypto.randomUUID(), text: "<strong>Conteúdo de teste</strong>",
  }));
  act(() => {
    sdk.room.remoteParticipants.set(sender.identity, sender);
    sdk.room.emit(RoomEvent.DataReceived, packet, sender, 0, chatTopic);
  });
  expect(toggle).toHaveAccessibleName("Abrir painel de chat, 1 mensagem não lida");
  fireEvent.click(toggle);
  const editor = screen.getByRole("textbox", { name: "Mensagem" });
  const send = screen.getByRole("button", { name: "Enviar mensagem" });
  expect(editor).toHaveFocus();
  const log = screen.getByRole("log", { name: "Mensagens da reunião" });
  expect(within(log).getByText("<strong>Conteúdo de teste</strong>")).toBeVisible();
  expect(log.querySelector("strong")).toBeNull();
  expect(within(log).getByText("Convidado de teste")).toBeVisible();
  expect(log.querySelector("time")).toHaveAttribute("datetime", expect.any(String));
  expect(toggle).toHaveAccessibleName("Ocultar painel de chat");
  fireEvent.change(editor, { target: { value: " " } });
  expect(send).toBeDisabled();
  fireEvent.change(editor, { target: { value: "Primeira linha\nSegunda linha" } });
  fireEvent.keyDown(editor, { key: "Enter", shiftKey: true });
  fireEvent.keyDown(editor, { key: "Enter", isComposing: true });
  expect(sdk.publishData).not.toHaveBeenCalled();
  fireEvent.keyDown(editor, { key: "Enter" });
  await waitFor(() => expect(editor).toHaveValue(""));
  expect(within(log).getByText("Você")).toBeVisible();
  expect(sdk.publishData).toHaveBeenCalledOnce();
  meeting.unmount();
  expect(sdk.room.listenerCount(RoomEvent.DataReceived)).toBe(0);
});

it("conserva o rascunho após erro de envio e o histórico durante a reconexão automática", async () => {
  render(<LiveMeeting connection={admission} onRetry={vi.fn()} />);
  const editor = await screen.findByRole("textbox", { name: "Mensagem" });
  const send = screen.getByRole("button", { name: "Enviar mensagem" });
  fireEvent.change(editor, { target: { value: "Histórico de teste" } });
  fireEvent.click(send);
  expect(await screen.findByText("Histórico de teste")).toBeVisible();

  sdk.publishData.mockRejectedValueOnce(new Error("Falha de teste"));
  fireEvent.change(editor, { target: { value: "Rascunho de teste" } });
  fireEvent.click(send);
  expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível enviar");
  expect(editor).toHaveValue("Rascunho de teste");
  act(() => {
    sdk.room.state = ConnectionState.Reconnecting;
    sdk.room.emit(RoomEvent.ConnectionStateChanged, sdk.room.state);
  });
  expect(send).toBeDisabled();
  fireEvent.keyDown(editor, { key: "Enter" });
  expect(sdk.publishData).toHaveBeenCalledTimes(2);
  act(() => {
    sdk.room.state = ConnectionState.Connected;
    sdk.room.emit(RoomEvent.Reconnected);
  });
  expect(send).toBeEnabled();
  expect(screen.getByText("Histórico de teste")).toBeVisible();
  fireEvent.click(send);
  expect(await screen.findByText("Rascunho de teste")).toBeVisible();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("pede confirmação antes do encerramento e apresenta o encerramento remoto", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  const meeting = render(<LiveMeeting connection={admission} onRetry={vi.fn()} />);
  const close = await screen.findByRole("button", { name: "Encerrar reunião" });
  fireEvent.click(close);
  expect(confirm).toHaveBeenCalled();
  expect(fetchRoom).not.toHaveBeenCalled();
  fireEvent.click(close);
  expect(await screen.findByText("Esta reunião foi encerrada.")).toBeVisible();
  expect(JSON.parse(fetchRoom.mock.calls[0][1].body)).toEqual({ action: "close" });
  meeting.unmount();

  render(<LiveMeeting connection={{ ...admission, creatorId: "other" }} onRetry={vi.fn()} />);
  await screen.findByRole("list", { name: "Participantes conectados" });
  expect(screen.queryByRole("button", { name: "Encerrar reunião" })).not.toBeInTheDocument();
  act(() => { sdk.room.emit(RoomEvent.Disconnected, DisconnectReason.ROOM_DELETED); });
  expect(await screen.findByText("Esta reunião foi encerrada.")).toBeVisible();
});

it("oferece retentativa quando a conexão falha", async () => {
  sdk.connect.mockRejectedValueOnce(new Error("Sinalização indisponível no teste"));
  const retry = vi.fn();
  render(<LiveMeeting connection={admission} onRetry={retry} />);
  expect(await screen.findByText(/Não foi possível conectar ao serviço de comunicação/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  expect(retry).toHaveBeenCalledOnce();
});

it("explica a sessão expirada e só volta à pré-entrada por escolha do usuário", async () => {
  fetchRoom.mockResolvedValueOnce(Response.json(admission))
    .mockResolvedValueOnce(Response.json({ roomId }))
    .mockResolvedValueOnce(Response.json({ error: "session_expired" }, { status: 401 }));
  render(<RoomAccess roomId={roomId} />);
  await screen.findByRole("list", { name: "Participantes conectados" });
  act(() => {
    sdk.room.state = ConnectionState.Disconnected;
    sdk.room.emit(RoomEvent.Disconnected, DisconnectReason.SIGNAL_CLOSE);
  });
  fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));
  expect(await screen.findByText(/Sua sessão expirou/)).toBeVisible();
  expect(screen.queryByRole("textbox", { name: "Seu nome" })).not.toBeInTheDocument();
  expect(JSON.parse(fetchRoom.mock.calls.at(-1)![1].body)).toEqual({ action: "reconnect" });
  fireEvent.click(screen.getByRole("button", { name: "Voltar à pré-entrada" }));
  expect(await screen.findByRole("textbox", { name: "Seu nome" })).toBeVisible();
  expect(sdk.connect).toHaveBeenCalledOnce();
});

it("filtra qualidade de participantes remotos e deixa o microfone desligado após recuperar a mídia", async () => {
  const track = testTrack();
  sdk.capture.mockResolvedValueOnce(track);
  render(<LiveMeeting connection={admission} onRetry={vi.fn()} enableMicrophone />);
  const mic = await screen.findByRole("button", { name: "Microfone" });
  await waitFor(() => expect(mic).toHaveAttribute("aria-pressed", "true"));
  vi.useFakeTimers();
  try {
    act(() => {
      sdk.room.emit(RoomEvent.ConnectionQualityChanged, ConnectionQuality.Poor, { identity: "remote" });
      vi.advanceTimersByTime(1_600);
    });
    expect(screen.queryByText("Qualidade da conexão reduzida.")).not.toBeInTheDocument();
    act(() => {
      sdk.room.emit(RoomEvent.ConnectionQualityChanged, ConnectionQuality.Poor, sdk.room.localParticipant);
      vi.advanceTimersByTime(1_600);
    });
    expect(screen.getByText("Qualidade da conexão reduzida.")).toBeVisible();
    act(() => {
      sdk.room.state = ConnectionState.Reconnecting;
      sdk.room.emit(RoomEvent.ConnectionStateChanged, sdk.room.state);
    });
    expect(screen.getByText("Restabelecendo a conexão de mídia da reunião.")).toBeVisible();
    await act(async () => { fireEvent.click(mic); });
    act(() => {
      sdk.room.state = ConnectionState.Connected;
      sdk.room.emit(RoomEvent.Reconnected);
    });
    expect(mic).toHaveAttribute("aria-pressed", "false");
    expect(track.stop).toHaveBeenCalledOnce();
    expect(sdk.capture).toHaveBeenCalledOnce();
    expect(sdk.publish).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

it("valida a pré-entrada, indica carregamento e exibe sala lotada", async () => {
  const onAdmission = vi.fn();
  let reply!: (response: Response) => void;
  fetchRoom.mockImplementationOnce(() => new Promise<Response>((resolve) => { reply = resolve; }));
  render(<InvitePreview roomId={roomId} onAdmission={onAdmission} />);
  const join = screen.getByRole("button", { name: "Participar agora" });
  const name = screen.getByRole("textbox", { name: "Seu nome" });
  fireEvent.click(join);
  expect(name).toBeInvalid();
  expect(fetchRoom).not.toHaveBeenCalled();
  fireEvent.change(name, { target: { value: " Pessoa de teste " } });
  fireEvent.click(join);
  expect(join).toHaveAccessibleName("Entrando na reunião…");
  expect(join).toBeDisabled();
  reply(Response.json({ error: "room_full" }, { status: 409 }));
  expect(await screen.findByText(/sala está lotada/)).toBeVisible();
  expect(onAdmission).not.toHaveBeenCalled();
  const microphone = screen.getByRole("checkbox", { name: "Ativar microfone ao entrar" });
  expect(microphone).not.toBeChecked();
  fireEvent.click(microphone);
  fetchRoom.mockImplementationOnce(async () => Response.json(admission));
  fireEvent.click(join);
  await waitFor(() => expect(onAdmission).toHaveBeenCalledWith(admission, true));
});

function testTrack() {
  return Object.assign(new EventEmitter(), { stop: vi.fn(), restartTrack: vi.fn().mockResolvedValue(undefined) });
}

it("captura apenas por escolha, publica microfone e libera a captura ao desativar ou desmontar", async () => {
  const track = testTrack();
  const meeting = render(<LiveMeeting connection={admission} onRetry={vi.fn()} />);
  const mic = await screen.findByRole("button", { name: "Microfone" });
  expect(mic).toHaveAttribute("aria-pressed", "false");
  expect(sdk.capture).not.toHaveBeenCalled();
  let allow!: (track: ReturnType<typeof testTrack>) => void;
  sdk.capture.mockImplementationOnce(() => new Promise((resolve) => { allow = resolve; }));
  fireEvent.click(mic);
  expect(mic).toBeDisabled();
  expect(screen.getByRole("status", { name: "Estado do microfone" })).toHaveTextContent("Solicitando acesso");
  allow(track);
  await waitFor(() => expect(mic).toHaveAttribute("aria-pressed", "true"));
  expect(sdk.capture).toHaveBeenCalledWith(expect.objectContaining({
    echoCancellation: true, noiseSuppression: true, autoGainControl: true,
  }));
  expect(sdk.publish).toHaveBeenCalledWith(track, { source: Track.Source.Microphone });
  fireEvent.click(mic);
  await waitFor(() => expect(mic).toBeEnabled());
  expect(mic).toHaveAttribute("aria-pressed", "false");
  expect(track.stop).toHaveBeenCalledOnce();
  expect(sdk.unpublish).toHaveBeenCalledWith(track);
  const nextTrack = testTrack();
  sdk.capture.mockResolvedValueOnce(nextTrack);
  fireEvent.click(mic);
  await waitFor(() => expect(mic).toHaveAttribute("aria-pressed", "true"));
  meeting.unmount();
  expect(nextTrack.stop).toHaveBeenCalledOnce();
  expect(nextTrack.listenerCount(TrackEvent.Ended)).toBe(0);
});

it("descarta uma captura autorizada após desmontar a reunião", async () => {
  const meeting = render(<LiveMeeting connection={admission} onRetry={vi.fn()} />);
  let allow!: (track: ReturnType<typeof testTrack>) => void;
  sdk.capture.mockImplementationOnce(() => new Promise((resolve) => { allow = resolve; }));
  fireEvent.click(await screen.findByRole("button", { name: "Microfone" }));
  meeting.unmount();
  const track = testTrack();
  await act(async () => allow(track));
  expect(track.stop).toHaveBeenCalledOnce();
  expect(sdk.publish).not.toHaveBeenCalled();
});

it.each([
  ["NotAllowedError", /Permissão de microfone negada/],
  ["NotFoundError", /Nenhum microfone encontrado/],
  ["NotReadableError", /microfone está ocupado ou indisponível/],
])("mostra a falha %s e mantém a conexão", async (error, expected) => {
  sdk.capture.mockRejectedValueOnce(new DOMException("Falha de teste", error));
  render(<LiveMeeting connection={admission} onRetry={vi.fn()} enableMicrophone />);
  await waitFor(() => expect(screen.getByRole("status", { name: "Estado do microfone" })).toHaveTextContent(expected));
  expect(screen.getByRole("status", { name: "Estado da conexão" })).toHaveTextContent("Conectado");
  expect(screen.getByRole("button", { name: "Microfone" })).toHaveAttribute("aria-pressed", "false");
});

it("seleciona entrada e saída e desativa a captura se a entrada se desconectar", async () => {
  Object.defineProperty(HTMLMediaElement.prototype, "setSinkId", { configurable: true, value: vi.fn() });
  enumerate.mockResolvedValue([
    { kind: "audioinput", deviceId: "headset-in", label: "Headset de teste" },
    { kind: "audiooutput", deviceId: "headset-out", label: "Fones de teste" },
  ]);
  const track = testTrack();
  sdk.capture.mockResolvedValueOnce(track);
  render(<LiveMeeting connection={admission} onRetry={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "Configurações de áudio" }));
  await screen.findByRole("option", { name: "Headset de teste" });
  fireEvent.change(screen.getByRole("combobox", { name: "Microfone" }), { target: { value: "headset-in" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Saída de áudio" }), { target: { value: "headset-out" } });
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Saída de áudio" })).toHaveValue("headset-out"));
  expect(sdk.switchDevice).toHaveBeenCalledWith("audiooutput", "headset-out");
  fireEvent.click(screen.getByRole("button", { name: "Microfone" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Microfone" })).toHaveAttribute("aria-pressed", "true"));
  expect(sdk.capture).toHaveBeenCalledWith(expect.objectContaining({ deviceId: { exact: "headset-in" } }));
  fireEvent.change(screen.getByRole("combobox", { name: "Microfone" }), { target: { value: "" } });
  await waitFor(() => expect(track.restartTrack).toHaveBeenCalledWith(expect.objectContaining({ deviceId: undefined })));
  fireEvent.change(screen.getByRole("combobox", { name: "Microfone" }), { target: { value: "headset-in" } });
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Microfone" })).toHaveValue("headset-in"));
  enumerate.mockResolvedValue([]);
  act(() => { sdk.room.emit(RoomEvent.MediaDevicesChanged); });
  await waitFor(() => expect(track.stop).toHaveBeenCalled());
  await waitFor(() => expect(sdk.switchDevice).toHaveBeenCalledWith("audiooutput", ""));
  expect(screen.getByRole("button", { name: "Microfone" })).toHaveAttribute("aria-pressed", "false");
});

it("anexa cada áudio remoto uma vez, indica falantes e remove o elemento na saída", async () => {
  render(<LiveMeeting connection={admission} onRetry={vi.fn()} />);
  await screen.findByRole("status", { name: "Estado da conexão" });
  const guest = { identity: "guest", name: "Convidado de teste", isMicrophoneEnabled: true, isSpeaking: true };
  const publication = { trackSid: "audio", source: Track.Source.Microphone, isDesired: false, setSubscribed: vi.fn() };
  const track = { kind: Track.Kind.Audio, attach: vi.fn(() => document.createElement("audio")), detach: vi.fn() };
  act(() => {
    sdk.room.remoteParticipants.set("guest", guest);
    sdk.room.emit(RoomEvent.TrackPublished, publication, guest);
    sdk.room.canPlaybackAudio = false;
    sdk.room.emit(RoomEvent.TrackSubscribed, track, publication, guest);
    sdk.room.emit(RoomEvent.TrackSubscribed, track, publication, guest);
    sdk.room.emit(RoomEvent.ActiveSpeakersChanged, [guest]);
  });
  expect(publication.setSubscribed).toHaveBeenCalledWith(true);
  expect(track.attach).toHaveBeenCalledOnce();
  expect(screen.getByText("Falando")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Habilitar áudio da reunião" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Habilitar áudio da reunião" })).not.toBeInTheDocument());
  act(() => { sdk.room.emit(RoomEvent.TrackUnsubscribed, track, publication, guest); });
  expect(track.detach).toHaveBeenCalledOnce();
  expect(document.querySelector("audio[data-remote-audio]")).toBeNull();
});
