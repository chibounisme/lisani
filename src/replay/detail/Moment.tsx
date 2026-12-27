import { Play } from "lucide-react";
import { useMemo } from "react";
import { listenerName } from "../../conversation/scenarios";
import { spokenTag } from "../../conversation/spokenLanguage";
import type { Span } from "../../desktop";
import { practice } from "../../i18n/practice";
import { useI18n } from "../../i18n/useI18n";
import { sound } from "../../insights/review/evidence";
import type { Preferences } from "../../preferences";
import type { Call, Launch } from "../../records/call";
import { intersects } from "../../records/intervals";
import { Button } from "../../ui/Button";
import { CitedOutcome } from "../analysis/Outcomes";
import { replay } from "../messages";
import { Preview } from "../playback/Preview";
import { turnAudio } from "../playback/turn";
import type { Player } from "../playback/usePlayer";
import { Wave } from "../playback/Wave";
import { Practice } from "../retry/Practice";
import { observation, strategy } from "../timeline/coaching";
import { labels } from "../timeline/labels";
import {
  canRehearse,
  exchange,
  followUp,
  type Note,
  routinePause,
  type Selection,
  section,
} from "../timeline/notes";
import { blankSource } from "../timeline/rows";
import { Edit } from "./Edit";
import { Evidence } from "./Evidence";
import { Feedback } from "./Feedback";
import { detail } from "./messages";

function origin({ kind, finding }: Note, info: typeof detail.en) {
  if (finding) {
    if (finding.kind === "movement") return info.camera;
    return sound(finding.kind) ? info.audio : info.text;
  }
  switch (kind) {
    case "repeat":
    case "filler":
      return info.text;
    case "pace":
      return info.quicker;
    case "pause":
      return info.timing;
    case "overlap":
      return info.overlap;
    default:
      return info.observation;
  }
}

export type MomentProps = {
  call: Call;
  player: Player;
  settings: Preferences;
  selected: Selection;
  notes: Note[];
  inspect: (selection: Selection, play?: boolean) => void;
  retry: (launch: Launch) => void;
  lock: (state: boolean) => void;
};
export function Moment(props: MomentProps) {
  const { selected, call, player, inspect, notes } = props;
  const { note, turn } = selected;
  const source = useMemo(() => blankSource(call, turn), [call, turn]);
  const uncertain = !!source;
  const line = useMemo(() => turn && turnAudio(call, turn), [call, turn]);
  const span = note ?? (line && !uncertain && "speaker" in selected.span ? line : selected.span);
  const { language, format } = useI18n();
  const copy = replay[language];
  const text = practice[language];
  const partner = listenerName(call.scene, language, text.partner);
  const info = detail[language];
  const finding = note?.finding;
  const phrase = finding?.quote || note?.text;
  const outcome = selected.outcome && call.review?.[selected.outcome];
  const evidence = call.turns.find((t) => t.id === (finding ?? outcome)?.evidenceId);
  const range = turn ?? span;
  const isolated =
    (uncertain ||
      (turn?.speaker === "you" &&
        call.measures.some((m) => m.kind === "overlap" && intersects(m, range)))) &&
    call.ranges.you.some(([a, b]) => a < span.endMs && span.startMs < b);
  const clip = (s: Span) => {
    void player.play(s);
  };
  const decision = note && call.decisions[note.id];
  const example = followUp(call, note, notes);
  const advice = strategy(finding, language, canRehearse(turn) && decision?.difficulty === "yes");
  const attached = notes.filter(
    (n) =>
      n.id !== note?.id &&
      !routinePause(call, n) &&
      ((turn && n.turnId === turn.id) || intersects(n, range)),
  );
  const timing = (
    <span className="time" dir="ltr">
      {format.precise(span.startMs)} – {format.precise(span.endMs)}
    </span>
  );
  return (
    <section
      className="moment"
      tabIndex={-1}
      aria-label={copy.inspect(format.precise(span.startMs))}
    >
      <div className="moment-source">
        {call.video && !player.take && <Preview call={call} player={player} />}
        {turn && (
          <>
            <h2>{source ? copy[source] : turn.speaker === "you" ? text.you : partner}</h2>
            {source !== "uncaptioned" && (
              <p className="quotation" dir="auto" lang={spokenTag(call.language, turn.text)}>
                {turn.text || copy.missing}
              </p>
            )}
          </>
        )}
        <div className="actions">
          {line && !uncertain && span !== line && (
            <Button
              variant="link"
              disabled={!player.available}
              onClick={() => player.play(line, 0)}
            >
              <Play />
              {info.fullTurn}
            </Button>
          )}
          <Button
            variant="link"
            disabled={!player.available}
            onClick={() => player.play(exchange(call, selected), turn ? 0 : undefined)}
          >
            <Play />
            {copy.check}
          </Button>
          {turn && <Edit id={call.id} turn={turn} pause={player.pause} />}
        </div>
        {evidence && (
          <Button
            variant="plain"
            className="quote-source"
            onClick={() => inspect({ span: evidence, turn: evidence })}
          >
            <span>{partner}</span>
            <bdi lang={spokenTag(call.language, evidence.text)}>{evidence.text}</bdi>
          </Button>
        )}
      </div>
      <div className="moment-notes">
        {selected.outcome ? (
          <CitedOutcome call={call} item={selected} />
        ) : phrase ? (
          <h2 dir="auto" lang={spokenTag(call.language, phrase)}>
            {copy.quote(phrase)}
          </h2>
        ) : (
          <h2>{note ? labels[language][note.kind] : copy.listenAgain}</h2>
        )}
        {finding && note && finding.kind !== "clarity" && (
          <p
            dir="auto"
            lang={!sound(finding.kind) && finding.explanation ? call.review?.language : undefined}
          >
            {observation(note, language)}
          </p>
        )}
        {example ? (
          <Button
            variant="plain"
            className="quote-source reply-example"
            onClick={() => inspect(example.selection)}
          >
            <span>{copy.earlier}</span>
            <bdi lang={spokenTag(call.language, example.quote)}>{copy.quote(example.quote)}</bdi>
          </Button>
        ) : (
          advice && <p>{advice}</p>
        )}
        {finding?.suggestion && (
          <p className="quotation" dir="auto" lang={spokenTag(call.language, finding.suggestion)}>
            {finding.suggestion}
          </p>
        )}
        {note && <p className="note-origin">{origin(note, info)}</p>}
        <Button
          variant="plain"
          disabled={!player.available}
          className="wave-play"
          onClick={() => (isolated ? player.original(span) : clip(note ?? selected.span))}
        >
          {timing}
          <Wave
            id={call.id}
            track={turn?.speaker ?? "you"}
            startMs={span.startMs}
            endMs={span.endMs}
            at={player.take ? 0 : player.at}
          />
          <span>
            <Play />
            {isolated ? info.isolate : copy.listenAgain}
          </span>
        </Button>
        {turn?.speaker === "you" && source !== "uncaptioned" && (
          <Evidence
            key={turn.id}
            call={call}
            turn={turn}
            play={clip}
            expanded={selected.measurements}
          />
        )}
        {note && <Feedback key={note.id} call={call} note={note} personal={selected.personal} />}
        {attached.map((n) => (
          <Button variant="link" key={n.id} onClick={() => inspect(section(call, n))}>
            <bdi>{format.precise(n.startMs)}</bdi> {labels[language][n.kind]}
            {call.decisions[n.id]?.state === "dismiss" && ` · ${copy.hidden}`}
          </Button>
        ))}
      </div>
      {turn?.speaker === "you" && !uncertain && line && (
        <Practice key={turn.id + turn.text} props={props} turn={turn} original={line} />
      )}
    </section>
  );
}
