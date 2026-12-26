import { formats } from "./format";

const format = formats.en;

const pages = {
  today: "Practice",
  breath: "Breathing",
  progress: "Progress",
  usage: "Usage",
  settings: "Settings",
};

const navigation = {
  main: "Main",
  newRehearsal: "New practice",
};

const rehearsal = {
  question: "What would you like to practise?",
  start: "Start",
};

const actions = {
  cancel: "Cancel",
  continue: "Continue",
  end: "Discard",
  finish: "Finish",
};

const turnModes = {
  manual: "Tap to record",
  natural: "Hands-free",
  hold: "Hold to talk",
};

const sharing = {
  voice:
    "OpenAI receives your scenario and voice. Hands-free mode streams audio while unmuted. Camera sharing is optional. API charges may apply.",
};

const keyMessages = {
  title: "Saved keys",
  empty: "No saved keys",
  checking: "Checking for a key…",
  saved: "Key saved",
  add: "Add key",
  get: "Get an API key",
  manage: "Manage",
  retry: "Try again",
  replace: "Replace key",
  remove: "Remove key",
  confirm: "Remove key",
  label: "OpenAI API key",
  replaceLabel: "Replace OpenAI key",
  removeLabel: "Remove OpenAI key",
  removeTitle: "Remove the OpenAI key from Lisani?",
  removePartner: "You’ll need to add a key again for conversations with OpenAI.",
  localOnly: "Removing it here won’t affect other apps.",
  replaced: "OpenAI key replaced.",
  removed: "Saved OpenAI key removed.",
  failed: "Couldn’t update your OpenAI key.",
};

function breathPace(count: number) {
  const seconds = format.count(count);
  return `${seconds}s in · ${seconds}s out`;
}

const timing = {
  title: "Speech analysis",
  measure: "Measure",
  current: "This answer",
  previous: "Previous",
  recording: "Recording",
  speech: "Speech",
  share: "Speech share",
  gaps: "Internal gaps",
  frequency: "Gaps per minute",
  pace: "Overall pace",
  missing: "Unavailable",
  seconds: (ms: number) => `${format.decimal(ms / 1000)} s`,
  paceValue: (wpm: number) => `${format.count(wpm)} wpm`,
  comparison: (language: string, followUp: boolean) =>
    followUp
      ? `Previous saved follow-up · ${language} ·`
      : `Previous saved first answer · ${language} ·`,
  personal: " · Practice topics may differ.",
  explanation: `Speech is estimated. Gaps last at least ${format.decimal(0.4)} seconds between speech. Rates include quiet time.`,
  paceHint: "Pace uses the English transcript.",
  loadError: "Couldn’t load saved answers for comparison.",
};

export type Language = "en" | "ar";

export function appLanguage(value: unknown): Language {
  return value === "ar" ? "ar" : "en";
}

const en = {
  pages,
  navigation,
  rehearsal,
  actions,
  turnModes,
  sharing,
  keyMessages,
  timing,
  breathPace,
};
const arabic = formats.ar;
const ar: typeof en = {
  pages: {
    today: "التدريب",
    breath: "التنفّس",
    progress: "التقدّم",
    usage: "الاستخدام",
    settings: "الإعدادات",
  },
  navigation: {
    main: "القائمة الرئيسية",
    newRehearsal: "تدريب جديد",
  },
  rehearsal: {
    question: "على ماذا تودّ أن تتدرّب؟",
    start: "ابدأ",
  },
  actions: { cancel: "إلغاء", continue: "متابعة", end: "حذف", finish: "إنهاء" },
  turnModes: { manual: "اضغط للتسجيل", natural: "دون استخدام اليدين", hold: "اضغط مطوّلًا للتحدث" },
  sharing: {
    voice:
      "تتلقى OpenAI الموقف وصوتك. في وضع التحدث دون استخدام اليدين يُبثّ الصوت عند إلغاء الكتم. مشاركة الكاميرا اختيارية وقد تُطبّق رسوم.",
  },
  keyMessages: {
    title: "المفاتيح المحفوظة",
    empty: "لا توجد مفاتيح محفوظة",
    checking: "جارٍ البحث عن مفتاح…",
    saved: "تم حفظ المفتاح",
    add: "إضافة مفتاح",
    get: "الحصول على مفتاح API",
    manage: "إدارة",
    retry: "حاول مجددًا",
    replace: "استبدال المفتاح",
    remove: "إزالة المفتاح",
    confirm: "إزالة المفتاح",
    label: "مفتاح OpenAI API",
    replaceLabel: "استبدال مفتاح OpenAI",
    removeLabel: "إزالة مفتاح OpenAI",
    removeTitle: "هل تريد إزالة مفتاح OpenAI من لساني؟",
    removePartner: "ستحتاج إلى إضافة مفتاح من جديد لإجراء محادثات مع OpenAI.",
    localOnly: "لن تؤثّر إزالته هنا في التطبيقات الأخرى.",
    replaced: "تم استبدال مفتاح OpenAI.",
    removed: "تمت إزالة مفتاح OpenAI المحفوظ.",
    failed: "تعذّر تحديث مفتاح OpenAI.",
  },
  breathPace(count) {
    const n = arabic.count(count);
    return `شهيق ${n} ث · زفير ${n} ث`;
  },
  timing: {
    title: "توقيت الإجابة",
    measure: "المقياس",
    current: "هذه الإجابة",
    previous: "السابقة",
    recording: "التسجيل",
    speech: "الكلام",
    share: "نسبة الكلام",
    gaps: "التوقفات أثناء الكلام",
    frequency: "التوقفات في الدقيقة",
    pace: "السرعة الإجمالية",
    missing: "غير متاح",
    seconds: (ms) => `${arabic.decimal(ms / 1000)} ث`,
    paceValue: (wpm) => `${arabic.count(wpm)} كلمة في الدقيقة`,
    comparison: (language, followUp) =>
      followUp
        ? `الإجابة المحفوظة السابقة عن سؤال متابعة · ${language} ·`
        : `الإجابة الأولى المحفوظة سابقًا · ${language} ·`,
    personal: " · قد تختلف مواضيع تدريباتك.",
    explanation: `مدة الكلام تقديرية. يُحسب التوقف إذا دام ${arabic.decimal(0.4)} ثانية على الأقل بين مقطعين من الكلام. تشمل المعدلات فترات الصمت.`,
    paceHint: "تُحسب السرعة من النص الإنجليزي.",
    loadError: "تعذّر تحميل الإجابات المحفوظة للمقارنة.",
  },
};
export const messages = { en, ar };
