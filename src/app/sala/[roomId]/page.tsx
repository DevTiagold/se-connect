import type { Metadata } from "next";
import { cookies } from "next/headers";
import { InvitePreview } from "@/components/meeting/invite-preview";
import { LiveMeeting } from "@/components/meeting/live-meeting";
import { RoomNotice } from "@/components/meeting/room-notice";
import { roomErrors, type RoomView } from "@/lib/room-contract";
import { roomService } from "@/server/rooms/backend";
import { cookieName, roomIdOrThrow } from "@/server/rooms/http";
import { RoomError } from "@/server/rooms/service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Reunião | Se Connect",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function RoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  let id: string;
  let room: RoomView | null;
  try {
    id = roomIdOrThrow((await params).roomId);
    const token = (await cookies()).get(cookieName(id))?.value;
    room = await roomService().access(id, token);
  } catch (error) {
    return <RoomNotice message={error instanceof RoomError ? error.message : roomErrors.storage_unavailable[1]} />;
  }
  return room ? <LiveMeeting initialRoom={room} /> : <InvitePreview roomId={id} />;
}
