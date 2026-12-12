import { ArrowRight, AudioLines, ChevronRight, Clock3, Shuffle } from "lucide-react";
import { daily, type Exercise, exercises, type Topic, topics } from "../practice/exercises";
import { Soundscape } from "../ui/Soundscape";
import { icons } from "./Sidebar";

type Start = (exercise: Exercise) => void;
const date = new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric" });

function Row({ exercise, start }: { exercise: Exercise; start: Start }) {
  const Icon = icons[exercise.skill];
  return (
    <button
      type="button"
      className="exercise-row"
      aria-label={`Start exercise · ${exercise.title}. ${exercise.intro}`}
      onClick={() => start(exercise)}
    >
      <span className="skill-symbol" data-topic={exercise.skill}>
        <Icon />
      </span>
      <span>
        <strong>{exercise.title}</strong>
        <span>{exercise.intro}</span>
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
        <h1>Today</h1>
        <time>{date.format(new Date())}</time>
      </header>
      <section className="hero">
        <Soundscape />
        <div className="hero-copy">
          <p className="kicker">Featured practice</p>
          <h2>{daily.title}</h2>
          <p>{daily.intro}</p>
          <div className="actions">
            <button type="button" className="primary" onClick={() => start(daily)}>
              <AudioLines />
              Start practice
            </button>
            <span className="duration">
              <Clock3 />
              5–10 min
            </span>
          </div>
        </div>
      </section>
      <section className="exercise-list">
        <div className="bar">
          <h2>Explore another skill</h2>
          <button className="link" type="button" onClick={browse}>
            All exercises <ArrowRight />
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
        <h1>{topic ?? "Practice"}</h1>
        <button type="button" className="secondary" onClick={choose}>
          <Shuffle />
          Surprise me
        </button>
      </header>
      {(topic ? [topic] : topics).map((skill) => (
        <section key={skill} className="exercise-list">
          {!topic && <h2>{skill}</h2>}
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
