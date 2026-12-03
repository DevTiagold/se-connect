const maxNameLength = 60;
const roomIdPattern = /^[a-f0-9]{32}$/;
const roomPathPattern = /^\/sala\/([a-f0-9]{32})\/?$/;

export const invalidInviteMessage = "Use um link do Se Connect ou um identificador válido da sala.";

export function normalizeName(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

export function validateName(name: string) {
  if (!name) return "Informe seu nome para continuar.";
  if (Array.from(name).length > maxNameLength) return "Use até 60 caracteres no nome.";
  if (/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name)) return "Remova caracteres de controle do nome.";
}

export function isRoomId(value: string) {
  return roomIdPattern.test(value);
}

export function roomPath(id: string) {
  return "/sala/" + encodeURIComponent(id);
}

export function parseInvite(value: string, origin: string): string | undefined {
  const invite = value.trim();
  if (isRoomId(invite)) return invite;
  if (invite.length > 2048 || /\s/.test(invite) || !/^https?:\/\//i.test(invite)) return;
  try {
    const url = new URL(invite);
    if (url.origin === origin && !url.username && !url.password && !url.search && !url.hash) {
      return roomPathPattern.exec(url.pathname)?.[1];
    }
  } catch {
    return;
  }
}
