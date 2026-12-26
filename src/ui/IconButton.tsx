import type { ComponentProps } from "react";
import { Button } from "./Button";

type Props = Omit<ComponentProps<"button">, "type" | "aria-label"> & { label: string };

export function IconButton({ label, title = label, ...props }: Props) {
  return <Button variant="icon" aria-label={label} title={title} {...props} />;
}
