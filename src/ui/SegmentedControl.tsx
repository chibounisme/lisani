import type { LucideIcon } from "lucide-react";
import { Button } from "./Button";

type Props<T extends string> = {
  label: string;
  disabled?: boolean;
  options: readonly {
    id: T;
    label: string;
    dir?: "ltr" | "rtl" | "auto";
    lang?: string;
    icon?: LucideIcon;
  }[];
  value: T;
  onSelect: (id: T) => void;
};

export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onSelect,
  disabled,
}: Props<T>) {
  return (
    <fieldset disabled={disabled} className="segments" aria-label={label}>
      {options.map(({ id, label, dir, lang, icon: Icon }) => (
        <Button
          key={id}
          dir={dir}
          lang={lang}
          variant="plain"
          aria-pressed={id === value}
          onClick={() => onSelect(id)}
          onKeyDown={(event) => {
            if (!["ArrowRight", "ArrowLeft"].includes(event.key)) return;
            event.preventDefault();
            const current = event.currentTarget;
            const buttons = Array.from(
              current.closest("fieldset")?.querySelectorAll("button") ?? [],
            );
            const rtl = getComputedStyle(current.parentElement ?? current).direction === "rtl";
            const next =
              buttons[
                (buttons.indexOf(current) +
                  (rtl === (event.key === "ArrowLeft") ? 1 : -1) +
                  buttons.length) %
                  buttons.length
              ];
            next?.focus();
            next?.click();
          }}
        >
          {Icon && <Icon />}
          {label}
        </Button>
      ))}
    </fieldset>
  );
}
