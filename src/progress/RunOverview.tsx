import { FileText, NotebookText, Volume2 } from "lucide-react";
import { benchmark } from "../i18n/benchmark";
import { progress } from "../i18n/Progress";
import { runOverview } from "../i18n/runOverview";
import { useI18n } from "../i18n/useI18n";
import { rates } from "../practice/feedback";
import { ListRow } from "../ui/ListRow";
import { Statistics } from "../ui/Statistics";
import { type HistoryItem, title } from "./history";

function measurements(item: HistoryItem) {
  const { summary } = item;
  // Conversation totals already include the selected answer.
  if (summary?.conversation) {
    const { answers, recordingMs, speechMs } = summary.conversation;
    return { item, answers, recordingMs, speechMs };
  }
  const duration = summary?.durationMs;
  const recordingMs = duration && duration > 0 && Number.isFinite(duration) ? duration : 0;
  const speechMs = summary && rates(summary) ? summary.speechMs : null;
  return { item, answers: speechMs ? 1 : 0, recordingMs, speechMs: speechMs ?? 0 };
}

type Props = {
  entries: HistoryItem[];
  onSelect: (item: HistoryItem, index: number, button: HTMLButtonElement) => void;
};

export function RunOverview({ entries, onSelect }: Props) {
  const { language, languageName, format } = useI18n();
  const copy = runOverview[language];
  const saved = progress[language];
  const stats = benchmark[language];
  const runs = entries.map(measurements);
  const total = format.number(runs.length);
  let recorded = 0;
  let speech = 0;
  let answers = 0;
  let timed = 0;
  let measured = 0;
  for (const run of runs) {
    recorded += run.recordingMs;
    speech += run.speechMs;
    answers += run.answers;
    if (run.recordingMs) timed++;
    if (run.answers) measured++;
  }
  function time(ms: number) {
    if (!ms) return "—";
    return ms < 1000 ? copy.short : format.duration(ms);
  }
  const metrics: [string, string][] = [
    [copy.saved, total],
    [copy.measured, format.number(answers)],
    [stats.metrics.recording, time(recorded)],
    [copy.speech, time(speech)],
  ];
  return (
    <>
      <section className="run-overview" aria-label={copy.overview}>
        <Statistics items={metrics} />
        {measured < runs.length && (
          <p className="hint">
            {!timed
              ? copy.missing
              : runs.length === 1
                ? copy.unmeasured
                : copy.coverage(format.number(timed), format.number(measured), total)}
          </p>
        )}
      </section>
      <div className="run-heading bar">
        <h2>{copy.history}</h2>
        <span className="hint">{copy.newest}</span>
      </div>
      <div className="surface row-list">
        {runs.map(({ item, answers, recordingMs }, index) => {
          const { summary } = item;
          const name = [
            title(item, language),
            !summary?.conversation && summary?.followUp && saved.followUp,
            item.hasReview && item.listener && `\u2068${item.listener}\u2069`,
          ];
          const detail = [
            format.stamp(item.createdMs),
            summary?.language && languageName(summary.language),
            answers && stats.answers(answers),
          ];
          return (
            <ListRow
              key={item.id}
              id={`practice-${item.id}`}
              title={name.filter(Boolean).join(" · ")}
              detail={detail.filter(Boolean).join(" · ")}
              indicators={
                <>
                  {!!recordingMs && (
                    <span className="hint">
                      <bdi>{time(recordingMs)}</bdi>
                    </span>
                  )}
                  {item.hasReview && (
                    <NotebookText aria-label={copy.scene}>
                      <title>{copy.scene}</title>
                    </NotebookText>
                  )}
                  {item.hasAudio && (
                    <Volume2 aria-label={saved.audio}>
                      <title>{saved.audio}</title>
                    </Volume2>
                  )}
                  {item.hasText && (
                    <FileText aria-label={saved.text}>
                      <title>{saved.text}</title>
                    </FileText>
                  )}
                </>
              }
              onSelect={(button) => onSelect(item, index, button)}
            />
          );
        })}
      </div>
    </>
  );
}
