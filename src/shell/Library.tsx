import {
  ArrowRight,
  AudioLines,
  BriefcaseBusiness,
  ChevronRight,
  MessagesSquare,
  Shuffle,
  Zap,
} from "lucide-react";
import { navigation, pages, skills } from "../i18n/messages";
import { daily, type Exercise, exercises, type Topic, topics } from "../practice/exercises";
import { Soundscape } from "../ui/Soundscape";
import { type Practice, PracticeTools } from "./PracticeTools";

type Start = (exercise: Practice) => void;

const icons = {
  impromptu: Zap,
  work: BriefcaseBusiness,
  everyday: MessagesSquare,
  expression: AudioLines,
};

function Row({ exercise, start }: { exercise: Exercise; start: Start }) {
  const Icon = icons[exercise.skill];
  return (
    <button type="button" className="exercise-row" onClick={() => start(exercise)}>
      <span className="skill-symbol" data-topic={exercise.skill}>
        <Icon />
      </span>
      <span>
        <strong>{exercise.title}</strong>
        <span>
          <bdi>{exercise.intro}</bdi>
        </span>
      </span>
      <ChevronRight className="trailing" />
    </button>
  );
}

export function Today({ start, browse }: { start: Start; browse: () => void }) {
  return (
    <div className="today">
      <section className="hero">
        <Soundscape />
        <div className="hero-copy">
          <h1>
            <span className="visually-hidden">{pages.today}. </span>
            {daily.title}
          </h1>
          <p>
            <bdi>{daily.intro}</bdi>
          </p>
          <button type="button" className="primary" onClick={() => start(daily)}>
            <AudioLines />
            {navigation.start}
          </button>
        </div>
      </section>
      <PracticeTools start={start} quick />
      <button className="link" type="button" onClick={browse}>
        {navigation.all} <ArrowRight />
      </button>
    </div>
  );
}

export function Library({
  start,
  topic,
  filter,
}: {
  start: Start;
  topic: Topic | null;
  filter: (choice: Topic | null) => void;
}) {
  const choices = exercises.filter((e) => !topic || e.skill === topic);
  function choose() {
    const exercise = choices[Math.floor(Math.random() * choices.length)];
    if (exercise) start(exercise);
  }
  return (
    <>
      <header className="page-title">
        <h1>{pages.practice}</h1>
        <button type="button" className="secondary" onClick={choose}>
          <Shuffle />
          {navigation.surprise}
        </button>
      </header>
      <fieldset className="tabs filters" aria-label="Skill">
        <button type="button" aria-pressed={topic === null} onClick={() => filter(null)}>
          All
        </button>
        {topics.map((skill) => (
          <button
            type="button"
            key={skill}
            aria-pressed={topic === skill}
            onClick={() => filter(skill)}
          >
            {skills[skill]}
          </button>
        ))}
      </fieldset>
      <PracticeTools start={start} topic={topic} />
      <section className="exercise-list">
        <h2>Conversation starters</h2>
        <div className="glass exercise-rows">
          {choices.map((e) => (
            <Row key={e.id} exercise={e} start={start} />
          ))}
        </div>
      </section>
    </>
  );
}
