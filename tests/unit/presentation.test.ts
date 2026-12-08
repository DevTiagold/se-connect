// @vitest-environment node
import { ParticipantInfo, ParticipantInfo_State, ParticipantPermission, TrackInfo, TrackSource } from "livekit-server-sdk";
import { afterEach, expect, it, vi } from "vitest";
import { MeetingPresentation } from "@/server/rooms/presentation";
import type { liveKitRooms } from "@/server/livekit/rooms";

vi.mock("server-only", () => ({}));

const first = { identity: "a", name: "Pessoa de teste A" };
const second = { identity: "b", name: "Pessoa de teste B" };

function setup() {
  const participants = [first, second].map(({ identity }) => new ParticipantInfo({
    identity, sid: "PA_" + identity, state: ParticipantInfo_State.ACTIVE,
    permission: new ParticipantPermission({ canPublish: true, canPublishSources: [TrackSource.MICROPHONE] }),
  }));
  const screenPermission = vi.fn(async (_id: string, participant: ParticipantInfo, enabled: boolean) => {
    participant.permission!.canPublishSources = enabled ? [TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE] : [TrackSource.MICROPHONE];
    if (!enabled) participant.tracks = [];
    return participant;
  });
  const rooms = { participants: vi.fn(async () => participants), screenPermission } as unknown as ReturnType<typeof liveKitRooms>;
  const presentation = new MeetingPresentation("test-room");
  return { presentation, rooms, participants, screenPermission };
}

afterEach(() => { vi.useRealTimers(); });

it("mantém a reserva ocupada até verificar a revogação e rejeita uma liberação antiga", async () => {
  const { presentation, rooms, participants, screenPermission } = setup();
  expect(await presentation.request(rooms, first, { action: "screen-status" })).toEqual({ phase: "available" });
  await presentation.request(rooms, first, { action: "screen-reserve", attempt: "first" });
  await presentation.request(rooms, first, { action: "screen-publish", attempt: "first" });
  participants[0].tracks = [new TrackInfo({ source: TrackSource.SCREEN_SHARE })];
  expect(await presentation.request(rooms, first, { action: "screen-release", attempt: "old" })).toEqual({
    phase: "active", presenter: first,
  });
  screenPermission.mockRejectedValueOnce(new Error("Falha simulada na revogação"));
  await expect(presentation.request(rooms, first, { action: "screen-release", attempt: "first" })).rejects.toThrow();
  await expect(presentation.request(rooms, second, { action: "screen-reserve", attempt: "next" }))
    .rejects.toMatchObject({ code: "screen_busy" });
  expect(await presentation.request(rooms, second, { action: "screen-reserve", attempt: "next" })).toEqual({
    phase: "reserved", presenter: second,
  });
  expect(participants[0].permission?.canPublishSources).toEqual([TrackSource.MICROPHONE]);
  expect(participants[0].tracks).toHaveLength(0);
});

it("libera uma reserva vencida e exige a mesma conexão da reserva para publicar", async () => {
  const { presentation, rooms, participants, screenPermission } = setup();
  vi.useFakeTimers();
  await presentation.request(rooms, first, { action: "screen-reserve", attempt: "first" });
  vi.setSystemTime(Date.now() + 91_000);
  await presentation.request(rooms, second, { action: "screen-reserve", attempt: "next" });
  participants[1].sid = "PA_reconnect";
  await expect(presentation.request(rooms, second, { action: "screen-publish", attempt: "next" }))
    .rejects.toMatchObject({ code: "screen_unavailable" });
  expect(await presentation.request(rooms, first, { action: "screen-status" })).toEqual({ phase: "available" });
  expect(screenPermission).not.toHaveBeenCalled();
});

it("tenta revogar explicitamente uma concessão administrativa sem confirmação", async () => {
  const { presentation, rooms, participants, screenPermission } = setup();
  await presentation.request(rooms, first, { action: "screen-reserve", attempt: "first" });
  screenPermission.mockRejectedValueOnce(new Error("Timeout administrativo simulado"));
  await expect(presentation.request(rooms, first, { action: "screen-publish", attempt: "first" })).rejects.toThrow();
  expect(await presentation.request(rooms, second, { action: "screen-status" })).toEqual({ phase: "ending" });
  expect(screenPermission).toHaveBeenLastCalledWith("test-room", participants[0], false);
  expect(await presentation.request(rooms, second, { action: "screen-status" })).toEqual({ phase: "available" });
});
