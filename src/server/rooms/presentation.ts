import "server-only";
import { ParticipantInfo_State, TrackSource, type ParticipantInfo } from "livekit-server-sdk";
import type { PresentationAction, PresentationStatus } from "../../lib/room-contract";
import type { liveKitRooms } from "../livekit/rooms";
import { RoomError } from "./errors";

type Rooms = ReturnType<typeof liveKitRooms>;
type Presenter = { identity: string; name: string };
type Reservation = {
  attempt: string;
  presenter: Presenter;
  sid: string;
  phase: "reserved" | "starting" | "active" | "ending";
  deadline: number;
  revokeUnconfirmed?: boolean;
};

function screenTracks(participant: ParticipantInfo) {
  return participant.tracks.filter(({ source }) => source === TrackSource.SCREEN_SHARE || source === TrackSource.SCREEN_SHARE_AUDIO);
}

function mayPublishScreen({ permission }: ParticipantInfo) {
  return permission?.canPublish === true && (!permission.canPublishSources.length ||
    permission.canPublishSources.some((source) => source === TrackSource.SCREEN_SHARE || source === TrackSource.SCREEN_SHARE_AUDIO));
}

// All calls run inside the existing per-room serialization boundary.
export class MeetingPresentation {
  private reservation?: Reservation;

  constructor(private id: string) {}

  get pending() {
    return !!this.reservation;
  }

  endFor(identity: string, attempt?: string) {
    if (this.reservation?.presenter.identity === identity &&
      (attempt === undefined || this.reservation.attempt === attempt)) this.reservation.phase = "ending";
  }

  async reconcile(rooms: Rooms, participants: ParticipantInfo[]): Promise<PresentationStatus> {
    const reservation = this.reservation;
    const holder = reservation && participants.find((participant) => participant.sid === reservation.sid &&
      participant.identity === reservation.presenter.identity);
    if (reservation && reservation.phase !== "ending") {
      const tracks = holder ? screenTracks(holder) : [];
      if (!holder) reservation.phase = "ending";
      else if (tracks.length > 1 || tracks.some(({ source }) => source === TrackSource.SCREEN_SHARE_AUDIO)) reservation.phase = "ending";
      else if (reservation.phase !== "reserved" && tracks.length === 1 && mayPublishScreen(holder)) reservation.phase = "active";
      else if (reservation.phase === "active" || Date.now() >= reservation.deadline) reservation.phase = "ending";
    }

    const authorized = reservation?.phase === "active" || reservation?.phase === "starting" ? holder : undefined;
    const unexpected = participants.filter((participant) => participant !== authorized &&
      (screenTracks(participant).length > 0 || mayPublishScreen(participant) ||
        (reservation?.revokeUnconfirmed && participant.identity === reservation.presenter.identity)));
    if (unexpected.length) {
      // Leave the room unavailable until a fresh ListParticipants confirms both revocation and track removal.
      for (const participant of unexpected) await rooms.screenPermission(this.id, participant, false);
      if (reservation) reservation.revokeUnconfirmed = false;
      return { phase: "ending" };
    }
    if (!reservation || reservation.phase === "ending") {
      this.reservation = undefined;
      return { phase: "available" };
    }
    return { phase: reservation.phase, presenter: reservation.presenter };
  }

  async request(rooms: Rooms, member: Presenter, action: PresentationAction): Promise<PresentationStatus> {
    if (action.action === "screen-release") this.endFor(member.identity, action.attempt);
    const participants = await rooms.participants(this.id);
    const status = await this.reconcile(rooms, participants);
    if (action.action === "screen-status" || action.action === "screen-release") return status;
    const participant = participants.find(({ identity, state }) => identity === member.identity && state === ParticipantInfo_State.ACTIVE);
    if (!participant) throw new RoomError("screen_unavailable");
    const reservation = this.reservation;
    const own = reservation?.presenter.identity === member.identity && reservation.attempt === action.attempt &&
      reservation.sid === participant.sid;
    if (action.action === "screen-reserve") {
      if (own && status.phase === "reserved") return status;
      if (status.phase !== "available") throw new RoomError("screen_busy");
      const presenter = { identity: member.identity, name: member.name };
      this.reservation = { phase: "reserved", presenter, attempt: action.attempt, sid: participant.sid,
        deadline: Date.now() + 90_000 };
      return { phase: "reserved", presenter };
    }
    if (!own || (status.phase !== "reserved" && status.phase !== "starting" && status.phase !== "active")) {
      throw new RoomError("screen_unavailable");
    }
    if (status.phase !== "reserved") return status;
    reservation.phase = "starting";
    reservation.deadline = Date.now() + 20_000;
    try {
      const updated = await rooms.screenPermission(this.id, participant, true);
      if (updated.sid !== reservation.sid) throw new RoomError("screen_unavailable");
    } catch (error) {
      reservation.phase = "ending";
      reservation.revokeUnconfirmed = true;
      throw error;
    }
    return { phase: "starting", presenter: reservation.presenter };
  }
}
