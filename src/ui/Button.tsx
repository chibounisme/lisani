import type { ComponentProps } from "react";

type Props = ComponentProps<"button"> & {
  variant?: "primary" | "secondary" | "quiet" | "danger" | "link" | "plain" | "icon";
};

export function Button({ variant = "secondary", className, type = "button", ...props }: Props) {
  const style = variant === "danger" ? "primary danger" : variant;
  const classes = variant === "plain" ? className : className ? `${style} ${className}` : style;
  return (
    <button
      type={type}
      className={classes}
      {...props}
      onClick={(event) => {
        // WebKit leaves pointer clicks unfocused, so dialogs lose their opener.
        if (event.detail > 0) event.currentTarget.focus({ preventScroll: true });
        props.onClick?.(event);
      }}
    />
  );
}
