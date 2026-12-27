import { useState } from "react";
import { listenerName } from "../../conversation/scenarios";
import { spokenTag } from "../../conversation/spokenLanguage";
import { practice } from "../../i18n/practice";
import { matches } from "../../i18n/search";
import { useI18n } from "../../i18n/useI18n";
import type { Call } from "../../records/call";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { replay } from "../messages";
import { labels } from "./labels";
import { locate, type Note, type Selection } from "./notes";
import { blankSource } from "./rows";

const en = {
  name: "Find a moment",
  query: "Search the conversation",
  show: "Show",
  transcript: "Both speakers",
  speech: "How you spoke",
  meaning: "What you said",
  kept: "Moments you kept",
  hidden: "Dismissed",
  none: "No matching moments.",
};
const ar: typeof en = {
  name: "البحث عن لحظة",
  query: "ابحث في المحادثة",
  show: "عرض",
  transcript: "كلا المتحدّثين",
  speech: "كيف تكلّمت",
  meaning: "ماذا قلت",
  kept: "لحظات احتفظت بها",
  hidden: "ما تجاهلته",
  none: "لا توجد لحظات مطابقة.",
};
export const searchCopy = { en, ar };

const filters = ["transcript", "speech", "meaning", "kept", "hidden"] as const;
type View = (typeof filters)[number];
type Props = { call: Call; notes: Note[]; close: () => void; choose: (item: Selection) => void };
function selected(call: Call, note: Note, view: View) {
  const state = call.decisions[note.id]?.state;
  if (view === "hidden") return state === "dismiss";
  if (view === "kept") return state === "keep";
  if (state === "dismiss" || note.kind === "manual") return false;
  const content = ["success", "clarity", "wording"].includes(note.kind);
  return view === "meaning" ? content : !content;
}

export function FindMoment({ call, notes, close, choose }: Props) {
  const { language, format, actions, fieldDirection } = useI18n();
  const copy = searchCopy[language];
  const [query, write] = useState("");
  const [view, show] = useState<View>("transcript");
  const speaker = practice[language];
  const listener = listenerName(call.scene, language, speaker.partner);
  const match = matches(query);
  const entries: Selection[] =
    view === "transcript"
      ? call.turns.map((turn) => ({ turn, span: turn }))
      : notes.filter((note) => selected(call, note, view)).map((n) => locate(call, n, n));
  const rows = entries.flatMap((item) => {
    const { turn, note } = item;
    const source = blankSource(call, turn);
    const text = source ? replay[language][source] : turn?.text;
    return match([text, note?.finding?.explanation, note && labels[language][note.kind]].join(" "))
      ? [{ item, source } as const]
      : [];
  });
  return (
    <Dialog title={copy.name} onClose={close}>
      <div className="find-moment">
        <input
          dir={fieldDirection(query)}
          value={query}
          type="search"
          aria-label={copy.query}
          placeholder={copy.query}
          onChange={(event) => write(event.target.value)}
        />
        <select
          value={view}
          aria-label={copy.show}
          onChange={(event) => show(event.target.value as View)}
        >
          {filters.map((filter) => (
            <option key={filter} value={filter}>
              {copy[filter]}
            </option>
          ))}
        </select>
        <ol key={query + view}>
          {rows.map(({ item, source }) => {
            const { turn, note, span } = item;
            const who = source
              ? replay[language][source]
              : turn?.speaker === "you"
                ? speaker.you
                : listener;
            const text = note?.finding?.quote || note?.text || turn?.text;
            return (
              <li key={note?.id ?? turn?.id}>
                <Button variant="plain" onClick={() => choose(item)}>
                  <span>
                    <time dir="ltr">{format.precise(span.startMs)}</time>{" "}
                    {note ? labels[language][note.kind] : who}
                  </span>
                  {text ? (
                    <bdi lang={spokenTag(call.language, text)}>{text}</bdi>
                  ) : turn && !note && source !== "uncaptioned" ? (
                    replay[language].missing
                  ) : null}
                </Button>
              </li>
            );
          })}
        </ol>
        {!rows.length && <p role="status">{copy.none}</p>}
      </div>
      <div className="actions">
        <Button onClick={close}>{actions.cancel}</Button>
      </div>
    </Dialog>
  );
}
