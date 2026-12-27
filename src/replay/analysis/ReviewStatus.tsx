import { useI18n } from "../../i18n/useI18n";
import { cancelReview } from "../../insights/review/run";
import type { Call } from "../../records/call";
import { total } from "../../records/intervals";
import { Button } from "../../ui/Button";
import { messages } from "./messages";

export function ReviewStatus({ call, details }: { call: Call; details: () => void }) {
  const { language, format } = useI18n();
  const copy = messages[language];
  const review = call.review;
  if (review?.state === "pending")
    return (
      <>
        <span className="hint" role="status">
          {review.checked.length
            ? copy.progress(format.percent(total(review.checked) / call.durationMs))
            : copy.pending}
        </span>
        <Button variant="link" onClick={() => cancelReview(call.id)}>
          {copy.stop}
        </Button>
      </>
    );
  if (review?.state === "complete" && call.status === "complete") return null;
  return (
    <Button variant="link" onClick={details}>
      {call.previousReview
        ? copy.earlier
        : call.status === "partial"
          ? copy.partial
          : review
            ? copy[review.state]
            : copy.local}
    </Button>
  );
}
