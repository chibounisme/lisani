import { spokenTag } from "../../conversation/spokenLanguage";
import { outcomes } from "../../i18n/outcomes";
import { useI18n } from "../../i18n/useI18n";
import { type OpenReview, type Outline, reviewerName } from "../../records/call";
import { labels } from "../../replay/timeline/labels";
import { Button } from "../../ui/Button";
import { statsCopy } from "./messages";

type Props = { calls: Outline[]; open: OpenReview };

export function Bookmarks({ calls, open }: Props) {
  const { language, format } = useI18n();
  const { bookmarks: copy, quote } = statsCopy[language];
  return (["difficult", "kept"] as const).map((key) => {
    if (!calls.some((c) => c[key])) return null;
    return (
      <details className="saved-moments" key={key}>
        <summary>{copy[key]}</summary>
        <p>{key === "kept" ? copy.first : copy.context}</p>
        {calls.map((call) => {
          const mark = call[key];
          if (!mark) return null;
          const { id, createdMs, goal, result } = call;
          return (
            <Button
              key={id}
              variant="plain"
              data-entry={`${key}-${id}`}
              onClick={() => open(id, mark.atMs, key)}
            >
              <span>
                <bdi>{format.stamp(createdMs)}</bdi> · <bdi>{format.duration(mark.atMs)}</bdi>
              </span>
              <strong>{labels[language][mark.kind]}</strong>
              {mark.quote && (
                <bdi lang={spokenTag(call.language, mark.quote)}>{quote(mark.quote)}</bdi>
              )}
              {key === "difficult" &&
                result?.state === "complete" &&
                goal &&
                goal !== "insufficient" && (
                  <span>
                    {outcomes[language].goal[goal]} · <bdi>{reviewerName(result.model)}</bdi>
                  </span>
                )}
            </Button>
          );
        })}
      </details>
    );
  });
}
