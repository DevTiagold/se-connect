import { EventEmitter } from "node:events";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ConnectionState, RoomEvent, Track, TrackEvent, type Room } from "livekit-client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PresentationStage } from "@/components/meeting/presentation-stage";
import { MeetingScreen, type Presentation, type ScreenState } from "@/lib/meeting-screen";
import { readPresentationStats } from "@/lib/presentation-stats";
import type { PresentationAction, PresentationStatus } from "@/lib/room-contract";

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
    permissions: { canPublish: true, canPublishSources: [Track.sourceToProto(Track.Source.ScreenShare)] },
    publishTrack: vi.fn().mockImplementation(async () => {
      localParticipant.getTrackPublication.mockReturnValue({ track: capture });
      room.emit(RoomEvent.LocalTrackPublished);
    }),
  };
  const room = Object.assign(new EventEmitter(), { state: ConnectionState.Connected, localParticipant, remoteParticipants });
  let status: PresentationStatus = { phase: "available" };
  const presenter = { identity: localParticipant.identity, name: localParticipant.name };
  const request = vi.fn(async ({ action }: PresentationAction): Promise<PresentationStatus> => {
    if (action === "screen-reserve") status = { phase: "reserved", presenter };
    if (action === "screen-publish") status = { phase: "active", presenter };
    if (action === "screen-release") status = { phase: "available" };
    return status;
  });
  const sharing = new MeetingScreen(room as unknown as Room, (value) => { state = value; }, request);
  controllers.push(sharing);
  room.emit(RoomEvent.Connected);
  return { sharing, room, capture, localParticipant, remoteParticipants, request, state: () => state,
    status: (next: PresentationStatus) => { status = next; room.emit(RoomEvent.Reconnected); },
    async reserve() {
      await waitFor(() => expect(state.status.phase).toBe("available"));
      await sharing.toggle();
      expect(state.ready).toBe(true);
    },
  };
}

const controllers: MeetingScreen[] = [];

beforeEach(() => {
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getDisplayMedia: vi.fn() } });
});

afterEach(() => {
  for (const controller of controllers.splice(0)) controller.dispose();
  Reflect.deleteProperty(navigator, "mediaDevices");
  Reflect.deleteProperty(document, "fullscreenEnabled");
  Reflect.deleteProperty(document, "fullscreenElement");
  Reflect.deleteProperty(document, "exitFullscreen");
  Reflect.deleteProperty(HTMLElement.prototype, "requestFullscreen");
});

it("mantém a referência do estado quando consultas e eventos repetem os mesmos dados", async () => {
  const { room, request, state, status } = setup();
  await waitFor(() => expect(state().status.phase).toBe("available"));
  const idle = state();
  status({ phase: "available" });
  await request.mock.results.at(-1)?.value;
  room.emit(RoomEvent.TrackMuted);
  expect(state()).toBe(idle);

  status({ phase: "active", presenter: { identity: "guest", name: "Apresentador de teste" } });
  await waitFor(() => expect(state().presentation?.identity).toBe("guest"));
  const active = state();
  status({ phase: "active", presenter: { identity: "guest", name: "Apresentador de teste" } });
  await request.mock.results.at(-1)?.value;
  room.emit(RoomEvent.TrackSubscribed);
  expect(state()).toBe(active);
});

it("publica somente o vídeo sob escolha explícita e aplica o perfil selecionado", async () => {
  const { sharing, capture, localParticipant, state, reserve } = setup();
  expect(state()).toMatchObject({ profile: "balanced", sharing: false, pending: false });
  expect(localParticipant.createScreenTracks).not.toHaveBeenCalled();
  sharing.setProfile("ultra");
  const unintendedAudio = { kind: Track.Kind.Audio, stop: vi.fn() };
  localParticipant.createScreenTracks.mockResolvedValueOnce([capture, unintendedAudio]);
  await reserve();
  expect(localParticipant.createScreenTracks).not.toHaveBeenCalled();
  await sharing.toggle();
  expect(localParticipant.createScreenTracks).toHaveBeenCalledWith(expect.objectContaining({
    audio: false, contentHint: "detail",
    video: { width: { max: 3840 }, height: { max: 2160 }, frameRate: { max: 30 } },
  }));
  expect(unintendedAudio.stop).toHaveBeenCalledOnce();
  expect(localParticipant.publishTrack).toHaveBeenCalledWith(capture, expect.objectContaining({
    source: Track.Source.ScreenShare, videoCodec: "vp8", simulcast: true,
    screenShareEncoding: expect.objectContaining({ maxBitrate: 12_000_000, maxFramerate: 30 }),
  }));
  expect(state()).toMatchObject({ sharing: true, presentation: { local: true, identity: "c" } });
  await sharing.toggle();
  expect(capture.stop).toHaveBeenCalledOnce();
  expect(localParticipant.unpublishTrack).toHaveBeenCalledWith(capture, false);
  expect(state()).toMatchObject({ sharing: false, presentation: undefined });
});

it.each([
  { profile: "economical", size: [1280, 720, 30, 2_500_000], lower: [640, 360, 15, 650_000], degradation: "balanced" },
  { profile: "balanced", size: [1920, 1080, 30, 5_000_000], lower: [1280, 720, 24, 1_800_000], degradation: "balanced" },
  { profile: "fluid", size: [1920, 1080, 60, 8_000_000], lower: [1280, 720, 30, 3_000_000], hint: "motion", degradation: "maintain-framerate" },
  { profile: "sharp", size: [2560, 1440, 30, 8_000_000], lower: [1280, 720, 24, 2_500_000], hint: "detail", degradation: "maintain-resolution" },
  { profile: "ultra", size: [3840, 2160, 30, 12_000_000], lower: [1920, 1080, 24, 4_000_000], hint: "detail", degradation: "maintain-resolution" },
] as const)("aplica resolução, FPS, bitrate e degradação do perfil $profile", async ({ profile, size, lower, hint, degradation }) => {
  const { sharing, localParticipant, capture, reserve } = setup();
  const [width, height, fps, bitrate] = size;
  const [lowWidth, lowHeight, lowFps, lowBitrate] = lower;
  sharing.setProfile(profile);
  await reserve();
  await sharing.toggle();
  expect(localParticipant.createScreenTracks).toHaveBeenCalledWith(expect.objectContaining({
    contentHint: hint, resolution: expect.objectContaining({ width: 0, height: 0 }),
    video: { width: { max: width }, height: { max: height }, frameRate: { max: fps } },
  }));
  expect(localParticipant.publishTrack).toHaveBeenCalledWith(capture, expect.objectContaining({
    degradationPreference: degradation,
    screenShareEncoding: expect.objectContaining({ maxBitrate: bitrate, maxFramerate: fps }),
    screenShareSimulcastLayers: [expect.objectContaining({
      width: lowWidth, height: lowHeight,
      encoding: expect.objectContaining({ maxBitrate: lowBitrate, maxFramerate: lowFps }),
    })],
  }));
});

it.each([
  ["NotAllowedError", /cancelado/],
  ["NotReadableError", /outra origem/],
  ["OverconstrainedError", /perfil Econômico/],
])("trata %s sem deixar a apresentação ativa", async (name, message) => {
  const { sharing, localParticipant, state, reserve, request } = setup();
  localParticipant.createScreenTracks.mockRejectedValueOnce(new DOMException("Falha de teste", name));
  await reserve();
  await sharing.toggle();
  expect(state()).toMatchObject({ sharing: false, pending: false, message });
  expect(localParticipant.publishTrack).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledWith(expect.objectContaining({ action: "screen-release" }));
  expect(state().status.phase).toBe("available");
});

it("libera mídia quando o seletor responde depois da desmontagem", async () => {
  const { sharing, capture, localParticipant, room, reserve } = setup();
  let allow!: (tracks: unknown[]) => void;
  localParticipant.createScreenTracks.mockImplementationOnce(() => new Promise((resolve) => { allow = resolve; }));
  await reserve();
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
  const { sharing, capture, localParticipant, room, state, reserve } = setup();
  await reserve();
  await sharing.toggle();
  capture.emit(TrackEvent.Ended);
  await waitFor(() => expect(state()).toMatchObject({ sharing: false, pending: false, message: expect.stringContaining("navegador") }));
  await reserve();
  await sharing.toggle();
  room.emit(RoomEvent.Reconnecting);
  room.emit(RoomEvent.Reconnected);
  await waitFor(() => expect(state()).toMatchObject({ sharing: false, pending: false, message: expect.stringContaining("reconectar") }));
  expect(capture.stop).toHaveBeenCalledTimes(2);
  expect(localParticipant.createScreenTracks).toHaveBeenCalledTimes(2);
});

it("assina somente a apresentação indicada pelo servidor e troca após a liberação", async () => {
  const { room, remoteParticipants, state, status } = setup();
  const publication = () => ({
    kind: Track.Kind.Video, isMuted: false, isDesired: false, setSubscribed: vi.fn(), track: fakeVideo(),
  });
  const first = publication();
  const second = publication();
  remoteParticipants.set("b", { identity: "b", name: "Segundo teste", getTrackPublication: () => second });
  remoteParticipants.set("a", { identity: "a", name: "Primeiro teste", getTrackPublication: () => first });
  room.emit(RoomEvent.TrackPublished);
  await waitFor(() => expect(state().status.phase).toBe("available"));
  expect(first.setSubscribed).not.toHaveBeenCalled();
  expect(second.setSubscribed).not.toHaveBeenCalled();
  status({ phase: "active", presenter: { identity: "a", name: "Primeiro teste" } });
  await waitFor(() => expect(state().presentation).toMatchObject({ identity: "a", name: "Primeiro teste" }));
  expect(first.setSubscribed).toHaveBeenCalledWith(true);
  expect(second.setSubscribed).not.toHaveBeenCalled();
  remoteParticipants.delete("a");
  room.emit(RoomEvent.ParticipantDisconnected);
  expect(first.setSubscribed).toHaveBeenCalledWith(false);
  status({ phase: "active", presenter: { identity: "b", name: "Segundo teste" } });
  await waitFor(() => expect(state().presentation?.identity).toBe("b"));
  expect(second.setSubscribed).toHaveBeenCalledWith(true);
  expect(state().presentation?.identity).toBe("b");
});

it("cancela a reserva sem solicitar à API do navegador acesso à tela", async () => {
  const { sharing, localParticipant, state, reserve, request } = setup();
  await reserve();
  sharing.cancel();
  await waitFor(() => expect(state()).toMatchObject({ ready: false, status: { phase: "available" } }));
  expect(localParticipant.createScreenTracks).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledWith(expect.objectContaining({ action: "screen-release" }));
});

const presentation = (track: ReturnType<typeof fakeVideo>): Presentation => ({
  identity: "other", name: "Apresentador de teste", local: false, track: track as unknown as Track,
});

function stats(...samples: (RTCStats & Record<string, unknown>)[]) {
  return new Map(samples.map((sample) => [sample.id, sample])) as unknown as RTCStatsReport;
}

it("mede FPS e bitrate por deltas reais e ignora a camada superior parada pelo Dynacast", () => {
  const report = (timestamp: number, frames: number, bytes: number, time: number) => stats(
    { id: "src", type: "media-source", kind: "video", timestamp, frames: frames * 2, width: 1920, height: 1080 },
    { id: "hi", type: "outbound-rtp", kind: "video", timestamp, framesEncoded: 100, bytesSent: 5000, frameWidth: 1920, frameHeight: 1080 },
    { id: "low", type: "outbound-rtp", kind: "video", timestamp, framesEncoded: frames, bytesSent: bytes, totalEncodeTime: time,
      frameWidth: 1280, frameHeight: 720, remoteId: "remote", qualityLimitationReason: "bandwidth" },
    { id: "remote", type: "remote-inbound-rtp", timestamp, packetsLost: 2, roundTripTime: 0.03 },
  );
  expect(readPresentationStats(report(3000, 90, 250_000, 0.3), report(1000, 30, 50_000, 0), true)).toEqual({
    captured: { width: 1920, height: 1080, fps: 60 }, video: { width: 1280, height: 720, fps: 30 },
    bitrate: 800_000, dropped: undefined, loss: 2, processingMs: 5, limitation: "bandwidth", rtt: 0.03,
  });
});

it("exibe recepção e quadros descartados reportados pelo navegador", async () => {
  const track = Object.assign(fakeVideo(), { getRTCStatsReport: async () => stats(
    { id: "video", type: "inbound-rtp", kind: "video", timestamp: 1000, framesDecoded: 50, framesPerSecond: 24,
      frameWidth: 1280, frameHeight: 720, framesDropped: 2, packetsLost: 0 },
  ) });
  render(<PresentationStage presentation={presentation(track)} />);
  const summary = screen.getByText("Métricas da apresentação");
  const details = summary.closest("details")!;
  details.open = true;
  fireEvent(details, new Event("toggle"));
  expect(await screen.findByText("Recebido")).toBeVisible();
  expect(screen.getByText("1280 × 720 · 24,0 FPS")).toBeVisible();
  expect(screen.getByText("Quadros descartados")).toBeVisible();
  expect(screen.queryByText("Bitrate recebido")).toBeNull();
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

it("preserva a saída e o foco do diálogo quando a track deixa de estar disponível", () => {
  const current = presentation(fakeVideo());
  const stage = render(<PresentationStage presentation={current} />);
  fireEvent.click(screen.getByRole("button", { name: "Tela cheia" }));
  stage.rerender(<PresentationStage presentation={{ identity: current.identity, name: current.name, local: false }} />);
  const exit = screen.getByRole("button", { name: "Sair da tela cheia" });
  expect(exit).toHaveFocus();
  fireEvent.keyDown(exit, { key: "Tab" });
  expect(exit).toHaveFocus();
  fireEvent.click(exit);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Tela compartilhada" })).toHaveFocus();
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
