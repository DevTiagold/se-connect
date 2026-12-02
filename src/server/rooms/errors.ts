import { roomErrors, type RoomErrorCode } from "../../lib/room-contract";

export class RoomError extends Error {
  constructor(readonly code: RoomErrorCode) {
    super(roomErrors[code][1]);
  }
}
