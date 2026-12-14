import {
  AudioPresets, ConnectionState, createLocalAudioTrack, MediaDeviceFailure, RoomEvent, Track, TrackEvent,
  type LocalAudioTrack, type RemoteParticipant, type RemoteTrack, type RemoteTrackPublication, type Room,
} from "livekit-client";

const capture = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
export const voicePublishDefaults = { audioPreset: AudioPresets.speech, dtx: true, red: true };

type AudioDevices = MediaDevices & { selectAudioOutput?: () => Promise<MediaDeviceInfo> };
type Device = { id: string; label: string };

export type AudioState = {
  active: boolean;
  pending: "enable" | "disable" | "device" | null;
  inputs: Device[];
  outputs: Device[];
  input: string;
  output: string;
  supportsOutput: boolean;
  canPickOutput: boolean;
  playbackBlocked: boolean;
  message: string;
};

function microphoneError(error: unknown) {
  if (error instanceof DOMException && error.name === "NotSupportedError") {
    return "A captura de microfone está indisponível neste navegador.";
  }
  switch (MediaDeviceFailure.getFailure(error)) {
    case MediaDeviceFailure.PermissionDenied:
      return "Permissão de microfone negada. Permita o acesso nas configurações do navegador e tente novamente.";
    case MediaDeviceFailure.NotFound:
      return "Nenhum microfone encontrado. Conecte um dispositivo ou selecione outra entrada.";
    case MediaDeviceFailure.DeviceInUse:
      return "O microfone está ocupado ou indisponível. Selecione outro dispositivo.";
    default:
      return "Não foi possível acessar o microfone. Verifique o dispositivo e tente novamente.";
  }
}

export class MeetingAudio {
  private readonly devices = navigator.mediaDevices as AudioDevices | undefined;
  private state: AudioState = {
    active: false, pending: null, inputs: [], outputs: [], input: "", output: "",
    supportsOutput: typeof HTMLMediaElement.prototype.setSinkId === "function",
    canPickOutput: typeof this.devices?.selectAudioOutput === "function",
    playbackBlocked: false, message: "",
  };
  private microphone?: LocalAudioTrack;
  private playback = new Map<string, { track: RemoteTrack; element: HTMLMediaElement; participant: string }>();
  private disposed = false;
  private enumeration = 0;

  constructor(private room: Room, private onChange: (state: AudioState) => void) {
    room.on(RoomEvent.TrackPublished, this.subscribe)
      .on(RoomEvent.TrackSubscribed, this.attach)
      .on(RoomEvent.TrackUnsubscribed, this.detach)
      .on(RoomEvent.ParticipantDisconnected, this.removeParticipant)
      .on(RoomEvent.AudioPlaybackStatusChanged, this.syncPlayback)
      .on(RoomEvent.MediaDevicesChanged, this.refresh);
  }

  connect() {
    for (const participant of this.room.remoteParticipants.values()) {
      for (const publication of participant.audioTrackPublications.values()) {
        this.subscribe(publication);
        if (publication.track) this.attach(publication.track, publication, participant);
      }
    }
    this.refresh();
    this.syncPlayback();
  }

  private update(change: Partial<AudioState>) {
    if (this.disposed) return;
    this.state = { ...this.state, ...change };
    this.onChange(this.state);
  }

  private subscribe = (publication: RemoteTrackPublication) => {
    if (!this.disposed && publication.source === Track.Source.Microphone && !publication.isDesired) {
      publication.setSubscribed(true);
    }
  };

  private attach = (track: RemoteTrack, publication: RemoteTrackPublication, participant: RemoteParticipant) => {
    if (this.disposed || track.kind !== Track.Kind.Audio || publication.source !== Track.Source.Microphone ||
      participant.identity === this.room.localParticipant.identity) return;
    if (this.playback.get(publication.trackSid)?.track === track) return;
    this.removeTrack(publication.trackSid);
    const element = track.attach();
    element.dataset.remoteAudio = participant.identity;
    element.hidden = true;
    document.body.append(element);
    this.playback.set(publication.trackSid, { track, element, participant: participant.identity });
    this.syncPlayback();
  };

  private detach = (track: RemoteTrack, publication: RemoteTrackPublication) => {
    if (this.playback.get(publication.trackSid)?.track === track) this.removeTrack(publication.trackSid);
  };

  private removeParticipant = (participant: RemoteParticipant) => {
    for (const [sid, entry] of this.playback) {
      if (entry.participant === participant.identity) this.removeTrack(sid);
    }
  };

  private removeTrack(sid: string) {
    const entry = this.playback.get(sid);
    if (!entry) return;
    entry.track.detach(entry.element);
    entry.element.srcObject = null;
    entry.element.remove();
    this.playback.delete(sid);
    this.syncPlayback();
  }

  private syncPlayback = () => {
    this.update({ playbackBlocked: this.playback.size > 0 && !this.room.canPlaybackAudio });
  };

  async startPlayback() {
    try {
      await this.room.startAudio();
      this.syncPlayback();
    } catch {
      this.update({ playbackBlocked: true });
    }
  }

  private stopMicrophone(track = this.microphone) {
    if (!track) return;
    if (this.microphone === track) this.microphone = undefined;
    track.off(TrackEvent.Ended, this.captureEnded);
    track.stop();
    this.update({ active: false });
  }

  private captureEnded = () => {
    const track = this.microphone;
    this.stopMicrophone();
    if (track) void this.room.localParticipant.unpublishTrack(track).catch(() => {});
    this.update({ message: "O microfone foi desconectado ou perdeu acesso. Selecione um dispositivo e ative o microfone novamente." });
    this.refresh();
  };

  async toggleMicrophone() {
    const current = this.microphone;
    if (this.disposed || this.state.pending || (!current && this.room.state !== ConnectionState.Connected)) return;
    this.update({ pending: current ? "disable" : "enable", message: "" });
    let captured: LocalAudioTrack | undefined;
    try {
      if (current) {
        this.stopMicrophone(current);
        await this.room.localParticipant.unpublishTrack(current);
      } else {
        if (!this.devices?.getUserMedia) {
          this.update({ message: "O microfone está indisponível neste navegador ou endereço." });
          return;
        }
        captured = await createLocalAudioTrack({ ...capture, deviceId: this.state.input ? { exact: this.state.input } : undefined });
        if (this.disposed || this.room.state !== ConnectionState.Connected) {
          captured.stop();
          return;
        }
        this.microphone = captured;
        captured.on(TrackEvent.Ended, this.captureEnded);
        await this.room.localParticipant.publishTrack(captured, { source: Track.Source.Microphone });
        if (this.microphone !== captured) {
          await this.room.localParticipant.unpublishTrack(captured).catch(() => {});
          return;
        }
        this.update({ active: this.microphone === captured });
      }
    } catch (error) {
      if (captured) this.stopMicrophone(captured);
      this.update({ message: current ? "A captura parou. Não foi possível atualizar o estado no servidor." : microphoneError(error) });
    } finally {
      this.update({ pending: null });
      this.refresh();
    }
  }

  async setInput(input: string) {
    if (this.disposed || this.state.pending || input === this.state.input) return;
    const track = this.microphone;
    if (!track) {
      this.update({ input, message: "" });
      return;
    }
    this.update({ pending: "device", message: "" });
    try {
      await track.restartTrack({ ...capture, deviceId: input ? { exact: input } : undefined });
      if (this.microphone === track) this.update({ input });
      else track.stop();
    } catch {
      if (this.microphone === track) {
        this.stopMicrophone(track);
        await this.room.localParticipant.unpublishTrack(track).catch(() => {});
        this.update({ message: "Não foi possível trocar o microfone. Selecione um dispositivo e ative o microfone novamente." });
      }
    } finally {
      this.update({ pending: null });
      this.refresh();
    }
  }

  async setOutput(output?: string) {
    if (this.disposed || this.state.pending || !this.state.supportsOutput) return;
    this.update({ pending: "device", message: "" });
    try {
      const selected = output ?? (await this.devices?.selectAudioOutput?.())?.deviceId;
      if (selected === undefined || this.disposed) return;
      // Check permission even when the room has no remote tracks to switch yet.
      if (selected) await document.createElement("audio").setSinkId(selected);
      if (this.disposed) return;
      await this.room.switchActiveDevice("audiooutput", selected);
      this.update({ output: selected === "default" ? "" : selected });
    } catch {
      this.update({ message: "Não foi possível trocar a saída de áudio. Verifique a permissão ou selecione outro dispositivo." });
    } finally {
      this.update({ pending: null });
    }
    if (output === undefined) this.refresh();
  }

  refresh = () => { void this.enumerateDevices(); };

  private async enumerateDevices() {
    if (this.disposed || !this.devices?.enumerateDevices) return;
    const attempt = ++this.enumeration;
    let devices: MediaDeviceInfo[];
    try {
      devices = await this.devices.enumerateDevices();
    } catch {
      return; // Keep using the system defaults if device enumeration is blocked.
    }
    if (this.disposed || attempt !== this.enumeration) return;
    const list = (kind: MediaDeviceKind, label: string) => devices
      .filter((device) => device.kind === kind && device.deviceId && device.deviceId !== "default")
      .map((device, index) => ({ id: device.deviceId, label: device.label || label + " " + (index + 1) }));
    const inputs = list("audioinput", "Microfone");
    const outputs = list("audiooutput", "Saída");
    const inputLost = this.state.input && !inputs.some(({ id }) => id === this.state.input);
    const outputLost = this.state.output && !outputs.some(({ id }) => id === this.state.output);
    this.update({ inputs, outputs });
    if (this.state.pending) return;
    if (inputLost) {
      this.update({ input: "" });
      this.captureEnded();
    }
    if (outputLost) {
      await this.setOutput("");
      this.update({ message: this.state.output ? this.state.message : "A saída selecionada foi desconectada. Usando a saída padrão." });
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.room.off(RoomEvent.TrackPublished, this.subscribe)
      .off(RoomEvent.TrackSubscribed, this.attach)
      .off(RoomEvent.TrackUnsubscribed, this.detach)
      .off(RoomEvent.ParticipantDisconnected, this.removeParticipant)
      .off(RoomEvent.AudioPlaybackStatusChanged, this.syncPlayback)
      .off(RoomEvent.MediaDevicesChanged, this.refresh);
    this.stopMicrophone();
    for (const sid of this.playback.keys()) this.removeTrack(sid);
  }
}
