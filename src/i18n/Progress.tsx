const en = {
  questions: {
    clarity: "My point came through clearly.",
    findingWords: "I found the words I wanted.",
    ease: "I felt comfortable speaking.",
    reasoning: "I explained my reasons.",
    expression: "My voice carried the meaning.",
    participation: "I spoke up outside practice this week.",
  },
  levels: ["Not yet", "Partly", "Yes"],
  signalNotes: {
    clipping: "Parts of the recording reached the microphone limit.",
    interrupted: "The recording was interrupted. Some audio is missing.",
    noSpeech: "There wasn’t enough clear speech to measure.",
    quiet: "The recording was very quiet.",
    unavailable: "Lisani couldn’t measure this recording.",
  },
  finish: "Finish practice",
  saved: "Saved to Progress.",
  options: "Save options",
  save: "Save a summary on this device",
  details: (answers: string, assessment: boolean) =>
    `Timing for ${answers}, partner settings${assessment ? " and AI ratings" : ""}.`,
  incomplete: "This answer has no completed exchange.",
  applies: "Recording, text and ratings apply to the selected answer.",
  keepAnswer: "Answer to keep",
  checking: "Checking the recording…",
  recording: "Keep this recording",
  markedRecording: "Keep this recording and marked moment",
  keepText: "Keep answer text",
  reflection: "Your ratings and note",
  skip: "Skip",
  privateNote: "Private note",
  usage: "Usage statistics stay on this device.",
  review: "Back to review",
  close: "Close practice",
  saveFinish: "Save and finish",
  discard: "Finish without saving",
  deleted: "Practice deleted.",
  cleared: "History cleared.",
  empty: "No saved practices yet",
  followUp: "Follow-up",
  audio: "Audio saved",
  text: "Text saved",
  back: "Back to Progress",
  remove: "Delete",
  clear: "Clear history",
  deleteTitle: "Delete this practice?",
  deleteAllTitle: "Clear your entire history?",
  deletePractice: "Delete practice",
  deleteAll: "Delete all practices",
  deleteOne: (name: string, date: string) => (
    <>
      Permanently remove{" "}
      <strong>
        <bdi>{name}</bdi>
      </strong>{" "}
      from <bdi>{date}</bdi> and everything saved with it.
    </>
  ),
  deleteDetail:
    "Permanently remove all saved summaries, recordings, text and notes on this device.",
  unreadable: "This summary could not be read.",
  selected: "Selected answer",
  marked: (time: string) => `Marked at ${time}`,
  answer: "Answer",
  note: "Your note",
  ratings: "Your ratings",
  previous: "Previous",
  measurements: "Measurements",
  summary: "Only the summary was saved.",
};

const ar: typeof en = {
  questions: {
    clarity: "وصلت فكرتي بوضوح.",
    findingWords: "وجدت الكلمات التي أردتها.",
    ease: "شعرت بالارتياح أثناء الكلام.",
    reasoning: "شرحت أسبابي.",
    expression: "عبّر صوتي عن المعنى.",
    participation: "عبّرت عن رأيي خارج التدريب هذا الأسبوع.",
  },
  levels: ["ليس بعد", "جزئيًا", "نعم"],
  signalNotes: {
    clipping: "بلغ الصوت الحد الأقصى للميكروفون في أجزاء من التسجيل.",
    interrupted: "انقطع التسجيل. جزء من الصوت مفقود.",
    noSpeech: "لم يكن الكلام الواضح كافيًا للقياس.",
    quiet: "كان صوت التسجيل منخفضًا جدًا.",
    unavailable: "تعذّر على لساني قياس هذا التسجيل.",
  },
  finish: "إنهاء التدريب",
  saved: "تم الحفظ في التقدّم.",
  options: "خيارات الحفظ",
  save: "حفظ ملخّص على هذا الجهاز",
  details: (answers, assessment) =>
    `يشمل الملخّص التوقيت (${answers}) وإعدادات المحاور${assessment ? " وتقييمات الذكاء الاصطناعي" : ""}.`,
  incomplete: "لم يكتمل الحوار حول هذه الإجابة.",
  applies: "ينطبق التسجيل والنص والتقييمات على الإجابة المحددة.",
  keepAnswer: "الإجابة التي تريد حفظها",
  checking: "جارٍ فحص التسجيل…",
  recording: "الاحتفاظ بهذا التسجيل",
  markedRecording: "الاحتفاظ بهذا التسجيل واللحظة المحدّدة",
  keepText: "الاحتفاظ بنص الإجابة",
  reflection: "تقييماتك وملاحظتك",
  skip: "تخطّي",
  privateNote: "ملاحظة خاصة",
  usage: "تبقى إحصاءات الاستخدام على هذا الجهاز.",
  review: "العودة إلى المراجعة",
  close: "إغلاق التدريب",
  saveFinish: "حفظ وإنهاء",
  discard: "إنهاء دون حفظ",
  deleted: "تم حذف التدريب.",
  cleared: "تم مسح السجل.",
  empty: "لا توجد تدريبات محفوظة بعد",
  followUp: "سؤال متابعة",
  audio: "الصوت محفوظ",
  text: "النص محفوظ",
  back: "العودة إلى التقدّم",
  remove: "حذف",
  clear: "مسح السجل",
  deleteTitle: "هل تريد حذف هذا التدريب؟",
  deleteAllTitle: "هل تريد مسح السجل بالكامل؟",
  deletePractice: "حذف التدريب",
  deleteAll: "حذف كل التدريبات",
  deleteOne: (name, date) => (
    <>
      سيُحذف تدريب{" "}
      <strong>
        <bdi>{name}</bdi>
      </strong>{" "}
      بتاريخ <bdi>{date}</bdi> نهائيًا مع كل ما حُفظ معه.
    </>
  ),
  deleteDetail: "سيُحذف نهائيًا كل ما حُفظ على هذا الجهاز من ملخّصات وتسجيلات ونصوص وملاحظات.",
  unreadable: "تعذّرت قراءة هذا الملخّص.",
  selected: "الإجابة المحددة",
  marked: (time) => `علامة عند ${time}`,
  answer: "الإجابة",
  note: "ملاحظتك",
  ratings: "تقييماتك",
  previous: "السابق",
  measurements: "القياسات",
  summary: "حُفظ الملخّص فقط.",
};

export const progress = { en, ar };
