import { ArrowRight } from "lucide-react";
import { useRef } from "react";
import { SituationField } from "../conversation/SceneFields";
import { situationIssue } from "../conversation/scenes";
import { callMessages } from "../i18n/conversation";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { PageHeader } from "../ui/PageHeader";

type Props = {
  situation: string;
  change: (text: string) => void;
  review: () => void;
};

export function Today({ situation, change, review }: Props) {
  const { language, rehearsal } = useI18n();
  const copy = callMessages[language];
  const field = useRef<HTMLTextAreaElement>(null);
  const issue = situationIssue(situation);
  return (
    <div className="today">
      <PageHeader title={rehearsal.question} />
      <div className="rehearsal">
        <div className="composer surface">
          <SituationField ref={field} value={situation} change={change} />
          <div className="bar">
            <button
              type="button"
              className="primary prominent"
              disabled={issue === "secret"}
              onClick={() => (issue ? field.current?.focus() : review())}
            >
              {copy.reviewScene} <ArrowRight />
            </button>
          </div>
        </div>
        {issue && situation.trim() && <p role="alert">{copy[issue]}</p>}
      </div>
    </div>
  );
}

export function Offline() {
  const copy = shell[useI18n().language];
  return (
    <div className="today">
      <PageHeader title={copy.offline} />
      <p>{copy.reconnect}</p>
      <p>{copy.available}</p>
    </div>
  );
}
