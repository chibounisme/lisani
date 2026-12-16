import {
  ArrowRight,
  BriefcaseBusiness,
  ChevronRight,
  type LucideIcon,
  MessagesSquare,
  Phone,
  Wind,
} from "lucide-react";
import { useLayoutEffect } from "react";
import { PartnerButton } from "../conversation/PartnerButton";
import type { Options } from "../conversation/partners";
import { call, type Scenario, scenarios } from "../conversation/scenes";
import { navigation, pages } from "../i18n/messages";

type Actions = { start: (exercise: Scenario | "breath") => void; rehearse: () => void };

function NewRehearsal({ open }: { open: () => void }) {
  return (
    <button
      type="button"
      className="primary"
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true });
        open();
      }}
    >
      {navigation.newRehearsal} <ArrowRight />
    </button>
  );
}

function Row({
  icon: Icon,
  title,
  id,
  choose,
  detail,
}: {
  icon: LucideIcon;
  title: string;
  id: string;
  choose: (button: HTMLButtonElement) => void;
  detail?: string;
}) {
  return (
    <button
      type="button"
      className="exercise-row"
      id={id}
      onClick={(event) => choose(event.currentTarget)}
    >
      <Icon />
      <span className="exercise-label">
        <strong>{title}</strong>
        {detail && <small>{detail}</small>}
      </span>
      <ChevronRight className="trailing" />
    </button>
  );
}

export function Today({ start, rehearse, ...partner }: Options & Actions) {
  return (
    <div className="today">
      <section className="hero">
        <div className="hero-copy">
          <h1>What do you want to say?</h1>
          <NewRehearsal open={rehearse} />
          <PartnerButton {...partner} />
        </div>
      </section>
      <div className="quick">
        <Row id="quick-call" icon={Phone} title={call.title} choose={() => start(call)} />
        <Row id="quick-breath" icon={Wind} title="Quick breath" choose={() => start("breath")} />
      </div>
    </div>
  );
}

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
      <header className="page-title">
        <h1>{pages.practice}</h1>
        <NewRehearsal open={rehearse} />
      </header>
      <section aria-label={navigation.conversations}>
        {[call, ...scenarios].map((item) => (
          <Row
            key={item.id}
            id={`exercise-${item.id}`}
            icon={
              item === call ? Phone : item.id === "interview" ? BriefcaseBusiness : MessagesSquare
            }
            title={item.title}
            detail={item.intro}
            choose={(button) => begin(item, button)}
          />
        ))}
      </section>
      <div className="quick">
        <Row
          id="exercise-breath"
          icon={Wind}
          title="Quick breath"
          choose={(button) => begin("breath", button)}
        />
      </div>
    </>
  );
}

export function Offline({ breathe }: { breathe: () => void }) {
  return (
    <section className="hero">
      <div className="hero-copy">
        <h1>You’re offline</h1>
        <p className="hint">Reconnect to rehearse.</p>
        <button type="button" className="primary" onClick={breathe}>
          <Wind /> Quick breath
        </button>
      </div>
    </section>
  );
}
