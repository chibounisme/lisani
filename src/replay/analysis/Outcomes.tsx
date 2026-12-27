import { Play } from "lucide-react";
import { spokenTag } from "../../conversation/spokenLanguage";
import { outcomes } from "../../i18n/outcomes";
import { useI18n } from "../../i18n/useI18n";
import { wholeCall } from "../../insights/review/coverage";
import { update } from "../../records/archive";
import type { Call } from "../../records/call";
import { disputed } from "../../records/summary";
import { Button } from "../../ui/Button";
import { replay } from "../messages";
import type { Selection } from "../timeline/notes";
import { messages } from "./messages";

type Props = { call: Call; inspect: (s: Selection) => void };

export function CitedOutcome({ call, item }: { call: Call; item: Selection }) {
  const { language } = useI18n();
  const { outcome, turn } = item;
  const review = call.review;
  const value = outcome && review?.[outcome];
  if (
    !outcome ||
    !value ||
    !wholeCall(call, review) ||
    value.rating === "insufficient" ||
    value.turnId !== turn?.id ||
    disputed(call, outcome)
  )
    return <h2>{replay[language].listenAgain}</h2>;
  return (
    <>
      <h2>{messages[language][outcome]}</h2>
      {value.rating === "yes" ? (
        <p dir="auto" lang={review.language}>
          {value.reason}
        </p>
      ) : (
        <p>{outcomes[language][outcome][value.rating]}</p>
      )}
    </>
  );
}

export function Outcomes({ call, inspect }: Props) {
  const { language, format } = useI18n();
  const copy = messages[language];
  const review = call.previousReview ?? call.review;
  if (!wholeCall(call, review)) return null;
  if (!review.goal && !review.clarity && !review.relevance && !review.findings.length)
    return <p>{copy.unverified}</p>;
  return (
    <div>
      {(["goal", "clarity", "relevance"] as const).map((key) => {
        const value = review[key];
        const turn = call.turns.find((t) => t.id === value?.turnId);
        if (!value || value.rating === "insufficient" || !turn) return null;
        const challenged = disputed(call, key);
        return (
          <div key={key} className="verdict">
            <div className="outcome">
              <h3>{copy[key]}</h3>
              <span>{challenged ? copy.disputed : outcomes[language][key][value.rating]}</span>
            </div>
            {value.rating === "yes" ? (
              <p dir="auto" lang={review.language}>
                {value.reason}
              </p>
            ) : (
              <p>
                {replay[language].theirReply}{" "}
                <bdi lang={spokenTag(call.language, value.reason)}>
                  {replay[language].quote(value.reason)}
                </bdi>
              </p>
            )}
            <Button
              variant="link"
              onClick={() => inspect({ span: turn, turn, outcome: challenged ? undefined : key })}
            >
              <Play />
              <bdi dir="ltr">{format.duration(turn.startMs)}</bdi>
            </Button>
            <Button
              variant="quiet"
              onClick={() =>
                update(call.id, {
                  decisions: {
                    ...call.decisions,
                    [`verdict-${key}`]: { state: challenged ? undefined : "dismiss" },
                  },
                })
              }
            >
              {challenged ? copy.undowrong : copy.wrong}
            </Button>
          </div>
        );
      })}
    </div>
  );
}
