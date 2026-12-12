import { Monitor, Moon, Sun } from "lucide-react";
import type { Preferences } from "../preferences";

const choices = [
  ["system", "System", Monitor],
  ["light", "Light", Sun],
  ["dark", "Dark", Moon],
] as const;

export function Appearance({
  theme,
  change,
}: {
  theme: Preferences["theme"];
  change: (theme: Preferences["theme"]) => void;
}) {
  return (
    <div className="setting">
      <span>Theme</span>
      <fieldset aria-label="Theme" className="tabs">
        {choices.map(([id, label, Icon]) => (
          <button type="button" key={id} aria-pressed={theme === id} onClick={() => change(id)}>
            <Icon />
            {label}
          </button>
        ))}
      </fieldset>
    </div>
  );
}
