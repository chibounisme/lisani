const en = {
  welcome: "Welcome to Lisani",
  subtitle: "Find your voice.",
  getStarted: "Get started",
  existing: (name: string) => `Saved ${name} key`,
  connect: "Connect",
  microphone: "Use your microphone",
  check: "Check your microphone",
  denied: "Microphone access is off",
  permission: "Lisani needs microphone access to hear your replies.",
  back: "Back",
  finish: "Done",
};
const ar: typeof en = {
  welcome: "أهلًا بك في لساني",
  subtitle: "عبّر عن نفسك بثقة.",
  getStarted: "لنبدأ",
  existing: (name) => `مفتاح ${name} المحفوظ`,
  connect: "اتصل",
  microphone: "السماح بالميكروفون",
  check: "تحقّق من الميكروفون",
  denied: "الميكروفون غير مفعّل",
  permission: "يحتاج لساني إلى الميكروفون لسماع إجاباتك.",
  back: "رجوع",
  finish: "تم",
};
export const onboarding = { en, ar };
