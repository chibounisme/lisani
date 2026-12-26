import { messages } from "../../i18n/messages";
import { outcomes } from "../../i18n/outcomes";

const en = {
  scene: "Scenario and spoken language",
  reviewer: "Compare calls reviewed by",
  focus: "What to compare",
  headings: {
    goal: "Your goal",
    clarity: "Clarity",
    delivery: "Delivery",
    ease: "My experience",
  },
  measure: "What to measure",
  pauses: "Pauses",
  pace: "Speaking pace",
  goal: outcomes.en.goal,
  clarity: outcomes.en.clarity,
  ease: messages.en.ease,
  insight: {
    goal: (n: string, total: string) => `You met your goal in ${n} of ${total} calls.`,
    clarity: (n: string, total: string) =>
      `Your point came through clearly in ${n} of ${total} calls.`,
    ease: (n: string, total: string) => `Speaking felt comfortable in ${n} of ${total} calls.`,
    delivery: (median: string) => `Your median was ${median} pauses per minute.`,
    pace: (median: string) => `Your median pace was about ${median} words per minute.`,
  },
  unit: (value: string) => `${value} pauses/min`,
  words: (value: string) => `About ${value} words/min`,
  estimate: "Estimated from captions and audio timing",
  span: (value: string) => `${value} measured`,
  coverage: (used: string, possible: string) =>
    possible === "1" ? "One matching call" : `${used} of ${possible} matching calls`,
  measured: "Measured on this device",
  personal: "Your own answers",
  examples: "Examples from your calls",
  more: "Show all calls",
  less: "Show fewer calls",
  previous: "Previous",
  earlier: "Earlier",
  latest: "Latest",
  jump: (time: string) => `Open at ${time}`,
  single: "One example so far",
  none: "No examples yet",
  missing: {
    goal: "This needs a completed review with a specific goal and a supporting moment.",
    clarity: "This needs a completed review with a clear example of what the listener understood.",
    delivery: "Your measured replies need to total at least five seconds in one call.",
    pace: "Estimates need a complete reply with at least eight words and five seconds of clear audio in one supported language.",
    ease: "After a call, you can say how speaking felt in Private reflection.",
  },
  noData: "Practise a scenario twice to compare calls",
  needLanguage:
    "Compare completed calls with the same situation, partner and spoken language. You can check the language in Call details.",
  why: "How calls are counted",
  rules:
    "Each completed call counts once. Retries and older exercises stay in History. For multilingual calls, choose the same combination in Call details.",
  reviews:
    "Only complete reviews from the same model and review version count. Calls without enough evidence are left out.",
  calculation:
    "Each call has equal weight. We count pauses of at least 0.4 seconds within a reply. A pause can be time to think.",
  paceRule:
    "We divide the words in eligible replies by their total speaking time, including pauses within each reply. Each example comes close to that call’s pace. Captions can miss repetitions. There’s no target pace.",
  own: "Only calls where you answered “How did speaking feel?” count.",
  time: "Time in saved calls",
};

const arabicPlural = new Intl.PluralRules("ar");
function callsInArabic(total: string) {
  if (total === "1") return "مكالمة واحدة";
  if (total === "2") return "مكالمتين";
  const plural = arabicPlural.select(Number(total.replaceAll(",", ""))) === "few";
  return `${total} ${plural ? "مكالمات" : "مكالمة"}`;
}

const ar: typeof en = {
  scene: "الموقف ولغة الحديث",
  reviewer: "نموذج المراجعة للمقارنة",
  focus: "ما تريد مقارنته",
  headings: { goal: "تحقيق الهدف", clarity: "الوضوح", delivery: "طريقة الكلام", ease: "تجربتي" },
  measure: "ما تريد قياسه",
  pauses: "الوقفات",
  pace: "وتيرة الكلام",
  goal: outcomes.ar.goal,
  clarity: outcomes.ar.clarity,
  ease: messages.ar.ease,
  insight: {
    goal: (n, total) => `حقّقت هدفك في ${n} من أصل ${callsInArabic(total)}.`,
    clarity: (n, total) => `وصلت فكرتك بوضوح في ${n} من أصل ${callsInArabic(total)}.`,
    ease: (n, total) => `كان الكلام مريحًا لك في ${n} من أصل ${callsInArabic(total)}.`,
    delivery: (median) => `بلغ وسيط عدد الوقفات ${median} في الدقيقة.`,
    pace: (median) => `بلغ وسيط وتيرة كلامك نحو ${median} كلمة في الدقيقة.`,
  },
  unit: (value) => `${value} وقفة/دقيقة`,
  words: (value) => `نحو ${value} كلمة في الدقيقة`,
  estimate: "تقدير من النصّ وتوقيت الصوت",
  span: (value) => `مدة القياس ${value}`,
  coverage: (used, possible) =>
    possible === "1"
      ? "مكالمة واحدة مطابقة"
      : `${used} من أصل ${callsInArabic(possible)} ${possible === "2" ? "مطابقتين" : "مطابقة"}`,
  measured: "قياس على هذا الجهاز",
  personal: "إجاباتك الشخصية",
  examples: "أمثلة من مكالماتك",
  more: "عرض كل المكالمات",
  less: "عرض مكالمات أقلّ",
  previous: "السابقة",
  earlier: "مكالمة أسبق",
  latest: "الأخيرة",
  jump: (time) => `عرض المقطع عند ${time}`,
  single: "مثال واحد حتى الآن",
  none: "لا توجد أمثلة بعد",
  missing: {
    goal: "تحتاج المقارنة إلى مراجعة مكتملة بهدف محدّد ومقطع يُبيّن ما جرى.",
    clarity: "تحتاج المقارنة إلى مراجعة مكتملة بمثال واضح على ما فهمه المستمع.",
    delivery: "يلزم أن يبلغ مجموع مدّة ردودك القابلة للقياس خمس ثوانٍ على الأقل في مكالمة واحدة.",
    pace: "يحتاج التقدير إلى ردّ كامل بلغة واحدة مدعومة فيه ثماني كلمات على الأقل وخمس ثوانٍ من الصوت الواضح.",
    ease: "يمكنك بعد المكالمة وصف شعورك أثناء الكلام في «ملاحظة خاصة».",
  },
  noData: "تدرّب على الموقف مرتين لمقارنة المكالمات",
  needLanguage:
    "تشمل المقارنة المكالمات المكتملة التي تتطابق في الموقف والمحاور ولغة الحديث. يمكنك التحقّق من اللغة في تفاصيل المكالمة.",
  why: "كيف تُحتسب المكالمات؟",
  rules:
    "تُحتسب كل مكالمة مكتملة مرة واحدة. تبقى المحاولات الإضافية والتدريبات السابقة في السجلّ. لمقارنة مكالمات بأكثر من لغة، حدّد اللغات نفسها في تفاصيل المكالمة.",
  reviews: "تُحتسب المراجعات المكتملة بالنموذج نفسه وإصدار المراجعة نفسه، إذا توفّرت أدلّة كافية.",
  calculation:
    "لكل مكالمة الوزن نفسه. يشمل المعدّل الوقفات التي تدوم 0.4 ثانية أو أكثر داخل إجاباتك المُقاسة. قد تتوقّف للتفكير.",
  paceRule:
    "نقسم عدد الكلمات في نصوص الردود القابلة للقياس على مجموع مدّتها من أول صوت إلى آخره، بما في ذلك الوقفات. يفتح المثال ردًّا قريبًا من هذه الوتيرة. قد يغفل النصّ بعض التكرار. لا توجد سرعة مطلوب بلوغها.",
  own: "تُحتسب فقط المكالمات التي أجبت بعدها عن سؤال «كيف كان الكلام هذه المرّة؟».",
  time: "الوقت في المكالمات المحفوظة",
};

export const statsCopy = { en, ar };
