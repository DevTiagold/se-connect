import type { Metadata } from "next";
import { RoomNotice } from "@/components/meeting/room-notice";
import { isRoomId } from "@/lib/meeting-entry";
import { roomErrors } from "@/lib/room-contract";

export const metadata: Metadata = {
  title: "Reunião | Se Connect",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function RoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  const valid = isRoomId((await params).roomId);
  return <RoomNotice message={roomErrors[valid ? "meeting_unavailable" : "invalid_invite"][1]} />;
}
