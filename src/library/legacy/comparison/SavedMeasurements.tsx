import { useI18n } from "../../../i18n/useI18n";
import { areas, type Details, type HistoryItem } from "../history";
import { progress } from "../messages/practice";
import { ComparisonNote, DeliveryStats } from "./DeliveryStats";
import { previousAnswer } from "./previous";

export function SavedMeasurements({
  entry,
  entries,
  details,
}: {
  entry: HistoryItem;
  entries: HistoryItem[];
  details: Details | null;
}) {
  const { language, format } = useI18n();
  const copy = progress[language];
  const { questions, levels } = copy;
  const summary = entry.summary;
  const selected = details?.selectedNumber;
  const ratings = areas.filter((area) => summary?.[area]);
  const previous = summary ? previousAnswer(summary, entries, entry.id) : undefined;
  return (
    <>
      {selected && <p className="hint">{copy.aboutAnswer(format.count(selected))}</p>}
      {details?.reflection && (
        <div>
          <h2>{copy.note}</h2>
          <p className="quotation" dir="auto">
            {details.reflection}
          </p>
        </div>
      )}
      <ComparisonNote previous={previous} />
      {summary && ratings.length > 0 && (
        <section aria-label={copy.ratings}>
          <h2>{copy.ratings}</h2>
          <dl className="saved-ratings">
            {ratings.map((area) => (
              <div key={area}>
                <dt>{questions[area]}</dt>
                <dd>
                  <span>{levels[(summary[area] ?? 0) - 1]}</span>
                  {previous?.summary[area] && (
                    <span className="hint block">
                      {copy.previous} · {levels[previous.summary[area] - 1]}
                    </span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {summary?.durationMs != null && <DeliveryStats summary={summary} previous={previous} />}
    </>
  );
}
