import "server-only";
import { RoomServiceClient } from "livekit-server-sdk";
import type { LiveKitConfig } from "./config";

export function liveKitAdmin(config: LiveKitConfig) {
  return new RoomServiceClient(config.backendUrl, config.key, config.secret, { requestTimeout: 5 });
}
