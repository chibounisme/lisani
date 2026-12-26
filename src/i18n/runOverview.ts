const en = {
  overview: "Practice overview",
  saved: "Saved practices",
  measured: "Answers measured",
  speech: "Detected speech",
  coverage: (timed: string, measured: string, total: string) =>
    `Recorded time covers ${timed} of ${total} saved practices. Speech was measured in ${measured} of ${total}.`,
  unmeasured: "No speech measurements saved for this practice.",
  missing: "No timing or speech measurements available.",
  short: "Under 1 s",
  scene: "Scenario saved",
  history: "Practice history",
  newest: "Newest first",
};

const ar: typeof en = {
  overview: "ملخّص التدريبات",
  saved: "التدريبات المحفوظة",
  measured: "الإجابات المُقاسة",
  speech: "مدة الكلام المرصود",
  coverage: (timed, measured, total) =>
    `تتوفر مدة التسجيل في ${timed} من أصل ${total} من التدريبات. قيس الكلام في ${measured} من أصل ${total}.`,
  unmeasured: "لا توجد قياسات كلام محفوظة لهذا التدريب.",
  missing: "لا تتوفر قياسات للتسجيل أو الكلام.",
  short: "أقل من ثانية",
  scene: "الموقف محفوظ",
  history: "سجلّ التدريبات",
  newest: "الأحدث أولًا",
};

export const runOverview = { en, ar };
