import "server-only";
import { randomBytes } from "node:crypto";

export function createRoomId() {
  return randomBytes(16).toString("hex");
}
