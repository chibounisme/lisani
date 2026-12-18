const en = {
  welcome: "Welcome to Lisani",
  subtitle: "Find your voice.",
  getStarted: "Get started",
  profile: "What should we call you?",
  name: "Name",
  gender: "Gender",
  woman: "Woman",
  man: "Man",
  nonbinary: "Non-binary",
  other: "Another gender",
  undisclosed: "Prefer not to say",
  secret: "Enter your name here. Add your key on the next step.",
  openai: "Set up OpenAI",
  existing: "Saved OpenAI key",
  model: "Conversation model",
  ready: (name: string) => (
    <>
      Your first call, <bdi>{name}</bdi>
    </>
  ),
  intro: "Introduce yourself and share why you want to use Lisani.",
  start: "Start call",
  reconnect: "Reconnect to start your call.",
  charges: <>OpenAI API charges apply</>,
  back: "Back",
  finish: "Finish setup",
};
const ar: typeof en = {
  welcome: "أهلًا بك في لساني",
  subtitle: "عبّر عن نفسك بثقة.",
  getStarted: "لنبدأ",
  profile: "بأي اسم نناديك؟",
  name: "الاسم",
  gender: "النوع الاجتماعي",
  woman: "امرأة",
  man: "رجل",
  nonbinary: "غير ثنائي",
  other: "نوع آخر",
  undisclosed: "أفضّل عدم الإجابة",
  secret: "أدخل اسمك هنا. أضف مفتاحك في الخطوة التالية.",
  openai: "إعداد OpenAI",
  existing: "مفتاح OpenAI المحفوظ",
  model: "نموذج المحادثة",
  ready: (name) => (
    <>
      مكالمتك الأولى يا <bdi>{name}</bdi>
    </>
  ),
  intro: "عرّف بنفسك وأخبرنا لماذا تريد استخدام لساني.",
  start: "بدء المكالمة",
  reconnect: "أعد الاتصال لبدء مكالمتك.",
  charges: (
    <>
      تُطبّق رسوم <bdi>OpenAI API</bdi>
    </>
  ),
  back: "رجوع",
  finish: "إنهاء الإعداد",
};
export const onboarding = { en, ar };
