import { useId } from "react";

type Props = {
  label: string;
  detail: string;
  explainOnFocus?: () => void;
  checked: boolean;
  onChange: (checked: boolean) => void;
};

export function SettingSwitch({ label, detail, checked, onChange, explainOnFocus }: Props) {
  const hint = useId();
  return (
    <label className="setting" title={explainOnFocus ? detail : undefined}>
      <span>
        {label}
        <span className={explainOnFocus ? "sr-only" : "sub"} id={hint}>
          {detail}
        </span>
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        aria-describedby={hint}
        checked={checked}
        onFocus={explainOnFocus}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}
