import type { Moment } from "../../records/call";

const en: Record<Moment["kind"], string> = {
  success: "What worked",
  clarity: "Getting your point across",
  wording: "Wording",
  repeat: "Possible repeat",
  restart: "Possible restart",
  stretch: "Sound held longer",
  start: "Possible difficult start",
  movement: "Movement while speaking",
  manual: "Your moment",
  pause: "Pause",
  filler: "Possible filler",
  overlap: "Possible overlap",
  clipping: "Mic distortion",
  quiet: "Quieter voice",
  pace: "A faster stretch",
};
const ar: typeof en = {
  success: "ما نجح",
  clarity: "إيصال الفكرة",
  wording: "الصياغة",
  repeat: "تكرار محتمل",
  restart: "بداية جديدة محتملة",
  stretch: "إطالة صوت",
  start: "صعوبة محتملة في البدء",
  movement: "حركة أثناء الكلام",
  manual: "لحظة حدّدتها",
  pause: "وقفة",
  filler: "كلمة حشو محتملة",
  overlap: "تداخل محتمل للصوتين",
  clipping: "تشوّش صوت الميكروفون",
  quiet: "انخفاض الصوت",
  pace: "مقطع أسرع",
};
export const labels = { en, ar };
