import {
  BriefcaseBusiness,
  CalendarClock,
  Hand,
  type LucideIcon,
  MessagesSquare,
  Phone,
  Rocket,
  Wind,
} from "lucide-react";
import { useLayoutEffect } from "react";
import { call, type Scenario, scenarios } from "../conversation/scenes";
import { navigation, pages } from "../i18n/messages";
import { ListRow } from "../ui/ListRow";
import { NewRehearsal } from "../ui/NewRehearsal";
import { PageHeader } from "../ui/PageHeader";

type Actions = { start: (exercise: Scenario | "breath") => void; rehearse: () => void };

const icons: Record<string, LucideIcon> = {
  [call.id]: Phone,
  interview: BriefcaseBusiness,
  discussion: MessagesSquare,
  boundary: Hand,
  release: Rocket,
  plans: CalendarClock,
};

export type LibraryView = { id: string; scroll: number } | null;

export function Library({
  start,
  view,
  update,
  rehearse,
}: Actions & {
  view: LibraryView;
  update: (view: LibraryView) => void;
}) {
  useLayoutEffect(() => {
    if (!view) return;
    const button = document.getElementById(view.id);
    const content = button?.closest("main");
    if (!button || !content) return;
    content.scrollTop = view.scroll;
    button.focus({ preventScroll: true });
    button.scrollIntoView({ block: "nearest" });
  }, [view]);

  function begin(choice: Scenario | "breath", button: HTMLButtonElement) {
    update({ id: button.id, scroll: button.closest("main")?.scrollTop ?? 0 });
    start(choice);
  }
  return (
    <>
      <PageHeader title={pages.practice} />
      <section className="surface row-list" aria-label={navigation.conversations}>
        {[call, ...scenarios].map((item) => (
          <ListRow
            key={item.id}
            id={`exercise-${item.id}`}
            icon={icons[item.id]}
            title={item.title}
            detail={item.intro}
            onSelect={(button) => begin(item, button)}
          />
        ))}
      </section>
      <div className="shortcuts-row">
        <NewRehearsal open={rehearse} />
        <button
          id="exercise-breath"
          type="button"
          className="shortcut"
          onClick={(event) => begin("breath", event.currentTarget)}
        >
          <Wind /> Quick breath
        </button>
      </div>
    </>
  );
}
