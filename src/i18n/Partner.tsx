const en = {
  change: "Call settings",
  partner: "Conversation partner",
  done: "Done",
  useOpenAI: "Use OpenAI",
  needsKey: "You can still use Breathing and revisit saved practices.",
  usage: "View usage",
  model: "Conversation model",
  language: "Language",
  voice: "Voice",
  speed: "Speaking speed",
  normal: "Normal",
  slower: "Slower",
  faster: "Faster",
  difficulty: "Difficulty",
  turns: "How to speak",
  hold: (keys: string) => (
    <>
      Hold <bdi dir="ltr">{keys}</bdi> to speak.
    </>
  ),
  review: "Show review after a call",
  noAudio: "The partner sent text without audio. Try another sample.",
  test: "Test voice",
  testProvider: "Voice sample",
  trial: (model: string) => (
    <>
      <bdi>{model}</bdi> will say a short greeting. Your microphone stays off. The sample may incur
      API charges.
    </>
  ),
  playing: "Playing sample…",
  waiting: "Waiting for a reply…",
  received: (seconds: string) => `Reply received in ${seconds} s.`,
  estimate: (amount: string) => (
    <>
      Estimated cost <bdi>{amount}</bdi>.
    </>
  ),
  stopTest: "Stop test",
  close: "Done",
  run: "Play sample",
  stopReading: "Stop reading",
  preview: "Preview voice",
  read: "Read aloud",
};

const ar: typeof en = {
  change: "إعدادات المكالمة",
  partner: "المحاور",
  done: "تم",
  useOpenAI: "استخدام OpenAI",
  needsKey: "لا يزال بإمكانك استخدام تمارين التنفّس ومراجعة التدريبات المحفوظة.",
  usage: "عرض الاستخدام",
  model: "نموذج المحادثة",
  language: "اللغة",
  voice: "الصوت",
  speed: "سرعة التحدث",
  normal: "عادية",
  slower: "أبطأ",
  faster: "أسرع",
  difficulty: "الصعوبة",
  turns: "طريقة التحدث",
  hold: (keys) => (
    <>
      اضغط مطوّلًا على <bdi dir="ltr">{keys}</bdi> للتحدث.
    </>
  ),
  review: "عرض المراجعة عند الانتهاء",
  noAudio: "أرسل المحاور نصًا بلا صوت. جرّب عيّنة أخرى.",
  test: "اختبار الصوت",
  testProvider: "عيّنة صوتية",
  trial: (model) => (
    <>
      سيُلقي <bdi>{model}</bdi> تحية قصيرة. سيبقى الميكروفون متوقفًا. قد تُفرض رسوم على استخدام واجهة
      API في هذا الاختبار.
    </>
  ),
  playing: "جارٍ تشغيل العيّنة…",
  waiting: "بانتظار الرد…",
  received: (seconds) => `وصل الرد خلال ${seconds} ث.`,
  estimate: (amount) => (
    <>
      التكلفة التقديرية <bdi>{amount}</bdi>.
    </>
  ),
  stopTest: "إيقاف الاختبار",
  close: "تم",
  run: "تشغيل العيّنة",
  stopReading: "إيقاف القراءة",
  preview: "معاينة الصوت",
  read: "قراءة بصوت عالٍ",
};

export const partnerMessages = { en, ar };
