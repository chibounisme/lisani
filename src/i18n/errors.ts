import { explain } from "../desktop";
import { providerErrors } from "./providerErrors";

// The desktop bridge currently rejects with fixed English messages. Keep unknown
// messages intact, and never pass recordings, user text or replies through this map.
const translations = new Map(
  Object.entries({
    ...providerErrors,
    "That didn’t work. Please try again.": "تعذّر إتمام العملية. حاول مجددًا.",
    "Check your name and gender selection.": "تحقّق من الاسم والنوع الاجتماعي.",
    "Couldn’t save setup.": "تعذّر حفظ الإعداد.",
    "Couldn’t save setup. Check the available disk space and try again.":
      "تعذّر حفظ الإعداد. تحقّق من مساحة القرص المتاحة وحاول مجددًا.",
    "Move the unreadable profile.json out of Lisani’s data folder and try again.":
      "انقل ملف profile.json غير المقروء خارج مجلد بيانات لساني وحاول مجددًا.",
    "An update is being installed.": "يجري تثبيت تحديث.",
    "Restart Lisani to continue.": "أعد تشغيل لساني للمتابعة.",
    "Check for updates again before installing.": "تحقّق من التحديثات مجددًا قبل التثبيت.",
    "Couldn’t check for an update. Check your connection or try again later.":
      "تعذّر التحقق من التحديثات. تحقّق من الاتصال أو حاول لاحقًا.",
    "Couldn’t download and verify the update. Your current app is unchanged.":
      "تعذّر تنزيل التحديث والتحقق منه. لم يتغيّر الإصدار الحالي.",
    "Couldn’t install the update. Check installation permissions and disk space.":
      "تعذّر تثبيت التحديث. تحقّق من أذونات التثبيت ومساحة القرص.",
    "Couldn’t verify the update.": "تعذّر التحقق من التحديث.",
    "Finish practice and close any playback before installing.":
      "أنهِ التدريب وأوقف التشغيل قبل التثبيت.",
    "This local build has no signed update channel.": "لا تتوفر تحديثات موقّعة لهذا الإصدار المحلي.",
    "This release is missing a valid Lisani download or signature.":
      "ينقص هذا الإصدار ملف تنزيل صالح للساني أو توقيع صالح.",
    "Can’t access local history. Check the available disk space and try again.":
      "تعذّر الوصول إلى السجل المحلي. تحقّق من مساحة القرص وحاول مجددًا.",
    "Can’t read the local usage records.": "تعذّرت قراءة سجلات الاستخدام المحلية.",
    "Check the practice details and try again.": "تحقّق من تفاصيل التدريب وحاول مجددًا.",
    "Check your available disk space.": "تحقّق من مساحة القرص المتاحة.",
    "Confirm before clearing history.": "أكّد رغبتك في مسح السجل أولًا.",
    "Confirm before clearing usage.": "أكّد رغبتك في مسح بيانات الاستخدام أولًا.",
    "Finish the conversation or voice test before clearing usage.":
      "أنهِ المحادثة أو اختبار الصوت قبل مسح بيانات الاستخدام.",
    "This history needs a newer version of Lisani.": "يحتاج هذا السجل إلى إصدار أحدث من لساني.",
    "This saved practice can’t be opened.": "تعذّر فتح هذا التدريب المحفوظ.",
    "No saved entry.": "لا يوجد تدريب محفوظ.",
    "Audio is busy.": "الصوت قيد الاستخدام.",
    "Audio is unavailable. Restart Lisani.": "الصوت غير متاح. أعد تشغيل لساني.",
    "Allow Lisani in System Settings → Privacy & Security → Microphone, then try again.":
      "امنح لساني الإذن من إعدادات النظام ← الخصوصية والأمان ← الميكروفون، ثم حاول مجددًا.",
    "Allow microphone access in System Settings.": "اسمح باستخدام الميكروفون في إعدادات النظام.",
    "A microphone change is in progress.": "يجري تبديل الميكروفون.",
    "Can’t finish recording.": "تعذّر إنهاء التسجيل.",
    "Can’t play audio. Check your output device.": "تعذّر تشغيل الصوت. تحقّق من جهاز الإخراج.",
    "Check your input and allow desktop apps in Settings → Privacy & security → Microphone.":
      "تحقّق من جهاز الإدخال واسمح لتطبيقات سطح المكتب باستخدامه من الإعدادات ← الخصوصية والأمان ← الميكروفون.",
    "Check your microphone in your sound settings.": "تحقّق من الميكروفون في إعدادات الصوت.",
    "Choose an available player.": "اختر مشغّلًا متاحًا.",
    "Choose an uninterrupted recording of up to two minutes.":
      "اختر تسجيلًا متصلًا لا تتجاوز مدته دقيقتين.",
    "Choose another microphone on your next turn.": "اختر ميكروفونًا آخر في دورك التالي.",
    "Could not start recording.": "تعذّر بدء التسجيل.",
    "Couldn’t check the microphone.": "تعذّر اختبار الميكروفون.",
    "Couldn’t connect to that microphone.": "تعذّر الاتصال بهذا الميكروفون.",
    "Couldn’t open your microphone settings.": "تعذّر فتح إعدادات الميكروفون.",
    "Couldn’t read or write this recording.": "تعذّرت قراءة هذا التسجيل أو كتابته.",
    "Couldn’t release audio.": "تعذّر إنهاء استخدام الصوت.",
    "Couldn’t request microphone access.": "تعذّر طلب إذن استخدام الميكروفون.",
    "English speech recognition is unavailable on this device.":
      "التعرّف على الكلام الإنجليزي غير متاح على هذا الجهاز.",
    "English speech recognition is unavailable. Choose a voice model.":
      "التعرّف على الكلام الإنجليزي غير متاح. اختر نموذجًا صوتيًا.",
    "English speech recognition is unavailable.": "التعرّف على الكلام الإنجليزي غير متاح.",
    "Finish this practice before starting another take.": "أنهِ هذا التدريب قبل بدء تسجيل آخر.",
    "Finish your current recording first.": "أنهِ التسجيل الحالي أولًا.",
    "Live speech detection is unavailable. Finish to review the recording.":
      "اكتشاف الكلام المباشر غير متاح. أنهِ التسجيل لمراجعته.",
    "Live words took too long. Finish to review the recording.":
      "تأخّر عرض النص المباشر. أنهِ التسجيل لمراجعته.",
    "Live words unavailable. Finish to review this recording.":
      "النص المباشر غير متاح. أنهِ التسجيل لمراجعته.",
    "Microphone access is restricted on this Mac.": "الوصول إلى الميكروفون مقيّد على جهاز Mac هذا.",
    "Microphone access was denied. Check your sound settings or use another input.":
      "رُفض إذن استخدام الميكروفون. تحقّق من إعدادات الصوت أو استخدم جهاز إدخال آخر.",
    "Microphone access denied.": "رُفض إذن استخدام الميكروفون.",
    "Microphone check cancelled.": "أُلغي اختبار الميكروفون.",
    "Microphone is off.": "الميكروفون متوقف.",
    "Microphone request timed out. Try again when you’re ready.":
      "انتهت مهلة طلب الميكروفون. حاول مجددًا عندما تكون مستعدًا.",
    "Microphone unavailable. Reconnect it or choose another input.":
      "الميكروفون غير متاح. أعد توصيله أو اختر جهاز إدخال آخر.",
    "No microphone found.": "لم نعثر على ميكروفون.",
    "No usable audio yet.": "لا يوجد صوت صالح بعد.",
    "No usable audio yet. Check the microphone and try again.":
      "لا يوجد صوت صالح بعد. تحقّق من الميكروفون وحاول مجددًا.",
    "Record a little longer before sending.": "سجّل مدة أطول قليلًا قبل الإرسال.",
    "Recording cancelled.": "أُلغي التسجيل.",
    "Recording has ended.": "انتهى التسجيل.",
    "Recording interrupted. Please try again.": "انقطع التسجيل. حاول مجددًا.",
    "Recording interrupted. Review the audio that was captured.":
      "انقطع التسجيل. راجع الصوت الذي تم تسجيله.",
    "Restart Lisani to make more recordings.": "أعد تشغيل لساني لإجراء المزيد من التسجيلات.",
    "Speech recognition unavailable.": "التعرّف على الكلام غير متاح.",
    "Speech timing unavailable.": "توقيت الكلام غير متاح.",
    "Start a practice before recording.": "ابدأ تدريبًا قبل التسجيل.",
    "Start an AI conversation before recording.": "ابدأ محادثة مع الذكاء الاصطناعي قبل التسجيل.",
    "Take discarded.": "حُذف التسجيل.",
    "The microphone is busy.": "الميكروفون قيد الاستخدام.",
    "The microphone is busy. Close the other app using it or choose another input.":
      "الميكروفون قيد الاستخدام. أغلق التطبيق الآخر الذي يستخدمه أو اختر جهاز إدخال آخر.",
    "The playback range is outside this take.": "نطاق التشغيل خارج حدود التسجيل.",
    "There’s no active recording.": "لا يوجد تسجيل جارٍ.",
    "This microphone format isn’t supported. Choose another input.":
      "تنسيق صوت الميكروفون غير مدعوم. اختر جهاز إدخال آخر.",
    "This recording has ended.": "انتهى هذا التسجيل.",
    "This recording is too long.": "هذا التسجيل طويل جدًا.",
    "This take is no longer available.": "لم يعد هذا التسجيل متاحًا.",
    "Unable to convert this audio. Try another input.": "تعذّر تحويل الصوت. جرّب جهاز إدخال آخر.",
    "Use a recording of up to two minutes and a supported sample rate.":
      "استخدم تسجيلًا لا تتجاوز مدته دقيقتين بمعدّل عيّنة مدعوم.",
    "Your microphone changed. Check the input again.":
      "تغيّر الميكروفون. تحقّق من جهاز الإدخال مجددًا.",
  }),
);

export function arabicError(cause: unknown) {
  const message = explain(cause);
  return translations.get(message) ?? message;
}
