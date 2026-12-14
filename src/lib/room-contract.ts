export type RoomConnection = {
  roomId: string;
  creatorId: string;
  token: string;
  url: string;
  screenSharing?: boolean;
};

export type RoomView = {
  roomId: string;
  selfId: string;
  isCreator: boolean;
  participants: { id: string; name: string; isCreator: boolean; microphone: boolean; speaking: boolean }[];
};

export type PresentationStatus =
  | { phase: "available" | "unavailable" | "ending" }
  | { phase: "reserved" | "starting" | "active"; presenter: { identity: string; name: string } };

export type PresentationAction =
  | { action: "screen-status" }
  | { action: "screen-reserve" | "screen-publish" | "screen-release"; attempt: string };

export const roomErrors = {
  invalid_invite: [400, "O convite da reunião é inválido."],
  invalid_name: [400, "Informe um nome válido de até 60 caracteres."],
  invalid_request: [400, "Não foi possível entender a solicitação."],
  unauthorized: [401, "A sessão desta sala não é válida. Entre novamente pelo convite."],
  session_expired: [401, "Sua sessão expirou ou não está mais disponível. Entre novamente pelo convite."],
  forbidden: [403, "Você não tem permissão para realizar esta ação."],
  room_not_found: [404, "Esta sala não existe."],
  room_full: [409, "A sala está lotada. Tente novamente quando houver uma vaga."],
  request_conflict: [409, "A solicitação já foi usada. Atualize a página e tente novamente."],
  screen_busy: [409, "Aguarde o encerramento da apresentação atual."],
  screen_unavailable: [409, "Não foi possível iniciar a apresentação. Aguarde e tente novamente."],
  room_expired: [410, "Esta sala expirou."],
  room_closed: [410, "Esta reunião foi encerrada."],
  rate_limited: [429, "Muitas solicitações. Aguarde um pouco e tente novamente."],
  not_configured: [503, "O serviço de comunicação está temporariamente indisponível. Tente novamente."],
  meeting_unavailable: [503, "O serviço de comunicação está temporariamente indisponível. Tente novamente."],
  storage_unavailable: [503, "O serviço de salas está temporariamente indisponível. Tente novamente."],
} as const;

export type RoomErrorCode = keyof typeof roomErrors;

export function isRoomEnded(code: string): code is "room_closed" | "room_expired" | "room_not_found" {
  return code === "room_closed" || code === "room_expired" || code === "room_not_found";
}
