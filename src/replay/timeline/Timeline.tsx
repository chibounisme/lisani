import { ChevronRight, Play } from "lucide-react";
import { memo, useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { listenerName } from "../../conversation/scenarios";
import { spokenTag } from "../../conversation/spokenLanguage";
import { practice } from "../../i18n/practice";
import { useI18n } from "../../i18n/useI18n";
import type { Call, Turn } from "../../records/call";
import { Button } from "../../ui/Button";
import { replay } from "../messages";
import type { Player } from "../playback/usePlayer";
import { AudioClips } from "./AudioClips";
import { Guide } from "./Guide";
import { labels } from "./labels";
import { byTurn, highlights, type Note, routinePause, type Selection } from "./notes";
import { blankSource, timelineRows } from "./rows";
import { useFollow } from "./useFollow";
import { useSpoken } from "./useSpoken";

type Props = {
  call: Call;
  player: Player;
  notes: Note[];
  inspect: (selected: Selection, play?: boolean) => void;
};
export function Timeline({ call, notes, player, inspect }: Props) {
  const target = useRef({ inspect, play: player.play });
  useLayoutEffect(() => {
    target.current = { inspect, play: player.play };
  });
  const activate = useCallback(
    (selection: Selection, play?: boolean) => target.current.inspect(selection, play),
    [],
  );
  const playLine = useCallback((turn: Turn) => {
    void target.current.play(turn);
  }, []);
  function current(speaker: Turn["speaker"]) {
    if (player.take || (!player.playing && !player.at)) return;
    const playing = (t: Turn) =>
      t.speaker === speaker && player.at >= t.startMs && player.at < t.endMs;
    const active = call.turns.findLast(playing);
    if (!active || active.text) return active;
    return call.turns.findLast((t) => t.text && playing(t)) ?? active;
  }
  const you = current("you");
  const partner = current("partner");
  const list = useSpoken(you, partner, player.at);
  return (
    <Transcript
      call={call}
      notes={notes}
      inspect={activate}
      playing={player.playing}
      available={player.available}
      {...{ you, partner, list, playLine }}
    />
  );
}
const Transcript = memo(function Transcript({
  call,
  notes,
  inspect,
  you,
  partner,
  list,
  playing,
  available,
  playLine,
}: Omit<Props, "player"> & {
  playing: boolean;
  available: boolean;
  playLine: (turn: Turn) => void;
  you?: Turn;
  partner?: Turn;
  list: ReturnType<typeof useSpoken>;
}) {
  const { language, format } = useI18n();
  const text = practice[language],
    copy = replay[language];
  const label = (n: Note) =>
    n.kind === "clarity" && n.finding?.evidenceId ? copy.asked : labels[language][n.kind];
  const speaker = { you: text.you, partner: listenerName(call.scene, language, text.partner) };
  const map = useMemo(() => byTurn(call, notes), [call, notes]);
  const {
    strength,
    practice: next,
    listen,
  } = useMemo(() => highlights(call, notes), [call, notes]);
  const rows = useMemo(() => timelineRows(call, map), [call, map]);
  const follow = useFollow(list, playing, you, partner);
  return (
    <section className="conversation-timeline" aria-label={copy.timeline}>
      {follow.show && (
        <div className="follow">
          <Button variant="secondary" onClick={follow.back}>
            {copy.returnToPlayback}
          </Button>
        </div>
      )}
      <Guide
        call={call}
        notes={notes}
        strength={strength}
        practice={next}
        listen={listen}
        inspect={inspect}
      />
      {!call.turns.length && <p>{copy.empty}</p>}
      <ol ref={list}>
        {rows.map((t) => {
          if ("clips" in t)
            return <AudioClips key={t.id} clips={t.clips} active={you} inspect={inspect} />;
          if (!("speaker" in t))
            return (
              <li key={t.id} className="exchange" data-speaker="marker" data-marker={t.id}>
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
          const visible = attached.filter(
            (n) => call.decisions[n.id]?.state !== "dismiss" && !routinePause(call, n),
          );
          const primary = visible.filter((n) => n === strength || n === next || n === listen);
          const rest = visible.filter((n) => !primary.includes(n));
          const time = format.duration(t.startMs);
          const lead = primary[0];
          const source = blankSource(call, t);
          const uncertain = source === "uncaptioned";
          return (
            <li
              key={t.id}
              className="exchange"
              data-playing={you === t || partner === t}
              data-speaker={uncertain ? "unknown" : t.speaker}
              data-turn={t.id}
            >
              <Button
                variant="plain"
                className="timestamp"
                disabled={!available}
                title={copy.playLine(time)}
                aria-label={copy.playLine(time)}
                onClick={() => {
                  follow.resume();
                  playLine(t);
                }}
              >
                <time dir="ltr">{time}</time>
                <Play />
              </Button>
              <Button
                variant="plain"
                className="spoken"
                title={copy.inspect(time)}
                onClick={() => inspect({ span: t, turn: t, note: lead })}
              >
                <span className="speaker">
                  {source ? copy[source] : speaker[t.speaker]}
                  {t.original !== undefined && <small>{copy.corrected}</small>}
                </span>
                {!uncertain && (
                  <span className="utterance" dir="auto" lang={spokenTag(call.language, t.text)}>
                    <Excerpt
                      text={t.text || copy.missing}
                      quote={lead?.finding?.quote ?? lead?.text}
                    />
                  </span>
                )}
              </Button>
              <div className="marginalia">
                {primary.map((n) => (
                  <Button
                    key={n.id}
                    variant="plain"
                    className="annotation"
                    data-tone={n.kind === "success" ? "good" : "neutral"}
                    onClick={() => inspect({ span: t, turn: t, note: n })}
                  >
                    <span className="note-title">
                      <Play />
                      {label(n)}
                    </span>
                  </Button>
                ))}
                {rest[0] && (
                  <Button
                    variant="link"
                    className="more-notes"
                    data-tone={rest.length === 1 && rest[0].kind === "success" ? "good" : undefined}
                    onClick={() => inspect({ span: t, turn: t, note: rest[0] })}
                  >
                    {rest.length === 1 ? label(rest[0]) : copy.notes}
                    {rest.length > 1 && <span>({format.count(rest.length)})</span>}
                    <ChevronRight />
                  </Button>
                )}
              </div>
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
