export const roomLimits = {
  participants: 10,
  idleMs: 30 * 60_000,
  maxAgeMs: 24 * 60 * 60_000,
  tombstoneMs: 60 * 60_000,
  presenceMs: 60_000,
  pollMs: 5_000,
  heartbeatMs: 15_000,
} as const;

export type RoomView = {
  roomId: string;
  selfId: string;
  isCreator: boolean;
  participants: { id: string; name: string; isCreator: boolean }[];
};

export const roomErrors = {
  invalid_invite: [400, "O convite da reunião é inválido."],
  invalid_name: [400, "Informe um nome válido de até 60 caracteres."],
  invalid_request: [400, "Não foi possível entender a solicitação."],
  unauthorized: [401, "A sessão desta sala não é válida. Entre novamente pelo convite."],
  forbidden: [403, "Você não tem permissão para realizar esta ação."],
  room_not_found: [404, "Esta sala não existe."],
  room_full: [409, "A sala está lotada. Tente novamente quando houver uma vaga."],
  request_conflict: [409, "A solicitação já foi usada. Atualize a página e tente novamente."],
  room_expired: [410, "Esta sala expirou."],
  room_closed: [410, "Esta reunião foi encerrada."],
  rate_limited: [429, "Muitas solicitações. Aguarde um pouco e tente novamente."],
  not_configured: [503, "Serviço de salas indisponível. Configure o Redis no servidor."],
  storage_unavailable: [503, "O serviço de salas está temporariamente indisponível. Tente novamente."],
} as const;

export type RoomErrorCode = keyof typeof roomErrors;
