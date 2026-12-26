import type { Ref } from "react";
import { useI18n } from "../../i18n/useI18n";
import { SegmentedControl } from "../../ui/SegmentedControl";
import { progress } from "./messages/practice";
import { review } from "./messages/review";

export type ReviewSection = "feedback" | "answers" | "timing";

export function ReviewSections({
  section,
  select,
}: {
  section: ReviewSection;
  select: (next: ReviewSection) => void;
}) {
  const { language } = useI18n();
  const copy = review[language];
  return (
    <div className="review-sections">
      <SegmentedControl<ReviewSection>
        label={copy.title}
        value={section}
        onSelect={select}
        options={[
          { id: "feedback", label: copy.feedbackTab },
          { id: "answers", label: copy.answersTab },
          { id: "timing", label: progress[language].measurements },
        ]}
      />
    </div>
  );
}

export function AnswerPicker({
  numbers,
  current,
  select,
  ref,
}: {
  numbers: number[];
  current: number;
  select: (n: number) => void;
  ref?: Ref<HTMLDivElement>;
}) {
  const { language, format } = useI18n();
  const copy = review[language];
  if (numbers.length < 2) return null;
  return (
    <div className="answer-choice" ref={ref}>
      <SegmentedControl
        label={copy.answers}
        options={numbers.map((n) => ({ id: String(n), label: copy.answer(format.count(n)) }))}
        value={String(current)}
        onSelect={(value) => select(Number(value))}
      />
    </div>
  );
}
