import { Wind } from "lucide-react";
import { changeView } from "../ui/changeView";

// Capture the shell as one layer on entry. On exit the wave contracts with the guide.
export function changeBreathPage(update: () => void) {
  const current = document.querySelector(".shell, .breath-page");
  current?.setAttribute("data-breath-transition", "");
  changeView(update, () => {
    if (!current?.matches(".breath-page")) return;
    const launcher = document.querySelector<HTMLButtonElement>(".breath-launcher");
    const target = launcher ?? document.querySelector<HTMLElement>(".content");
    target?.focus({ preventScroll: true });
  });
}

export function BreathLauncher({ open, disabled }: { open: () => void; disabled: boolean }) {
  return (
    <button type="button" className="breath-launcher" disabled={disabled} onClick={open}>
      <span className="breath-label">Quick breath</span>
      <Wind aria-hidden="true" />
    </button>
  );
}
