const en = {
  connect: "Connect",
  disconnect: "Disconnect",
  connecting: "Connecting…",
  rejected: (name: string) => `${name} rejected this API key. Replace it to continue.`,
  model: "Conversation model",
};

const ar: typeof en = {
  connect: "اتصل",
  disconnect: "قطع الاتصال",
  connecting: "جارٍ الاتصال…",
  rejected: (name) => `رفضت ${name} مفتاح API هذا. استبدله للمتابعة.`,
  model: "نموذج المحادثة",
};

export const partnerMessages = { en, ar };
