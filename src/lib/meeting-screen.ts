import {
  ConnectionState, RoomEvent, ScreenSharePresets, Track, TrackEvent,
  type LocalTrack, type RemoteTrackPublication, type Room, type TrackPublishOptions,
} from "livekit-client";

export const screenProfiles = {
  economical: { label: "Econômico", width: 1280, height: 720, fps: 15, bitrate: 1_500_000, lower: ScreenSharePresets.h360fps3 },
  balanced: { label: "Equilibrado", width: 1920, height: 1080, fps: 30, bitrate: 5_000_000, lower: ScreenSharePresets.h720fps5 },
  sharp: { label: "Alta nitidez", width: 2560, height: 1440, fps: 15, bitrate: 6_000_000, lower: ScreenSharePresets.h720fps15 },
  ultra: { label: "Ultra HD", width: 3840, height: 2160, fps: 15, bitrate: 8_000_000, lower: ScreenSharePresets.h1080fps15 },
} as const;

export type ScreenProfile = keyof typeof screenProfiles;
export const defaultScreenProfile: ScreenProfile = "balanced";

export type Presentation = { identity: string; name: string; local: boolean; track?: Track };
export type ScreenState = {
  profile: ScreenProfile;
  available: boolean;
  sharing: boolean;
  pending: boolean;
  message: string;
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
    sharing: false, pending: false, message: "",
  };
  private capture?: LocalTrack;
  private subscribed?: RemoteTrackPublication;
  private disposed = false;
  private starting = false;
  private generation = 0;

  constructor(private room: Room, private onChange: (state: ScreenState) => void) {
    for (const event of screenEvents) room.on(event, this.sync);
    room.on(RoomEvent.Reconnecting, this.interrupt);
  }

  private update(changes: Partial<ScreenState>) {
    if (this.disposed) return;
    this.state = { ...this.state, ...changes };
    this.onChange(this.state);
  }

  private sync = () => {
    if (this.disposed) return;
    const local = this.room.localParticipant;
    const candidates = [...this.room.remoteParticipants.values()].flatMap((participant) => {
      const publication = participant.getTrackPublication(Track.Source.ScreenShare);
      if (!publication || publication.kind !== Track.Kind.Video || publication.isMuted) return [];
      return [{ participant, publication }];
    }).sort((first, second) => first.participant.identity.localeCompare(second.participant.identity));
    const own = this.capture && local.getTrackPublication(Track.Source.ScreenShare)?.track === this.capture;
    const remote = candidates[0];
    const showLocal = own && (!remote || local.identity.localeCompare(remote.participant.identity) < 0);
    const selected = showLocal ? undefined : remote?.publication;
    if (this.subscribed !== selected) {
      const previous = this.subscribed;
      this.subscribed = selected;
      previous?.setSubscribed(false);
    }
    if (selected && !selected.isDesired) selected.setSubscribed(true);
    const presentation = showLocal
      ? { identity: local.identity, name: local.name ?? "Participante", local: true, track: this.capture }
      : remote && { identity: remote.participant.identity, name: remote.participant.name ?? "Participante", local: false, track: selected?.track };
    this.update({ sharing: !!own, presentation });
  };

  setProfile(profile: ScreenProfile) {
    if (!this.state.pending && !this.capture && Object.hasOwn(screenProfiles, profile)) this.update({ profile, message: "" });
  }

  async toggle() {
    if (this.disposed || this.state.pending || this.starting) return;
    if (this.capture) {
      await this.stop("Compartilhamento encerrado.");
      return;
    }
    if (this.room.state !== ConnectionState.Connected || !this.state.available) return;
    const attempt = ++this.generation;
    const profile = screenProfiles[this.state.profile];
    this.starting = true;
    this.update({ pending: true, message: "" });
    let video: LocalTrack | undefined;
    try {
      const tracks = await this.room.localParticipant.createScreenTracks({
        audio: false, systemAudio: "exclude", selfBrowserSurface: "exclude", contentHint: "detail",
        resolution: { width: profile.width, height: profile.height, frameRate: profile.fps },
      });
      video = tracks.find((track) => track.kind === Track.Kind.Video);
      for (const track of tracks) if (track !== video) track.stop();
      if (!video) throw new Error("Screen video missing");
      if (this.disposed || attempt !== this.generation || this.room.state !== ConnectionState.Connected) {
        video.stop();
        return;
      }
      this.capture = video;
      video.on(TrackEvent.Ended, this.ended);
      const options: TrackPublishOptions = {
        source: Track.Source.ScreenShare, videoCodec: "vp8", simulcast: true,
        screenShareEncoding: { maxBitrate: profile.bitrate, maxFramerate: profile.fps, priority: "medium" },
        screenShareSimulcastLayers: [profile.lower],
        degradationPreference: "maintain-resolution",
      };
      await this.room.localParticipant.publishTrack(video, options);
      if (this.capture !== video) await this.room.localParticipant.unpublishTrack(video).catch(() => {});
      this.sync();
    } catch (error) {
      if (video && this.capture === video) this.release();
      if (attempt === this.generation) this.update({ message: captureMessage(error) });
    } finally {
      this.starting = false;
      if (attempt === this.generation || !this.capture) this.update({ pending: false });
    }
  }

  private release() {
    const track = this.capture;
    this.capture = undefined;
    track?.off(TrackEvent.Ended, this.ended);
    track?.stop();
    return track;
  }

  private async stop(message: string) {
    const attempt = ++this.generation;
    const track = this.release();
    this.update({ pending: !!track || this.starting, message });
    this.sync();
    try {
      if (track) await this.room.localParticipant.unpublishTrack(track, false);
    } catch {
      if (attempt === this.generation) this.update({ message: "A captura foi interrompida. A remoção da publicação não foi confirmada." });
    } finally {
      if (attempt === this.generation && !this.starting) this.update({ pending: false });
    }
  }

  private ended = () => {
    // LiveKit handles unpublishing on the same native-ended event once publication is ready.
    ++this.generation;
    this.release();
    this.update({ pending: this.starting, message: "O compartilhamento foi encerrado pelo navegador." });
    this.sync();
  };
  private interrupt = () => {
    if (this.capture || this.state.pending) void this.stop("A conexão foi interrompida. Inicie um novo compartilhamento ao reconectar.");
  };

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    ++this.generation;
    for (const event of screenEvents) this.room.off(event, this.sync);
    this.room.off(RoomEvent.Reconnecting, this.interrupt);
    if (this.room.state === ConnectionState.Connected) this.subscribed?.setSubscribed(false);
    this.subscribed = undefined;
    this.release();
  }
}
