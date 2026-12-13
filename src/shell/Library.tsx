import {
  ArrowRight,
  AudioLines,
  BriefcaseBusiness,
  ListFilter,
  MessagesSquare,
  Phone,
  Shuffle,
  Zap,
} from "lucide-react";
import { useLayoutEffect } from "react";
import { PartnerButton } from "../conversation/PartnerButton";
import type { Options } from "../conversation/partners";
import { scenarios } from "../conversation/scenes";
import { titles } from "../drills/modes";
import { navigation, pages, skills } from "../i18n/messages";
import { daily, exercises, type Topic, topics } from "../practice/exercises";
import { ExerciseRow, type Practice, PracticeTools } from "./PracticeTools";

type Start = (exercise: Practice) => void;

const icons = {
  impromptu: Zap,
  work: BriefcaseBusiness,
  everyday: MessagesSquare,
  expression: AudioLines,
};

export function Today({
  start,
  rehearse,
  ...partner
}: Options & { start: Start; rehearse: () => void }) {
  return (
    <div className="today">
      <section className="hero">
        <div className="hero-copy">
          <div className="subject">{skills[daily.skill]}</div>
          <h1>
            <span className="visually-hidden">{pages.today}. </span>
            {daily.title}
          </h1>
          <p>
            <bdi>{daily.intro}</bdi>
          </p>
          <button type="button" className="primary" onClick={() => start(daily)}>
            {navigation.start} <ArrowRight />
          </button>
          <PartnerButton {...partner} />
        </div>
      </section>
      {partner.settings.partner.provider === "off" ? (
        <PracticeTools start={start} quick />
      ) : (
        <div className="quick">
          <ExerciseRow
            id="rehearse"
            icon={MessagesSquare}
            title={navigation.newRehearsal}
            description="Use your own situation"
            choose={rehearse}
          />
          <ExerciseRow
            id="call"
            icon={Phone}
            title={titles.call}
            description="Move an appointment"
            choose={() => start("call")}
          />
        </div>
      )}
    </div>
  );
}

export type LibraryView = {
  topic?: Topic;
  conversations?: boolean;
  origin?: { id: string; scroll: number };
};

export function Library({
  start,
  view,
  update,
  partner,
  rehearse,
}: {
  start: Start;
  view: LibraryView;
  partner: Options;
  rehearse: () => void;
  update: (view: LibraryView) => void;
}) {
  const enabled = partner.settings.partner.provider !== "off";
  const { topic, conversations = enabled, origin } = view;
  const library = enabled ? [...scenarios, ...exercises] : exercises;
  const choices = library.filter((e) => !topic || e.skill === topic);

  useLayoutEffect(() => {
    if (!origin) return;
    const button = document.getElementById(origin.id);
    const content = button?.closest("main");
    if (!button || !content) return;
    content.scrollTop = origin.scroll;
    button.focus({ preventScroll: true });
    button.scrollIntoView({ block: "nearest" });
  }, [origin]);

  function begin(exercise: Practice, button: HTMLButtonElement) {
    update({
      topic,
      conversations,
      origin: { id: button.id, scroll: button.closest("main")?.scrollTop ?? 0 },
    });
    start(exercise);
  }
  return (
    <>
      <header className="page-title">
        <h1>{pages.practice}</h1>
        <label className="skill-filter">
          <ListFilter />
          <select
            aria-label="Skill"
            value={topic ?? ""}
            onChange={(e) =>
              update({ conversations, topic: topics.find((t) => t === e.target.value) })
            }
          >
            <option value="">{navigation.allSkills}</option>
            {topics.map((skill) => (
              <option key={skill} value={skill}>
                {skills[skill]}
              </option>
            ))}
          </select>
        </label>
      </header>
      <div className="library-sections">
        <fieldset className="tabs" aria-label="Practice type">
          <button
            type="button"
            aria-pressed={!conversations}
            onClick={() => update({ topic, conversations: false })}
          >
            {navigation.guided}
          </button>
          <button
            type="button"
            aria-pressed={conversations}
            onClick={() => update({ topic, conversations: true })}
          >
            {navigation.conversations}
          </button>
        </fieldset>
        {conversations && (
          <button
            type="button"
            className="quiet"
            id="surprise"
            onClick={(event) => {
              const exercise = choices[Math.floor(Math.random() * choices.length)];
              if (exercise) begin(exercise, event.currentTarget);
            }}
          >
            <Shuffle /> {navigation.surprise}
          </button>
        )}
      </div>
      {conversations && (
        <div className="actions library-partner">
          <PartnerButton {...partner} />
          {enabled && (
            <button type="button" className="link" onClick={rehearse}>
              {navigation.newRehearsal}
            </button>
          )}
        </div>
      )}
      <section aria-label={conversations ? navigation.conversations : navigation.guided}>
        {conversations ? (
          choices.map((e) => (
            <ExerciseRow
              key={e.id}
              id={e.id}
              icon={icons[e.skill]}
              title={e.title}
              description={e.intro}
              choose={(button) => begin(e, button)}
            />
          ))
        ) : (
          <PracticeTools start={begin} topic={topic} />
        )}
      </section>
    </>
  );
}
