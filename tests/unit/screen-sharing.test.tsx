import { EventEmitter } from "node:events";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ConnectionState, RoomEvent, Track, TrackEvent, type Room } from "livekit-client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PresentationStage } from "@/components/meeting/presentation-stage";
import { MeetingScreen, type ScreenState } from "@/lib/meeting-screen";

function fakeVideo() {
  return Object.assign(new EventEmitter(), {
    kind: Track.Kind.Video, source: Track.Source.ScreenShare,
    attach: vi.fn(), detach: vi.fn(), stop: vi.fn(),
  });
}

function setup() {
  let state!: ScreenState;
  const capture = fakeVideo();
  const remoteParticipants = new Map();
  const localParticipant = {
    identity: "c", name: "Criador de teste", createScreenTracks: vi.fn().mockResolvedValue([capture]),
    getTrackPublication: vi.fn(), unpublishTrack: vi.fn().mockResolvedValue(undefined),
    publishTrack: vi.fn().mockImplementation(async () => {
      localParticipant.getTrackPublication.mockReturnValue({ track: capture });
      room.emit(RoomEvent.LocalTrackPublished);
    }),
  };
  const room = Object.assign(new EventEmitter(), { state: ConnectionState.Connected, localParticipant, remoteParticipants });
  const sharing = new MeetingScreen(room as unknown as Room, (value) => { state = value; });
  room.emit(RoomEvent.Connected);
  return { sharing, room, capture, localParticipant, remoteParticipants, state: () => state };
}

beforeEach(() => {
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getDisplayMedia: vi.fn() } });
});

afterEach(() => {
  Reflect.deleteProperty(navigator, "mediaDevices");
  Reflect.deleteProperty(document, "fullscreenEnabled");
  Reflect.deleteProperty(document, "fullscreenElement");
  Reflect.deleteProperty(document, "exitFullscreen");
  Reflect.deleteProperty(HTMLElement.prototype, "requestFullscreen");
});

it("publica somente o vídeo sob escolha explícita e aplica o perfil selecionado", async () => {
  const { sharing, capture, localParticipant, state } = setup();
  expect(state()).toMatchObject({ profile: "balanced", sharing: false, pending: false });
  expect(localParticipant.createScreenTracks).not.toHaveBeenCalled();
  sharing.setProfile("ultra");
  const unintendedAudio = { kind: Track.Kind.Audio, stop: vi.fn() };
  localParticipant.createScreenTracks.mockResolvedValueOnce([capture, unintendedAudio]);
  await sharing.toggle();
  expect(localParticipant.createScreenTracks).toHaveBeenCalledWith(expect.objectContaining({
    audio: false, contentHint: "detail", resolution: { width: 3840, height: 2160, frameRate: 15 },
  }));
  expect(unintendedAudio.stop).toHaveBeenCalledOnce();
  expect(localParticipant.publishTrack).toHaveBeenCalledWith(capture, expect.objectContaining({
    source: Track.Source.ScreenShare, videoCodec: "vp8", simulcast: true,
    screenShareEncoding: expect.objectContaining({ maxBitrate: 8_000_000, maxFramerate: 15 }),
  }));
  expect(state()).toMatchObject({ sharing: true, presentation: { local: true, identity: "c" } });
  await sharing.toggle();
  expect(capture.stop).toHaveBeenCalledOnce();
  expect(localParticipant.unpublishTrack).toHaveBeenCalledWith(capture, false);
  expect(state()).toMatchObject({ sharing: false, presentation: undefined });
});

it.each([
  ["NotAllowedError", /cancelado/],
  ["NotReadableError", /outra origem/],
  ["OverconstrainedError", /perfil Econômico/],
])("trata %s sem deixar a apresentação ativa", async (name, message) => {
  const { sharing, localParticipant, state } = setup();
  localParticipant.createScreenTracks.mockRejectedValueOnce(new DOMException("Falha de teste", name));
  await sharing.toggle();
  expect(state()).toMatchObject({ sharing: false, pending: false, message });
  expect(localParticipant.publishTrack).not.toHaveBeenCalled();
});

it("libera mídia quando o seletor responde depois da desmontagem", async () => {
  const { sharing, capture, localParticipant, room } = setup();
  let allow!: (tracks: unknown[]) => void;
  localParticipant.createScreenTracks.mockImplementationOnce(() => new Promise((resolve) => { allow = resolve; }));
  const pending = sharing.toggle();
  expect(localParticipant.createScreenTracks).toHaveBeenCalledOnce();
  sharing.dispose();
  allow([capture]);
  await pending;
  expect(capture.stop).toHaveBeenCalledOnce();
  expect(localParticipant.publishTrack).not.toHaveBeenCalled();
  expect(room.listenerCount(RoomEvent.TrackSubscribed)).toBe(0);
});

it("encerra a captura pelo evento nativo e pela reconexão sem abrir novamente o seletor", async () => {
  const { sharing, capture, localParticipant, room, state } = setup();
  await sharing.toggle();
  capture.emit(TrackEvent.Ended);
  await waitFor(() => expect(state()).toMatchObject({ sharing: false, pending: false, message: expect.stringContaining("navegador") }));
  await sharing.toggle();
  room.emit(RoomEvent.Reconnecting);
  room.emit(RoomEvent.Reconnected);
  await waitFor(() => expect(state()).toMatchObject({ sharing: false, pending: false, message: expect.stringContaining("reconectar") }));
  expect(capture.stop).toHaveBeenCalledTimes(2);
  expect(localParticipant.createScreenTracks).toHaveBeenCalledTimes(2);
});

it("escolhe deterministicamente a apresentação remota e atualiza a assinatura na saída", () => {
  const { room, remoteParticipants, state } = setup();
  const publication = () => ({
    kind: Track.Kind.Video, isMuted: false, isDesired: false, setSubscribed: vi.fn(), track: fakeVideo(),
  });
  const first = publication();
  const second = publication();
  remoteParticipants.set("b", { identity: "b", name: "Segundo teste", getTrackPublication: () => second });
  remoteParticipants.set("a", { identity: "a", name: "Primeiro teste", getTrackPublication: () => first });
  room.emit(RoomEvent.TrackPublished);
  expect(first.setSubscribed).toHaveBeenCalledWith(true);
  expect(second.setSubscribed).not.toHaveBeenCalled();
  expect(state().presentation).toMatchObject({ identity: "a", name: "Primeiro teste" });
  remoteParticipants.delete("a");
  room.emit(RoomEvent.ParticipantDisconnected);
  expect(first.setSubscribed).toHaveBeenCalledWith(false);
  expect(second.setSubscribed).toHaveBeenCalledWith(true);
  expect(state().presentation?.identity).toBe("b");
});

const presentation = (track: ReturnType<typeof fakeVideo>) => ({
  identity: "other", name: "Apresentador de teste", local: false, track: track as unknown as Track,
});

it("renderiza a track e o apresentador, amplia sem a API e libera o vídeo ao sair", () => {
  const track = fakeVideo();
  const stage = render(<PresentationStage presentation={presentation(track)} />);
  const video = screen.getByLabelText("Vídeo da tela compartilhada");
  expect(screen.getByText("Apresentador de teste está apresentando")).toBeVisible();
  expect(track.attach).toHaveBeenCalledWith(video);
  fireEvent.click(screen.getByRole("button", { name: "Tela cheia" }));
  expect(screen.getByRole("dialog", { name: "Tela compartilhada" })).toBeVisible();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  stage.rerender(<PresentationStage />);
  expect(track.detach).toHaveBeenCalledWith(video);
  expect(screen.getByText("Nenhuma tela compartilhada.")).toBeVisible();
});

it("sincroniza a entrada e a saída de tela cheia com o navegador", async () => {
  let current: Element | null = null;
  Object.defineProperty(document, "fullscreenEnabled", { configurable: true, value: true });
  Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => current });
  const enter = vi.fn(async () => {
    current = screen.getByRole("region", { name: "Tela compartilhada" });
    document.dispatchEvent(new Event("fullscreenchange"));
  });
  const exit = vi.fn(async () => {
    current = null;
    document.dispatchEvent(new Event("fullscreenchange"));
  });
  Object.defineProperty(HTMLElement.prototype, "requestFullscreen", { configurable: true, value: enter });
  Object.defineProperty(document, "exitFullscreen", { configurable: true, value: exit });
  render(<PresentationStage presentation={presentation(fakeVideo())} />);
  fireEvent.click(screen.getByRole("button", { name: "Tela cheia" }));
  expect(enter).toHaveBeenCalledOnce();
  fireEvent.click(await screen.findByRole("button", { name: "Sair da tela cheia" }));
  expect(exit).toHaveBeenCalledOnce();
  expect(await screen.findByRole("button", { name: "Tela cheia" })).toBeVisible();
  await act(async () => { await enter(); });
  act(() => { current = null; document.dispatchEvent(new Event("fullscreenchange")); });
  expect(screen.getByRole("button", { name: "Tela cheia" })).toBeVisible();
});
