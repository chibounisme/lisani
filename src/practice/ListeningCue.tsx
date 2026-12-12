import { Headphones, Play } from "lucide-react";
import { useState } from "react";
import type { Span } from "../desktop";
import { format } from "../i18n/format";
import type { Exercise } from "./exercises";
import type { LanguageNote } from "./feedback";
import type { Answer } from "./useAnswers";

type Props = {
  answer: Answer;
  exercise: Pick<Exercise, "review" | "cue"> & { skill?: Exercise["skill"] };
  note?: LanguageNote;
  followUp: boolean;
  play: (span: Span) => void;
};

export function ListeningCue({ answer, exercise, note, followUp, play }: Props) {
  const [dismissed, dismiss] = useState(false);
  const { delivery, take, text, segments } = answer;
  if (dismissed || (take && !delivery && !text)) return null;
  const ending = delivery?.ending;
  const conversational = exercise.skill && exercise.skill !== "expression";
  const gap = delivery?.gaps.reduce<Span | undefined>(
    (best, next) => (!best || next.endMs - next.startMs > best.endMs - best.startMs ? next : best),
    undefined,
  );

  let question = followUp
    ? "Could your listener tell how you answered their question?"
    : exercise.review;
  let advice = followUp
    ? "Try leading with the part they asked about, then add the detail they need."
    : exercise.cue;
  let replay: { span: Span; label: string } | undefined;
  if (ending && ending.differenceDb <= -6) {
    question = "Can you hear the last words clearly?";
    advice = `The ending was about ${format.count(Math.abs(ending.differenceDb))} dB quieter than your earlier speech. Mic distance can affect this. Try the last sentence again at a steady distance.`;
    replay = { span: ending, label: "Replay the ending" };
  } else if (note && conversational) {
    question = `Would you keep “${note.evidence}”?`;
    advice = note.suggestion;
    const phrases = segments.filter((s) => s.text.includes(note.evidence));
    if (phrases.length === 1 && phrases[0]) {
      replay = { span: phrases[0], label: "Replay this phrase" };
    }
  } else if (gap) {
    const seconds = format.decimal((gap.endMs - gap.startMs) / 1000);
    if (conversational) {
      question = `Did the ${seconds} s pause fall between ideas?`;
      advice =
        "Listen for what comes just before the pause. If it split a thought, try pausing just after it instead.";
    }
    replay = { span: gap, label: `Replay around ${format.duration(gap.startMs)}` };
  }
  return (
    <div className="listening">
      <span className="kicker">
        <Headphones />
        {take ? "One thing to listen for" : "One thing to try"}
      </span>
      <h2>{question}</h2>
      <p>{advice}</p>
      <div className="chips">
        {replay && (
          <button type="button" className="link" onClick={() => play(replay.span)}>
            <Play /> {replay.label}
          </button>
        )}
        <button type="button" className="quiet" onClick={() => dismiss(true)}>
          Dismiss
        </button>
      </div>
    </div>
  );
}
