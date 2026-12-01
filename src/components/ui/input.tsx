import { useId, type ComponentPropsWithRef, type ReactNode } from "react";

type InputProps = ComponentPropsWithRef<"input"> & {
  label: string;
  icon?: ReactNode;
  error?: string;
};

export function Input({
  label, icon, error, id, className = "", "aria-describedby": description, ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const describedBy = [description, error && errorId].filter(Boolean).join(" ");

  return (
    <div className="min-w-0">
      <label htmlFor={inputId} className="mb-2 block text-sm font-semibold">{label}</label>
      <div className="relative">
        {icon && (
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-muted">
            {icon}
          </span>
        )}
        <input
          {...props}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={`focus-ring min-h-12 w-full min-w-0 rounded-xl border bg-surface py-2 pr-3.5 text-base text-ink placeholder:text-muted disabled:bg-canvas ${icon ? "pl-11" : "pl-3.5"} ${error ? "border-danger" : "border-control-line"} ${className}`}
        />
      </div>
      {error && <p id={errorId} role="alert" className="mt-1.5 text-sm font-medium text-danger">{error}</p>}
    </div>
  );
}
