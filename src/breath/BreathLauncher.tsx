import { Wind } from "lucide-react";
import { breath } from "../i18n/breath";
import { useI18n } from "../i18n/useI18n";
import { changeView } from "../ui/changeView";

// Capture the shell as one layer on entry. On exit the wave contracts with the guide.
export function changeBreathPage(update: () => void) {
  const current = document.querySelector(".shell, .breath");
  current?.setAttribute("data-breath-transition", "");
  changeView(update, () => {
    if (!current?.matches(".breath")) return;
    const launcher = document.querySelector<HTMLButtonElement>(".breath-launcher");
    const target = launcher ?? document.querySelector<HTMLElement>(".content");
    target?.focus({ preventScroll: true });
  });
}

export function BreathLauncher({ open, disabled }: { open: () => void; disabled: boolean }) {
  const copy = breath[useI18n().language];
  return (
    <button type="button" className="breath-launcher" disabled={disabled} onClick={open}>
      <span className="breath-label">{copy.title}</span>
      <Wind aria-hidden="true" />
    </button>
  );
}
