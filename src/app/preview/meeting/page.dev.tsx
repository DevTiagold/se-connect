import { MeetingRoom } from "@/components/meeting/meeting-room";

const demoParticipants = [
  { id: "demo-marina", name: "Marina Costa" },
  { id: "demo-rafael", name: "Rafael Lima" },
  { id: "demo-joana", name: "Joana Alves" },
];

export default function MeetingRoomPreviewPage() {
  return <MeetingRoom demoParticipants={demoParticipants} />;
}
