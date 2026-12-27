import { ArrowRight, Play } from "lucide-react";
import type { ReactNode } from "react";
import { spokenTag } from "../../conversation/spokenLanguage";
import { useI18n } from "../../i18n/useI18n";
import { availability } from "../../insights/review/availability";
import { wholeCall } from "../../insights/review/coverage";
import { readings, replyMeasurements } from "../../insights/speech/measurements";
import type { Call } from "../../records/call";
import { disputed } from "../../records/summary";
import { Button } from "../../ui/Button";
import { messages } from "../analysis/messages";
import { replay } from "../messages";
import { observation, strategy } from "./coaching";
import { labels } from "./labels";
import { followUp, type highlights, type Note, type Selection, section } from "./notes";

type Props = ReturnType<typeof highlights> & {
  call: Call;
  notes: Note[];
  inspect: (s: Selection, play?: boolean) => void;
};

export function Guide({ call, notes, strength, practice, listen, inspect }: Props) {
  const { language, format, timing } = useI18n();
  const copy = replay[language];
  const info = messages[language];
  const { review } = call;
  const spoken = (text: string) => (
    <bdi lang={spokenTag(call.language, text)}>{copy.quote(text)}</bdi>
  );

  function jump(title: string, text: ReactNode, selection: Selection) {
    return (
      <Button
        variant="plain"
        className="guide-moment"
        data-tone={selection.note?.kind === "success" ? "good" : undefined}
        onClick={() => inspect(selection)}
      >
        <span className="note-title">
          <Play />
          {title}
          <time dir="ltr">{format.duration(selection.span.startMs)}</time>
        </span>
        <span className="guide-text">{text}</span>
      </Button>
    );
  }

  function meaning() {
    if (strength?.finding)
      return jump(
        copy.search.meaning,
        <bdi lang={review?.language}>{strength.finding.explanation}</bdi>,
        section(call, strength),
      );
    if (!wholeCall(call, review)) return;
    for (const key of ["goal", "clarity", "relevance"] as const) {
      const value = review[key];
      if (!value || disputed(call, key) || value.rating === "insufficient") continue;
      const turn = call.turns.find((t) => t.id === value.turnId && t.speaker === "you");
      if (!turn) continue;
      const rejected = notes.some(
        (n) =>
          n.turnId === turn.id &&
          n.kind === "success" &&
          call.decisions[n.id]?.state === "dismiss" &&
          n.finding?.explanation === value.reason,
      );
      if (rejected) continue;
      const explanation =
        value.rating === "yes" ? (
          <bdi lang={review.language}>{value.reason}</bdi>
        ) : (
          <>
            {copy.theirReply} {spoken(value.reason)}
          </>
        );
      return jump(info[key], explanation, { span: turn, turn, outcome: key });
    }
  }

  function speech() {
    if (listen) {
      const quote = listen.finding?.quote ?? listen.text;
      const text =
        quote && Array.from(quote).length <= 90 ? (
          <>
            {listen.finding ? labels[language][listen.kind] : copy.captionExample} {spoken(quote)}
          </>
        ) : (
          observation(listen, language)
        );
      return jump(copy.search.speech, text, {
        ...section(call, listen),
        measurements: true,
      });
    }
    if (!point || empty || incomplete) return;
    const samples = readings(call);
    const first = samples.find((s) => s.turnId === strength?.turnId) ?? samples[0];
    if (!first) return;
    const turn = call.turns.find((t) => t.id === first.turnId);
    if (!turn) return;
    const { complete, pace, duration } = replyMeasurements(call, turn, samples);
    const text = !complete
      ? copy.partialDuration(timing.seconds(duration))
      : pace
        ? copy.replyPace(format.count(pace))
        : copy.replyDuration(timing.seconds(duration));
    return jump(copy.search.speech, text, { turn, span: turn, measurements: true });
  }

  function exercise(note: Note) {
    const later = followUp(call, note, notes);
    const suggestion = note.finding?.suggestion;
    const advice = strategy(note.finding, language, call.decisions[note.id]?.difficulty === "yes");
    if (!later && !suggestion && !advice) return;
    return (
      <Button
        variant="plain"
        className="guide-practice"
        onClick={() => inspect(section(call, note))}
      >
        <span>{copy.try}</span>
        <span>
          {later ? (
            <>
              {copy.earlier} {spoken(later.quote)}
            </>
          ) : suggestion ? (
            spoken(suggestion)
          ) : (
            advice
          )}
        </span>
        <ArrowRight />
      </Button>
    );
  }

  const incomplete = review?.state === "partial" ? availability(call) : undefined;
  const missing = incomplete?.turn;
  const empty =
    wholeCall(call, review) &&
    !review.findings.length &&
    !review.goal &&
    !review.clarity &&
    !review.relevance;
  const point = meaning();
  const delivery = speech();
  const action = practice && exercise(practice);
  if (!point && !delivery && !action && !empty && !incomplete) return null;
  return (
    <div className="timeline-guide">
      {point}
      {delivery}
      {action}
      {(empty || incomplete) && (
        <div className="guide-status" role="status">
          <span>{incomplete ? info[incomplete.reason] : info.unverified}</span>
          {missing && (
            <Button variant="link" onClick={() => inspect({ turn: missing, span: missing }, false)}>
              {info.openCaption} <bdi dir="ltr">{format.precise(missing.startMs)}</bdi>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
