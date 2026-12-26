const en = {
  voice: "Voice",
  reviewer: "Review model",
  audio: "Your voice, the scenario, both transcripts and timing.",
  text: "The scenario, both transcripts and timing. No audio or video.",
  video: "Include video in Astra reviews",
  videoHelp:
    "Astra can request frames while reviewing the parts you filmed. Each request may bill the same audio again.",
  cue: "Live tips",
  cueHelp: "Show one quiet hint if your sound distorts or fades, or if you keep speaking faster.",
  privacy:
    "Lisani saves both voices, the transcript, feedback and any video on this device until you delete the call. OpenAI bills the call and automatic review separately.",
  firstAudio:
    "Astra automatically reviews your audio, the scenario, both transcripts and timing. OpenAI bills the call and review separately.",
  firstText:
    "Luna automatically reviews the scenario, both transcripts and timing. No audio or video. OpenAI bills the call and review separately.",
  firstLocal:
    "Both voices and the transcript stay in History on this device until you delete them.",
  camera:
    "OpenAI receives camera frames during the call. Muting pauses the camera. Video stays in History until you delete it.",
  cameraPrivate: "The separate review won’t receive video.",
  endAudio:
    "You can replay this call in History. Astra will review the transcript and your audio using your OpenAI key.",
  endText:
    "You can replay this call in History. Luna will review the transcript and timing using your OpenAI key.",
  endEmpty: "You can replay this call in History.",
  quit: "Your progress is saved in History. You can request a review when you return.",
  saveError: "Couldn’t save the rest of the call. Free some space and try again.",
  discardTitle: "Delete this call?",
  discardBody:
    "This permanently deletes the audio, video and transcript from this device. Usage history stays here.",
  controls: "Call controls",
  partner: "Partner",
  you: "You",
  fade: "The sound is quieter. Check your distance from the mic.",
  clipping: "The sound is breaking up. Try moving back from the mic.",
  pace: "Your pace picked up.",
  hideHint: "Hide live tips",
  openingError: "Couldn’t start the call.",
  pauseFailed: "Check the microphone and unmute when you’re ready.",
  loading: "Finishing the call…",
  retrySave: "Try saving again",
  deleteError: "Couldn’t delete this call. No review will be sent.",
  retryDelete: "Try deleting again",
  releaseError: "Couldn’t close the audio session.",
  retryClose: "Try closing again",
  leave: "Back to practice",
};
const ar: typeof en = {
  voice: "الصوت",
  reviewer: "نموذج المراجعة",
  audio: "صوتك ووصف الموقف ونصّ حديثكما وتوقيته.",
  text: "وصف الموقف ونصّ حديثكما وتوقيته، دون صوت أو فيديو.",
  video: "إتاحة الفيديو لمراجعة Astra",
  videoHelp:
    "يمكن لنموذج Astra طلب لقطات من الأجزاء التي صوّرتها. قد تتكرّر تكلفة الصوت نفسه مع كل طلب إضافي.",
  cue: "تلميحات أثناء المكالمة",
  cueHelp: "إظهار تلميح واحد إذا تشوّش صوتك أو خفت، أو إذا واصلت الكلام بوتيرة أسرع.",
  privacy:
    "يحفظ لساني صوتيكما ونصّ المحادثة والملاحظات وأي فيديو على جهازك حتى تحذف المكالمة. تحتسب OpenAI تكلفة المكالمة والمراجعة التلقائية كلًّا على حدة.",
  firstAudio:
    "يراجع Astra تلقائيًا صوتك ووصف الموقف ونصّ حديثكما وتوقيته. تحتسب OpenAI تكلفة المكالمة والمراجعة كلًّا على حدة.",
  firstText:
    "يراجع Luna تلقائيًا وصف الموقف ونصّ حديثكما وتوقيته، دون صوت أو فيديو. تحتسب OpenAI تكلفة المكالمة والمراجعة كلًّا على حدة.",
  firstLocal: "يحفظ لساني صوتيكما ونصّ المحادثة في السجل على جهازك حتى تحذف المكالمة.",
  camera:
    "تتلقّى OpenAI لقطات من الكاميرا أثناء المكالمة. تتوقّف الكاميرا مؤقتًا عند كتم الصوت. يبقى الفيديو في السجل حتى تحذفه.",
  cameraPrivate: "لن يُرسَل الفيديو للمراجعة المنفصلة.",
  endAudio:
    "يمكنك إعادة تشغيل المكالمة من السجل. سيراجع Astra النص وصوتك باستخدام مفتاح OpenAI الخاص بك.",
  endText:
    "يمكنك إعادة تشغيل المكالمة من السجل. سيراجع Luna النص والتوقيت باستخدام مفتاح OpenAI الخاص بك.",
  endEmpty: "يمكنك إعادة تشغيل المكالمة من السجل.",
  quit: "حُفظ ما أنجزته في السجل. يمكنك طلب المراجعة عند العودة.",
  saveError: "تعذّر حفظ بقية المكالمة. حرّر بعض المساحة وحاول مجددًا.",
  discardTitle: "حذف هذه المكالمة؟",
  discardBody: "سيُحذف الصوت والفيديو والنص نهائيًا من هذا الجهاز. سيبقى سجل الاستخدام.",
  controls: "أدوات المكالمة",
  partner: "المحاور",
  you: "أنت",
  fade: "الصوت أخفت الآن. تحقّق من المسافة بينك وبين الميكروفون.",
  clipping: "الصوت مشوّش. جرّب الابتعاد قليلًا عن الميكروفون.",
  pace: "صرت تتكلّم بوتيرة أسرع.",
  hideHint: "إخفاء التلميحات",
  openingError: "تعذّر بدء المكالمة.",
  pauseFailed: "تحقّق من الميكروفون وألغِ كتم الصوت عندما تكون مستعدًا.",
  loading: "جارٍ إنهاء المكالمة…",
  deleteError: "تعذّر حذف المكالمة. لن تُرسَل للمراجعة.",
  retryDelete: "إعادة محاولة الحذف",
  releaseError: "تعذّر إنهاء جلسة الصوت.",
  retryClose: "إعادة محاولة الإغلاق",
  retrySave: "إعادة محاولة الحفظ",
  leave: "العودة إلى التدريب",
};
export const practice = { en, ar };
