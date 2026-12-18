import { ChevronRight, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type Props = {
  id?: string;
  icon?: LucideIcon;
  title: string;
  detail?: string;
  indicators?: ReactNode;
  onSelect: (button: HTMLButtonElement) => void;
};

export function ListRow({ id, icon: Icon, title, detail, indicators, onSelect }: Props) {
  return (
    <button
      id={id}
      type="button"
      className="list-row flex min-h-row w-full justify-start gap-3 rounded-panel px-3 text-start text-muted hover:bg-hover"
      onClick={(event) => onSelect(event.currentTarget)}
    >
      {Icon && (
        <span className="grid size-9 shrink-0 place-items-center rounded-control bg-hover text-accent">
          <Icon />
        </span>
      )}
      <span className="grid min-w-0 flex-1 gap-0.5">
        <strong className="text-body font-medium text-ink">
          <bdi>{title}</bdi>
        </strong>
        {detail && (
          <small className="text-caption">
            <bdi>{detail}</bdi>
          </small>
        )}
      </span>
      {indicators}
      <ChevronRight />
    </button>
  );
}
