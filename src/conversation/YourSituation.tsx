import { useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "../i18n/useI18n";
import type { Launch } from "../records/call";
import { Button } from "../ui/Button";
import { PageHeader } from "../ui/PageHeader";
import { containsKey } from "./api";
import { sceneIssue } from "./scenes";

const en = {
  choose: "Use my own situation",
  title: "What’s the situation?",
  listener: "Who are you talking to?",
  person: "My landlord",
  goal: "What do you want to say?",
  example: "I reported a leak last week. I want to agree on a time for the repair.",
  back: "Choose from the list",
  missingScene: "Describe the situation in up to 600 characters.",
  onePerson: "Give one person’s role in up to 120 characters.",
  secret: "Remove any API keys before starting.",
  privacy: "OpenAI receives both fields when you start. You can use a role instead of a name.",
};
const ar: typeof en = {
  choose: "موقف من اختياري",
  title: "ما الموقف الذي تريد أن تتدرّب عليه؟",
  listener: "مع من ستتحدّث؟",
  person: "صاحب المنزل",
  goal: "ماذا تريد أن تقول؟",
  example: "أبلغت عن تسرّب مياه الأسبوع الماضي وأريد الاتفاق على موعد لإصلاحه.",
  back: "اختر من القائمة",
  missingScene: "صِف الموقف في 600 حرف على الأكثر.",
  onePerson: "حدّد صفة شخص واحد في 120 حرفًا على الأكثر.",
  secret: "احذف مفاتيح API قبل البدء.",
  privacy: "عند البدء، تتلقّى OpenAI ما كتبته في الحقلين. يمكنك ذكر صفة الشخص بدلًا من اسمه.",
};
export const situation = { en, ar };

type Props = { start: (launch: Launch) => void; back: () => void };
export function YourSituation({ start, back }: Props) {
  const { language, rehearsal } = useI18n();
  const copy = situation[language];
  const person = useRef<HTMLInputElement>(null);
  const goal = useRef<HTMLTextAreaElement>(null);
  const [issue, report] = useState<ReturnType<typeof sceneIssue>>();
  useLayoutEffect(() => person.current?.focus(), []);

  return (
    <form
      autoComplete="off"
      className="personal-situation"
      onChange={() => report(undefined)}
      onSubmit={(event) => {
        event.preventDefault();
        const listener = person.current?.value.trim() ?? "";
        const situation = goal.current?.value.trim() ?? "";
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
        <input type="text" ref={person} placeholder={copy.person} dir="auto" />
      </label>
      <label className="field">
        {copy.goal}
        <textarea rows={4} ref={goal} placeholder={copy.example} dir="auto" />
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
