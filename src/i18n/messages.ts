import { formats } from "./format";

const format = formats.en;

const pages = {
  today: "Today",
  practice: "Practice",
  progress: "Progress",
  usage: "Usage",
  settings: "Settings",
};

const navigation = {
  main: "Main",
  newRehearsal: "New rehearsal",
  conversations: "AI conversations",
};

const rehearsal = {
  question: "What do you want to say?",
  example: "Try “I need to ask my manager for one more day.”",
};

const actions = {
  cancel: "Cancel",
  continue: "Continue",
  end: "End practice",
  finish: "Finish",
};

const turnModes = {
  manual: "Take your time",
  natural: "Natural conversation",
  hold: "Hold to talk",
};

const sharing = {
  voice: "OpenAI receives your scene and submitted recordings.",
  transcript:
    "OpenAI receives your scene and your approved transcript. Feedback resends the full dialogue. English only. Audio stays on this device.",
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
  replace: "Replace",
  remove: "Remove",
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
  title: "Answer timing",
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
  personal: " · Your rehearsal topics may differ.",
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
    today: "اليوم",
    practice: "التدرّب",
    progress: "التقدّم",
    usage: "الاستخدام",
    settings: "الإعدادات",
  },
  navigation: {
    main: "القائمة الرئيسية",
    newRehearsal: "تدريب جديد",
    conversations: "محادثات مع الذكاء الاصطناعي",
  },
  rehearsal: {
    question: "ماذا تريد أن تقول؟",
    example: "جرّب مثلًا «أريد أن أطلب من مديري يومًا إضافيًا».",
  },
  actions: { cancel: "إلغاء", continue: "متابعة", end: "إنهاء التدريب", finish: "إنهاء" },
  turnModes: { manual: "خذ وقتك", natural: "محادثة طبيعية", hold: "اضغط مطوّلًا للتحدث" },
  sharing: {
    voice: "تتلقّى OpenAI تفاصيل الموقف والتسجيلات التي ترسلها.",
    transcript:
      "تتلقّى OpenAI تفاصيل الموقف ونص كلامك بعد موافقتك. عند طلب التقييم يُعاد إرسال الحوار كاملًا. تتوفر هذه الميزة بالإنجليزية فقط، ويبقى الصوت على هذا الجهاز.",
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
    replace: "استبدال",
    remove: "إزالة",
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
