import type { LucideIcon } from "lucide-react";

type Props<T extends string> = {
  label: string;
  options: readonly { id: T; label: string; icon?: LucideIcon }[];
  value: T;
  onSelect: (id: T) => void;
};

export function SegmentedControl<T extends string>({ label, options, value, onSelect }: Props<T>) {
  return (
    <fieldset className="segments" aria-label={label}>
      {options.map(({ id, label, icon: Icon }) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => onSelect(id)}>
          {Icon && <Icon />}
          {label}
        </button>
      ))}
    </fieldset>
  );
}
