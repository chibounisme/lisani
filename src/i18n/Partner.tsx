const en = {
  change: "Call settings",
  partner: "Conversation partner",
  done: "Done",
  connect: "Connect",
  disconnect: "Disconnect",
  connecting: "Connecting…",
  rejected: (name: string) => `${name} rejected this API key. Replace it to continue.`,
  usage: "View usage",
  model: "Conversation model",
  language: "Language",
  voice: "Voice",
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
  connect: "اتصل",
  disconnect: "قطع الاتصال",
  connecting: "جارٍ الاتصال…",
  rejected: (name) => `رفضت ${name} مفتاح API هذا. استبدله للمتابعة.`,
  usage: "عرض الاستخدام",
  model: "نموذج المحادثة",
  language: "اللغة",
  voice: "الصوت",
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
