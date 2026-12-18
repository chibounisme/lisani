import { useEffect, useState } from "react";
import { useI18n } from "../i18n/useI18n";
import { type HistoryItem, history, previousAnswer } from "../progress/history";
import { rates, type Summary } from "./feedback";

const metrics = ["recording", "speech", "share", "gaps", "frequency", "pace"] as const;

function values(summary: Summary, { format, timing }: ReturnType<typeof useI18n>) {
  const { durationMs, speechMs, gaps, wpm } = summary;
  const normalized = rates(summary);
  return {
    recording: durationMs == null ? null : timing.seconds(durationMs),
    speech: speechMs == null ? null : timing.seconds(speechMs),
    share: normalized ? format.percent(normalized.speechShare) : null,
    gaps: gaps == null ? null : format.count(gaps),
    frequency: normalized?.gapsPerMinute == null ? null : format.decimal(normalized.gapsPerMinute),
    pace: wpm == null ? null : timing.paceValue(wpm),
  };
}

type Props = { summary: Summary; previous?: ReturnType<typeof previousAnswer> };

export function ComparisonNote({ previous }: Pick<Props, "previous">) {
  const { format, timing, languageName } = useI18n();
  if (!previous?.summary.language) return null;
  const { language, followUp, exercise } = previous.summary;
  return (
    <p className="hint">
      {timing.comparison(languageName(language), followUp)}{" "}
      <bdi>{format.stamp(previous.createdMs)}</bdi>
      {exercise === "conversation-personal" && timing.personal}
    </p>
  );
}

export function DeliveryStats({ summary, previous }: Props) {
  const i18n = useI18n();
  const { timing } = i18n;
  const current = values(summary, i18n);
  const last = previous && values(previous.summary, i18n);
  return (
    <div className="stats">
      <table aria-label={timing.title}>
        <thead>
          <tr>
            <th scope="col">{timing.measure}</th>
            <th scope="col">{timing.current}</th>
            {last && <th scope="col">{timing.previous}</th>}
          </tr>
        </thead>
        <tbody>
          {metrics.map((metric) => {
            const value = current[metric];
            if (value == null && last?.[metric] == null) return null;
            return (
              <tr key={metric}>
                <th scope="row">{timing[metric]}</th>
                <td>
                  <bdi>{value ?? timing.missing}</bdi>
                </td>
                {last && (
                  <td>
                    <bdi>{last[metric] ?? timing.missing}</bdi>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {current.share && (
        <p className="hint">
          {timing.explanation} {(current.pace || last?.pace) && timing.paceHint}
        </p>
      )}
    </div>
  );
}

export function useComparisons(enabled = true) {
  const [entries, setEntries] = useState<HistoryItem[] | null>([]);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    history.all().then(
      (items) => {
        if (active) setEntries(items);
      },
      () => {
        if (active) setEntries(null);
      },
    );
    return () => {
      active = false;
    };
  }, [enabled]);
  return entries;
}

export function ReviewTiming({ summary }: { summary: Summary }) {
  const { timing } = useI18n();
  const entries = useComparisons();
  const previous = previousAnswer(summary, entries ?? []);
  return (
    <>
      <ComparisonNote previous={previous} />
      <DeliveryStats summary={summary} previous={previous} />
      {!entries && <p role="status">{timing.loadError}</p>}
    </>
  );
}
