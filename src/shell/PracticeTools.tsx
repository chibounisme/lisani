import {
  AudioLines,
  BookOpen,
  MessageCircle,
  Mic,
  Phone,
  Presentation,
  Route,
  Users,
  Waves,
  Wind,
} from "lucide-react";
import { type DrillMode, titles } from "../drills/modes";
import type { Exercise, Topic } from "../practice/exercises";
import { free } from "../practice/personal";

export type Practice = DrillMode | Exercise | "breath";
const tools = [
  ["free", Mic, "impromptu", free.title, free.intro],
  ["breath", Wind, "expression", "Quick breath", "Take a minute to settle in"],
  ["call", Phone, "everyday", titles.call, "Move a visit and confirm the time"],
  [
    "presentation",
    Presentation,
    "work",
    titles.presentation,
    "Give a short pitch and handle a challenge",
  ],
  ["directions", Route, "everyday", titles.directions, "Guide a listener across a map"],
  ["retell", MessageCircle, "impromptu", titles.retell, "Pass along the important details"],
  ["emphasis", AudioLines, "expression", titles.emphasis, "Shift the meaning of a sentence"],
  ["audience", Users, "work", titles.audience, "Explain one idea to two people"],
  ["pacing", Waves, "expression", titles.pacing, "Choose where to pause for breath"],
  ["verse", BookOpen, "expression", titles.verse, "Read aloud and listen back"],
] as const;

export function PracticeTools({
  start,
  topic,
  quick = false,
}: {
  start: (choice: Practice) => void;
  topic?: Topic | null;
  quick?: boolean;
}) {
  return (
    <section
      aria-label={quick ? "Quick practice" : "Guided practice"}
      className={quick ? "tools quick" : "tools"}
    >
      {tools
        .filter(([, , skill], index) => (quick ? index < 4 : !topic || skill === topic))
        .map(([mode, Icon, skill, title, description]) => (
          <div className="tool glass" key={mode}>
            <span className="skill-symbol" data-topic={skill}>
              <Icon />
            </span>
            <div>
              <button
                type="button"
                aria-describedby={quick ? undefined : mode}
                onClick={() => start(mode === "free" ? free : mode)}
              >
                {title}
              </button>
              {!quick && <small id={mode}>{description}</small>}
            </div>
          </div>
        ))}
    </section>
  );
}
