import { LoaderCircle } from "lucide-react";
import type { ComponentPropsWithRef } from "react";

const disabledNeutral = "disabled:border-[var(--se-disabled-line)] disabled:bg-[var(--se-disabled-fill)] disabled:text-[var(--se-disabled-text)]";

const variants = {
  primary: `border-brand bg-brand text-surface enabled:hover:border-brand-hover enabled:hover:bg-brand-hover ${disabledNeutral}`,
  secondary: `border-[var(--se-control-line)] bg-[var(--se-control-fill)] text-[var(--se-control-text)] enabled:hover:bg-[var(--se-control-hover)] ${disabledNeutral}`,
  danger: "border-danger bg-danger text-surface enabled:hover:bg-danger/90 disabled:border-danger/60 disabled:bg-danger/20 disabled:text-[var(--se-disabled-text)]",
};

export type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: keyof typeof variants;
  loading?: boolean;
};

export function Button({
  children, variant = "primary", loading = false, disabled, className = "", type = "button", ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-center text-sm font-semibold leading-5 motion-safe:transition-colors enabled:cursor-pointer disabled:cursor-not-allowed ${variants[variant]} ${className}`}
    >
      {loading && <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" />}
      {children}
    </button>
  );
}
