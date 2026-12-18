const en = {
  microphone: "Microphone",
  defaultInput: (name?: string) => (name ? `System default · ${name}` : "System default"),
  disconnected: "Disconnected input",
  switching: "Switching…",
  reconnect: "Choose a connected microphone.",
  noInput: "No microphone found. Connect one and check again.",
  recheck: "Check again",
  systemSettings: "Open System Settings",
  checkPrivacy:
    "Lisani briefly opens your microphone to check access now and again before the call. No audio from these checks is saved or sent.",
  off: (
    <>
      Your microphone stays off until you choose <strong>Start speaking</strong>.
    </>
  ),
  checkingAccess: "Checking microphone access…",
  allowed: "Microphone access allowed",
  whenSpeaking: "Lisani can only check access when you start speaking.",
  windows: "Allow desktop apps to use the microphone in Windows Settings.",
  inputSettings: "Check your input in your computer’s sound settings.",
  allow: "Allow microphone",
  checking: "Checking microphone…",
  check: "Check microphone",
  done: "Done",
  tryAgain: "Try again",
  ready: "Start speaking",
  opening: "Connecting…",
  stopping: "Finishing…",
  discarding: "Discarding…",
  review: "Review transcript",
  send: "Send reply",
  shortcut: (keys: string) => keys,
  escape: "Esc to discard",
  micOn: (name: string) => (
    <>
      Microphone on. <bdi>{name}</bdi>. Escape discards this take.
    </>
  ),
  hold: (keys: string, review: boolean) => (
    <>
      Hold <bdi>{keys}</bdi> to talk. {review ? "Release to review." : "Release to send."}
    </>
  ),
  limit: "Two-minute limit reached. Nothing was sent. Try a shorter turn.",
  interrupted: "Recording interrupted. Nothing was sent. Check your microphone.",
  live: "Live transcript",
  draft: "Draft words",
  latest: "Jump to latest words",
  level: "Microphone level",
  hide: "Hide live transcript",
  show: "Show live transcript",
  timeLeft: "Time left",
  loud: "Input too loud. Move back a little.",
  reviewIn: (seconds: string) => `Review in ${seconds} s`,
  sendIn: (seconds: string) => `Sending in ${seconds} s`,
  keepTalking: "Keep talking",
  pause: "Pause playback",
  play: "Play answer",
  position: "Playback position",
  mark: "Mark this moment",
};

const ar: typeof en = {
  microphone: "الميكروفون",
  defaultInput: (name) => (name ? `افتراضي النظام · \u2068${name}\u2069` : "افتراضي النظام"),
  disconnected: "الميكروفون غير متصل",
  switching: "جارٍ التبديل…",
  reconnect: "اختر ميكروفونًا متصلًا.",
  noInput: "لم نعثر على ميكروفون. وصّل ميكروفونًا ثم أعد التحقق.",
  recheck: "إعادة التحقق",
  systemSettings: "فتح إعدادات النظام",
  checkPrivacy:
    "يشغّل لساني الميكروفون للحظات للتحقق من إمكانية استخدامه الآن ومرة أخرى قبل المكالمة. لن يُحفظ أي صوت من هذين الاختبارين أو يُرسل.",
  off: (
    <>
      يبقى الميكروفون متوقفًا حتى تختار <strong>ابدأ التحدث</strong>.
    </>
  ),
  checkingAccess: "جارٍ التحقق من إذن استخدام الميكروفون…",
  allowed: "استخدام الميكروفون مسموح",
  whenSpeaking: "لا يمكن للساني التحقق من الإذن إلا عند بدء التحدث.",
  windows: "اسمح لتطبيقات سطح المكتب باستخدام الميكروفون في إعدادات Windows.",
  inputSettings: "تحقق من جهاز الإدخال في إعدادات الصوت على جهازك.",
  allow: "السماح باستخدام الميكروفون",
  checking: "جارٍ اختبار الميكروفون…",
  check: "اختبار الميكروفون",
  done: "تم",
  tryAgain: "حاول مجددًا",
  ready: "ابدأ التحدث",
  opening: "جارٍ الاتصال…",
  stopping: "جارٍ إنهاء التسجيل…",
  discarding: "جارٍ حذف التسجيل…",
  review: "مراجعة النص",
  send: "إرسال الرد",
  shortcut: (keys) => `\u2066${keys}\u2069`,
  escape: "اضغط على Esc لحذف التسجيل",
  micOn: (name) => (
    <>
      الميكروفون قيد التشغيل. <bdi>{name}</bdi>. اضغط على Esc لحذف هذا التسجيل.
    </>
  ),
  hold: (keys, review) => (
    <>
      اضغط مطوّلًا على <bdi dir="ltr">{keys}</bdi> للتحدث.{" "}
      {review ? "أفلت المفتاحين للمراجعة." : "أفلت المفتاحين للإرسال."}
    </>
  ),
  limit: "انتهت الدقيقتان. لم يُرسل شيء. جرّب ردًا أقصر.",
  interrupted: "انقطع التسجيل. لم يُرسل شيء. تحقق من الميكروفون.",
  live: "النص المباشر",
  draft: "كلمات مؤقتة",
  latest: "الانتقال إلى آخر الكلمات",
  level: "مستوى صوت الميكروفون",
  hide: "إخفاء النص المباشر",
  show: "عرض النص المباشر",
  timeLeft: "الوقت المتبقي",
  loud: "الصوت مرتفع جدًا. ابتعد قليلًا عن الميكروفون.",
  reviewIn: (seconds) => `المراجعة بعد ${seconds} ث`,
  sendIn: (seconds) => `الإرسال بعد ${seconds} ث`,
  keepTalking: "متابعة التحدث",
  pause: "إيقاف التشغيل مؤقتًا",
  play: "تشغيل الإجابة",
  position: "موضع التشغيل",
  mark: "وضع علامة عند هذه اللحظة",
};

export const recording = { en, ar };
