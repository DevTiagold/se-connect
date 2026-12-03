import { EventEmitter } from "node:events";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ConnectionState, DisconnectReason, RoomEvent } from "livekit-client";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LiveMeeting } from "@/components/meeting/live-meeting";
import { InvitePreview } from "@/components/meeting/invite-preview";

const sdk = vi.hoisted(() => ({
  connect: vi.fn(),
  disconnect: vi.fn(),
  room: undefined as unknown as EventEmitter & {
    state: ConnectionState;
    remoteParticipants: Map<string, { identity: string; name: string }>;
  },
}));

vi.mock("livekit-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("livekit-client")>();
  return { ...actual, Room: class extends EventEmitter {
    state = actual.ConnectionState.Disconnected;
    localParticipant = { identity: "creator", name: "Pessoa de teste" };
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

beforeEach(() => {
  sdk.connect.mockReset().mockResolvedValue(undefined);
  sdk.disconnect.mockReset().mockResolvedValue(undefined);
  fetchRoom.mockReset().mockImplementation(async () => Response.json({ roomId }));
  vi.stubGlobal("fetch", fetchRoom);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "clipboard");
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
  expect(screen.getByRole("status")).toHaveTextContent("Esta reunião foi encerrada.");
});

it("oferece retentativa quando a conexão falha", async () => {
  sdk.connect.mockRejectedValueOnce(new Error("Sinalização indisponível no teste"));
  const retry = vi.fn();
  render(<LiveMeeting connection={admission} onRetry={retry} />);
  expect(await screen.findByText(/Falha de conexão com a reunião/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  expect(retry).toHaveBeenCalledOnce();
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
  fetchRoom.mockImplementationOnce(async () => Response.json(admission));
  fireEvent.click(join);
  await waitFor(() => expect(onAdmission).toHaveBeenCalledWith(admission));
});
