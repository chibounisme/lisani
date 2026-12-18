import { useId } from "react";

type Props = {
  label: string;
  detail?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
};

export function SettingSwitch({ label, detail, checked, onChange }: Props) {
  const hint = useId();
  return (
    <label className="setting">
      <span>
        {label}
        {detail && (
          <span className="sub" id={hint}>
            {detail}
          </span>
        )}
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        aria-describedby={detail ? hint : undefined}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}
