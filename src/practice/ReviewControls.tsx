import type { Ref } from "react";
import { progress } from "../i18n/Progress";
import { review } from "../i18n/review";
import { useI18n } from "../i18n/useI18n";
import { SegmentedControl } from "../ui/SegmentedControl";

export type ReviewSection = "feedback" | "answers" | "timing";

export function ReviewSections({
  section,
  select,
  saved = false,
  editing = false,
}: {
  section: ReviewSection;
  select: (next: ReviewSection) => void;
  saved?: boolean;
  editing?: boolean;
}) {
  const { language } = useI18n();
  const copy = review[language];
  return (
    <div className="review-sections">
      <SegmentedControl<ReviewSection>
        disabled={editing}
        label={copy.title}
        value={section}
        onSelect={select}
        options={[
          { id: "feedback", label: copy.feedbackTab },
          { id: "answers", label: copy.answersTab },
          { id: "timing", label: saved ? progress[language].measurements : copy.timing },
        ]}
      />
    </div>
  );
}

export function AnswerPicker({
  numbers,
  current,
  select,
  editing = false,
  ref,
}: {
  numbers: number[];
  current: number;
  select: (n: number) => void;
  editing?: boolean;
  ref?: Ref<HTMLDivElement>;
}) {
  const { language, format } = useI18n();
  const copy = review[language];
  if (numbers.length < 2) return null;
  return (
    <div className="answer-choice" ref={ref}>
      <SegmentedControl
        disabled={editing}
        label={copy.answers}
        options={numbers.map((n) => ({ id: String(n), label: copy.answer(format.count(n)) }))}
        value={String(current)}
        onSelect={(value) => select(Number(value))}
      />
    </div>
  );
}
