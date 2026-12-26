const en = {
  microphone: "Microphone",
  defaultInput: (name?: string) => (name ? `System default · ${name}` : "System default"),
  disconnected: "Disconnected input",
  switching: "Switching…",
  reconnect: "Choose a connected microphone.",
  noInput: "No microphone found. Connect one and check again.",
  recheck: "Check again",
  systemSettings: "Open System Settings",
  checkPrivacy: "Lisani briefly opens your microphone to check access. No audio is saved or sent.",
  off: "Your microphone stays off during setup.",
  mute: "Mute",
  unmute: "Unmute",
  live: "When unmuted, your microphone streams live to OpenAI.",
  liveLimit: "Microphone muted after two minutes. Unmute to continue.",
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
  ready: "Record",
  recording: "Recording",
  camera: "Camera recording",
  remaining: (time: string) => (
    <>
      <bdi dir="ltr">{time}</bdi> left
    </>
  ),
  tap: "Record when you’re ready",
  listening: "Listening",
  muted: "Microphone off",
  opening: "Connecting…",
  stopping: "Finishing…",
  discarding: "Discarding…",
  send: "Send",
  shortcut: (keys: string) => keys,
  escape: "Esc to discard",
  micOn: (name: string) => (
    <>
      Microphone on. <bdi>{name}</bdi>. Escape discards this take.
    </>
  ),
  hold: (keys: string) => (
    <>
      Hold <bdi>{keys}</bdi> to talk. Release to send.
    </>
  ),
  limit: "Two-minute limit reached. Nothing was sent. Try a shorter turn.",
  interrupted: "Recording interrupted. Nothing was sent. Check your microphone.",
  level: "Microphone level",
  timeLeft: "Time left",
  loud: "Input too loud. Move back a little.",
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
  checkPrivacy: "يشغّل لساني الميكروفون للحظات للتحقق من إمكانية استخدامه. لن يُحفظ أي صوت أو يُرسل.",
  off: "يبقى الميكروفون مغلقًا أثناء الإعداد.",
  mute: "كتم الصوت",
  unmute: "إلغاء الكتم",
  live: "عند إلغاء الكتم، يُبث صوت الميكروفون مباشرةً إلى OpenAI.",
  liveLimit: "كُتم الميكروفون بعد دقيقتين. ألغِ الكتم للمتابعة.",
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
  ready: "تسجيل",
  recording: "جارٍ التسجيل",
  camera: "الكاميرا قيد التسجيل",
  remaining: (time) => (
    <>
      تبقّى <bdi dir="ltr">{time}</bdi>
    </>
  ),
  tap: "سجّل عندما تكون مستعدًا",
  listening: "جارٍ الاستماع",
  muted: "الميكروفون متوقف",
  opening: "جارٍ الاتصال…",
  stopping: "جارٍ إنهاء التسجيل…",
  discarding: "جارٍ حذف التسجيل…",
  send: "إرسال",
  shortcut: (keys) => `\u2066${keys}\u2069`,
  escape: "اضغط على Esc لحذف التسجيل",
  micOn: (name) => (
    <>
      الميكروفون قيد التشغيل. <bdi>{name}</bdi>. اضغط على Esc لحذف هذا التسجيل.
    </>
  ),
  hold: (keys) => (
    <>
      اضغط مطوّلًا على <bdi dir="ltr">{keys}</bdi> للتحدث. أفلت المفتاحين للإرسال.
    </>
  ),
  limit: "انتهت الدقيقتان. لم يُرسل شيء. جرّب ردًا أقصر.",
  interrupted: "انقطع التسجيل. لم يُرسل شيء. تحقق من الميكروفون.",
  level: "مستوى صوت الميكروفون",
  timeLeft: "الوقت المتبقي",
  loud: "الصوت مرتفع جدًا. ابتعد قليلًا عن الميكروفون.",
  pause: "إيقاف التشغيل مؤقتًا",
  play: "تشغيل الإجابة",
  position: "موضع التشغيل",
  mark: "وضع علامة عند هذه اللحظة",
};

export const recording = { en, ar };
