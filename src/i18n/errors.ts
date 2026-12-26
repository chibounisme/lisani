import { explain } from "../desktop";
import { providerErrors } from "./providerErrors";

// The bridge returns fixed English errors. Match whole messages so custom text stays intact.
const translations = new Map(
  Object.entries({
    ...providerErrors,
    "That didn’t work. Please try again.": "تعذّر إتمام العملية. حاول مجددًا.",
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
      "ملف تنزيل لساني أو توقيعه مفقود أو غير صالح.",
    "Can’t access local history. Check the available disk space and try again.":
      "تعذّر الوصول إلى السجل المحلي. تحقّق من مساحة القرص وحاول مجددًا.",
    "Can’t read the local usage records.": "تعذّرت قراءة سجلات الاستخدام المحلية.",
    "Check the practice details and try again.": "تحقّق من تفاصيل التدريب وحاول مجددًا.",
    "Check your available disk space.": "تحقّق من مساحة القرص المتاحة.",
    "Confirm before clearing history.": "أكّد رغبتك في مسح السجل أولًا.",
    "Confirm before clearing usage.": "أكّد رغبتك في مسح بيانات الاستخدام أولًا.",
    "Finish the conversation before clearing usage.": "أنهِ المحادثة قبل مسح بيانات الاستخدام.",
    "This history needs a newer version of Lisani.": "يحتاج هذا السجل إلى إصدار أحدث من لساني.",
    "This saved practice can’t be opened.": "تعذّر فتح هذا التدريب المحفوظ.",
    "No saved entry.": "لا يوجد تدريب محفوظ.",
    "Audio is busy.": "الصوت قيد الاستخدام.",
    "Audio is unavailable. Restart Lisani.": "الصوت غير متاح. أعد تشغيل لساني.",
    "Allow Lisani in System Settings → Privacy & Security → Microphone, then try again.":
      "امنح لساني الإذن من إعدادات النظام ← الخصوصية والأمان ← الميكروفون، ثم حاول مجددًا.",
    "Allow microphone access in System Settings.": "اسمح باستخدام الميكروفون في إعدادات النظام.",
    "Can’t play audio. Check your output device.": "تعذّر تشغيل الصوت. تحقّق من جهاز الإخراج.",
    "Check your input and allow desktop apps in Settings → Privacy & security → Microphone.":
      "تحقّق من جهاز الإدخال واسمح لتطبيقات سطح المكتب باستخدامه من الإعدادات ← الخصوصية والأمان ← الميكروفون.",
    "Check your microphone in your sound settings.": "تحقّق من الميكروفون في إعدادات الصوت.",
    "Choose an available player.": "اختر مشغّلًا متاحًا.",
    "Choose a shorter playback range.": "اختر مقطعًا أقصر للتشغيل.",
    "Could not start recording.": "تعذّر بدء التسجيل.",
    "Couldn’t check the microphone.": "تعذّر اختبار الميكروفون.",
    "Couldn’t open your microphone settings.": "تعذّر فتح إعدادات الميكروفون.",
    "Couldn’t read or write this recording.": "تعذّرت قراءة هذا التسجيل أو حفظه.",
    "Couldn’t release audio.": "تعذّر إغلاق جلسة الصوت.",
    "Couldn’t request microphone access.": "تعذّر طلب إذن استخدام الميكروفون.",
    "Finish this practice before starting another take.": "أنهِ هذا التدريب قبل بدء تسجيل آخر.",
    "Finish your current recording first.": "أنهِ التسجيل الحالي أولًا.",
    "Live speech detection is unavailable. Finish to review the recording.":
      "تعذّر رصد الكلام أثناء التسجيل. يمكنك مراجعته بعد الانتهاء.",
    "Microphone access is restricted on this Mac.": "الوصول إلى الميكروفون مقيّد على جهاز Mac هذا.",
    "Microphone access was denied. Check your sound settings or use another input.":
      "رُفض إذن استخدام الميكروفون. تحقّق من إعدادات الصوت أو استخدم جهاز إدخال آخر.",
    "Microphone access denied.": "رُفض إذن استخدام الميكروفون.",
    "Microphone check cancelled.": "أُلغي اختبار الميكروفون.",
    "Microphone is off.": "الميكروفون متوقف.",
    "Microphone request timed out. Try again when you’re ready.":
      "انتهت مهلة طلب إذن استخدام الميكروفون. حاول مجددًا عندما يناسبك.",
    "Microphone unavailable. Reconnect it or choose another input.":
      "الميكروفون غير متاح. أعد توصيله أو اختر جهاز إدخال آخر.",
    "No microphone found.": "لم نعثر على ميكروفون.",
    "No usable audio yet.": "تعذّر استخدام التسجيل.",
    "No usable audio yet. Check the microphone and try again.":
      "تعذّر استخدام التسجيل. تحقّق من الميكروفون وحاول مجددًا.",
    "Recording cancelled.": "أُلغي التسجيل.",
    "Recording has ended.": "انتهى التسجيل.",
    "Recording interrupted. Please try again.": "انقطع التسجيل. حاول مجددًا.",
    "Recording interrupted. Review the audio that was captured.":
      "انقطع التسجيل. يمكنك الاستماع إلى الجزء المحفوظ.",
    "Restart Lisani to make more recordings.": "أعد تشغيل لساني لإجراء المزيد من التسجيلات.",
    "Speech timing unavailable.": "توقيت الكلام غير متاح.",
    "Start a practice before recording.": "ابدأ تدريبًا قبل التسجيل.",
    "Start an AI conversation before recording.": "ابدأ محادثة مع الذكاء الاصطناعي قبل التسجيل.",
    "Take discarded.": "حُذف التسجيل.",
    "The microphone is busy.": "الميكروفون قيد الاستخدام.",
    "The microphone is busy. Close the other app using it or choose another input.":
      "الميكروفون قيد الاستخدام. أغلق التطبيق الآخر الذي يستخدمه أو اختر جهاز إدخال آخر.",
    "The playback range is outside this take.": "المقطع المحدّد خارج حدود هذا التسجيل.",
    "There’s no active recording.": "لا يوجد تسجيل جارٍ.",
    "This microphone format isn’t supported. Choose another input.":
      "تنسيق صوت الميكروفون غير مدعوم. اختر جهاز إدخال آخر.",
    "This recording has ended.": "انتهى هذا التسجيل.",
    "This take is no longer available.": "لم يعد هذا التسجيل متاحًا.",
    "Unable to convert this audio. Try another input.": "تعذّر تحويل الصوت. جرّب جهاز إدخال آخر.",
    "Wait for the call to connect.": "انتظر حتى يكتمل الاتصال.",
    "Your microphone changed. Check the input again.":
      "تغيّر الميكروفون. تحقّق من جهاز الإدخال مجددًا.",
  }),
);

export function arabicError(cause: unknown) {
  const message = explain(cause);
  return translations.get(message) ?? message;
}
