const en = [
  "I want",
  "to check",
  "the date",
  "we picked",
  "last week.",
  "My flight",
  "gets in",
  "just after",
  "lunch on",
  "Tuesday afternoon.",
  "Could you move my",
  "appointment to the following",
  "morning so I have",
  "enough time to reach",
  "the office without rushing?",
  "Thursday would work too",
  "but the earlier times",
  "are better because my",
  "train back home leaves",
  "shortly before the weekend.",
];
const arabic = [
  "نحب نثبّت",
  "في الموعد",
  "اللي خذيناه",
  "مع بعضنا",
  "الجمعة الفايتة.",
  "الطيارة توصل",
  "نهار الثلاثاء",
  "بعد الفطور",
  "والمطار بعيد",
  "على المركز.",
  "تنجم تبدّللي الموعد لنهار",
  "الأربعاء الصباح باش نلقى",
  "الوقت الكافي ونوصل للمكتب",
  "على راحتي من غير",
  "ما نضطر نستعجل برشا؟",
  "نهار الخميس يناسبني زادة",
  "كان المواعيد متاع الصباح",
  "الكل محجوزة أما نفضّل",
  "في أوّل النهار خاطر",
  "عندي اجتماع بعد الفطور.",
];

export function paceSample(ar = false, fast = 10) {
  const samples = ar ? arabic : en;
  return samples.map((_, i) => {
    const text = samples[(i % 10) + (i >= 20 - fast ? 10 : 0)];
    return { startMs: i * 1000, endMs: (i + 1) * 1000, text: ` ${text}` };
  });
}
