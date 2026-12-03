import type { Metadata } from "next";
import { RoomNotice } from "@/components/meeting/room-notice";
import { RoomAccess } from "@/components/meeting/room-access";
import { isRoomId } from "@/lib/meeting-entry";
import { roomErrors } from "@/lib/room-contract";

export const metadata: Metadata = {
  title: "Reunião | Se Connect",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function RoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  return isRoomId(roomId)
    ? <RoomAccess key={roomId} roomId={roomId} />
    : <RoomNotice message={roomErrors.invalid_invite[1]} />;
}
