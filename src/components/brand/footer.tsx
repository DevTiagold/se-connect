import { Badge } from "@/components/ui/badge";
import { BrandLogo, brandSlogan } from "./brand-logo";

export function Footer() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-5 px-5 py-6 sm:px-8">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <BrandLogo compact />
          <p className="text-sm text-muted">{brandSlogan}</p>
        </div>
        <Badge>Em desenvolvimento</Badge>
      </div>
    </footer>
  );
}
