import {
  AudioLines,
  BookOpen,
  ChevronRight,
  type LucideIcon,
  MessageCircle,
  Phone,
  Presentation,
  Route,
  Users,
  Waves,
  Wind,
} from "lucide-react";
import type { Scenario } from "../conversation/scenes";
import { type DrillMode, titles } from "../drills/modes";
import type { Exercise, Topic } from "../practice/exercises";

export type Practice = DrillMode | Exercise | Scenario | "breath";
const tools = [
  ["breath", Wind, "expression", "Quick breath", "Take a minute to settle in"],
  ["call", Phone, "everyday", titles.call, "Move a visit and confirm the time"],
  [
    "presentation",
    Presentation,
    "work",
    titles.presentation,
    "Give a short pitch and handle a challenge",
  ],
  ["pacing", Waves, "expression", titles.pacing, "Choose where to pause for breath"],
  ["directions", Route, "everyday", titles.directions, "Guide a listener across a map"],
  ["retell", MessageCircle, "impromptu", titles.retell, "Pass along the important details"],
  ["emphasis", AudioLines, "expression", titles.emphasis, "Shift the meaning of a sentence"],
  ["audience", Users, "work", titles.audience, "Explain one idea to two people"],
  ["verse", BookOpen, "expression", titles.verse, "Read aloud and listen back"],
] as const;

export function ExerciseRow({
  id,
  icon: Icon,
  title,
  description,
  choose,
}: {
  id: string;
  icon: LucideIcon;
  title: string;
  description: string;
  choose: (button: HTMLButtonElement) => void;
}) {
  return (
    <div className="exercise-row">
      <Icon />
      <div className="exercise-label">
        <button
          type="button"
          id={`exercise-${id}`}
          aria-describedby={`description-${id}`}
          onClick={(event) => choose(event.currentTarget)}
        >
          {title}
        </button>
        <small id={`description-${id}`}>
          <bdi>{description}</bdi>
        </small>
      </div>
      <ChevronRight className="trailing" />
    </div>
  );
}

export function PracticeTools({
  start,
  topic,
  quick = false,
}: {
  start: (choice: Practice, button: HTMLButtonElement) => void;
  topic?: Topic;
  quick?: boolean;
}) {
  const choices = tools.filter(([mode, , skill]) =>
    quick ? mode === "breath" || mode === "pacing" : !topic || skill === topic,
  );
  return (
    <div className={quick ? "quick" : undefined}>
      {choices.map(([mode, icon, , title, description]) => (
        <ExerciseRow
          key={mode}
          id={mode}
          icon={icon}
          title={title}
          description={quick ? (mode === "breath" ? "1 or 5 minutes" : "Read aloud") : description}
          choose={(button) => start(mode, button)}
        />
      ))}
    </div>
  );
}
