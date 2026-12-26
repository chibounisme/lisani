import { arabicCount } from "./counts";
import { formats } from "./format";

const en = {
  outcomes: {
    clarity: "Message clarity",
    relevance: "Relevance",
    goal: "Goal achieved",
  },
  labels: {
    yes: "Yes",
    partly: "Partly",
    no: "No",
    insufficient: "Insufficient evidence",
  },
  metrics: {
    completed: "Completed answers",
    recording: "Recorded time",
    span: "Time from first to last speech",
    speech: "Speech time",
    share: "Speech share",
    gaps: "Internal gaps",
    gapTime: "Time in gaps",
    frequency: "Gaps per minute",
    pace: "Words per minute",
    pitch: "Pitch movement at endings",
    level: "Ending level change",
  },
  semitones: (value: string) => `${value} st`,
  decibels: (value: string) => `${value} dB`,
  ai: (label: string) => `AI · ${label}`,
  whole: "Whole conversation",
  answers: (n: number) => `${formats.en.count(n)} ${n === 1 ? "answer" : "answers"}`,
  replayable: (count: string) => `${count} available to replay`,
  detection: (share: string, n: number) =>
    `${share} detected speech · ${formats.en.count(n)} ${n === 1 ? "internal gap" : "internal gaps"}`,
  benchmark: "Comparison",
  compareAction: "Compare",
  compare: (date: string) => `Compare with ${date} · Same task and goal`,
  previous: (date: string) => `Previous conversation · ${date}`,
  loadError: "Couldn’t load previous conversations.",
  current: "This conversation",
  rates: (threshold: string) =>
    `Rates use the time from first to last detected speech in each answer. Gaps last at least ${threshold} seconds. Partner speech and time between answers are excluded.`,
  pace: "Pace needs an English transcript for every answer, at least eight words in total and five seconds from first to last speech across answers.",
  endings:
    "Endings show average pitch movement in semitones (st) and level change relative to earlier speech. Counts show how many answers could be measured. A weak signal or a microphone change can leave an ending unavailable.",
};

const ar: typeof en = {
  outcomes: {
    clarity: "وضوح الرسالة",
    relevance: "الصلة بالموضوع",
    goal: "تحقيق الهدف",
  },
  labels: {
    yes: "نعم",
    partly: "جزئيًا",
    no: "لا",
    insufficient: "الأدلة غير كافية",
  },
  metrics: {
    completed: "الإجابات المكتملة",
    recording: "مدة التسجيل",
    span: "المدة بين بداية الكلام ونهايته",
    speech: "مدة الكلام",
    share: "نسبة الكلام",
    gaps: "التوقفات أثناء الكلام",
    gapTime: "مدة التوقفات",
    frequency: "التوقفات في الدقيقة",
    pace: "الكلمات في الدقيقة",
    pitch: "تغيّر طبقة الصوت عند النهايات",
    level: "تغيّر مستوى الصوت عند النهايات",
  },
  semitones: (value) => `${value} نصف نغمة`,
  decibels: (value) => `${value} ديسيبل`,
  ai: (label) => `الذكاء الاصطناعي · ${label}`,
  whole: "المحادثة كاملة",
  answers: (n) =>
    arabicCount(n, {
      one: "إجابة واحدة",
      two: "إجابتان",
      few: "إجابات",
      many: "إجابة",
      other: "إجابة",
    }),
  replayable: (count) => `المتاح للتشغيل ${count}`,
  detection: (share, n) =>
    `نسبة الكلام المرصود ${share} · عدد التوقفات أثناء الكلام ${formats.ar.count(n)}`,
  benchmark: "المقارنة",
  compareAction: "قارن",
  compare: (date) => `المقارنة مع ${date} · نفس المهمة والهدف`,
  previous: (date) => `المحادثة السابقة · ${date}`,
  loadError: "تعذّر تحميل المحادثات السابقة.",
  current: "هذه المحادثة",
  rates: (threshold) =>
    `تُحسب المعدلات من بداية الكلام المرصود حتى نهايته في كل إجابة. تُحتسب التوقفات التي تدوم ${threshold} ثانية على الأقل. يُستبعد كلام المحاور والوقت بين الإجابات.`,
  pace: "يتطلب حساب السرعة نصًا إنجليزيًا لكل إجابة، وثماني كلمات على الأقل في المجموع، وخمس ثوانٍ على الأقل من بداية الكلام إلى نهايته بمجموع الإجابات.",
  endings:
    "تُظهر النهايات متوسط تغيّر طبقة الصوت بأنصاف النغمات، وتغيّر مستوى الصوت مقارنة بما سبق من الكلام. تبيّن الأعداد كم إجابة أمكن قياسها. قد يتعذّر قياس النهاية إذا كانت الإشارة ضعيفة أو تغيّر الميكروفون.",
};

export const benchmark = { en, ar };
