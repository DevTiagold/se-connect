import {
  ConnectionState, RoomEvent, ScreenSharePresets, Track, TrackEvent, VideoPreset,
  type LocalTrack, type RemoteTrackPublication, type Room, type ScreenShareCaptureOptions, type TrackPublishOptions,
} from "livekit-client";
import { requestProof } from "./room-client";
import type { PresentationAction, PresentationStatus } from "./room-contract";

type ScreenProfileOptions = {
  label: string;
  width: number;
  height: number;
  fps: number;
  bitrate: number;
  lower: VideoPreset;
  contentHint?: ScreenShareCaptureOptions["contentHint"];
  degradationPreference: RTCDegradationPreference;
};

export const screenProfiles: Record<"economical" | "balanced" | "fluid" | "sharp" | "ultra", ScreenProfileOptions> = {
  economical: {
    label: "Econômico", width: 1280, height: 720, fps: 30, bitrate: 2_500_000,
    lower: new VideoPreset(640, 360, 650_000, 15), degradationPreference: "balanced",
  },
  balanced: {
    label: "Equilibrado", width: 1920, height: 1080, fps: 30, bitrate: 5_000_000,
    lower: new VideoPreset(1280, 720, 1_800_000, 24), degradationPreference: "balanced",
  },
  fluid: {
    label: "Alta fluidez", width: 1920, height: 1080, fps: 60, bitrate: 8_000_000,
    lower: new VideoPreset(1280, 720, 3_000_000, 30), contentHint: "motion", degradationPreference: "maintain-framerate",
  },
  sharp: {
    label: "Alta nitidez", width: 2560, height: 1440, fps: 30, bitrate: 8_000_000,
    lower: new VideoPreset(1280, 720, 2_500_000, 24), contentHint: "detail", degradationPreference: "maintain-resolution",
  },
  ultra: {
    label: "Ultra HD", width: 3840, height: 2160, fps: 30, bitrate: 12_000_000,
    lower: new VideoPreset(1920, 1080, 4_000_000, 24), contentHint: "detail", degradationPreference: "maintain-resolution",
  },
};

export type ScreenProfile = keyof typeof screenProfiles;
export const defaultScreenProfile: ScreenProfile = "balanced";

export type Presentation =
  | { identity: string; name: string; local: true; track: LocalTrack; profile: ScreenProfile }
  | { identity: string; name: string; local: false; track?: Track };
export type ScreenState = {
  profile: ScreenProfile;
  available: boolean;
  sharing: boolean;
  pending: boolean;
  message: string;
  status: PresentationStatus;
  ready: boolean;
  operation?: "requesting" | "starting" | "ending";
  presentation?: Presentation;
};

const screenEvents = [
  RoomEvent.Connected, RoomEvent.Reconnected, RoomEvent.TrackPublished, RoomEvent.TrackUnpublished,
  RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished, RoomEvent.TrackSubscribed,
  RoomEvent.TrackUnsubscribed, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted,
  RoomEvent.ParticipantDisconnected, RoomEvent.ParticipantNameChanged,
] as const;

function captureMessage(error: unknown) {
  const name = error instanceof Error ? error.name : "";
  if (name === "AbortError" || name === "NotAllowedError") return "O compartilhamento foi cancelado ou o acesso à tela foi negado.";
  if (name === "NotReadableError") return "O sistema não conseguiu capturar a tela. Tente selecionar outra origem.";
  if (name === "NotFoundError") return "Nenhuma origem de tela disponível para compartilhar.";
  if (name === "InvalidStateError") return "Volte à janela da reunião e clique em Compartilhar tela novamente.";
  if (name === "OverconstrainedError" || name === "TypeError") return "O perfil não pôde ser aplicado. Tente o perfil Econômico.";
  return "Não foi possível compartilhar a tela. Verifique a conexão e tente novamente.";
}

export class MeetingScreen {
  private state: ScreenState = {
    profile: defaultScreenProfile,
    available: !!navigator.mediaDevices?.getDisplayMedia,
    sharing: false, pending: false, message: "", status: { phase: "unavailable" }, ready: false,
  };
  private capture?: LocalTrack;
  private subscribed?: RemoteTrackPublication;
  private disposed = false;
  private generation = 0;
  private attempt?: string;
  private cancelPermissionWait?: () => void;
  private reading = false;
  private timer: ReturnType<typeof setInterval>;

  constructor(
    private room: Room,
    private onChange: (state: ScreenState) => void,
    private request: (action: PresentationAction) => Promise<PresentationStatus>,
  ) {
    for (const event of screenEvents) room.on(event, this.sync);
    room.on(RoomEvent.Reconnecting, this.interrupt);
    room.on(RoomEvent.Connected, this.refresh).on(RoomEvent.Reconnected, this.refresh);
    this.timer = setInterval(this.refresh, 2_000);
    this.onChange(this.state);
    this.sync();
  }

  private update(changes: Partial<ScreenState>) {
    if (this.disposed) return;
    this.state = { ...this.state, ...changes };
    this.onChange(this.state);
  }

  private sync = () => {
    if (this.disposed) return;
    const local = this.room.localParticipant;
    const { status } = this.state;
    const presenter = status.phase === "active" || status.phase === "starting" ? status.presenter : undefined;
    const own = this.capture && local.getTrackPublication(Track.Source.ScreenShare)?.track === this.capture ? this.capture : undefined;
    const remote = presenter && this.room.remoteParticipants.get(presenter.identity);
    const publication = remote?.getTrackPublication(Track.Source.ScreenShare);
    const selected = publication?.kind === Track.Kind.Video && !publication.isMuted ? publication : undefined;
    if (this.subscribed !== selected) {
      const previous = this.subscribed;
      this.subscribed = selected;
      previous?.setSubscribed(false);
    }
    if (selected && !selected.isDesired) selected.setSubscribed(true);
    const presentation: Presentation | undefined = own
      ? { identity: local.identity, name: local.name ?? "Participante", local: true, track: own, profile: this.state.profile }
      : presenter && presenter.identity !== local.identity && (selected || status.phase === "active")
        ? { ...presenter, local: false, track: selected?.track } : undefined;
    const previous = this.state.presentation;
    if (!presentation && !previous) return;
    if (presentation && previous && presentation.local === previous.local && presentation.track === previous.track &&
      presentation.identity === previous.identity && presentation.name === previous.name &&
      (!presentation.local || (previous.local && presentation.profile === previous.profile))) return;
    this.update({ sharing: !!own, presentation });
  };

  private refresh = async () => {
    if (this.disposed || this.reading || this.state.pending || this.room.state !== ConnectionState.Connected) return;
    const generation = this.generation;
    this.reading = true;
    try {
      const status = await this.request({ action: "screen-status" });
      if (this.disposed || generation !== this.generation) return;
      const stillOwn = "presenter" in status && status.presenter.identity === this.room.localParticipant.identity;
      if (this.attempt && !stillOwn) {
        if (this.capture) {
          await this.stop("A autorização da apresentação foi encerrada.");
          return;
        }
        this.attempt = undefined;
      }
      const previous = this.state.status;
      const ready = this.state.ready && stillOwn;
      if (status.phase !== previous.phase || ready !== this.state.ready || ("presenter" in status &&
        (!("presenter" in previous) || status.presenter.identity !== previous.presenter.identity ||
          status.presenter.name !== previous.presenter.name))) this.update({ status, ready });
      this.sync();
    } catch {
      if (generation === this.generation && !this.capture) {
        if (this.state.status.phase !== "unavailable") this.update({ status: { phase: "unavailable" } });
        this.sync();
      }
    } finally {
      this.reading = false;
    }
  };

  setProfile(profile: ScreenProfile) {
    if (!this.state.pending && !this.capture && Object.hasOwn(screenProfiles, profile)) this.update({ profile, message: "" });
  }

  async toggle() {
    if (this.disposed || this.state.pending) return;
    if (this.capture) {
      await this.stop("Compartilhamento encerrado.");
      return;
    }
    if (this.room.state !== ConnectionState.Connected || !this.state.available) return;
    if (!this.state.ready || !this.attempt) {
      if (this.state.status.phase === "available") await this.reserve();
      return;
    }
    const attempt = this.attempt;
    const generation = ++this.generation;
    const profile = screenProfiles[this.state.profile];
    this.update({ pending: true, ready: false, operation: "starting", message: "" });
    let video: LocalTrack | undefined;
    try {
      const limits: MediaTrackConstraints & ScreenShareCaptureOptions["video"] = {
        width: { max: profile.width }, height: { max: profile.height }, frameRate: { max: profile.fps },
      };
      // This runs directly from the second click, before any asynchronous permission request.
      const tracks = await this.room.localParticipant.createScreenTracks({
        audio: false, systemAudio: "exclude", selfBrowserSurface: "exclude", contentHint: profile.contentHint,
        // The SDK's nonzero resolution preset overwrites width and height with ideal constraints.
        resolution: ScreenSharePresets.original.resolution, video: limits,
      });
      video = tracks.find((track) => track.kind === Track.Kind.Video);
      for (const track of tracks) if (track !== video) track.stop();
      if (!video) throw new Error("Screen video missing");
      if (this.disposed || generation !== this.generation || this.room.state !== ConnectionState.Connected) {
        video.stop();
        return;
      }
      this.capture = video;
      video.on(TrackEvent.Ended, this.ended);
      const status = await this.request({ action: "screen-publish", attempt });
      if (this.capture !== video) return;
      if (status.phase !== "starting" && status.phase !== "active") throw new Error("Screen permission unavailable");
      this.update({ status });
      await this.waitForPermission();
      if (this.capture !== video) return;
      const options: TrackPublishOptions = {
        source: Track.Source.ScreenShare, videoCodec: "vp8", simulcast: true,
        screenShareEncoding: { maxBitrate: profile.bitrate, maxFramerate: profile.fps, priority: "medium" },
        screenShareSimulcastLayers: [profile.lower],
        degradationPreference: profile.degradationPreference,
      };
      await this.room.localParticipant.publishTrack(video, options);
      if (this.capture !== video) await this.room.localParticipant.unpublishTrack(video).catch(() => {});
      this.sync();
    } catch (error) {
      if (generation === this.generation) await this.stop(captureMessage(error));
    } finally {
      if (generation === this.generation) {
        this.update({ pending: false, operation: undefined });
        void this.refresh();
      }
    }
  }

  private async reserve() {
    const attempt = this.attempt = requestProof();
    const generation = ++this.generation;
    this.update({ pending: true, operation: "requesting", message: "" });
    try {
      const status = await this.request({ action: "screen-reserve", attempt });
      if (generation !== this.generation) return;
      if (status.phase !== "reserved") throw new Error("Não foi possível reservar a apresentação.");
      this.update({ status, ready: true });
    } catch (error) {
      if (generation === this.generation) {
        await this.stop(error instanceof Error ? error.message : "Não foi possível iniciar a apresentação.");
        void this.refresh();
      }
    } finally {
      if (generation === this.generation) this.update({ pending: false, operation: undefined });
    }
  }

  private waitForPermission() {
    const permitted = () => {
      const permissions = this.room.localParticipant.permissions;
      return permissions?.canPublish && permissions.canPublishSources.includes(Track.sourceToProto(Track.Source.ScreenShare));
    };
    if (permitted()) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timeout);
        this.room.off(RoomEvent.ParticipantPermissionsChanged, check);
        this.cancelPermissionWait = undefined;
      };
      const check = () => {
        if (!permitted()) return;
        cleanup();
        resolve();
      };
      const cancel = () => {
        cleanup();
        reject(new Error("Screen permission not confirmed"));
      };
      const timeout = setTimeout(cancel, 4_000);
      this.cancelPermissionWait = cancel;
      this.room.on(RoomEvent.ParticipantPermissionsChanged, check);
    });
  }

  private release() {
    this.cancelPermissionWait?.();
    const track = this.capture;
    this.capture = undefined;
    track?.off(TrackEvent.Ended, this.ended);
    track?.stop();
    return track;
  }

  private async stop(message: string) {
    const generation = ++this.generation;
    const attempt = this.attempt;
    this.attempt = undefined;
    const track = this.release();
    this.update({ pending: true, ready: false, operation: "ending", message });
    this.sync();
    try {
      const [, status] = await Promise.all([
        track && this.room.localParticipant.unpublishTrack(track, false).catch(() => {}),
        attempt && this.request({ action: "screen-release", attempt }),
      ]);
      if (status && generation === this.generation) this.update({ status });
    } catch {
      if (generation === this.generation) this.update({ status: { phase: "unavailable" } });
    } finally {
      if (generation === this.generation) {
        this.update({ pending: false, operation: undefined });
        void this.refresh();
      }
    }
  }

  cancel = () => { if (this.state.ready) void this.stop("Solicitação de apresentação cancelada."); };
  private ended = () => { void this.stop("O compartilhamento foi encerrado pelo navegador."); };

  private interrupt = () => {
    if (this.attempt) void this.stop("A conexão foi interrompida. Inicie um novo compartilhamento ao reconectar.");
  };

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    ++this.generation;
    clearInterval(this.timer);
    for (const event of screenEvents) this.room.off(event, this.sync);
    this.room.off(RoomEvent.Reconnecting, this.interrupt);
    this.room.off(RoomEvent.Connected, this.refresh).off(RoomEvent.Reconnected, this.refresh);
    if (this.room.state === ConnectionState.Connected) this.subscribed?.setSubscribed(false);
    this.subscribed = undefined;
    this.release();
    if (this.attempt) void this.request({ action: "screen-release", attempt: this.attempt }).catch(() => {});
  }
}
