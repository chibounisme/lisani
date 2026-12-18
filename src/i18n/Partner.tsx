const en = {
  change: "Change partner",
  partner: "Conversation partner",
  done: "Done",
  useOpenAI: "Use OpenAI",
  needsKey: "Conversations need an OpenAI API key. Usage may cost money.",
  model: "Conversation model",
  usage: "View usage",
  options: (language: string) => (
    <>
      Voice and practice · <bdi>{language}</bdi>
    </>
  ),
  denied: "Allow speech recognition in System Settings or choose a voice model.",
  speechRequired: "This model needs on-device English speech recognition. Choose a voice model.",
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
  install: "Install an English voice first. Nothing sent.",
  noAudio: "The partner sent text without audio. Try another sample.",
  test: "Test voice",
  testProvider: "Test OpenAI",
  trial: (model: string) => (
    <>
      <bdi>{model}</bdi> will ask about a fictional appointment. Your microphone stays off. The
      sample may incur API charges.
    </>
  ),
  checkVoice: "Checking for an English voice…",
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
  englishVoice: "English voice",
  noVoice: "No English voice installed. Replies appear as text.",
  fallback: (voice: string) => (
    <>
      Saved voice unavailable. Using <bdi>{voice}</bdi> for now.
    </>
  ),
  localOnly: "Only local voices are listed.",
  localDefault: "Local default",
  none: "No local voices",
  unavailable: "Saved voice unavailable",
  missing: "No English voice installed.",
  interrupted: "Voice playback stopped. The written prompt is still available.",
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
  model: "نموذج المحادثة",
  usage: "عرض الاستخدام",
  options: (language) => (
    <>
      الصوت والتدريب · <bdi>{language}</bdi>
    </>
  ),
  denied: "اسمح بالتعرّف على الكلام في إعدادات النظام أو اختر نموذجًا صوتيًا.",
  speechRequired: "يتطلب هذا النموذج التعرّف على الكلام بالإنجليزية على جهازك. اختر نموذجًا صوتيًا.",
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
  install: "ثبّت صوتًا إنجليزيًا أولًا. لم يُرسل شيء.",
  noAudio: "أرسل المحاور نصًا بلا صوت. جرّب عيّنة أخرى.",
  test: "اختبار الصوت",
  testProvider: "اختبار OpenAI",
  trial: (model) => (
    <>
      سيسألك <bdi>{model}</bdi> عن موعد افتراضي. سيبقى الميكروفون متوقفًا. قد تُفرض رسوم على استخدام
      واجهة API في هذا الاختبار.
    </>
  ),
  checkVoice: "جارٍ البحث عن صوت إنجليزي…",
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
  englishVoice: "الصوت الإنجليزي",
  noVoice: "لا يوجد صوت إنجليزي مثبّت. ستظهر الردود نصيًا.",
  fallback: (voice) => (
    <>
      الصوت المحفوظ غير متاح. سيُستخدم <bdi>{voice}</bdi> مؤقتًا.
    </>
  ),
  localOnly: "تظهر الأصوات المتاحة على هذا الجهاز فقط.",
  localDefault: "الصوت الافتراضي للجهاز",
  none: "لا توجد أصوات على الجهاز",
  unavailable: "الصوت المحفوظ غير متاح",
  missing: "لا يوجد صوت إنجليزي مثبّت.",
  interrupted: "توقّفت القراءة الصوتية. ما زال النص متاحًا.",
  stopReading: "إيقاف القراءة",
  preview: "معاينة الصوت",
  read: "قراءة بصوت عالٍ",
};

export const partnerMessages = { en, ar };
