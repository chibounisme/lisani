import { ChevronRight, Play } from "lucide-react";
import { memo, useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { listenerName } from "../../conversation/scenarios";
import { spokenTag } from "../../conversation/spokenLanguage";
import { practice } from "../../i18n/practice";
import { useI18n } from "../../i18n/useI18n";
import { sound } from "../../insights/review/evidence";
import { possibleOverlap } from "../../insights/speech/uncaptioned";
import type { Call, Turn } from "../../records/call";
import { Button } from "../../ui/Button";
import { replay } from "../messages";
import type { Player } from "../playback/usePlayer";
import { observation, strategy } from "./coaching";
import { Guide } from "./Guide";
import { labels } from "./labels";
import { byTurn, followUp, highlights, type Note, type Selection } from "./notes";
import { useSpoken } from "./useSpoken";

type Props = { call: Call; player: Player; notes: Note[]; inspect: (selected: Selection) => void };
export function Timeline({ call, notes, player, inspect }: Props) {
  const target = useRef(inspect);
  useLayoutEffect(() => {
    target.current = inspect;
  });
  const activate = useCallback((selection: Selection) => target.current(selection), []);
  function current(speaker: Turn["speaker"]) {
    if (player.take || (!player.playing && !player.at)) return;
    return call.turns.findLast(
      (t) => t.speaker === speaker && player.at >= t.startMs && player.at < t.endMs,
    );
  }
  const you = current("you");
  const partner = current("partner");
  const list = useSpoken(you, partner, player.at);
  return <Transcript call={call} notes={notes} inspect={activate} {...{ you, partner, list }} />;
}
const Transcript = memo(function Transcript({
  call,
  notes,
  inspect,
  you,
  partner,
  list,
}: Omit<Props, "player"> & { you?: Turn; partner?: Turn; list: ReturnType<typeof useSpoken> }) {
  const { language, format } = useI18n();
  const text = practice[language],
    copy = replay[language];
  const speaker = { you: text.you, partner: listenerName(call.scene, language, text.partner) };
  const map = useMemo(() => byTurn(call, notes), [call, notes]);
  const {
    strength,
    practice: next,
    listen,
  } = useMemo(() => highlights(call, notes), [call, notes]);
  const rows = useMemo(() => {
    const unattached = (map.get("") ?? []).filter((n) => call.decisions[n.id]?.state !== "dismiss");
    return [...call.turns, ...unattached].sort((a, b) => a.startMs - b.startMs);
  }, [call, map]);
  useLayoutEffect(() => {
    if (you || partner) {
      list.current?.querySelectorAll("[data-playing=true]").forEach((row) => {
        row.scrollIntoView({ block: "nearest" });
      });
    }
  }, [you, partner, list]);
  return (
    <section className="conversation-timeline" aria-label={copy.timeline}>
      <Guide call={call} strength={strength} practice={next} listen={listen} inspect={inspect} />
      {!call.turns.length && <p>{copy.empty}</p>}
      <ol ref={list}>
        {rows.map((t) => {
          if (!("speaker" in t))
            return (
              <li key={t.id} className="exchange" data-speaker="marker">
                <Button
                  variant="plain"
                  className="spoken"
                  onClick={() => inspect({ span: t, note: t })}
                >
                  <time dir="ltr">{format.duration(t.startMs)}</time>
                  <span className="speaker">{labels[language][t.kind]}</span>
                </Button>
              </li>
            );
          const attached = map.get(t.id) ?? [];
          const visible = attached.filter((n) => call.decisions[n.id]?.state !== "dismiss");
          const primary = visible.filter((n) => n === strength || n === next || n === listen);
          const rest = visible.filter((n) => !primary.includes(n));
          const time = format.duration(t.startMs);
          const lead = primary[0];
          return (
            <li
              key={t.id}
              className="exchange"
              data-playing={you === t || partner === t}
              data-speaker={t.speaker}
              data-turn={t.id}
            >
              <Button
                variant="plain"
                className="spoken"
                title={copy.inspect(time)}
                onClick={() => inspect({ span: t, turn: t, note: lead })}
              >
                <time dir="ltr">{time}</time>
                <span className="speaker">
                  {possibleOverlap(call, t) ? labels[language].overlap : speaker[t.speaker]}
                  {t.original !== undefined && <small>{copy.corrected}</small>}
                </span>
                <span className="utterance" dir="auto" lang={spokenTag(call.language, t.text)}>
                  <Excerpt
                    text={t.text || copy.missing}
                    quote={lead?.finding?.quote ?? lead?.text}
                  />
                </span>
              </Button>
              <aside className="marginalia">
                {primary.map((n) => (
                  <Annotation
                    key={n.id}
                    note={n}
                    turn={t}
                    example={followUp(call, n, notes)?.quote}
                    reportLanguage={call.review?.language}
                    spoken={call.language}
                    inspect={inspect}
                    difficult={call.decisions[n.id]?.difficulty === "yes"}
                    title={
                      n.kind === "manual"
                        ? labels[language].manual
                        : n === next
                          ? copy.try
                          : n === strength
                            ? copy.worked
                            : copy.listenAgain
                    }
                  />
                ))}
                {rest[0] && (
                  <Button
                    variant="link"
                    className="more-notes"
                    onClick={() => inspect({ span: rest[0] ?? t, turn: t, note: rest[0] })}
                  >
                    {rest.length === 1 ? labels[language][rest[0].kind] : copy.notes}
                    {rest.length > 1 && <span>({format.count(rest.length)})</span>}
                    <ChevronRight />
                  </Button>
                )}
              </aside>
            </li>
          );
        })}
      </ol>
    </section>
  );
});

function Excerpt({ text, quote }: { text: string; quote?: string }) {
  const at = quote ? text.indexOf(quote) : -1;
  if (!quote || quote === text || at < 0 || at !== text.lastIndexOf(quote)) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark>{quote}</mark>
      {text.slice(at + quote.length)}
    </>
  );
}

function Annotation({
  turn,
  note,
  inspect,
  title,
  difficult,
  reportLanguage,
  spoken,
  example,
}: {
  example?: string;
  reportLanguage?: string;
  spoken: string;
  difficult: boolean;
  turn: Turn;
  note: Note;
  inspect: Props["inspect"];
  title: string;
}) {
  const { language } = useI18n();
  const finding = note.finding;
  const advice = strategy(finding, language, difficult);
  const explanation = finding && !sound(finding.kind) && finding.explanation;
  return (
    <Button
      variant="plain"
      className="annotation"
      data-tone={note.kind === "success" ? "good" : "neutral"}
      onClick={() => inspect({ span: note, turn, note })}
    >
      <span className="note-title">
        <Play />
        {title}
      </span>
      {note.kind !== "manual" && (
        <span dir="auto" lang={explanation ? reportLanguage : undefined}>
          {observation(note, language)}
        </span>
      )}
      {example ? (
        <span className="option">
          {replay[language].earlier} <bdi lang={spokenTag(spoken, example)}>“{example}”</bdi>
        </span>
      ) : (
        advice && <span className="option">{advice}</span>
      )}
      {finding?.suggestion && (
        <bdi lang={spokenTag(spoken, finding.suggestion)}>{finding.suggestion}</bdi>
      )}
    </Button>
  );
}
