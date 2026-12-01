import type { ReactNode } from "react";
import { Button, type ButtonProps } from "./button";

type IconButtonProps = Omit<ButtonProps, "children" | "aria-label"> & {
  icon: ReactNode;
  label: string;
};

export function IconButton({ icon, label, className = "", ...props }: IconButtonProps) {
  return (
    <Button {...props} aria-label={label} title={label} className={`min-w-11 ${className}`}>
      {icon}
    </Button>
  );
}
