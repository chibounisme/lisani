import { formats } from "./format";

const format = formats.en;

const pages = {
  today: "Practice",
  breath: "Breathing",
  progress: "History",
  stats: "Stats",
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
  end: "Discard",
};

const turnModes = {
  manual: "Tap to record",
  natural: "Hands-free",
  hold: "Hold to talk",
};

const sharing = {
  voice: (name: string) =>
    `Your voice goes to ${name}. Calls and automatic reviews are billed separately. Lisani saves both voices and the transcript on this device until you delete them.`,
};

const keyMessages = {
  title: "Saved keys",
  empty: "No saved keys",
  checking: "Checking for a key…",
  saved: "Key saved",
  get: "Get an API key",
  manage: "Manage",
  retry: "Try again",
  replace: "Replace key",
  confirm: "Remove key",
  label: (name: string) => `${name} API key`,
  replaceLabel: (name: string) => `Replace ${name} key`,
  removeLabel: (name: string) => `Remove ${name} key`,
  removeTitle: (name: string) => `Remove the ${name} key from Lisani?`,
  removePartner: (name: string) => `You’ll need to add a key again for conversations with ${name}.`,
  localOnly: "Removing it here won’t affect other apps.",
  replaced: (name: string) => `${name} key replaced.`,
  removed: (name: string) => `Saved ${name} key removed.`,
  failed: (name: string) => `Couldn’t update your ${name} key.`,
};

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
  ease: { easy: "Comfortable", mixed: "It varied", hard: "Difficult" },
  sharing,
  keyMessages,
  timing,
};
const arabic = formats.ar;
const ar: typeof en = {
  pages: {
    today: "التدريب",
    breath: "التنفّس",
    progress: "السجل",
    stats: "الإحصاءات",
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
  actions: { cancel: "إلغاء", end: "حذف" },
  turnModes: { manual: "اضغط للتسجيل", natural: "دون استخدام اليدين", hold: "اضغط مطوّلًا للتحدث" },
  ease: { easy: "مريح", mixed: "اختلف حسب اللحظة", hard: "صعب" },
  sharing: {
    voice: (name) =>
      `تتلقّى ${name} صوتك أثناء المكالمة وتحتسب تكلفة المكالمة والمراجعة التلقائية كلًّا على حدة. يحفظ لساني صوتيكما ونصّ المكالمة على جهازك حتى تحذفها.`,
  },
  keyMessages: {
    title: "المفاتيح المحفوظة",
    empty: "لا توجد مفاتيح محفوظة",
    checking: "جارٍ البحث عن مفتاح…",
    saved: "تم حفظ المفتاح",
    get: "الحصول على مفتاح API",
    manage: "إدارة",
    retry: "حاول مجددًا",
    replace: "استبدال المفتاح",
    confirm: "إزالة المفتاح",
    label: (name) => `مفتاح ${name} API`,
    replaceLabel: (name) => `استبدال مفتاح ${name}`,
    removeLabel: (name) => `إزالة مفتاح ${name}`,
    removeTitle: (name) => `هل تريد إزالة مفتاح ${name} من لساني؟`,
    removePartner: (name) => `ستحتاج إلى إضافة مفتاح من جديد لإجراء محادثات مع ${name}.`,
    localOnly: "لن تؤثّر إزالته هنا في التطبيقات الأخرى.",
    replaced: (name) => `تم استبدال مفتاح ${name}.`,
    removed: (name) => `تمت إزالة مفتاح ${name} المحفوظ.`,
    failed: (name) => `تعذّر تحديث مفتاح ${name}.`,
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
  },
};
export const messages = { en, ar };
