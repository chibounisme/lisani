import { Play } from "lucide-react";
import { spokenTag } from "../../conversation/spokenLanguage";
import { useI18n } from "../../i18n/useI18n";
import type { Call } from "../../records/call";
import { disputed } from "../../records/summary";
import { Button } from "../../ui/Button";
import { messages } from "../analysis/messages";
import { replay } from "../messages";
import { observation, strategy } from "./coaching";
import { type highlights, locate, type Note, type Selection } from "./notes";

type Props = ReturnType<typeof highlights> & {
  call: Call;
  inspect: (s: Selection) => void;
};

export function Guide({ call, strength, practice, listen, inspect }: Props) {
  const { language, format } = useI18n();
  const copy = replay[language];
  const long =
    call.turns.filter((t) => t.text).length > 8 || call.turns.some((t) => t.text.length > 500);

  function jump(title: string, text: string, selection: Selection, lang?: string) {
    return (
      <Button
        key={title}
        variant="plain"
        className="guide-moment"
        data-tone={selection.note?.kind === "success" ? "good" : undefined}
        onClick={() => inspect({ ...selection, span: selection.turn ?? selection.span })}
      >
        <span className="note-title">
          <Play />
          {title}
          <time dir="ltr">{format.duration(selection.span.startMs)}</time>
        </span>
        <bdi lang={lang}>{text}</bdi>
      </Button>
    );
  }

  function moment(label: string, n?: Note) {
    if (!n) return;
    const selection = locate(call, n, n);
    if (n === practice) {
      const suggestion = n.finding?.suggestion;
      if (suggestion)
        return jump(label, copy.quote(suggestion), selection, spokenTag(call.language, suggestion));
      const advice = strategy(n.finding, language, call.decisions[n.id]?.difficulty === "yes");
      if (advice) return jump(label, advice, selection);
      label = copy.listenAgain;
    }
    const words = n.finding?.quote || n.text;
    if (words && words.length <= 90)
      return jump(label, copy.quote(words), selection, spokenTag(call.language, words));
    const text = observation(n, language);
    return jump(
      label,
      text,
      selection,
      text === n.finding?.explanation ? call.review?.language : undefined,
    );
  }

  const { review } = call;
  function conclusion() {
    if (
      review?.state !== "complete" ||
      call.status !== "complete" ||
      review.findings.some((f) => ["success", "clarity", "wording"].includes(f.kind))
    )
      return;
    for (const key of ["goal", "clarity", "relevance"] as const) {
      const result = review[key];
      if (!result || disputed(call, key)) continue;
      const turn = call.turns.find((t) => t.id === result.turnId && t.speaker === "you");
      if (turn)
        return jump(
          messages[language][key],
          result.reason,
          { span: turn, turn, outcome: key },
          review.language,
        );
    }
  }
  const outcome = conclusion();
  if (!outcome && (!long || !(strength || practice || listen))) return null;
  return (
    <div className="timeline-guide">
      {outcome ?? moment(copy.worked, strength)}
      {long && (practice ? moment(copy.try, practice) : moment(copy.listenAgain, listen))}
    </div>
  );
}
