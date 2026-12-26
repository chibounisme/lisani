import { useState } from "react";
import { progress } from "../i18n/Progress";
import { useI18n } from "../i18n/useI18n";
import { Button } from "../ui/Button";
import { PageHeader } from "../ui/PageHeader";
import { SegmentedControl } from "../ui/SegmentedControl";
import { useEscape } from "../ui/useEscape";
import type { Ratings } from "./history";

const selfRatings = ["clarity", "findingWords", "ease"] as const;

export function Reflection({
  initial,
  note,
  cancel,
  done,
}: {
  initial: Ratings;
  note?: string;
  cancel: () => void;
  done: (ratings: Ratings, note: string) => void;
}) {
  const { language, actions, fieldDirection } = useI18n();
  const copy = progress[language];
  const [ratings, setRatings] = useState(initial);
  const [text, setText] = useState(note ?? "");
  useEscape(true, cancel);
  return (
    <main className="page">
      <PageHeader step title={copy.reflection} />
      <div className="review">
        <div className="surface settings-group">
          {selfRatings.map((area) => (
            <div className="setting rating" key={area}>
              <span>{copy.questions[area]}</span>
              <SegmentedControl
                label={copy.questions[area]}
                options={copy.levels.map((label, i) => ({ id: String(i + 1), label }))}
                value={String(ratings[area] ?? "")}
                onSelect={(value) =>
                  setRatings({
                    ...ratings,
                    [area]: ratings[area] === Number(value) ? undefined : Number(value),
                  })
                }
              />
            </div>
          ))}
        </div>
        <label className="field">
          {copy.privateNote}
          <textarea
            dir={fieldDirection(text)}
            value={text}
            rows={4}
            maxLength={1800}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <div className="actions justify-end">
          <Button onClick={cancel}>{actions.cancel}</Button>
          <Button variant="primary" onClick={() => done(ratings, text)}>
            {copy.done}
          </Button>
        </div>
      </div>
    </main>
  );
}
