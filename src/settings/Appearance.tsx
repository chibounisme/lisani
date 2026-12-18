import { Monitor, Moon, Sun } from "lucide-react";
import type { Preferences } from "../preferences";
import { SegmentedControl } from "../ui/SegmentedControl";

const choices = [
  { id: "system", label: "System", icon: Monitor },
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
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
      <SegmentedControl label="Theme" options={choices} value={theme} onSelect={change} />
    </div>
  );
}
