export function Avatar({ name }: { name: string }) {
  const parts = name.trim().split(/\s+/);
  const first = Array.from(parts[0])[0] ?? "";
  const last = parts.length > 1 ? Array.from(parts[parts.length - 1])[0] : "";
  const initials = (first + last).toLocaleUpperCase("pt-BR");

  return (
    <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full border border-brand/50 bg-brand/20 text-sm font-semibold text-room-muted">
      {initials}
    </span>
  );
}
