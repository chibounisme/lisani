import { ArrowRight, AudioLines, ChevronRight, Clock3, Shuffle } from "lucide-react";
import { format } from "../i18n/format";
import { navigation, pages, skills } from "../i18n/messages";
import { daily, type Exercise, exercises, type Topic, topics } from "../practice/exercises";
import { Soundscape } from "../ui/Soundscape";
import { type Practice, PracticeTools } from "./PracticeTools";
import { icons } from "./Sidebar";

type Start = (exercise: Practice) => void;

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
  const others = topics
    .filter((t) => t !== daily.skill)
    .flatMap((t) => exercises.filter((e) => e.skill === t).slice(0, 1));
  return (
    <>
      <header className="page-title">
        <h1>{pages.today}</h1>
        <time>{format.today(new Date())}</time>
      </header>
      <section className="hero">
        <Soundscape />
        <div className="hero-copy">
          <p className="kicker">{navigation.featured}</p>
          <h2>{daily.title}</h2>
          <p>
            <bdi>{daily.intro}</bdi>
          </p>
          <div className="actions">
            <button type="button" className="primary" onClick={() => start(daily)}>
              <AudioLines />
              {navigation.start}
            </button>
            <span className="duration">
              <Clock3 />
              <bdi>{navigation.duration}</bdi>
            </span>
          </div>
        </div>
      </section>
      <PracticeTools start={start} quick />
      <section className="exercise-list">
        <div className="bar">
          <h2>{navigation.explore}</h2>
          <button className="link" type="button" onClick={browse}>
            {navigation.all} <ArrowRight />
          </button>
        </div>
        {others.map((exercise) => (
          <Row exercise={exercise} key={exercise.id} start={start} />
        ))}
      </section>
    </>
  );
}

export function Library({ start, topic }: { start: Start; topic: Topic | null }) {
  const choices = exercises.filter((e) => !topic || e.skill === topic);
  function choose() {
    const exercise = choices[Math.floor(Math.random() * choices.length)];
    if (exercise) start(exercise);
  }
  return (
    <>
      <header className="page-title">
        <h1>{topic ? skills[topic] : pages.practice}</h1>
        <button type="button" className="secondary" onClick={choose}>
          <Shuffle />
          {navigation.surprise}
        </button>
      </header>
      <PracticeTools start={start} topic={topic} />
      {(topic ? [topic] : topics).map((skill) => (
        <section key={skill} className="exercise-list">
          {!topic && <h2>{skills[skill]}</h2>}
          {choices
            .filter((e) => e.skill === skill)
            .map((e) => (
              <Row key={e.id} exercise={e} start={start} />
            ))}
        </section>
      ))}
    </>
  );
}
