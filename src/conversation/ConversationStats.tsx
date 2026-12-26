import { useState } from "react";
import { benchmark } from "../i18n/benchmark";
import { useI18n } from "../i18n/useI18n";
import { useComparisons } from "../practice/DeliveryStats";
import { type HistoryItem, previousConversation } from "../progress/history";
import { type Benchmark, deliveryRates, dimensions } from "./benchmark";
import { names } from "./partners";
import type { SpokenLanguage } from "./spokenLanguage";

function values(totals: Benchmark, { format, language, timing }: ReturnType<typeof useI18n>) {
  const copy = benchmark[language];
  const { speechShare, gapsPerMinute, pace, pitch, level } = deliveryRates(totals);
  const ending = (value: string | null, n: number) =>
    `${value ?? timing.missing} (${format.count(n)}/${format.count(totals.answers)})`;
  return {
    completed: format.count(totals.answers),
    recording: timing.seconds(totals.recordingMs),
    span: timing.seconds(totals.spanMs),
    speech: timing.seconds(totals.speechMs),
    share: format.percent(speechShare),
    gaps: format.count(totals.gaps),
    gapTime: timing.seconds(totals.gapMs),
    frequency: gapsPerMinute == null ? null : format.decimal(gapsPerMinute),
    pace: pace == null ? null : format.count(pace),
    pitch: ending(pitch == null ? null : copy.semitones(format.decimal(pitch)), totals.pitchTurns),
    level: ending(
      level == null ? null : copy.decibels(`${level > 0 ? "+" : ""}${format.decimal(level)}`),
      totals.endingTurns,
    ),
  } satisfies Record<keyof typeof copy.metrics, string | null>;
}

type Props = {
  totals: Benchmark;
  language: SpokenLanguage;
  exercise: string;
  entries?: HistoryItem[];
  beforeId?: number;
  replayable?: number;
};

export function ConversationStats({
  totals,
  language,
  exercise,
  entries: saved,
  beforeId,
  replayable,
}: Props) {
  const i18n = useI18n();
  const { format, timing, turnModes, languageName, difficultyName } = i18n;
  const copy = benchmark[i18n.language];
  const [open, expand] = useState(false);
  const [confirmed, confirm] = useState(false);
  const loaded = useComparisons(!saved && open);
  const entries = saved ?? loaded;
  const match = previousConversation(totals, exercise, language, entries ?? [], beforeId);
  const personal = exercise === "conversation-personal";
  const previous = personal && !confirmed ? undefined : match?.totals;
  const current = values(totals, i18n);
  const measurements: Record<string, string | null> = current;
  const last: Record<string, string | null> | undefined = previous && values(previous, i18n);
  type Value = string | null | undefined;
  const rows: [string, string, Value, Value][] = [];
  const { outcomes, labels } = copy;
  if (totals.assessment || previous?.assessment) {
    for (const key of dimensions) {
      const a = totals.assessment?.[key];
      const b = previous?.assessment?.[key];
      rows.push([key, copy.ai(outcomes[key]), a && labels[a], b && labels[b]]);
    }
  }
  for (const [id, label] of Object.entries(copy.metrics)) {
    rows.push([id, label, measurements[id], last?.[id]]);
  }
  return (
    <section className="conversation-stats" aria-label={copy.whole}>
      <div className="bar">
        <span>{copy.whole}</span>
        <span aria-hidden="true">·</span>
        <span className="hint">
          {copy.answers(totals.answers)}
          {replayable != null &&
            replayable < totals.answers &&
            ` · ${copy.replayable(format.count(replayable))}`}
        </span>
      </div>

      <details onToggle={(e) => expand(e.currentTarget.open)}>
        <summary>{copy.compareAction}</summary>
        {open && (
          <div className="stats">
            <h2>{copy.benchmark}</h2>
            <p className="hint">{copy.detection(current.share, totals.gaps)}</p>
            <p className="hint">
              {languageName(language)} · <bdi>{names[totals.model]}</bdi>
              {totals.difficulty !== "everyday" && ` · ${difficultyName(totals.difficulty)}`}
              {totals.mode !== "natural" && ` · ${turnModes[totals.mode]}`}
            </p>
            {match &&
              (personal ? (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => confirm(e.target.checked)}
                  />
                  {copy.compare(format.stamp(match.createdMs))}
                </label>
              ) : (
                <p className="hint">{copy.previous(format.stamp(match.createdMs))}</p>
              ))}
            {!entries && <p role="status">{copy.loadError}</p>}
            <table aria-label={copy.benchmark}>
              <thead>
                <tr>
                  <th scope="col">{timing.measure}</th>
                  <th scope="col">{copy.current}</th>
                  {previous && <th scope="col">{timing.previous}</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map(([id, title, value, prior]) =>
                  value == null && prior == null ? null : (
                    <tr key={id}>
                      <th scope="row">{title}</th>
                      <td>
                        <bdi>{value ?? timing.missing}</bdi>
                      </td>
                      {previous && (
                        <td>
                          <bdi>{prior ?? timing.missing}</bdi>
                        </td>
                      )}
                    </tr>
                  ),
                )}
              </tbody>
            </table>
            <p className="hint">{copy.rates(format.decimal(0.4))}</p>
            {language === "English" && current.pace == null && <p className="hint">{copy.pace}</p>}
            <p className="hint">{copy.endings}</p>
          </div>
        )}
      </details>
    </section>
  );
}
