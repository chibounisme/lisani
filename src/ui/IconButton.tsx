import type { ComponentProps } from "react";

type Props = Omit<ComponentProps<"button">, "type" | "aria-label"> & { label: string };

export function IconButton({ label, title = label, className, ...props }: Props) {
  return (
    <button
      type="button"
      className={className ? `icon ${className}` : "icon"}
      aria-label={label}
      title={title}
      {...props}
    />
  );
}
