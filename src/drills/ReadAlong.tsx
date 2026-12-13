import { CircleCheck } from "lucide-react";
import { Fragment, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { format } from "../i18n/format";
import { hasNonLatinText } from "../practice/feedback";
import type { Answer } from "../practice/useAnswers";
import { align, passageWords } from "./alignment";
import type { Attempt } from "./modes";
import "../styles/read-along.css";

export function passageText(text: string) {
  return text.replaceAll(" / ", " ");
}

type Props = {
  line: string;
  transcript: string | null;
  final?: boolean;
  previous?: string;
};

function Progress({
  count,
  total,
  previous,
  final,
}: {
  count: number;
  total: number;
  previous?: number;
  final: boolean;
}) {
  const complete = count === total;
  return (
    <div className="reading-progress">
      <progress
        aria-label="Words matched"
        value={count}
        max={total}
        aria-valuenow={count}
        aria-valuemax={total}
      />
      <span>
        {complete && <CircleCheck aria-hidden="true" />}
        <bdi dir="ltr">
          {format.count(count)} / {format.count(total)}
          {final && " matched"}
        </bdi>
      </span>
      {previous !== undefined && <bdi dir="ltr">{format.count(previous)} last time</bdi>}
    </div>
  );
}

export function ReadAlong({ line, transcript, final = false, previous }: Props) {
  const words = useMemo(() => passageWords(line), [line]);
  const track = useMemo(
    () =>
      transcript !== null && words.length && !hasNonLatinText(transcript)
        ? align(words, transcript)
        : null,
    [words, transcript],
  );
  const before = useMemo(
    () => (previous ? align(words, previous).matched.size : undefined),
    [words, previous],
  );
  const marker = useRef<HTMLSpanElement>(null);
  const [scrollable, setScrollable] = useState(false);
  const measure = useCallback((passage: HTMLElement | null) => {
    if (!passage) return;
    const observer = new ResizeObserver(() =>
      setScrollable(passage.scrollHeight > passage.clientHeight),
    );
    observer.observe(passage);
    return () => observer.disconnect();
  }, []);
  const next = final ? undefined : track?.next;
  const scrollIndex = next === words.length ? words.length - 1 : next;
  useLayoutEffect(() => {
    if (next === undefined) return;
    const target = marker.current;
    const box = target?.closest(".reading-line");
    if (!target || !box || box.scrollHeight <= box.clientHeight) return;
    const word = target.getBoundingClientRect();
    const bounds = box.getBoundingClientRect();
    if (word.top < bounds.top || word.bottom > bounds.bottom)
      box.scrollTop += word.top - bounds.top - (bounds.height - word.height) / 2;
  }, [next]);
  return (
    <>
      <section
        ref={measure}
        className="reading-line"
        dir="auto"
        aria-label="Reading passage"
        tabIndex={scrollable ? 0 : undefined}
      >
        <span aria-hidden="true">
          {track
            ? words.map((word, i) => {
                const end = word.start + word.text.length;
                const current = i === next;
                const state = track.matched.has(i)
                  ? "heard"
                  : current
                    ? "next"
                    : final
                      ? "check"
                      : undefined;
                return (
                  <Fragment key={word.start}>
                    {i === 0 && line.slice(0, word.start)}
                    <span data-word={state} ref={i === scrollIndex ? marker : undefined}>
                      {word.text}
                    </span>
                    {line.slice(end, words[i + 1]?.start)}
                  </Fragment>
                );
              })
            : line}
        </span>
        <span className="visually-hidden">{passageText(line)}</span>
      </section>
      {track && (
        <Progress total={words.length} count={track.matched.size} final={final} previous={before} />
      )}
      {final && track && track.matched.size < words.length && (
        <p className="hint">Listen back to the underlined words. Lisani may have missed them.</p>
      )}
    </>
  );
}

function recognized(answer?: Answer) {
  if (
    !answer?.take ||
    answer.pending ||
    answer.source ||
    answer.signal !== "usable" ||
    !answer.segments.length ||
    hasNonLatinText(answer.text)
  )
    return;
  return answer.text;
}

export function ReadingResult({
  entry,
  answer,
  previous,
}: {
  entry: Attempt;
  answer: Answer;
  previous?: Answer;
}) {
  const line = entry.turn.line;
  const text = recognized(answer);
  if (!line || !text || hasNonLatinText(line) || !passageWords(line).length) return null;
  return (
    <div className="reading-card reading-result glass">
      <ReadAlong
        line={entry.marks?.shown ? entry.marks.line : passageText(line)}
        transcript={text}
        final
        previous={recognized(previous)}
      />
    </div>
  );
}
