import Image from "next/image";

export const brandName = "Se Connect";
export const brandSlogan = "Conecte-se. Compartilhe. Colabore.";

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  const size = compact ? 32 : 40;

  return (
    <span className="inline-flex items-center gap-2.5 font-semibold tracking-tight">
      <Image src="/icon.svg" alt="" width={size} height={size} unoptimized />
      <span className={compact ? "text-base" : "text-xl"}>{brandName}</span>
    </span>
  );
}
