const maxNameLength = 60;
const meetingCodePattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i;
const invalidInvite = "Use um link de convite válido ou um código de 6 a 64 caracteres com letras, números ou hífens.";

export function normalizeName(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

export function validateName(name: string) {
  if (!name) return "Informe seu nome para continuar.";
  if (Array.from(name).length > maxNameLength) return "Use até 60 caracteres no nome.";
}

export function validateInvite(invite: string) {
  if (!invite) return "Informe o link ou código da reunião.";
  if (invite.length >= 6 && invite.length <= 64 && meetingCodePattern.test(invite)) return;

  if (invite.length > 2048 || /\s/.test(invite) || !/^https?:\/\//i.test(invite)) return invalidInvite;

  try {
    const { pathname, search, username, password } = new URL(invite);
    if ((pathname !== "/" || search) && !username && !password) return;
  } catch {
    return invalidInvite;
  }

  return invalidInvite;
}
