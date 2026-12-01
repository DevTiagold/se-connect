import type { ReactNode } from "react";
import { BrandLogo } from "./brand-logo";

export function Header({ dark = false, children }: { dark?: boolean; children?: ReactNode }) {
  return (
    <header className={dark ? "border-b border-room-line bg-ink" : "border-b border-line bg-surface"}>
      <div className={`mx-auto flex min-h-[4.5rem] flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-8 ${dark ? "max-w-[100rem]" : "max-w-6xl"}`}>
        <BrandLogo compact={dark} />
        {children}
      </div>
    </header>
  );
}
