import type { ReactNode } from "react";

export function Badge({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return (
    <span className={`inline-flex w-fit items-center rounded-full border px-3 py-1 text-sm font-medium ${
      dark ? "border-room-line bg-room-panel text-room-muted" : "border-line bg-canvas text-muted"
    }`}>
      {children}
    </span>
  );
}
