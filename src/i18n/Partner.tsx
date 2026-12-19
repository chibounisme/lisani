const en = {
  change: "Change partner",
  partner: "Conversation partner",
  done: "Done",
  useOpenAI: "Use OpenAI",
  needsKey: "Conversations need an OpenAI API key. Usage may cost money.",
  usage: "View usage",
  options: (language: string) => (
    <>
      Voice and practice · <bdi>{language}</bdi>
    </>
  ),
  language: "Partner language",
  voice: "Partner voice",
  speed: "Speaking speed",
  normal: "Normal",
  slower: "Slower",
  faster: "Faster",
  difficulty: "Difficulty",
  turns: "Turn-taking",
  hold: (keys: string) => (
    <>
      Hold <bdi dir="ltr">{keys}</bdi> to speak.
    </>
  ),
  wait: "Wait after speech",
  seconds: (count: string) => `${count} seconds`,
  review: "Show review when I finish",
  noAudio: "The partner sent text without audio. Try another sample.",
  test: "Test voice",
  testProvider: "Test OpenAI",
  trial: (model: string) => (
    <>
      <bdi>{model}</bdi> will say a short greeting. Your microphone stays off. The sample may incur
      API charges.
    </>
  ),
  playing: "Playing sample…",
  waiting: "Waiting for the partner…",
  received: (seconds: string) => `Reply received in ${seconds} s.`,
  estimate: (amount: string) => (
    <>
      Estimated cost <bdi>{amount}</bdi>.
    </>
  ),
  stopTest: "Stop test",
  close: "Close sample",
  run: "Run paid test",
  stopReading: "Stop reading",
  preview: "Preview voice",
  read: "Read aloud",
};

const ar: typeof en = {
  change: "تغيير المحاور",
  partner: "المحاور",
  done: "تم",
  useOpenAI: "استخدام OpenAI",
  needsKey: "تتطلب المحادثات مفتاح OpenAI API. قد تُفرض رسوم على الاستخدام.",
  usage: "عرض الاستخدام",
  options: (language) => (
    <>
      الصوت والتدريب · <bdi>{language}</bdi>
    </>
  ),
  language: "لغة المحاور",
  voice: "صوت المحاور",
  speed: "سرعة التحدث",
  normal: "عادية",
  slower: "أبطأ",
  faster: "أسرع",
  difficulty: "الصعوبة",
  turns: "تبادل الأدوار",
  hold: (keys) => (
    <>
      اضغط مطوّلًا على <bdi dir="ltr">{keys}</bdi> للتحدث.
    </>
  ),
  wait: "الانتظار بعد الكلام",
  seconds: (count) => `${count} ثوانٍ`,
  review: "عرض المراجعة عند الانتهاء",
  noAudio: "أرسل المحاور نصًا بلا صوت. جرّب عيّنة أخرى.",
  test: "اختبار الصوت",
  testProvider: "اختبار OpenAI",
  trial: (model) => (
    <>
      سيُلقي <bdi>{model}</bdi> تحية قصيرة. سيبقى الميكروفون متوقفًا. قد تُفرض رسوم على استخدام واجهة
      API في هذا الاختبار.
    </>
  ),
  playing: "جارٍ تشغيل العيّنة…",
  waiting: "في انتظار المحاور…",
  received: (seconds) => `وصل الرد خلال ${seconds} ث.`,
  estimate: (amount) => (
    <>
      التكلفة التقديرية <bdi>{amount}</bdi>.
    </>
  ),
  stopTest: "إيقاف الاختبار",
  close: "إغلاق العيّنة",
  run: "إجراء اختبار مدفوع",
  stopReading: "إيقاف القراءة",
  preview: "معاينة الصوت",
  read: "قراءة بصوت عالٍ",
};

export const partnerMessages = { en, ar };
