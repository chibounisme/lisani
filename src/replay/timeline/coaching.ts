import type { Language } from "../../i18n/messages";
import type { Finding } from "../../records/call";
import { labels } from "./labels";
import type { Note } from "./notes";

const en = {
  request: "Start with what you need, then explain why.",
  answer: "Answer the question first, then add the background.",
  detail: "Add the detail they asked for before you move on.",
  separate: "Give them a chance to respond before you move to the next idea.",
  check: "Before adding more detail, check what they understood.",
  lip_contact: "Your lips appear to come together here.",
  lip_opening: "Your lips appear to open here.",
  jaw: "Your jaw appears to move here.",
  repeat: "You may hear part of a word or a sound more than once here.",
  restart: "You may hear the phrase start again here.",
  stretch: "One sound may last longer here.",
  start: "Listen to the first sound. Did it come out the way you intended?",
  practice: "If you’d like to try again, say this one idea at your own pace.",
};
const ar: typeof en = {
  request: "ابدأ بطلبك ثم اشرح السبب.",
  answer: "أجب عن السؤال أولًا ثم أضف التفاصيل.",
  detail: "اذكر التفصيل الذي سُئلت عنه قبل الانتقال إلى فكرة أخرى.",
  separate: "اترك لمحاورك فرصة للردّ قبل الانتقال إلى الفكرة التالية.",
  check: "قبل أن تضيف تفاصيل أخرى، اسأل محاورك عمّا فهمه.",
  lip_contact: "يبدو أن شفتيك تنطبقان هنا.",
  lip_opening: "يبدو أن شفتيك تنفتحان هنا.",
  jaw: "يبدو أن فكّك يتحرّك هنا.",
  repeat: "قد تسمع تكرار صوت أو جزء من كلمة هنا.",
  restart: "قد تسمع بداية العبارة مرّة أخرى هنا.",
  stretch: "قد تسمع صوتًا ممدودًا هنا.",
  start: "استمع إلى بداية الصوت. هل خرج كما أردت؟",
  practice: "إن أردت المحاولة من جديد، عبّر عن هذه الفكرة على مَهلك.",
};
const tips = { en, ar };

export function observation(note: Note, language: Language) {
  const copy = tips[language];
  const { finding, kind } = note;
  if (finding) {
    const movement = finding.movement;
    if (kind === "movement")
      return movement && movement !== "none" ? copy[movement] : labels[language].movement;
    if (kind === "repeat" || kind === "restart" || kind === "stretch" || kind === "start")
      return copy[kind];
    if (finding.explanation) return finding.explanation;
  }
  return labels[language][kind];
}

export function strategy(finding: Finding | undefined, language: Language, difficult: boolean) {
  const action = finding?.strategy;
  if (finding?.kind === "clarity" && finding.evidenceId && action && action !== "none")
    return tips[language][action];
  if (difficult && !finding?.suggestion) return tips[language].practice;
}
