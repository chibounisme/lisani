import { useState } from "react";
import { format } from "../i18n/format";
import { timing } from "../i18n/messages";
import { useComparisons } from "../practice/DeliveryStats";
import { type HistoryItem, previousConversation } from "../progress/history";
import { type Benchmark, deliveryRates, dimensions, type Rating } from "./benchmark";
import { names, type Partner } from "./partners";

export const outcomes = {
  clarity: "Message clarity",
  relevance: "Relevance",
  goal: "Goal achieved",
};
export const labels: Record<Rating, string> = {
  yes: "Yes",
  partly: "Partly",
  no: "No",
  insufficient: "Insufficient evidence",
};

const modes = { hold: "Hold to talk", manual: "Take your time", natural: "Natural conversation" };

function values(totals: Benchmark) {
  const { speechShare, gapsPerMinute, pace, pitch, level } = deliveryRates(totals);
  const ending = (value: string | null, n: number) =>
    `${value ?? timing.missing} (${format.count(n)}/${format.count(totals.answers)})`;
  return {
    "Completed answers": format.count(totals.answers),
    "Recorded time": timing.seconds(totals.recordingMs),
    "Time from first to last speech": timing.seconds(totals.spanMs),
    "Speech time": timing.seconds(totals.speechMs),
    "Speech share": format.percent(speechShare),
    "Internal gaps": format.count(totals.gaps),
    "Time in gaps": timing.seconds(totals.gapMs),
    "Gaps per minute": gapsPerMinute == null ? null : format.decimal(gapsPerMinute),
    "Words per minute": pace == null ? null : format.count(pace),
    "Pitch movement at endings": ending(
      pitch == null ? null : `${format.decimal(pitch)} st`,
      totals.pitchTurns,
    ),
    "Ending level change": ending(
      level == null ? null : `${level > 0 ? "+" : ""}${format.decimal(level)} dB`,
      totals.endingTurns,
    ),
  };
}

type Props = {
  totals: Benchmark;
  language: Partner["language"];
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
  const [open, expand] = useState(false);
  const [confirmed, confirm] = useState(false);
  const loaded = useComparisons(!saved && open);
  const entries = saved ?? loaded;
  const match = previousConversation(totals, exercise, language, entries ?? [], beforeId);
  const personal = exercise === "conversation-personal";
  const previous = personal && !confirmed ? undefined : match?.totals;
  const current = values(totals);
  const last: Record<string, string | null> | undefined = previous && values(previous);
  const rows: [string, string | null | undefined, string | null | undefined][] = [];
  if (totals.assessment || previous?.assessment) {
    for (const key of dimensions) {
      const a = totals.assessment?.[key];
      const b = previous?.assessment?.[key];
      rows.push([`AI · ${outcomes[key]}`, a && labels[a], b && labels[b]]);
    }
  }
  for (const [label, value] of Object.entries(current)) {
    rows.push([label, value, last?.[label]]);
  }
  return (
    <section className="conversation-stats" aria-label="Whole conversation">
      <div className="bar">
        <h2>Whole conversation</h2>
        <span className="hint">
          {format.count(totals.answers)} {totals.answers === 1 ? "answer" : "answers"}
          {replayable != null &&
            replayable < totals.answers &&
            ` · ${format.count(replayable)} available to replay`}
        </span>
      </div>
      <p className="hint">
        {current["Speech share"]} detected speech · {format.count(totals.gaps)}{" "}
        {totals.gaps === 1 ? "internal gap" : "internal gaps"}
      </p>
      <details onToggle={(e) => expand(e.currentTarget.open)}>
        <summary>Conversation benchmark</summary>
        {open && (
          <div className="stats">
            <p className="hint">
              {language} · {names[totals.model]} · {totals.difficulty} · {modes[totals.mode]}
            </p>
            {match &&
              (personal ? (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => confirm(e.target.checked)}
                  />
                  Compare with {format.stamp(match.createdMs)} · Same task and goal
                </label>
              ) : (
                <p className="hint">Previous conversation · {format.stamp(match.createdMs)}</p>
              ))}
            {!entries && <p role="status">Couldn’t load previous conversations.</p>}
            <table aria-label="Conversation benchmark">
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  <th scope="col">This conversation</th>
                  {previous && <th scope="col">Previous</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map(([title, value, prior]) =>
                  value == null && prior == null ? null : (
                    <tr key={title}>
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
            <p className="hint">
              Rates use the time from first to last detected speech in each answer. Gaps last at
              least {format.decimal(0.4)} seconds. Partner speech and time between answers are
              excluded.
            </p>
            {language === "English" && current["Words per minute"] == null && (
              <p className="hint">
                Pace needs an English transcript for every answer, at least eight words in total and
                five seconds from first to last speech across answers.
              </p>
            )}
            <p className="hint">
              Endings show average pitch movement in semitones (st) and level change relative to
              earlier speech. Counts show how many answers could be measured. A weak signal or a
              microphone change can leave an ending unavailable.
            </p>
          </div>
        )}
      </details>
    </section>
  );
}
