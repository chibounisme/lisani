import { useLayoutEffect, useRef, useState } from "react";
import { situation } from "../i18n/conversation";
import { useI18n } from "../i18n/useI18n";
import type { Launch } from "../records/call";
import { Button } from "../ui/Button";
import { PageHeader } from "../ui/PageHeader";
import { containsKey } from "./api";
import { sceneIssue } from "./scenes";

type Props = { start: (launch: Launch) => void; back: () => void };
export function YourSituation({ start, back }: Props) {
  const { language, rehearsal, fieldDirection } = useI18n();
  const copy = situation[language];
  const person = useRef<HTMLInputElement>(null);
  const goal = useRef<HTMLTextAreaElement>(null);
  const [personText, setPerson] = useState("");
  const [goalText, setGoal] = useState("");
  const [issue, report] = useState<ReturnType<typeof sceneIssue>>();
  useLayoutEffect(() => person.current?.focus(), []);

  return (
    <form
      autoComplete="off"
      className="personal-situation"
      onChange={() => report(undefined)}
      onSubmit={(event) => {
        event.preventDefault();
        const listener = personText.trim();
        const situation = goalText.trim();
        const scene = { listener, situation };
        const issue = sceneIssue(scene);
        if (issue) {
          report(issue);
          const field = issue === "onePerson" || containsKey(listener) ? person : goal;
          field.current?.focus();
          return;
        }
        start({ title: listener, scene });
      }}
    >
      <PageHeader title={copy.title} />
      <label className="field">
        {copy.listener}
        <input
          type="text"
          ref={person}
          placeholder={copy.person}
          dir={fieldDirection(personText)}
          value={personText}
          onChange={(event) => setPerson(event.target.value)}
        />
      </label>
      <label className="field">
        {copy.goal}
        <textarea
          rows={4}
          ref={goal}
          placeholder={copy.example}
          dir={fieldDirection(goalText)}
          value={goalText}
          onChange={(event) => setGoal(event.target.value)}
        />
      </label>
      {issue && <p role="alert">{copy[issue]}</p>}
      <p className="hint">{copy.privacy}</p>
      <div className="practice-actions">
        <Button variant="link" onClick={back}>
          {copy.back}
        </Button>
        <Button type="submit" variant="primary">
          {rehearsal.start}
        </Button>
      </div>
    </form>
  );
}
