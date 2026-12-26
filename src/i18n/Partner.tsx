const en = {
  connect: "Connect",
  disconnect: "Disconnect",
  connecting: "Connecting…",
  rejected: (name: string) => `${name} rejected this API key. Replace it to continue.`,
  model: "Conversation model",
  voice: "Voice",
  preview: "Preview voice",
  sample: "Voice sample",
  trial: "You’ll hear a short greeting. Your microphone stays off. API charges may apply.",
  playing: "Playing sample…",
  waiting: "Waiting for a reply…",
  noAudio: "The partner sent text without audio. Try another sample.",
  stop: "Stop preview",
  close: "Done",
  run: "Play sample",
};

const ar: typeof en = {
  connect: "اتصل",
  disconnect: "قطع الاتصال",
  connecting: "جارٍ الاتصال…",
  rejected: (name) => `رفضت ${name} مفتاح API هذا. استبدله للمتابعة.`,
  model: "نموذج المحادثة",
  voice: "الصوت",
  preview: "معاينة الصوت",
  sample: "عيّنة صوتية",
  trial: "ستسمع تحيّة قصيرة. سيبقى الميكروفون متوقفًا. قد تُفرض رسوم على استخدام واجهة API.",
  playing: "جارٍ تشغيل العيّنة…",
  waiting: "بانتظار الرد…",
  noAudio: "أرسل المحاور نصًا بلا صوت. جرّب عيّنة أخرى.",
  stop: "إيقاف المعاينة",
  close: "تم",
  run: "تشغيل العيّنة",
};

export const partnerMessages = { en, ar };
